//! Modul COMMAND: eigene Aktionen aus mehreren Schritten, manuell oder automatisch ausgeführt.
//!
//! Ausgeführt wird immer im Backend (eigener Thread pro Ausführung) – also auch, wenn DARKCORE minimiert
//! und die Oberfläche eingefroren ist. Jeder Schritt nutzt eine Funktion, die es in DARKCORE schon gibt.

pub mod engine;
pub mod model;
pub mod triggers;

use crate::db::{sessions::iso, Database};
use crate::error::{AppError, AppResult};
use crate::modules::{is_enabled, ModuleId};
use crate::notify::{self, Priority};
use crate::tracker::TrackerService;
use crate::{commands, launcher, launchers};
use engine::{Executor, Progress, Runner};
use model::{Action, ScriptApproval, Step};
use serde::Serialize;
use std::collections::HashMap;
use std::os::windows::process::CommandExt;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

pub const EVENT_PROGRESS: &str = "command://progress";
pub const EVENT_FINISHED: &str = "command://finished";
/// Höchstens so viele Aktionen gleichzeitig.
const MAX_PARALLEL: usize = 4;
/// Längste Laufzeit eines Skripts, danach wird es beendet.
const SCRIPT_TIMEOUT: Duration = Duration::from_secs(600);
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// Gerade laufende Ausführung (für Statusanzeige und „Stoppen“).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActiveRun {
    pub run_id: i64,
    pub action_id: i64,
    pub action_name: String,
    pub trigger: String,
    /// Nummer des aktuellen Schritts (über alle Ebenen gezählt)
    pub step: usize,
    /// Anzahl Schritte der Hauptaktion (verschachtelte Aktionen kommen dazu)
    pub steps_total: usize,
    pub label: String,
    pub started_at: String,
}

struct Running {
    info: ActiveRun,
    cancel: Arc<AtomicBool>,
}

/// Steuert alle Ausführungen. Wird immer bereitgestellt, startet aber nichts von selbst.
pub struct CommandRuntime {
    app: AppHandle,
    running: Arc<Mutex<HashMap<i64, Running>>>,
}

impl CommandRuntime {
    pub fn new(app: AppHandle) -> Self {
        Self { app, running: Arc::new(Mutex::new(HashMap::new())) }
    }

    pub fn active(&self) -> Vec<ActiveRun> {
        let mut list: Vec<ActiveRun> =
            self.running.lock().unwrap_or_else(|e| e.into_inner()).values().map(|r| r.info.clone()).collect();
        list.sort_by_key(|r| r.run_id);
        list
    }

    pub fn is_running(&self, action_id: i64) -> bool {
        self.running.lock().unwrap_or_else(|e| e.into_inner()).contains_key(&action_id)
    }

    pub fn cancel(&self, run_id: i64) -> AppResult<()> {
        let running = self.running.lock().unwrap_or_else(|e| e.into_inner());
        let run = running
            .values()
            .find(|r| r.info.run_id == run_id)
            .ok_or_else(|| AppError::NotFound(tr!("Diese Ausführung läuft nicht mehr", "This run is no longer active").into()))?;
        run.cancel.store(true, Ordering::Relaxed);
        Ok(())
    }

