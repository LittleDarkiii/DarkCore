//! Spielzeit-Tracker – prüft alle 15 Sekunden, welche Spiele aus der Bibliothek laufen,
//! und schreibt daraus Spielsitzungen in die Datenbank.
//!
//! Transparenz & Datenschutz: Es wird nur lokal geprüft, welche Programme laufen. Gespeichert wird
//! ausschließlich, WELCHES Spiel aus DEINER Bibliothek WANN lief – sonst nichts. Abschaltbar.

mod activity;
mod matcher;

use crate::achievements;
use crate::ranks;
use crate::db::{self, Database};
use crate::events::{self, DcEvent};
use crate::notify::{self, Priority};
use chrono::{DateTime, Utc};
use matcher::{GameTarget, ProcInfo};
use serde::Serialize;
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, RwLock};
use std::time::{Duration, Instant};
use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};
use tauri::{AppHandle, Emitter, Manager};

/// Prüfintervall
const INTERVAL: Duration = Duration::from_secs(15);
/// Lief ein Spiel schon länger als das, bevor DARKCORE es bemerkt hat, gilt es als „spät erkannt“
/// (z. B. DARKCORE wurde erst während des Spiels geöffnet). Start-Automatisierungen laufen dann nicht.
const LATE_AFTER_SECS: i64 = 120;
pub const SETTING_ENABLED: &str = "tracking.enabled";
pub const EVENT_STATUS: &str = "tracker://status";

#[derive(Debug, Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RunningGame {
    pub game_id: i64,
    pub started_at: String,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrackerStatus {
    pub enabled: bool,
    pub running: Vec<RunningGame>,
    /// Spiele, die ohne weitere Angaben nicht automatisch erkannt werden können
    pub untrackable: Vec<i64>,
}

#[derive(Default)]
struct Shared {
    status: RwLock<TrackerStatus>,
    poke: AtomicBool,
    poke_at: Mutex<Option<Instant>>,
}

pub struct TrackerService {
    shared: Arc<Shared>,
}

impl TrackerService {
    pub fn start(app: AppHandle) -> Self {
        let shared = Arc::new(Shared::default());
        shared.poke.store(true, Ordering::Relaxed); // direkt beim Start einmal prüfen
        let worker = shared.clone();
        std::thread::Builder::new()
            .name("darkcore-tracker".into())
            .spawn(move || run(app, worker))
            .expect(tr!("Tracker-Thread konnte nicht gestartet werden", "Tracker thread couldn't be started"));
        Self { shared }
    }

    pub fn status(&self) -> TrackerStatus {
        self.shared.status.read().unwrap_or_else(|e| e.into_inner()).clone()
    }

    /// Sofort neu prüfen (z. B. wenn die Einstellung oder die Bibliothek geändert wurde).
    pub fn poke(&self) {
        self.shared.poke.store(true, Ordering::Relaxed);
    }

    /// In `delay` neu prüfen (z. B. kurz nach einem Spielstart, wenn der Spielprozess hochgefahren ist).
    pub fn poke_after(&self, delay: Duration) {
        *self.shared.poke_at.lock().unwrap_or_else(|e| e.into_inner()) = Some(Instant::now() + delay);
    }
}

struct Active {
    session_id: i64,
    started_at: DateTime<Utc>,
    /// Aktive Spielzeit (für die Erfolge), siehe activity.rs
    active: Duration,
}

/// Erfolge während eines Spiels so oft abgleichen (nur für das Aufleuchten im Mini-Modus)
const ACHIEVEMENTS_EVERY: Duration = Duration::from_secs(60);
/// Ohne Spiel (Musik-Erfolge entstehen auch beim bloßen Hören) so oft abgleichen
const MUSIC_ACHIEVEMENTS_EVERY: Duration = Duration::from_secs(15 * 60);
/// Tag der letzten Mitteilung über Erfolge ohne Spiel – höchstens eine pro Tag
const SETTING_IDLE_NOTIFIED: &str = "achievements.idleNotified";

