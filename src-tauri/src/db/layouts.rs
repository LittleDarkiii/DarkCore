//! Gespeicherte Dashboard-Layouts (Customization Studio).

use super::Database;
use crate::error::{AppError, AppResult};
use rusqlite::params;
use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedLayout {
    pub id: i64,
    pub name: String,
    /// JSON des Layouts (wie in der Einstellung `dashboard.layout`)
    pub layout: String,
    pub created_at: String,
}

pub fn list(db: &Database) -> AppResult<Vec<SavedLayout>> {
    db.with(|c| {
        let mut stmt = c.prepare("SELECT id, name, layout, created_at FROM dashboard_layouts ORDER BY name COLLATE NOCASE")?;
        let rows = stmt.query_map([], |r| {
            Ok(SavedLayout { id: r.get(0)?, name: r.get(1)?, layout: r.get(2)?, created_at: r.get(3)? })
        })?;
        rows.collect()
    })
}

/// Speichert ein Layout unter einem Namen (gleicher Name = überschreiben).
pub fn save(db: &Database, name: &str, layout: &str) -> AppResult<()> {
    let name = name.trim();
    if name.is_empty() || name.chars().count() > 40 {
        return Err(AppError::Invalid(tr!("Der Name muss 1–40 Zeichen lang sein", "The name must be 1–40 characters long").into()));
    }
    if layout.len() > 20_000 || serde_json::from_str::<serde_json::Value>(layout).is_err() {
        return Err(AppError::Invalid(tr!("Ungültiges Layout", "Invalid layout").into()));
    }
    db.with(|c| {
        c.execute(
            "INSERT INTO dashboard_layouts (name, layout) VALUES (?1, ?2)
             ON CONFLICT(name) DO UPDATE SET layout = excluded.layout",
            params![name, layout],
        )
    })?;
    Ok(())
}

pub fn delete(db: &Database, id: i64) -> AppResult<()> {
    let n = db.with(|c| c.execute("DELETE FROM dashboard_layouts WHERE id = ?1", [id]))?;
    if n == 0 {
        return Err(AppError::NotFound(trf!("Layout #{id}", "Layout #{id}")));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn save_overwrites_by_name_and_validates() {
        let db = Database::open_in_memory().unwrap();
        save(&db, "Gaming", r#"{"version":1,"widgets":[]}"#).unwrap();
        save(&db, "gaming", r#"{"version":1,"widgets":[{"id":"system"}]}"#).unwrap();
        let all = list(&db).unwrap();
        assert_eq!(all.len(), 1);
        assert!(all[0].layout.contains("system"));
        assert!(save(&db, "X", "kein json").is_err());
        assert!(save(&db, " ", "{}").is_err());
        delete(&db, all[0].id).unwrap();
        assert!(list(&db).unwrap().is_empty());
    }
}