    /// Startet eine Aktion im Hintergrund. Gibt die Nummer der Ausführung zurück.
    /// `trigger` = "manual" | "gameStart" | "gameEnd", `detail` = z. B. Spielname.
    pub fn start(&self, action_id: i64, trigger: &str, detail: &str) -> AppResult<i64> {
        let db = self.app.state::<Database>();
        if !is_enabled(&db, ModuleId::Command) {
            return Err(AppError::Invalid(tr!("COMMAND ist ausgeschaltet (Einstellungen → Module)", "COMMAND is turned off (Settings → Modules)").into()));
        }
        let action = model::get_action(&db, action_id)?;
        if !action.enabled {
            return Err(AppError::Invalid(trf!("„{}“ ist ausgeschaltet", "“{}” is turned off", action.name)));
        }
        let cancel = Arc::new(AtomicBool::new(false));
        let run_id = {
            // Prüfen und eintragen in einem Schritt → keine doppelte Ausführung derselben Aktion
            let mut running = self.running.lock().unwrap_or_else(|e| e.into_inner());
            if running.contains_key(&action_id) {
                return Err(AppError::Invalid(trf!("„{}“ läuft bereits", "“{}” is already running", action.name)));
            }
            if running.len() >= MAX_PARALLEL {
                return Err(AppError::Invalid(trf!("Es laufen schon {MAX_PARALLEL} Aktionen gleichzeitig", "{MAX_PARALLEL} actions are already running at the same time")));
            }
            let now = iso(chrono::Utc::now());
            let run_id = model::start_run(&db, &action, trigger, detail, &now)?;
            running.insert(
                action_id,
                Running {
                    info: ActiveRun {
                        run_id,
                        action_id,
                        action_name: action.name.clone(),
                        trigger: trigger.into(),
                        step: 0,
                        steps_total: action.steps.len(),
                        label: tr!("Startet …", "Starting …").into(),
                        started_at: now,
                    },
                    cancel: cancel.clone(),
                },
            );
            run_id
        };

        let app = self.app.clone();
        let running = self.running.clone();
        let trigger = trigger.to_string();
        let spawned = std::thread::Builder::new().name(format!("darkcore-command-{run_id}")).spawn(move || {
            execute_run(&app, &running, &action, run_id, &trigger, &cancel);
        });
        if let Err(e) = spawned {
            self.running.lock().unwrap_or_else(|e| e.into_inner()).remove(&action_id);
            let _ = model::finish_run(&db, run_id, "failed", 0, 0, &[], &iso(chrono::Utc::now()));
            return Err(AppError::Internal(e.to_string()));
        }
        Ok(run_id)
    }
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct FinishedEvent {
    run_id: i64,
    action_id: i64,
    action_name: String,
    status: String,
}

fn execute_run(
    app: &AppHandle,
    running: &Mutex<HashMap<i64, Running>>,
    action: &Action,
    run_id: i64,
    trigger: &str,
    cancel: &AtomicBool,
) {
    let exec = RealExecutor { app: app.clone() };
    let action_id = action.id;
    let mut on_progress = |p: Progress| {
        let snapshot = {
            let mut map = running.lock().unwrap_or_else(|e| e.into_inner());
            map.get_mut(&action_id).map(|r| {
                r.info.step = p.step;
                r.info.label = p.label.clone();
                r.info.steps_total = r.info.steps_total.max(p.step);
                r.info.clone()
            })
        };
        if let Some(info) = snapshot {
            let _ = app.emit(EVENT_PROGRESS, info);
        }
    };
    let mut runner = Runner::new(&exec, cancel, &mut on_progress);
    let completed = runner.run(action);
    let outcome = runner.outcome;
    let status = outcome.status(!completed);

    let db = app.state::<Database>();
    let _ = model::finish_run(
        &db,
        run_id,
        status,
        outcome.steps_total,
        outcome.steps_ok,
        &outcome.errors,
        &iso(chrono::Utc::now()),
    );
    running.lock().unwrap_or_else(|e| e.into_inner()).remove(&action_id);
    let _ = app.emit(
        EVENT_FINISHED,
        FinishedEvent { run_id, action_id, action_name: action.name.clone(), status: status.into() },
    );
    // Automatisch ausgelöste Aktion fehlgeschlagen → Bescheid geben (nach dem Spiel, nicht mittendrin)
    if status != "ok" && trigger != "manual" && !outcome.cancelled {
        let first = outcome.errors.first().map(|e| format!("{}: {}", e.label, e.message)).unwrap_or_default();
        notify::show(app, Priority::Normal, "command", trf!("COMMAND · „{}“ mit Fehlern", "COMMAND · “{}” finished with errors", action.name), first);
    }
}

// ── Echte Wirkungen der Schritte ─────────────────────────────

struct RealExecutor {
    app: AppHandle,
}

impl Executor for RealExecutor {
    fn execute(&self, step: &Step, cancel: &AtomicBool) -> Result<(), String> {
        let db = self.app.state::<Database>();
        let text = |e: AppError| e.to_string();
        match step {
            Step::LaunchGame { game_id } => {
                commands::games::start_game(&db, &self.app.state::<TrackerService>(), *game_id).map_err(text)
            }
            Step::LaunchLauncher { launcher_id } => commands::launchers::start_launcher(&db, launcher_id).map_err(text),
            Step::OpenShortcut { shortcut_id } => commands::tools::run_shortcut(&db, *shortcut_id).map_err(text),
            Step::StartProgram { path, args, .. } => {
                if model::is_script(path) {
                    match model::script_approval(step) {
                        ScriptApproval::Approved => run_script(path, args, cancel),
                        ScriptApproval::Changed => Err(
                            tr!("Das Skript wurde seit der Freigabe verändert oder fehlt. Bitte in der Aktion erneut freigeben.", "The script was changed since it was approved, or it's missing. Please approve it again in the action.")
                                .into(),
                        ),
                        _ => Err(tr!("Das Skript ist nicht freigegeben. Bitte in der Aktion ausdrücklich freigeben.", "The script isn't approved. Please approve it explicitly in the action.").into()),
                    }
                } else {
                    launcher::launch(path, args, "").map_err(text)
                }
            }
            Step::OpenUrl { url } => launcher::open_url(url).map_err(text),
            Step::OpenFolder { path } => launcher::open_folder(Path::new(path)).map_err(text),
            Step::StartTimer { label, minutes } => {
                let label = if label.trim().is_empty() { tr!("COMMAND-Timer", "COMMAND timer") } else { label.as_str() };
                self.app.state::<crate::timer::TimerService>().start(label, minutes * 60).map(|_| ()).map_err(text)
            }
            Step::Notify { title, message } => {
                // Vom Nutzer selbst eingerichtet → wie ein Timer sofort zeigen.
                notify::show(&self.app, Priority::Important, "command", title.clone(), message.clone());
                Ok(())
            }
            Step::Wait { seconds } => {
                let until = Instant::now() + Duration::from_secs(*seconds as u64);
                while Instant::now() < until {
                    if cancel.load(Ordering::Relaxed) {
                        return Err(tr!("Vom Nutzer gestoppt", "Stopped by user").into());
                    }
                    std::thread::sleep(Duration::from_millis(200));
                }
                Ok(())
            }
            Step::OpenProject { project_id } => commands::projects::open_project(&db, *project_id).map(|_| ()).map_err(text),
            Step::RunAction { .. } => Err(tr!("Interner Fehler: verschachtelte Aktion", "Internal error: nested action").into()),
        }
    }