/// Neue Erfolge speichern und der Oberfläche melden.
fn sync_achievements(app: &AppHandle, db: &Database) {
    if let Ok(new) = achievements::sync(db) {
        if !new.is_empty() {
            let _ = app.emit(achievements::EVENT_CHANGED, new);
        }
    }
}

/// „Erfolg freigeschaltet: A“ bzw. „5 Erfolge freigeschaltet: A, B, C und 2 weitere“
fn achievements_text(names: &[&str]) -> String {
    let list = names.iter().take(3).copied().collect::<Vec<_>>().join(", ");
    match names.len() {
        1 => trf!("Erfolg freigeschaltet: {list}", "Achievement unlocked: {list}"),
        n if n > 3 => trf!("{n} Erfolge freigeschaltet: {list} und {} weitere", "{n} achievements unlocked: {list} and {} more", n - 3),
        n => trf!("{n} Erfolge freigeschaltet: {list}", "{n} achievements unlocked: {list}"),
    }
}

/// Mitteilungen nach dem Spiel: Ende der Sitzung, neue Erfolge und ein Rangaufstieg zusammen in einer.
pub fn notify_ended(app: &AppHandle, ended: Vec<(String, i64)>, mut unlocked: Vec<&'static str>, mut rank: Option<String>, at_startup: bool) {
    for (name, secs) in ended {
        let mut title = tr!("DARKCORE · Sitzung beendet", "DARKCORE · Session ended").to_string();
        let mut body = trf!("{name} · {} gespielt", "{name} · played {}", playtime_text(secs));
        if !unlocked.is_empty() {
            title += &match unlocked.len() {
                1 => tr!(" · 1 Erfolg", " · 1 achievement").to_string(),
                n => trf!(" · {n} Erfolge", " · {n} achievements"),
            };
            body = format!("{body}\n{}", achievements_text(&std::mem::take(&mut unlocked)));
        }
        if let Some(r) = rank.take() {
            body = format!("{body}\n{r}");
        }
        notify::show(app, Priority::Normal, "session", title, body);
    }
    if !unlocked.is_empty() {
        let n = unlocked.len();
        let body = if at_startup && n > 3 {
            trf!("{n} Erfolge aus deiner bisherigen Spielzeit warten auf dich.", "{n} achievements from your playtime so far are waiting for you.")
        } else {
            achievements_text(&unlocked)
        };
        let body = rank.take().map_or(body.clone(), |r| format!("{r}\n{body}"));
        notify::show(app, Priority::Normal, "achievement", tr!("DARKCORE · Erfolge", "DARKCORE · Achievements"), body);
    }
    if let Some(r) = rank {
        notify::show(app, Priority::Normal, "achievement", tr!("DARKCORE · Rang", "DARKCORE · Rank"), r);
    }
}

fn own_exe_name() -> String {
    std::env::current_exe()
        .ok()
        .and_then(|p| p.file_name().map(|n| n.to_string_lossy().to_lowercase()))
        .unwrap_or_default()
}

/// 4500 → „1 Std. 15 Min.“
fn playtime_text(secs: i64) -> String {
    let mins = secs.max(0) / 60;
    match (mins / 60, mins % 60) {
        (0, m) => trf!("{m} Min.", "{m} min"),
        (h, 0) => trf!("{h} Std.", "{h} hr"),
        (h, m) => trf!("{h} Std. {m} Min.", "{h} hr {m} min"),
    }
}

