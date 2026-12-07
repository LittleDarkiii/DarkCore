//! Commands der Einstellungen: Datensicherung, Datenbank, Autostart, Benachrichtigungen.

use crate::backup::{self, BackupInfo, Manifest};
use crate::db::{self, Database};
use crate::error::{AppError, AppResult};
use crate::launcher;
use crate::paths::AppPaths;
use serde::Serialize;
use std::path::Path;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_autostart::ManagerExt as _;
use tauri_plugin_notification::NotificationExt;

fn version(app: &AppHandle) -> String {
    app.package_info().version.to_string()
}

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> AppResult<T> + Send + 'static) -> AppResult<T> {
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| AppError::Internal(e.to_string()))?
}

// ── Start-Infos ──────────────────────────────────────────────

/// Wird beim Start gesetzt, z. B. ob gerade ein Backup wiederhergestellt wurde.
pub struct StartupInfo {
    pub restored: bool,
}

#[tauri::command]
pub fn was_restored(info: State<'_, StartupInfo>) -> bool {
    info.restored
}

#[tauri::command]
pub fn restart_app(app: AppHandle) {
    app.restart();
}

// ── Datensicherung ───────────────────────────────────────────

#[tauri::command]
pub fn list_backups(paths: State<'_, AppPaths>) -> Vec<BackupInfo> {
    backup::list(&paths)
}

#[tauri::command]
/// `kind`: „manual“ (Standard) oder „update“ (automatisch vor dem Installieren eines Updates).
pub async fn create_backup(app: AppHandle, kind: Option<String>) -> AppResult<BackupInfo> {
    let kind = if kind.as_deref() == Some("update") { "update" } else { "manual" };
    blocking(move || backup::create(&app.state::<Database>(), &app.state::<AppPaths>(), kind, &version(&app))).await
}

#[tauri::command]
pub fn delete_backup(paths: State<'_, AppPaths>, file_name: String) -> AppResult<()> {
    backup::delete(&paths, &file_name)
}

/// Kopiert ein Backup an einen frei gewählten Ort (z. B. USB-Stick, Cloud-Ordner).
#[tauri::command]
pub async fn export_backup(app: AppHandle, file_name: String, target: String) -> AppResult<()> {
    blocking(move || {
        let src = backup::path_of(&app.state::<AppPaths>(), &file_name)?;
        let target = Path::new(&target);
        if !target.extension().is_some_and(|e| e.eq_ignore_ascii_case("zip")) {
            return Err(AppError::Invalid(tr!("Das Ziel muss eine .zip-Datei sein", "The target must be a .zip file").into()));
        }
        std::fs::copy(src, target)?;
        Ok(())
    })
    .await
}

/// Liest die Beschreibung eines Backups (vor dem Wiederherstellen anzeigen).
#[tauri::command]
pub fn inspect_backup(path: String) -> AppResult<Manifest> {
    backup::read_manifest(Path::new(&path))
}

/// Bereitet die Wiederherstellung vor. Vorher wird der aktuelle Stand gesichert.
/// `source` = Dateiname im Backup-Ordner ODER vollständiger Pfad zu einer .zip-Datei.
#[tauri::command]
pub async fn restore_backup(app: AppHandle, source: String) -> AppResult<Manifest> {
    blocking(move || {
        let paths = app.state::<AppPaths>();
        let db = app.state::<Database>();
        let zip = if source.contains(['\\', '/']) {
            let p = Path::new(&source).to_path_buf();
            if !p.is_file() || !p.extension().is_some_and(|e| e.eq_ignore_ascii_case("zip")) {
                return Err(AppError::Invalid(tr!("Bitte eine .zip-Datei auswählen", "Please choose a .zip file").into()));
            }
            p
        } else {
            backup::path_of(&paths, &source)?
        };
        // Zuerst prüfen (ohne etwas zu verändern), dann den aktuellen Stand sichern, dann vorbereiten.
        let manifest = backup::read_manifest(&zip)?;
        if manifest.schema_version > db::migrations::latest() {
            return Err(AppError::Invalid(
                tr!("Dieses Backup stammt aus einer neueren DARKCORE-Version. Bitte zuerst DARKCORE aktualisieren.", "This backup comes from a newer DARKCORE version. Please update DARKCORE first.").into(),
            ));
        }
        backup::create(&db, &paths, "safety", &version(&app))?;
        backup::stage_restore(&zip, &paths, db::migrations::latest())
    })
    .await
}

#[tauri::command]
pub fn cancel_restore(paths: State<'_, AppPaths>) {
    backup::cancel_pending(&paths);
}

