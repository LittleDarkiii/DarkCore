//! Notizblock (Quick Tools).

use super::Database;
use crate::error::{AppError, AppResult};
use rusqlite::{params, OptionalExtension, Row};
use serde::Serialize;

const NOW: &str = "strftime('%Y-%m-%dT%H:%M:%SZ', 'now')";
const MAX_TITLE: usize = 120;
const MAX_CONTENT: usize = 50_000;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Note {
    pub id: i64,
    pub title: String,
    pub content: String,
    pub pinned: bool,
    pub created_at: String,
    pub updated_at: String,
}

fn row(r: &Row) -> rusqlite::Result<Note> {
    Ok(Note {
        id: r.get(0)?,
        title: r.get(1)?,
        content: r.get(2)?,
        pinned: r.get(3)?,
        created_at: r.get(4)?,
        updated_at: r.get(5)?,
    })
}

const SELECT: &str = "SELECT id, title, content, pinned, created_at, updated_at FROM notes";

/// Angeheftete zuerst, dann zuletzt bearbeitete.
pub fn list(db: &Database) -> AppResult<Vec<Note>> {
    db.with(|c| {
        let mut stmt = c.prepare(&format!("{SELECT} ORDER BY pinned DESC, updated_at DESC, id DESC"))?;
        let rows = stmt.query_map([], row)?;
        rows.collect()
    })
}

fn get(db: &Database, id: i64) -> AppResult<Note> {
    db.with(|c| c.query_row(&format!("{SELECT} WHERE id = ?1"), [id], row).optional())?
        .ok_or_else(|| AppError::NotFound(trf!("Notiz #{id}", "Note #{id}")))
}

pub fn create(db: &Database) -> AppResult<Note> {
    let id = db.with(|c| {
        c.execute("INSERT INTO notes (title, content) VALUES ('', '')", [])?;
        Ok(c.last_insert_rowid())
    })?;
    get(db, id)
}

pub fn update(db: &Database, id: i64, title: &str, content: &str) -> AppResult<Note> {
    if title.chars().count() > MAX_TITLE {
        return Err(AppError::Invalid(trf!("Der Titel darf höchstens {MAX_TITLE} Zeichen lang sein", "The title may be at most {MAX_TITLE} characters long")));
    }
    if content.chars().count() > MAX_CONTENT {
        return Err(AppError::Invalid(tr!("Die Notiz ist zu lang", "The note is too long").into()));
    }
    let n = db.with(|c| {
        c.execute(
            &format!("UPDATE notes SET title = ?1, content = ?2, updated_at = {NOW} WHERE id = ?3"),
            params![title.trim(), content, id],
        )
    })?;
    if n == 0 {
        return Err(AppError::NotFound(trf!("Notiz #{id}", "Note #{id}")));
    }
    get(db, id)
}

pub fn set_pinned(db: &Database, id: i64, pinned: bool) -> AppResult<Note> {
    let n = db.with(|c| c.execute("UPDATE notes SET pinned = ?1 WHERE id = ?2", params![pinned, id]))?;
    if n == 0 {
        return Err(AppError::NotFound(trf!("Notiz #{id}", "Note #{id}")));
    }
    get(db, id)
}

pub fn delete(db: &Database, id: i64) -> AppResult<()> {
    let n = db.with(|c| c.execute("DELETE FROM notes WHERE id = ?1", [id]))?;
    if n == 0 {
        return Err(AppError::NotFound(trf!("Notiz #{id}", "Note #{id}")));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn notes_crud_and_ordering() {
        let db = Database::open_in_memory().unwrap();
        let a = create(&db).unwrap();
        let b = create(&db).unwrap();
        update(&db, a.id, "  Einkauf ", "Maus, Headset").unwrap();
        set_pinned(&db, b.id, true).unwrap();
        let all = list(&db).unwrap();
        assert_eq!(all[0].id, b.id); // angeheftet zuerst
        assert_eq!(all[1].title, "Einkauf");
        assert!(update(&db, a.id, &"x".repeat(200), "").is_err());
        delete(&db, a.id).unwrap();
        assert!(matches!(delete(&db, a.id), Err(AppError::NotFound(_))));
        assert_eq!(list(&db).unwrap().len(), 1);
    }
}