/// Liest die laufenden Prozesse (nur Name, Pfad, Startzeit) und ordnet sie den Spielen zu.
/// Zusätzlich: welcher Prozess zu welchem laufenden Spiel gehört (für die aktive Zeit).
fn scan(sys: &mut System, targets: &[GameTarget], own: &str) -> (HashMap<i64, u64>, HashMap<u32, Vec<i64>>) {
    sys.refresh_processes_specifics(
        ProcessesToUpdate::All,
        true,
        // Befehlszeile nur einmal je Prozess lesen (für Minecraft & Co., siehe matcher)
        ProcessRefreshKind::nothing().with_exe(UpdateKind::OnlyIfNotSet).with_cmd(UpdateKind::OnlyIfNotSet),
    );
    let procs: Vec<ProcInfo> = sys
        .processes()
        .iter()
        .map(|(pid, p)| {
            let name = p.name().to_string_lossy().to_lowercase();
            let cmd = matcher::is_java(&name).then(|| {
                p.cmd().iter().map(|a| a.to_string_lossy()).collect::<Vec<_>>().join(" ").replace('/', "\\").to_lowercase()
            });
            ProcInfo { pid: pid.as_u32(), name, path: p.exe().map(|e| e.display().to_string().to_lowercase()), start_time: p.start_time(), cmd }
        })
        .collect();
    let running = matcher::running_games(targets, &procs, own);
    let owners = if running.is_empty() { HashMap::new() } else { matcher::window_owners(targets, &procs, &running) };
    (running, owners)
}

