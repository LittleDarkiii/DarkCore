//! Commands: Launcher-Übersicht und Spiele-Scanner.

use crate::commands::games::copy_into_covers;
use crate::covers;
use crate::db::games::{self as repo, GameInput};
use crate::db::{self, Database};
use crate::error::{AppError, AppResult};
use crate::launcher;
use crate::launchers::{self, LauncherInfo, LAUNCHERS};
use crate::paths::AppPaths;
use crate::scanner::{self, folder, FoundGame};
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

fn mark_in_library(db: &Database, mut found: Vec<FoundGame>) -> AppResult<Vec<FoundGame>> {
    let known = repo::known_origins(db)?;
    for g in &mut found {
        g.in_library = known.iter().any(|(source, ext, install)| {
            (source == &g.source && ext.as_deref() == Some(g.external_id.as_str())) || scanner::same_path(install, &g.install_path)
        });
    }
    Ok(found)
}

/// Das gemeinsame Spiel „Minecraft“ (wird beim ersten Import einer Variante angelegt).
fn minecraft_parent(db: &Database, first: &FoundGame) -> AppResult<i64> {
    use scanner::minecraft::{CATEGORY, GROUP_ID, GROUP_NAME, GROUP_SOURCE};
    if let Some(id) = repo::find_origin(db, GROUP_SOURCE, GROUP_ID)? {
        return Ok(id);
    }
    // Start über den offiziellen Launcher, sonst über den Launcher der ersten Variante
    let exe = scanner::minecraft::launcher_target().unwrap_or_else(|| first.launch_target.clone());
    let id = repo::create(
        db,
        GameInput { name: GROUP_NAME.into(), exe_path: exe, categories: vec![CATEGORY.into()], ..Default::default() },
    )?;
    repo::set_origin(db, id, GROUP_SOURCE, GROUP_ID)?;
    Ok(id)
}

/// Gemerkte Ordner für „Ordner durchsuchen“.
fn scan_folders(db: &Database) -> Vec<String> {
    db::settings::get(db, folder::SETTING_FOLDERS)
        .ok()
        .flatten()
        .and_then(|raw| serde_json::from_str::<Vec<String>>(&raw).ok())
        .unwrap_or_default()
}

#[tauri::command]
pub fn get_scan_folders(db: State<'_, Database>) -> Vec<String> {
    scan_folders(&db)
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
        let folders = scan_folders(&db);
        mark_in_library(&db, scanner::scan_all(&folders))
    })
    .await
    .map_err(|e| AppError::Internal(e.to_string()))?
}

/// Übernimmt ausgewählte Spiele in die Bibliothek. Steam-Spiele bekommen ihr Cover direkt aus dem Steam-Cache.
#[tauri::command]
pub async fn import_games(app: AppHandle, games: Vec<FoundGame>) -> AppResult<usize> {
    tauri::async_runtime::spawn_blocking(move || {
        let db = app.state::<Database>();
        let paths = app.state::<AppPaths>();
        // Erneut abgleichen, damit nichts doppelt importiert wird.
        let games = mark_in_library(&db, games)?;
        let mut imported = 0;
        for g in games.into_iter().filter(|g| !g.in_library) {
            if !scanner::SOURCES.contains(&g.source.as_str()) || g.name.trim().is_empty() {
                continue;
            }
            // Vorschläge: Start-Datei muss eine vorhandene .exe sein (die Liste kommt vom Frontend zurück)
            if matches!(g.source.as_str(), "windows" | "folder" | "gog" | "ea") {
                let exe = Path::new(&g.launch_target);
                if !exe.is_file() || !exe.extension().is_some_and(|e| e.eq_ignore_ascii_case("exe")) {
                    continue;
                }
            }
            let cover_file = (g.source == "steam")
                .then(|| g.external_id.parse::<u32>().ok())
                .flatten()
                .and_then(|id| covers::steam_root().and_then(|r| covers::local_steam_cover(&r, id)))
                .and_then(|src| copy_into_covers(&paths, &src).ok())
                .map(|c| c.file);
            let id = repo::create(
                &db,
                GameInput {
                    name: g.name.clone(),
                    exe_path: g.launch_target.clone(),
                    launch_args: g.launch_args.clone(),
                    install_path: g.install_path.clone(),
                    cover_file,
                    ..Default::default()
                },
            )?;
            repo::set_origin(&db, id, &g.source, &g.external_id)?;
            // Minecraft-Varianten: unter dem gemeinsamen Spiel „Minecraft“, erkannt am Spielordner in der Java-Befehlszeile
            if let Some(needle) = scanner::minecraft::match_needle(&g.source, &g.install_path) {
                let parent = minecraft_parent(&db, &g)?;
                repo::set_variant(&db, id, Some(parent), Some(&needle))?;
            }
            imported += 1;
        }
        Ok(imported)
    })
    .await
    .map_err(|e| AppError::Internal(e.to_string()))?
}
