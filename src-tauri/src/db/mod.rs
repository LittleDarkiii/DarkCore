//! Datenbank-Zugang. Nur das Backend öffnet die SQLite-Datei.

pub mod games;
pub mod layouts;
pub mod migrations;
pub mod music;
pub mod notes;
pub mod perf;
pub mod project_extras;
pub mod projects;
pub mod quiz;
pub mod sessions;
pub mod settings;
pub mod shortcuts;

use crate::error::{AppError, AppResult};
use rusqlite::Connection;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

pub struct Database {
    conn: Mutex<Connection>,
    path: PathBuf,
}

impl Database {
    /// Öffnet (oder erstellt) die Datenbankdatei und bringt das Schema auf den neuesten Stand.
    pub fn open(path: &Path) -> AppResult<Self> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let conn = Connection::open(path)?;
        // WAL = schnelleres, absturzsicheres Schreiben.
        conn.pragma_update_and_check(None, "journal_mode", "WAL", |r| r.get::<_, String>(0))?;
        Self::init(conn, path.to_path_buf())
    }

    /// Für Tests und das Prüffeld der Demo
    pub fn open_in_memory() -> AppResult<Self> {
        Self::init(Connection::open_in_memory()?, PathBuf::from(":memory:"))
    }

    fn init(mut conn: Connection, path: PathBuf) -> AppResult<Self> {
        conn.pragma_update(None, "foreign_keys", "ON")?;
        conn.pragma_update(None, "synchronous", "NORMAL")?;
        migrations::run(&mut conn)?;
        Ok(Self { conn: Mutex::new(conn), path })
    }

    /// Führt eine Funktion mit exklusivem Zugriff auf die Verbindung aus.
    pub fn with<T>(&self, f: impl FnOnce(&Connection) -> rusqlite::Result<T>) -> AppResult<T> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| AppError::Internal("Datenbank-Sperre beschädigt".into()))?;
        Ok(f(&conn)?)
    }

    pub fn path(&self) -> &Path {
        &self.path
    }

    pub fn schema_version(&self) -> AppResult<i64> {
        self.with(|c| c.pragma_query_value(None, "user_version", |r| r.get(0)))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migrations_reach_latest_version() {
        let db = Database::open_in_memory().unwrap();
        assert_eq!(db.schema_version().unwrap(), migrations::latest());
    }

    #[test]
    fn reopening_file_db_keeps_data_and_version() {
        let dir = std::env::temp_dir().join(format!("darkcore-test-{}", std::process::id()));
        let path = dir.join("test.db");
        let _ = std::fs::remove_dir_all(&dir);

        {
            let db = Database::open(&path).unwrap();
            settings::set(&db, "user.name", "Tester").unwrap();
        }
        let db = Database::open(&path).unwrap();
        assert_eq!(db.schema_version().unwrap(), migrations::latest());
        assert_eq!(settings::all(&db).unwrap().get("user.name").unwrap(), "Tester");

        drop(db);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