fn run(app: AppHandle, shared: Arc<Shared>) {
    let Ok(mut sys) = System::new() else { return };
    let own = own_exe_name();
    let mut active: HashMap<i64, Active> = HashMap::new();
    let mut last_check: Option<Instant> = None;
    // Spiele-Wochenrückblick: einmal am Tag prüfen, ob eine neue Woche begonnen hat
    let mut recap_checked: Option<chrono::NaiveDate> = None;
    let mut meter = activity::ActivityMeter::default();
    let mut owners: HashMap<u32, Vec<i64>> = HashMap::new();
    let mut achievements_checked: Option<Instant> = None;
    let mut idle_checked: Option<Instant> = None;

    loop {
        std::thread::sleep(Duration::from_secs(1));
        // Aktive Zeit sekündlich messen – nur solange ein Spiel läuft
        if active.is_empty() {
            meter.pause();
        } else if let Some((pid, step)) = meter.tick() {
            for id in owners.get(&pid).into_iter().flatten() {
                if let Some(a) = active.get_mut(id) {
                    a.active += step;
                }
            }
        }
        let due = last_check.is_none_or(|t| t.elapsed() >= INTERVAL);
        let scheduled = {
            let mut at = shared.poke_at.lock().unwrap_or_else(|e| e.into_inner());
            let hit = at.is_some_and(|t| Instant::now() >= t);
            if hit {
                *at = None;
            }
            hit
        };
        if !(shared.poke.swap(false, Ordering::Relaxed) || due || scheduled) {
            continue;
        }
        last_check = Some(Instant::now());
        let today = chrono::Local::now().date_naive();
        if recap_checked != Some(today) {
            recap_checked = Some(today);
            crate::recap::notify_if_due(&app, today);
        }

        let db = app.state::<Database>();
        let enabled = db::settings::get(&db, SETTING_ENABLED).ok().flatten().as_deref() != Some("0");
        let now = Utc::now();

        // Spiele mit abgeschalteter Erfassung (z. B. Wallpaper Engine) gar nicht erst suchen.
        // Spiele mit Varianten (z. B. „Minecraft“) selbst auch nicht – erfasst werden ihre Varianten.
        let parents = db::games::parent_ids(&db).unwrap_or_default();
        let targets: Vec<GameTarget> = db::games::list(&db)
            .unwrap_or_default()
            .into_iter()
            .filter(|g| g.track && !parents.contains(&g.id))
            .map(|g| GameTarget {
                id: g.id,
                exe_path: g.exe_path,
                install_path: g.install_path,
                process_name: g.process_name,
                match_cmd: g.match_cmd,
            })
            .collect();

        let (running, window_owners) = if enabled { scan(&mut sys, &targets, &own) } else { Default::default() };
        owners = window_owners;

        // Beendete Spiele → Sitzung abschließen (und auf Wunsch die Spielzeit melden)
        let notify = db::settings::get(&db, "notify.session").ok().flatten().as_deref() != Some("0");
        let mut ended: Vec<(String, i64)> = Vec::new();
        let any_ended = active.keys().any(|id| !running.contains_key(id));
        active.retain(|game_id, a| {
            if running.contains_key(game_id) {
                return true;
            }
            let played_secs = (now - a.started_at).num_seconds().max(0);
            let kept = db::sessions::finish_tracked(&db, a.session_id, a.started_at, now).unwrap_or(false);
            let _ = db::sessions::set_active(&db, a.session_id, a.active.as_secs() as i64);
            if kept && notify {
                let name = db::games::get(&db, *game_id).map(|g| g.name).unwrap_or_else(|_| tr!("Spiel", "Game").into());
                ended.push((name, played_secs));
            }
            events::publish(&app, DcEvent::GameEnded { game_id: *game_id, played_secs });
            false
        });

        // Erfolge: beim Start, nach jedem Spiel und währenddessen einmal pro Minute abgleichen
        let at_startup = achievements_checked.is_none();
        if any_ended || achievements_checked.is_none_or(|t| !active.is_empty() && t.elapsed() >= ACHIEVEMENTS_EVERY) {
            achievements_checked = Some(Instant::now());
            sync_achievements(&app, &db);
        }
        // Gemeldet wird erst, wenn kein Spiel mehr läuft
        let mut unlocked = Vec::new();
        let mut rank = None;
        if running.is_empty() && (any_ended || at_startup) {
            unlocked = achievements::take_unnotified(&db).unwrap_or_default();
            rank = ranks::take_unnotified(&db).unwrap_or_default();
            if db::settings::get(&db, achievements::SETTING_NOTIFY).ok().flatten().as_deref() == Some("0") {
                unlocked.clear();
                rank = None;
            }
        }
        notify_ended(&app, ended, unlocked, rank, at_startup);

        // Ohne Spiel: alle 15 Minuten abgleichen (z. B. Musik-Erfolge), höchstens eine Mitteilung am Tag.
        // Was danach noch dazukommt, wird beim nächsten Spielende oder am nächsten Tag gemeldet.
        if running.is_empty() && idle_checked.is_none_or(|t| t.elapsed() >= MUSIC_ACHIEVEMENTS_EVERY) {
            idle_checked = Some(Instant::now());
            sync_achievements(&app, &db);
            let day = today.format("%Y-%m-%d").to_string();
            let on = db::settings::get(&db, achievements::SETTING_NOTIFY).ok().flatten().as_deref() != Some("0");
            if on && db::settings::get(&db, SETTING_IDLE_NOTIFIED).ok().flatten().as_deref() != Some(day.as_str()) {
                let names = achievements::take_unnotified(&db).unwrap_or_default();
                if !names.is_empty() {
                    let _ = db::settings::set(&db, SETTING_IDLE_NOTIFIED, &day);
                    let rank = ranks::take_unnotified(&db).unwrap_or_default();
                    notify_ended(&app, Vec::new(), names, rank, false);
                }
            }
        }

        // Laufende Spiele → neue Sitzung anlegen oder Stand aktualisieren
        for (game_id, start_secs) in &running {
            match active.get(game_id) {
                Some(a) => {
                    let _ = db::sessions::update_tracked(&db, a.session_id, a.started_at, now);
                    let _ = db::sessions::set_active(&db, a.session_id, a.active.as_secs() as i64);
                }
                None => {
                    // Echte Startzeit des Spielprozesses (auch wenn DARKCORE erst später gestartet wurde)
                    let started_at = DateTime::from_timestamp(*start_secs as i64, 0)
                        .filter(|t| *t <= now)
                        .unwrap_or(now);
                    if let Ok(s) = db::sessions::resume_or_start(&db, *game_id, started_at, now) {
                        let (session_id, started_at) = (s.id, s.started_at);
                        let _ = db::sessions::update_tracked(&db, session_id, started_at, now);
                        let before = (s.active_secs + s.unseen_secs.min(activity::MAX_UNSEEN_SECS)).max(0) as u64;
                        active.insert(*game_id, Active { session_id, started_at, active: Duration::from_secs(before) });
                        events::publish(
                            &app,
                            DcEvent::GameStarted {
                                game_id: *game_id,
                                started_at: started_at.timestamp(),
                                late: (now - started_at).num_seconds() > LATE_AFTER_SECS,
                            },
                        );
                    }
                }
            }
        }

        // Status veröffentlichen (nur bei Änderung ein Ereignis an die Oberfläche)
        let mut running_list: Vec<RunningGame> = active
            .iter()
            .map(|(id, a)| RunningGame { game_id: *id, started_at: db::sessions::iso(a.started_at) })
            .collect();
        running_list.sort_by_key(|r| r.game_id);
        let mut untrackable: Vec<i64> = matcher::untrackable(&targets).into_iter().collect();
        untrackable.sort_unstable();
        let status = TrackerStatus { enabled, running: running_list, untrackable };

        let changed = {
            let mut current = shared.status.write().unwrap_or_else(|e| e.into_inner());
            let changed = *current != status;
            *current = status.clone();
            changed
        };
        let none_running = status.running.is_empty();
        if changed {
            let _ = app.emit(EVENT_STATUS, status);
        }
        // Kein Spiel mehr offen → während des Spiels gesammelte Mitteilungen jetzt zeigen.
        if none_running {
            notify::flush(&app);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn playtime_text_is_readable() {
        assert_eq!(playtime_text(59), "0 Min.");
        assert_eq!(playtime_text(45 * 60), "45 Min.");
        assert_eq!(playtime_text(2 * 3600), "2 Std.");
        assert_eq!(playtime_text(4500), "1 Std. 15 Min.");
    }

    #[test]
    fn achievements_are_summed_up() {
        assert_eq!(achievements_text(&["A"]), "Erfolg freigeschaltet: A");
        assert_eq!(achievements_text(&["A", "B"]), "2 Erfolge freigeschaltet: A, B");
        assert_eq!(achievements_text(&["A", "B", "C", "D", "E"]), "5 Erfolge freigeschaltet: A, B, C und 2 weitere");
    }

    /// Echter Test mit einem laufenden Prozess (ohne die Bibliothek des Nutzers anzufassen):
    /// `cargo test live_detects_real_process -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn live_detects_real_process() {
        // „Spiel“-Ordner mit einer Kopie von ping.exe anlegen
        let dir = std::env::temp_dir().join(format!("DarkcoreTestGame-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let exe = dir.join("TestGame.exe");
        std::fs::copy("C:\\Windows\\System32\\PING.EXE", &exe).unwrap();
        let mut child = std::process::Command::new(&exe).args(["-n", "30", "127.0.0.1"]).spawn().unwrap();
        std::thread::sleep(Duration::from_millis(800));

        let target = GameTarget {
            id: 42,
            exe_path: String::new(), // absichtlich leer: Erkennung NUR über den Installationsordner
            install_path: dir.display().to_string(),
            process_name: String::new(),
            match_cmd: None,
        };
        let mut sys = System::new().unwrap();
        let (found, _) = scan(&mut sys, &[target], "darkcore.exe");
        child.kill().ok();
        child.wait().ok();
        std::thread::sleep(Duration::from_millis(300));
        let _ = std::fs::remove_dir_all(&dir);

        println!("Gefunden: {found:?}");
        let start = *found.get(&42).expect("Testprozess wurde nicht erkannt");
        let age = Utc::now().timestamp() - start as i64;
        assert!((0..30).contains(&age), "Startzeit unplausibel: vor {age} s");

        // Sitzung mit echter Startzeit anlegen und abschließen (In-Memory-Datenbank)
        let db = Database::open_in_memory().unwrap();
        let g = db::games::create(&db, db::games::GameInput { name: "Test".into(), ..Default::default() }).unwrap();
        let started = DateTime::from_timestamp(start as i64, 0).unwrap();
        let id = db::sessions::start_tracked(&db, g, started).unwrap();
        let kept = db::sessions::finish_tracked(&db, id, started, started + chrono::Duration::minutes(5)).unwrap();
        assert!(kept);
        assert_eq!(db::sessions::list(&db, Some(g), 5, 0).unwrap()[0].duration_secs, 300);
    }
}
