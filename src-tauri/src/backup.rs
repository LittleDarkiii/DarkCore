//! Datensicherung und Wiederherstellung.
//!
//! Ein Backup ist eine ZIP-Datei mit:
//!   darkcore-backup.json  – Beschreibung (App, Version, Schema, Datum, Anzahl Spiele …)
//!   darkcore.db           – konsistente Kopie der Datenbank (SQLite „VACUUM INTO“)
//!   covers/…              – alle Spielcover
//!
//! Wiederherstellen läuft in zwei Schritten, damit nie eine geöffnete Datenbank überschrieben wird:
//!   1. `stage_restore`: Backup prüfen und in den Ordner „restore-pending“ entpacken.
//!   2. Neustart → `apply_pending` ersetzt die Daten, BEVOR die Datenbank geöffnet wird.

use crate::db::Database;
use crate::error::{AppError, AppResult};
use crate::paths::AppPaths;
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

const MANIFEST: &str = "darkcore-backup.json";
const DB_ENTRY: &str = "darkcore.db";
const READY_MARKER: &str = "READY";
/// So viele automatische Backups werden aufbewahrt.
pub const KEEP_AUTO: usize = 7;
pub const SETTING_AUTO: &str = "backup.auto";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Manifest {
    pub app: String,
    pub app_version: String,
    pub schema_version: i64,
    pub created_at: String,
    /// "manual" | "auto" | "safety" (vor einer Wiederherstellung)
    pub kind: String,
    pub games: i64,
    pub sessions: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupInfo {
    pub file_name: String,
    pub path: String,
    pub size: u64,
    #[serde(flatten)]
    pub manifest: Manifest,
}

fn now_iso() -> String {
    crate::db::sessions::iso(chrono::Utc::now())
}

/// Nur einfache Dateinamen im Backup-Ordner (Schutz vor „..\..\“-Pfaden).
fn safe_name(name: &str) -> AppResult<&str> {
    let ok = !name.is_empty()
        && name.to_ascii_lowercase().ends_with(".zip")
        && !name.contains(['/', '\\', ':'])
        && !name.starts_with('.');
    ok.then_some(name).ok_or_else(|| AppError::Invalid(tr!("Ungültiger Backup-Name", "Invalid backup name").into()))
}

fn count(db: &Database, table: &str) -> i64 {
    db.with(|c| c.query_row(&format!("SELECT COUNT(*) FROM {table}"), [], |r| r.get(0))).unwrap_or(0)
}

// ── Erstellen ────────────────────────────────────────────────

pub fn create(db: &Database, paths: &AppPaths, kind: &str, app_version: &str) -> AppResult<BackupInfo> {
    let prefix = match kind {
        "auto" => "Auto",
        "safety" => "Vor-Wiederherstellung",
        "update" => "Vor-Update",
        _ => "Backup",
    };
    let stamp = chrono::Local::now().format("%Y-%m-%d_%H-%M-%S");
    let file_name = format!("DARKCORE-{prefix}-{stamp}.zip");
    let target = paths.backups_dir.join(&file_name);
    let partial = paths.backups_dir.join(format!(".{file_name}.partial"));
    let snapshot = paths.backups_dir.join(format!(".snapshot-{}.db", uuid::Uuid::new_v4()));

    // 1. Konsistente Kopie der Datenbank
    let snap = snapshot.display().to_string();
    db.with(|c| c.execute("VACUUM INTO ?1", [snap.as_str()]))?;

    let manifest = Manifest {
        app: "DARKCORE".into(),
        app_version: app_version.into(),
        schema_version: db.schema_version()?,
        created_at: now_iso(),
        kind: kind.into(),
        games: count(db, "games"),
        sessions: count(db, "play_sessions"),
    };

    // 2. ZIP schreiben (erst als .partial, dann umbenennen → nie halbe Backups)
    let result = (|| -> AppResult<()> {
        let mut zip = ZipWriter::new(File::create(&partial)?);
        let opts = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
        zip.start_file(MANIFEST, opts).map_err(zip_err)?;
        zip.write_all(serde_json::to_string_pretty(&manifest).unwrap_or_default().as_bytes())?;
        zip.start_file(DB_ENTRY, opts).map_err(zip_err)?;
        std::io::copy(&mut File::open(&snapshot)?, &mut zip)?;
        // Bilder sind schon komprimiert → nur speichern
        let stored = SimpleFileOptions::default().compression_method(CompressionMethod::Stored);
        if let Ok(entries) = fs::read_dir(&paths.covers_dir) {
            for e in entries.flatten().filter(|e| e.path().is_file()) {
                zip.start_file(format!("covers/{}", e.file_name().to_string_lossy()), stored).map_err(zip_err)?;
                std::io::copy(&mut File::open(e.path())?, &mut zip)?;
            }
        }
        zip.finish().map_err(zip_err)?;
        fs::rename(&partial, &target)?;
        Ok(())
    })();
    let _ = fs::remove_file(&snapshot);
    if let Err(e) = result {
        let _ = fs::remove_file(&partial);
        return Err(e);
    }
    info(&target)
}

fn zip_err(e: zip::result::ZipError) -> AppError {
    AppError::Internal(format!("ZIP: {e}"))
}

// ── Lesen ────────────────────────────────────────────────────

pub fn read_manifest(path: &Path) -> AppResult<Manifest> {
    let mut archive = ZipArchive::new(File::open(path)?).map_err(|_| AppError::Invalid(tr!("Keine gültige ZIP-Datei", "Not a valid ZIP file").into()))?;
    let mut text = String::new();
    archive
        .by_name(MANIFEST)
        .map_err(|_| AppError::Invalid(tr!("Das ist kein DARKCORE-Backup", "This is not a DARKCORE backup").into()))?
        .read_to_string(&mut text)?;
    let m: Manifest = serde_json::from_str(&text).map_err(|_| AppError::Invalid(tr!("Backup-Beschreibung ist beschädigt", "Backup description is damaged").into()))?;
    if m.app != "DARKCORE" {
        return Err(AppError::Invalid(tr!("Das ist kein DARKCORE-Backup", "This is not a DARKCORE backup").into()));
    }
    Ok(m)
}

fn info(path: &Path) -> AppResult<BackupInfo> {
    Ok(BackupInfo {
        file_name: path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default(),
        path: path.display().to_string(),
        size: fs::metadata(path)?.len(),
        manifest: read_manifest(path)?,
    })
}

/// Alle Backups im Backup-Ordner, neueste zuerst.
pub fn list(paths: &AppPaths) -> Vec<BackupInfo> {
    let mut all: Vec<BackupInfo> = fs::read_dir(&paths.backups_dir)
        .map(|it| {
            it.flatten()
                .map(|e| e.path())
                .filter(|p| p.extension().is_some_and(|x| x.eq_ignore_ascii_case("zip")))
                .filter_map(|p| info(&p).ok())
                .collect()
        })
        .unwrap_or_default();
    all.sort_by(|a, b| b.manifest.created_at.cmp(&a.manifest.created_at));
    all
}

pub fn path_of(paths: &AppPaths, file_name: &str) -> AppResult<PathBuf> {
    let p = paths.backups_dir.join(safe_name(file_name)?);
    p.is_file().then_some(p).ok_or_else(|| AppError::NotFound(trf!("Backup {file_name}", "Backup {file_name}")))
}

pub fn delete(paths: &AppPaths, file_name: &str) -> AppResult<()> {
    fs::remove_file(path_of(paths, file_name)?)?;
    Ok(())
}

/// Entfernt alte automatische Backups (behält die neuesten `KEEP_AUTO`).
pub fn prune_auto(paths: &AppPaths) {
    for old in list(paths).into_iter().filter(|b| b.manifest.kind == "auto").skip(KEEP_AUTO) {
        let _ = fs::remove_file(&old.path);
    }
}

/// Erstellt einmal pro Tag ein automatisches Backup (wenn eingeschaltet).
pub fn auto_backup_if_due(db: &Database, paths: &AppPaths, app_version: &str) -> AppResult<Option<BackupInfo>> {
    if crate::db::settings::get(db, SETTING_AUTO)?.as_deref() == Some("0") {
        return Ok(None);
    }
    let newest_auto = list(paths).into_iter().find(|b| b.manifest.kind == "auto");
    let due = newest_auto
        .and_then(|b| crate::db::sessions::parse_iso(&b.manifest.created_at))
        .is_none_or(|t| chrono::Utc::now() - t > chrono::Duration::hours(24));
    if !due || crate::db::games::list(db)?.is_empty() {
        return Ok(None);
    }
    let created = create(db, paths, "auto", app_version)?;
    prune_auto(paths);
    Ok(Some(created))
}

// ── Wiederherstellen ─────────────────────────────────────────

/// Prüft ein Backup und legt es für den nächsten Start bereit.
pub fn stage_restore(zip_path: &Path, paths: &AppPaths, latest_schema: i64) -> AppResult<Manifest> {
    let manifest = read_manifest(zip_path)?;
    if manifest.schema_version > latest_schema {
        return Err(AppError::Invalid(
            tr!("Dieses Backup stammt aus einer neueren DARKCORE-Version. Bitte zuerst DARKCORE aktualisieren.", "This backup comes from a newer DARKCORE version. Please update DARKCORE first.").into(),
        ));
    }

    let _ = fs::remove_dir_all(&paths.restore_dir);
    fs::create_dir_all(paths.restore_dir.join("covers"))?;

    let result = (|| -> AppResult<()> {
        let mut archive = ZipArchive::new(File::open(zip_path)?).map_err(zip_err)?;
        let mut has_db = false;
        for i in 0..archive.len() {
            let mut entry = archive.by_index(i).map_err(zip_err)?;
            // Nur bekannte Einträge, nur sichere Pfade (kein „..\“)
            let Some(name) = entry.enclosed_name() else { continue };
            let name = name.to_string_lossy().replace('\\', "/");
            let target = if name == DB_ENTRY {
                has_db = true;
                paths.restore_dir.join(DB_ENTRY)
            } else if let Some(file) = name.strip_prefix("covers/").filter(|f| !f.is_empty() && !f.contains('/')) {
                paths.restore_dir.join("covers").join(file)
            } else {
                continue;
            };
            std::io::copy(&mut entry, &mut File::create(target)?)?;
        }
        if !has_db {
            return Err(AppError::Invalid(tr!("Das Backup enthält keine Datenbank", "The backup contains no database").into()));
        }
        // Datenbank im Backup prüfen
        let conn = rusqlite::Connection::open_with_flags(
            paths.restore_dir.join(DB_ENTRY),
            rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
        )?;
        let check: String = conn.query_row("PRAGMA integrity_check", [], |r| r.get(0))?;
        if check != "ok" {
            return Err(AppError::Invalid(tr!("Die Datenbank im Backup ist beschädigt", "The database in the backup is damaged").into()));
        }
        drop(conn);
        File::create(paths.restore_dir.join(READY_MARKER))?;
        Ok(())
    })();

    if let Err(e) = result {
        let _ = fs::remove_dir_all(&paths.restore_dir);
        return Err(e);
    }
    Ok(manifest)
}

pub fn cancel_pending(paths: &AppPaths) {
    let _ = fs::remove_dir_all(&paths.restore_dir);
}

pub fn has_pending(paths: &AppPaths) -> bool {
    paths.restore_dir.join(READY_MARKER).is_file()
}

/// Beim Start aufrufen, BEVOR die Datenbank geöffnet wird. Gibt true zurück, wenn wiederhergestellt wurde.
pub fn apply_pending(paths: &AppPaths) -> AppResult<bool> {
    if !paths.restore_dir.exists() {
        return Ok(false);
    }
    if !has_pending(paths) {
        // Unvollständig vorbereitet (z. B. Absturz beim Entpacken) → verwerfen
        let _ = fs::remove_dir_all(&paths.restore_dir);
        return Ok(false);
    }
    let db = paths.db_file();
    for suffix in ["", "-wal", "-shm"] {
        let p = PathBuf::from(format!("{}{suffix}", db.display()));
        if p.exists() {
            fs::remove_file(p)?;
        }
    }
    fs::copy(paths.restore_dir.join(DB_ENTRY), &db)?;

    // Cover komplett ersetzen
    if let Ok(entries) = fs::read_dir(&paths.covers_dir) {
        for e in entries.flatten().filter(|e| e.path().is_file()) {
            let _ = fs::remove_file(e.path());
        }
    }
    if let Ok(entries) = fs::read_dir(paths.restore_dir.join("covers")) {
        for e in entries.flatten() {
            fs::copy(e.path(), paths.covers_dir.join(e.file_name()))?;
        }
    }
    fs::remove_dir_all(&paths.restore_dir)?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::games::{self, GameInput};

    fn temp_paths(tag: &str) -> AppPaths {
        let dir = std::env::temp_dir().join(format!("darkcore-backup-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        AppPaths::new(dir).unwrap()
    }

    #[test]
    fn backup_and_restore_round_trip() {
        let src = temp_paths("src");
        let db = Database::open(&src.db_file()).unwrap();
        games::create(&db, GameInput { name: "VALORANT".into(), cover_file: Some("a.png".into()), ..Default::default() }).unwrap();
        fs::write(src.covers_dir.join("a.png"), b"bild").unwrap();

        let backup = create(&db, &src, "manual", "0.1.0").unwrap();
        assert_eq!(backup.manifest.games, 1);
        assert_eq!(list(&src).len(), 1);
        drop(db);

        // In einer „anderen Installation“ wiederherstellen, die schon andere Daten hat
        let dst = temp_paths("dst");
        {
            let other = Database::open(&dst.db_file()).unwrap();
            games::create(&other, GameInput { name: "Anderes Spiel".into(), ..Default::default() }).unwrap();
        }
        fs::write(dst.covers_dir.join("alt.png"), b"alt").unwrap();
        stage_restore(Path::new(&backup.path), &dst, crate::db::migrations::latest()).unwrap();
        assert!(has_pending(&dst));
        assert!(apply_pending(&dst).unwrap());

        let restored = Database::open(&dst.db_file()).unwrap();
        let names: Vec<_> = games::list(&restored).unwrap().into_iter().map(|g| g.name).collect();
        assert_eq!(names, vec!["VALORANT"]);
        assert!(dst.covers_dir.join("a.png").is_file());
        assert!(!dst.covers_dir.join("alt.png").exists());
        assert!(!dst.restore_dir.exists());

        drop(restored);
        let _ = fs::remove_dir_all(&src.data_dir);
        let _ = fs::remove_dir_all(&dst.data_dir);
    }

    #[test]
    fn rejects_foreign_or_newer_backups() {
        let p = temp_paths("bad");
        let foreign = p.backups_dir.join("fremd.zip");
        let mut zip = ZipWriter::new(File::create(&foreign).unwrap());
        zip.start_file("hallo.txt", SimpleFileOptions::default()).unwrap();
        zip.write_all(b"x").unwrap();
        zip.finish().unwrap();
        assert!(matches!(stage_restore(&foreign, &p, 6), Err(AppError::Invalid(_))));

        let db = Database::open(&p.db_file()).unwrap();
        let b = create(&db, &p, "manual", "0.1.0").unwrap();
        // App kennt nur Schema 1 → Backup ist „zu neu“
        assert!(matches!(stage_restore(Path::new(&b.path), &p, 1), Err(AppError::Invalid(_))));
        assert!(!has_pending(&p));
        drop(db);
        let _ = fs::remove_dir_all(&p.data_dir);
    }

    /// Echter Test mit einer KOPIE deiner Datenbank (das Original wird nicht verändert):
    /// `cargo test live_backup_of_real_data -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn live_backup_of_real_data() {
        let real = PathBuf::from(std::env::var("APPDATA").unwrap()).join("com.darkcore.app");
        let src = temp_paths("live-src");
        // Konsistente Kopie der echten Datenbank + Cover in einen Testordner
        let conn = rusqlite::Connection::open_with_flags(real.join("darkcore.db"), rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY).unwrap();
        conn.execute("VACUUM INTO ?1", [src.db_file().display().to_string()]).unwrap();
        drop(conn);
        for e in fs::read_dir(real.join("covers")).unwrap().flatten() {
            fs::copy(e.path(), src.covers_dir.join(e.file_name())).unwrap();
        }

        let db = Database::open(&src.db_file()).unwrap();
        let games_before = games::list(&db).unwrap().len();
        let started = std::time::Instant::now();
        let b = create(&db, &src, "manual", "test").unwrap();
        println!(
            "Backup: {} Spiele, {} Sitzungen, {} KB, {} ms",
            b.manifest.games,
            b.manifest.sessions,
            b.size / 1024,
            started.elapsed().as_millis()
        );
        drop(db);

        let dst = temp_paths("live-dst");
        stage_restore(Path::new(&b.path), &dst, crate::db::migrations::latest()).unwrap();
        apply_pending(&dst).unwrap();
        let restored = Database::open(&dst.db_file()).unwrap();
        assert_eq!(games::list(&restored).unwrap().len(), games_before);
        println!("Wiederhergestellt: {} Spiele, {} Cover", games_before, fs::read_dir(&dst.covers_dir).unwrap().count());
        drop(restored);
        let _ = fs::remove_dir_all(&src.data_dir);
        let _ = fs::remove_dir_all(&dst.data_dir);
    }

    #[test]
    fn only_simple_backup_names_are_accepted() {
        assert!(safe_name("DARKCORE-Backup.zip").is_ok());
        assert!(safe_name("..\\..\\Windows\\x.zip").is_err());
        assert!(safe_name("C:x.zip").is_err());
        assert!(safe_name("backup.exe").is_err());
    }
}
