//! Commands der Quick Tools: Notizblock, Schnellzugriffe, Timer, Screenshots.

use crate::db::notes::{self, Note};
use crate::db::shortcuts::{self, Shortcut, ShortcutInput};
use crate::db::{self, Database};
use crate::error::{AppError, AppResult};
use crate::launcher;
use crate::screenshots::{self, Screenshot, ScreenshotGame, ScreenshotSource, SETTING_FOLDERS};
use crate::timer::{TimerInfo, TimerService};
use std::path::Path;
use tauri::{AppHandle, Manager, State};

// ── Notizblock ───────────────────────────────────────────────

#[tauri::command]
pub fn list_notes(db: State<'_, Database>) -> AppResult<Vec<Note>> {
    notes::list(&db)
}

#[tauri::command]
pub fn create_note(db: State<'_, Database>) -> AppResult<Note> {
    notes::create(&db)
}

#[tauri::command]
pub fn update_note(db: State<'_, Database>, id: i64, title: String, content: String) -> AppResult<Note> {
    notes::update(&db, id, &title, &content)
}

#[tauri::command]
pub fn set_note_pinned(db: State<'_, Database>, id: i64, pinned: bool) -> AppResult<Note> {
    notes::set_pinned(&db, id, pinned)
}

#[tauri::command]
pub fn delete_note(db: State<'_, Database>, id: i64) -> AppResult<()> {
    notes::delete(&db, id)
}

// ── Schnellzugriffe ──────────────────────────────────────────

#[tauri::command]
pub fn list_shortcuts(db: State<'_, Database>) -> AppResult<Vec<Shortcut>> {
    shortcuts::list(&db)
}

#[tauri::command]
pub fn create_shortcut(db: State<'_, Database>, input: ShortcutInput) -> AppResult<Shortcut> {
    shortcuts::create(&db, input)
}

#[tauri::command]
pub fn update_shortcut(db: State<'_, Database>, id: i64, input: ShortcutInput) -> AppResult<Shortcut> {
    shortcuts::update(&db, id, input)
}

#[tauri::command]
pub fn delete_shortcut(db: State<'_, Database>, id: i64) -> AppResult<()> {
    shortcuts::delete(&db, id)
}

#[tauri::command]
pub fn reorder_shortcuts(db: State<'_, Database>, ids: Vec<i64>) -> AppResult<()> {
    shortcuts::reorder(&db, &ids)
}

#[tauri::command]
pub fn open_shortcut(db: State<'_, Database>, id: i64) -> AppResult<()> {
    run_shortcut(&db, id)
}

/// Schnellzugriff ausführen – gemeinsam genutzt von Quick Tools, Dashboard und COMMAND.
pub fn run_shortcut(db: &Database, id: i64) -> AppResult<()> {
    let s = shortcuts::get(db, id)?;
    match s.kind.as_str() {
        "folder" => launcher::open_folder(Path::new(&s.target)),
        "program" => launcher::launch(&s.target, &s.args, ""),
        "url" => launcher::open_url(&s.target),
        _ => Err(AppError::Invalid(tr!("Unbekannte Art von Schnellzugriff", "Unknown shortcut type").into())),
    }
}

/// Ist Discord installiert? (Discord registriert den Link-Typ „discord://“)
#[tauri::command]
pub fn discord_installed() -> bool {
    use winreg::enums::HKEY_CURRENT_USER;
    winreg::RegKey::predef(HKEY_CURRENT_USER).open_subkey("Software\\Classes\\discord").is_ok()
}

// ── Gaming-Timer ─────────────────────────────────────────────

#[tauri::command]
pub fn list_timers(timers: State<'_, TimerService>) -> Vec<TimerInfo> {
    timers.list()
}

#[tauri::command]
pub fn start_timer(timers: State<'_, TimerService>, label: String, duration_secs: i64) -> AppResult<TimerInfo> {
    timers.start(&label, duration_secs)
}

#[tauri::command]
pub fn cancel_timer(timers: State<'_, TimerService>, id: i64) -> AppResult<()> {
    timers.cancel(id)
}

// ── Screenshots ──────────────────────────────────────────────

fn custom_folders(db: &Database) -> Vec<String> {
    db::settings::get(db, SETTING_FOLDERS)
        .ok()
        .flatten()
        .and_then(|v| serde_json::from_str::<Vec<String>>(&v).ok())
        .unwrap_or_default()
}

fn all_sources(db: &Database) -> Vec<ScreenshotSource> {
    screenshots::sources(&custom_folders(db))
}