#[tauri::command]
pub fn open_backup_folder(paths: State<'_, AppPaths>) -> AppResult<()> {
    launcher::open_folder(&paths.backups_dir)
}

// ── Datenbank ────────────────────────────────────────────────

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DbInfo {
    path: String,
    data_dir: String,
    size_bytes: u64,
    schema_version: i64,
    games: i64,
    sessions: i64,
    perf_minutes: i64,
    notes: i64,
    shortcuts: i64,
    covers: usize,
    covers_bytes: u64,
}

fn db_size(paths: &AppPaths) -> u64 {
    ["", "-wal", "-shm"]
        .iter()
        .filter_map(|s| std::fs::metadata(format!("{}{s}", paths.db_file().display())).ok())
        .map(|m| m.len())
        .sum()
}

#[tauri::command]
pub fn db_info(db: State<'_, Database>, paths: State<'_, AppPaths>) -> AppResult<DbInfo> {
    let count = |t: &str| db.with(|c| c.query_row(&format!("SELECT COUNT(*) FROM {t}"), [], |r| r.get::<_, i64>(0)));
    let covers: Vec<u64> = std::fs::read_dir(&paths.covers_dir)
        .map(|it| it.flatten().filter_map(|e| e.metadata().ok()).filter(|m| m.is_file()).map(|m| m.len()).collect())
        .unwrap_or_default();
    Ok(DbInfo {
        path: paths.db_file().display().to_string(),
        data_dir: paths.data_dir.display().to_string(),
        size_bytes: db_size(&paths),
        schema_version: db.schema_version()?,
        games: count("games")?,
        sessions: count("play_sessions")?,
        perf_minutes: count("perf_samples")?,
        notes: count("notes")?,
        shortcuts: count("shortcuts")?,
        covers: covers.len(),
        covers_bytes: covers.iter().sum(),
    })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OptimizeResult {
    before: u64,
    after: u64,
}

/// Räumt die Datenbank auf (VACUUM) und aktualisiert Abfrage-Statistiken.
#[tauri::command]
pub async fn db_optimize(app: AppHandle) -> AppResult<OptimizeResult> {
    blocking(move || {
        let db = app.state::<Database>();
        let paths = app.state::<AppPaths>();
        let before = db_size(&paths);
        db.with(|c| c.execute_batch("PRAGMA wal_checkpoint(TRUNCATE); VACUUM; PRAGMA optimize;"))?;
        Ok(OptimizeResult { before, after: db_size(&paths) })
    })
    .await
}

/// Prüft die Datenbank auf Beschädigungen. Gibt "ok" oder die gefundenen Probleme zurück.
#[tauri::command]
pub async fn db_integrity(app: AppHandle) -> AppResult<String> {
    blocking(move || {
        let lines: Vec<String> = app.state::<Database>().with(|c| {
            let mut stmt = c.prepare("PRAGMA integrity_check")?;
            let rows = stmt.query_map([], |r| r.get(0))?;
            rows.collect()
        })?;
        Ok(lines.join("\n"))
    })
    .await
}

#[tauri::command]
pub fn open_data_folder(paths: State<'_, AppPaths>) -> AppResult<()> {
    launcher::open_folder(&paths.data_dir)
}

// ── Autostart & Benachrichtigungen ───────────────────────────

#[tauri::command]
pub fn get_autostart(app: AppHandle) -> AppResult<bool> {
    app.autolaunch().is_enabled().map_err(|e| AppError::Internal(e.to_string()))
}

#[tauri::command]
pub fn set_autostart(app: AppHandle, enabled: bool) -> AppResult<bool> {
    let mgr = app.autolaunch();
    let result = if enabled { mgr.enable() } else { mgr.disable() };
    result.map_err(|e| AppError::Internal(trf!("Autostart konnte nicht geändert werden: {e}", "Autostart couldn't be changed: {e}")))?;
    mgr.is_enabled().map_err(|e| AppError::Internal(e.to_string()))
}

#[tauri::command]
pub fn test_notification(app: AppHandle) -> AppResult<()> {
    app.notification()
        .builder()
        .title("DARKCORE")
        .body(tr!("Benachrichtigungen funktionieren.", "Notifications are working."))
        .show()
        .map_err(|e| AppError::Internal(e.to_string()))?;
    crate::sound::play_configured(&app);
    Ok(())
}

/// Mitteilungston vorhören (Einstellungen). Unbekannte Namen spielen nichts.
#[tauri::command]
pub fn preview_sound(id: String, volume: u8) {
    crate::sound::play(&id, volume);
}
