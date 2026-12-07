//! Einstellungen lesen und schreiben.

use super::Database;
use crate::error::{AppError, AppResult};
use rusqlite::params;
use std::collections::HashMap;

pub fn all(db: &Database) -> AppResult<HashMap<String, String>> {
    db.with(|c| {
        let mut stmt = c.prepare("SELECT key, value FROM settings")?;
        let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
        rows.collect()
    })
}

pub fn get(db: &Database, key: &str) -> AppResult<Option<String>> {
    use rusqlite::OptionalExtension;
    db.with(|c| {
        c.query_row("SELECT value FROM settings WHERE key = ?1", [key], |r| r.get(0))
            .optional()
    })
}

pub fn set(db: &Database, key: &str, value: &str) -> AppResult<()> {
    let key = key.trim();
    if key.is_empty() || key.len() > 64 {
        return Err(AppError::Invalid(tr!("Einstellungs-Schlüssel muss 1–64 Zeichen lang sein", "Setting key must be 1–64 characters long").into()));
    }
    db.with(|c| {
        c.execute(
            "INSERT INTO settings (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value,
               updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')",
            params![key, value],
        )
    })?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn defaults_exist() {
        let db = Database::open_in_memory().unwrap();
        let s = all(&db).unwrap();
        assert_eq!(s.get("ui.language").map(String::as_str), Some("de"));
        assert_eq!(s.get("ui.accent").map(String::as_str), Some("#E04444"));
    }

    #[test]
    fn set_inserts_and_updates() {
        let db = Database::open_in_memory().unwrap();
        set(&db, "user.name", "Yanni").unwrap();
        set(&db, "custom.flag", "1").unwrap();
        set(&db, "custom.flag", "2").unwrap();
        let s = all(&db).unwrap();
        assert_eq!(s["user.name"], "Yanni");
        assert_eq!(s["custom.flag"], "2");
    }

    #[test]
    fn rejects_empty_key() {
        let db = Database::open_in_memory().unwrap();
        assert!(set(&db, "  ", "x").is_err());
    }
}
