//! Commands: Launcher-Übersicht und Spiele-Scanner.

use crate::commands::games::blocking;
use crate::db::{self, Database};
use crate::error::{AppError, AppResult};
use crate::launcher;
use crate::launchers::{self, LauncherInfo, LAUNCHERS};
use crate::paths::AppPaths;
use crate::scanner::{self, auto, folder, library, FoundGame};
use std::collections::HashSet;
use std::path::Path;
use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System};
use tauri::{AppHandle, Manager, State};

fn running_process_names() -> HashSet<String> {
    let Ok(mut sys) = System::new() else { return HashSet::new() };
    sys.refresh_processes_specifics(ProcessesToUpdate::All, true, ProcessRefreshKind::nothing());
    sys.processes().values().map(|p| p.name().to_string_lossy().to_lowercase()).collect()
}

fn custom_path(db: &Database, id: &str) -> Option<String> {
    db::settings::get(db, &launchers::setting_key(id)).ok().flatten()
}

#[tauri::command]
pub async fn list_launchers(app: AppHandle) -> AppResult<Vec<LauncherInfo>> {
    tauri::async_runtime::spawn_blocking(move || {
        let db = app.state::<Database>();
        let running = running_process_names();
        LAUNCHERS
            .iter()
            .map(|def| {
                let (path, custom) = launchers::resolve(def, custom_path(&db, def.id).as_deref());
                LauncherInfo {
                    id: def.id,
                    name: def.name,
                    installed: path.is_some(),
                    exe_path: path.map(|p| p.display().to_string()),
                    running: def.processes.iter().any(|p| running.contains(*p)),
                    custom,
                }
            })
            .collect()
    })
    .await
    .map_err(|e| AppError::Internal(e.to_string()))
}

fn launcher_path(db: &Database, id: &str) -> AppResult<std::path::PathBuf> {
    let def = launchers::find(id).ok_or_else(|| AppError::NotFound(trf!("Launcher {id}", "Launcher {id}")))?;
    launchers::resolve(def, custom_path(db, id).as_deref())
        .0
        .ok_or_else(|| AppError::NotFound(trf!("{} ist nicht installiert", "{} is not installed", def.name)))
}

#[tauri::command]
pub fn launch_launcher(db: State<'_, Database>, id: String) -> AppResult<()> {
    start_launcher(&db, &id)
}

/// Launcher starten – gemeinsam genutzt von der Launcher-Seite und von COMMAND.
pub fn start_launcher(db: &Database, id: &str) -> AppResult<()> {
    let path = launcher_path(db, id)?;
    launcher::launch(&path.display().to_string(), "", "")
}

#[tauri::command]
pub fn open_launcher_folder(db: State<'_, Database>, id: String) -> AppResult<()> {
    let path = launcher_path(&db, &id)?;
    launcher::open_folder(path.parent().unwrap_or(Path::new("C:\\")))
}

/// Eigenen Pfad festlegen (None/leer = wieder automatisch erkennen).
#[tauri::command]
pub fn set_launcher_path(db: State<'_, Database>, id: String, path: Option<String>) -> AppResult<()> {
    launchers::find(&id).ok_or_else(|| AppError::NotFound(trf!("Launcher {id}", "Launcher {id}")))?;
    let value = path.unwrap_or_default().trim().trim_matches('"').to_string();
    if !value.is_empty() {
        let p = Path::new(&value);
        if !p.is_file() || !p.extension().is_some_and(|e| e.eq_ignore_ascii_case("exe")) {
            return Err(AppError::Invalid(tr!("Bitte eine vorhandene .exe-Datei auswählen", "Please choose an existing .exe file").into()));
        }
    }
    db::settings::set(&db, &launchers::setting_key(&id), &value)
}

// ── Spiele-Scanner ───────────────────────────────────────────

#[tauri::command]
pub fn get_scan_folders(db: State<'_, Database>) -> Vec<String> {
    library::folders(&db)
}

/// Ordner für die Spielesuche speichern (höchstens 10, nur vorhandene Ordner, keine doppelten).
#[tauri::command]
pub fn set_scan_folders(db: State<'_, Database>, folders: Vec<String>) -> AppResult<Vec<String>> {
    let mut clean: Vec<String> = Vec::new();
    for f in folders {
        let f = f.trim().trim_matches('"').to_string();
        if f.is_empty() || clean.iter().any(|c| scanner::same_path(c, &f)) {
            continue;
        }
        if !Path::new(&f).is_dir() {
            return Err(AppError::Invalid(trf!("Ordner nicht gefunden: {f}", "Folder not found: {f}")));
        }
        clean.push(f);
    }
    if clean.len() > folder::MAX_FOLDERS {
        return Err(AppError::Invalid(trf!("Höchstens {} Ordner", "No more than {} folders", folder::MAX_FOLDERS)));
    }
    db::settings::set(&db, folder::SETTING_FOLDERS, &serde_json::to_string(&clean).unwrap_or_default())?;
    Ok(clean)
}

/// Sucht installierte Spiele: Launcher, gemerkte Ordner und Windows-Programmliste. Liest nur lokale Daten.
#[tauri::command]
pub async fn scan_games(app: AppHandle) -> AppResult<Vec<FoundGame>> {
    tauri::async_runtime::spawn_blocking(move || {
        let db = app.state::<Database>();
        let folders = library::folders(&db);
        library::mark_in_library(&db, scanner::scan_all(&folders))
    })
    .await
    .map_err(|e| AppError::Internal(e.to_string()))?
}

/// Übernimmt ausgewählte Spiele in die Bibliothek.
#[tauri::command]
pub async fn import_games(app: AppHandle, games: Vec<FoundGame>) -> AppResult<usize> {
    blocking(move || Ok(library::import(&app.state::<Database>(), &app.state::<AppPaths>(), games)?.len())).await
}

// ── Automatische Erkennung ───────────────────────────────────

#[tauri::command]
pub fn scan_status(app: AppHandle) -> AppResult<auto::Status> {
    auto::status(&app)
}

#[tauri::command]
pub async fn scan_now(app: AppHandle) -> AppResult<auto::Report> {
    blocking(move || auto::run(&app, true)).await
}

#[tauri::command]
pub fn scan_found(db: State<'_, Database>) -> AppResult<Vec<auto::Found>> {
    auto::list(&db)
}

/// Funde (Quelle, ID) übernehmen
#[tauri::command]
pub async fn scan_accept(app: AppHandle, keys: Vec<(String, String)>) -> AppResult<usize> {
    blocking(move || {
        let ids = auto::accept(&app.state::<Database>(), &app.state::<AppPaths>(), &keys)?;
        let n = ids.len();
        crate::commands::games::auto_covers_in_background(&app, ids);
        Ok(n)
    })
    .await
}

#[tauri::command]
pub fn scan_ignore(db: State<'_, Database>, keys: Vec<(String, String)>, ignored: bool) -> AppResult<()> {
    auto::set_ignored(&db, &keys, ignored)
}