/// Darf diese Datei geöffnet werden? Nur Bilder aus bekannten Screenshot-Ordnern.
fn check_screenshot(db: &Database, path: &str) -> AppResult<()> {
    let lower = path.to_lowercase().replace('/', "\\");
    let is_image = [".png", ".jpg", ".jpeg", ".webp", ".bmp", ".gif"].iter().any(|e| lower.ends_with(e));
    let inside = all_sources(db)
        .iter()
        .any(|s| lower.starts_with(&format!("{}\\", s.path.to_lowercase().trim_end_matches('\\'))));
    if is_image && inside && !lower.contains("..") {
        Ok(())
    } else {
        Err(AppError::Invalid(tr!("Diese Datei liegt nicht in einem Screenshot-Ordner", "This file isn't in a screenshot folder").into()))
    }
}

#[tauri::command]
pub fn screenshot_sources(db: State<'_, Database>) -> Vec<ScreenshotSource> {
    all_sources(&db)
}

#[tauri::command]
pub async fn list_screenshots(
    app: AppHandle,
    source_id: Option<String>,
    app_id: Option<u32>,
    limit: Option<usize>,
) -> AppResult<Vec<Screenshot>> {
    tauri::async_runtime::spawn_blocking(move || {
        let db = app.state::<Database>();
        let sources = all_sources(&db);
        // Bilder aus diesen Ordnern dürfen in der App angezeigt werden (nur lesen, nur diese Ordner).
        let scope = app.asset_protocol_scope();
        for s in &sources {
            let _ = scope.allow_directory(&s.path, true);
        }
        Ok(screenshots::list(&sources, source_id.as_deref(), app_id, limit.unwrap_or(120).min(500)))
    })
    .await
    .map_err(|e| AppError::Internal(e.to_string()))?
}

/// Steam-Spiele mit Screenshots (für den Spielfilter). Namen aus der Bibliothek, sonst von Steam.
#[tauri::command]
pub async fn screenshot_games(app: AppHandle) -> AppResult<Vec<ScreenshotGame>> {
    tauri::async_runtime::spawn_blocking(move || {
        let db = app.state::<Database>();
        let sources = all_sources(&db);
        // Spiele der Bibliothek mit Steam-ID (importiert oder am Startpfad erkannt)
        let mut library: std::collections::HashMap<u32, (String, i64)> = std::collections::HashMap::new();
        for g in db::games::list(&db)? {
            let id = db::games::steam_id(&db, g.id)?
                .and_then(|id| id.parse().ok())
                .or_else(|| crate::covers::detect_steam_app_id(&g.exe_path));
            if let Some(id) = id {
                library.entry(id).or_insert((g.name, g.id));
            }
        }
        let steam = crate::scanner::steam_app_names();
        Ok(screenshots::steam_games(&sources, |id| match library.get(&id) {
            Some((name, gid)) => (Some(name.clone()), Some(*gid)),
            None => (steam.get(&id).cloned(), None),
        }))
    })
    .await
    .map_err(|e| AppError::Internal(e.to_string()))?
}

#[tauri::command]
pub fn open_screenshot(db: State<'_, Database>, path: String) -> AppResult<()> {
    check_screenshot(&db, &path)?;
    launcher::open_file(Path::new(&path))
}

#[tauri::command]
pub fn reveal_screenshot(db: State<'_, Database>, path: String) -> AppResult<()> {
    check_screenshot(&db, &path)?;
    launcher::reveal_file(Path::new(&path))
}

#[tauri::command]
pub fn add_screenshot_folder(db: State<'_, Database>, path: String) -> AppResult<Vec<ScreenshotSource>> {
    let path = path.trim().trim_matches('"').to_string();
    let p = Path::new(&path);
    if !p.is_dir() || p.parent().is_none() {
        return Err(AppError::Invalid(tr!("Bitte einen vorhandenen Ordner wählen (kein ganzes Laufwerk)", "Please choose an existing folder (not a whole drive)").into()));
    }
    let mut folders = custom_folders(&db);
    if !folders.iter().any(|f| f.eq_ignore_ascii_case(&path)) {
        if folders.len() >= 20 {
            return Err(AppError::Invalid(tr!("Höchstens 20 eigene Ordner", "No more than 20 custom folders").into()));
        }
        folders.push(path);
        db::settings::set(&db, SETTING_FOLDERS, &serde_json::to_string(&folders).unwrap_or_default())?;
    }
    Ok(all_sources(&db))
}

#[tauri::command]
pub fn remove_screenshot_folder(db: State<'_, Database>, path: String) -> AppResult<Vec<ScreenshotSource>> {
    let folders: Vec<String> = custom_folders(&db).into_iter().filter(|f| !f.eq_ignore_ascii_case(&path)).collect();
    db::settings::set(&db, SETTING_FOLDERS, &serde_json::to_string(&folders).unwrap_or_default())?;
    Ok(all_sources(&db))
}