    fn load(&self, id: i64) -> Option<Action> {
        model::get_action(&self.app.state::<Database>(), id).ok()
    }

    fn label(&self, step: &Step) -> String {
        step_label(&self.app.state::<Database>(), step)
    }
}

/// Verständlicher Name eines Schritts, z. B. „Spiel starten: VALORANT“.
pub fn step_label(db: &Database, step: &Step) -> String {
    let file = |p: &str| Path::new(p).file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| p.into());
    match step {
        Step::LaunchGame { game_id } => trf!("Spiel starten: {}", "Launch game: {}",
            crate::db::games::get(db, *game_id).map(|g| g.name).unwrap_or_else(|_| tr!("(gelöscht)", "(deleted)").into())
        ),
        Step::LaunchLauncher { launcher_id } => {
            trf!("Launcher starten: {}", "Start launcher: {}", launchers::find(launcher_id).map(|l| l.name).unwrap_or("?"))
        }
        Step::OpenShortcut { shortcut_id } => trf!("Schnellzugriff: {}", "Shortcut: {}",
            crate::db::shortcuts::get(db, *shortcut_id).map(|s| s.name).unwrap_or_else(|_| tr!("(gelöscht)", "(deleted)").into())
        ),
        Step::StartProgram { path, .. } if model::is_script(path) => trf!("Skript ausführen: {}", "Run script: {}", file(path)),
        Step::StartProgram { path, .. } => trf!("Programm starten: {}", "Start program: {}", file(path)),
        Step::OpenUrl { url } => trf!("Link öffnen: {url}", "Open link: {url}"),
        Step::OpenFolder { path } => trf!("Ordner öffnen: {}", "Open folder: {}", file(path)),
        Step::StartTimer { minutes, .. } => trf!("Timer starten: {minutes} Min.", "Start timer: {minutes} min"),
        Step::Notify { title, .. } => trf!("Benachrichtigung: {title}", "Notification: {title}"),
        Step::Wait { seconds } => trf!("{seconds} Sekunden warten", "Wait {seconds} seconds"),
        Step::OpenProject { project_id } => trf!("Projekt öffnen: {}", "Open project: {}",
            crate::db::projects::get(db, *project_id).map(|p| p.name).unwrap_or_else(|_| tr!("(gelöscht)", "(deleted)").into())
        ),
        Step::RunAction { action_id } => trf!("Aktion ausführen: {}", "Run action: {}",
            model::get_action(db, *action_id).map(|a| a.name).unwrap_or_else(|_| tr!("(gelöscht)", "(deleted)").into())
        ),
    }
}

