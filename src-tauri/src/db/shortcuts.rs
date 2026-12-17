//! Eigene Schnellzugriffe: Ordner, Programme und Links.

use super::Database;
use crate::error::{AppError, AppResult};
use rusqlite::{params, Row};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Shortcut {
    pub id: i64,
    pub name: String,
    /// "folder" | "program" | "url"
    pub kind: String,
    pub target: String,
    pub args: String,
    pub position: i64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShortcutInput {
    pub name: String,
    pub kind: String,
    pub target: String,
    #[serde(default)]
    pub args: String,
}

/// Erlaubte Link-Arten. Andere (z. B. file:, javascript:) werden abgelehnt.
pub const ALLOWED_SCHEMES: [&str; 10] = [
    "https://",
    "http://",
    "discord://",
    "steam://",
    "com.epicgames.launcher://",
    "uplay://",
    "origin2://",
    "battlenet://",
    "ms-settings:",
    // Apps aus dem Microsoft Store (z. B. Minecraft Launcher) – Windows startet sie über den Explorer
    "shell:appsfolder\\",
];

pub fn is_allowed_url(url: &str) -> bool {
    let lower = url.trim().to_ascii_lowercase();
    ALLOWED_SCHEMES.iter().any(|s| lower.starts_with(s)) && !lower.contains(['"', '\n', '\r'])
}

fn validate(input: ShortcutInput) -> AppResult<ShortcutInput> {
    let name = input.name.trim().to_string();
    let target = input.target.trim().trim_matches('"').to_string();
    if name.is_empty() || name.chars().count() > 60 {
        return Err(AppError::Invalid(tr!("Der Name muss 1–60 Zeichen lang sein", "The name must be 1–60 characters long").into()));
    }
    if target.is_empty() || target.len() > 1000 {
        return Err(AppError::Invalid(tr!("Bitte ein Ziel angeben", "Please enter a target").into()));
    }
    match input.kind.as_str() {
        "folder" | "program" => {}
        "url" if is_allowed_url(&target) => {}
        "url" => {
            return Err(AppError::Invalid(
                tr!("Erlaubt sind Web-Links (https://) und App-Links wie discord:// oder steam://", "Allowed are web links (https://) and app links like discord:// or steam://").into(),
            ))
        }
        _ => return Err(AppError::Invalid(tr!("Unbekannte Art von Schnellzugriff", "Unknown shortcut type").into())),
    }
    if input.args.len() > 500 {
        return Err(AppError::Invalid(tr!("Die Startparameter sind zu lang", "The launch options are too long").into()));
    }
    Ok(ShortcutInput { name, target, args: input.args.trim().to_string(), kind: input.kind })
}

fn row(r: &Row) -> rusqlite::Result<Shortcut> {
    Ok(Shortcut {
        id: r.get(0)?,
        name: r.get(1)?,
        kind: r.get(2)?,
        target: r.get(3)?,
        args: r.get(4)?,
        position: r.get(5)?,
    })
}

pub fn list(db: &Database) -> AppResult<Vec<Shortcut>> {
    db.with(|c| {
        let mut stmt =
            c.prepare("SELECT id, name, kind, target, args, position FROM shortcuts ORDER BY position, id")?;
        let rows = stmt.query_map([], row)?;
        rows.collect()
    })
}

pub fn get(db: &Database, id: i64) -> AppResult<Shortcut> {
    list(db)?
        .into_iter()
        .find(|s| s.id == id)
        .ok_or_else(|| AppError::NotFound(trf!("Schnellzugriff #{id}", "Shortcut #{id}")))
}

pub fn create(db: &Database, input: ShortcutInput) -> AppResult<Shortcut> {
    let i = validate(input)?;
    let id = db.with(|c| {
        c.execute(
            "INSERT INTO shortcuts (name, kind, target, args, position)
             VALUES (?1, ?2, ?3, ?4, (SELECT COALESCE(MAX(position), 0) + 1 FROM shortcuts))",
            params![i.name, i.kind, i.target, i.args],
        )?;
        Ok(c.last_insert_rowid())
    })?;
    get(db, id)
}

pub fn update(db: &Database, id: i64, input: ShortcutInput) -> AppResult<Shortcut> {
    let i = validate(input)?;
    let n = db.with(|c| {
        c.execute(
            "UPDATE shortcuts SET name = ?1, kind = ?2, target = ?3, args = ?4 WHERE id = ?5",
            params![i.name, i.kind, i.target, i.args, id],
        )
    })?;
    if n == 0 {
        return Err(AppError::NotFound(trf!("Schnellzugriff #{id}", "Shortcut #{id}")));
    }
    get(db, id)
}

pub fn delete(db: &Database, id: i64) -> AppResult<()> {
    let n = db.with(|c| c.execute("DELETE FROM shortcuts WHERE id = ?1", [id]))?;
    if n == 0 {
        return Err(AppError::NotFound(trf!("Schnellzugriff #{id}", "Shortcut #{id}")));
    }
    Ok(())
}

/// Neue Reihenfolge (Liste der IDs von oben nach unten).
pub fn reorder(db: &Database, ids: &[i64]) -> AppResult<()> {
    db.with(|c| {
        let tx = c.unchecked_transaction()?;
        for (pos, id) in ids.iter().enumerate() {
            tx.execute("UPDATE shortcuts SET position = ?1 WHERE id = ?2", params![pos as i64, id])?;
        }
        tx.commit()
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn input(name: &str, kind: &str, target: &str) -> ShortcutInput {
        ShortcutInput { name: name.into(), kind: kind.into(), target: target.into(), args: String::new() }
    }

    #[test]
    fn validates_urls_and_kinds() {
        assert!(is_allowed_url("discord://"));
        assert!(is_allowed_url("https://example.com"));
        assert!(!is_allowed_url("file:///C:/Windows/System32/cmd.exe"));
        assert!(!is_allowed_url("javascript:alert(1)"));
        let db = Database::open_in_memory().unwrap();
        assert!(create(&db, input("X", "url", "file:///C:/x")).is_err());
        assert!(create(&db, input("X", "script", "C:\\x")).is_err());
        assert!(create(&db, input("", "folder", "C:\\x")).is_err());
    }

    #[test]
    fn crud_and_reorder() {
        let db = Database::open_in_memory().unwrap();
        let a = create(&db, input("Discord", "url", "discord://")).unwrap();
        let b = create(&db, input("Clips", "folder", "C:\\Clips")).unwrap();
        assert_eq!(list(&db).unwrap().iter().map(|s| s.id).collect::<Vec<_>>(), vec![a.id, b.id]);
        reorder(&db, &[b.id, a.id]).unwrap();
        assert_eq!(list(&db).unwrap()[0].id, b.id);
        let b2 = update(&db, b.id, input("Aufnahmen", "folder", "D:\\Clips")).unwrap();
        assert_eq!(b2.name, "Aufnahmen");
        delete(&db, a.id).unwrap();
        assert_eq!(list(&db).unwrap().len(), 1);
    }
}