/// Führt ein freigegebenes Skript unsichtbar aus und wartet, bis es fertig ist (höchstens 10 Minuten).
/// Ohne Administratorrechte, mit den Rechten des angemeldeten Nutzers.
fn run_script(path: &str, args: &str, cancel: &AtomicBool) -> Result<(), String> {
    let script = Path::new(path);
    if !script.is_file() {
        return Err(trf!("Skript nicht gefunden: {path}", "Script not found: {path}"));
    }
    let is_ps = model::is_script(path) && path.to_ascii_lowercase().ends_with(".ps1");
    let mut cmd = if is_ps {
        let mut c = std::process::Command::new("powershell.exe");
        // Bypass gilt nur für diesen einen Aufruf des freigegebenen Skripts, nicht systemweit.
        c.args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File"]).arg(script);
        if !args.trim().is_empty() {
            c.raw_arg(args.trim());
        }
        c
    } else {
        let mut c = std::process::Command::new("cmd.exe");
        c.raw_arg(format!("/C \"\"{path}\" {}\"", args.trim()));
        c
    };
    if let Some(dir) = script.parent() {
        cmd.current_dir(dir);
    }
    cmd.creation_flags(CREATE_NO_WINDOW);
    let mut child = cmd.spawn().map_err(|e| trf!("Skript konnte nicht gestartet werden: {e}", "Script couldn't be started: {e}"))?;
    let started = Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(status)) if status.success() => return Ok(()),
            Ok(Some(status)) => {
                return Err(trf!("Das Skript ist mit Fehlercode {} beendet worden", "The script exited with error code {}", status.code().unwrap_or(-1)))
            }
            Ok(None) => {}
            Err(e) => return Err(e.to_string()),
        }
        if cancel.load(Ordering::Relaxed) {
            let _ = child.kill();
            return Err(tr!("Vom Nutzer gestoppt", "Stopped by user").into());
        }
        if started.elapsed() > SCRIPT_TIMEOUT {
            let _ = child.kill();
            return Err(tr!("Das Skript lief länger als 10 Minuten und wurde beendet", "The script ran for more than 10 minutes and was stopped").into());
        }
        std::thread::sleep(Duration::from_millis(200));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn approved_batch_script_runs_and_reports_errors() {
        let dir = std::env::temp_dir().join(format!("dc-cmd-run-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let ok = dir.join("ok.bat");
        let bad = dir.join("bad.bat");
        std::fs::write(&ok, "@echo off\r\nexit /b 0\r\n").unwrap();
        std::fs::write(&bad, "@echo off\r\nexit /b 3\r\n").unwrap();
        let cancel = AtomicBool::new(false);
        assert!(run_script(&ok.display().to_string(), "", &cancel).is_ok());
        let err = run_script(&bad.display().to_string(), "", &cancel).unwrap_err();
        assert!(err.contains('3'), "{err}");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
