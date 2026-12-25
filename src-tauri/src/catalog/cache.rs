//! Zwischenspeicher für Shop-Antworten. Ohne Internet liefert er auch Älteres, sonst wird sparsam nachgeladen.

use crate::db::Database;
use crate::error::{AppError, AppResult};
use rusqlite::{params, OptionalExtension};
use serde::{de::DeserializeOwned, Serialize};

pub const HOUR: i64 = 3600;
pub const DAY: i64 = 24 * HOUR;
const KEEP: i64 = 45 * DAY;

pub fn now() -> i64 {
    chrono::Utc::now().timestamp()
}

/// (Wert, geladen am)
pub fn get<T: DeserializeOwned>(db: &Database, key: &str) -> Option<(T, i64)> {
    let row: Option<(String, i64)> = db
        .with(|c| c.query_row("SELECT body, fetched_at FROM web_cache WHERE key = ?1", [key], |r| Ok((r.get(0)?, r.get(1)?))).optional())
        .ok()
        .flatten();
    let (body, at) = row?;
    Some((serde_json::from_str(&body).ok()?, at))
}

pub fn put<T: Serialize>(db: &Database, key: &str, value: &T) -> AppResult<()> {
    let body = serde_json::to_string(value).map_err(|e| AppError::Internal(e.to_string()))?;
    db.with(|c| {
        c.execute("INSERT OR REPLACE INTO web_cache (key, body, fetched_at) VALUES (?1, ?2, ?3)", params![key, body, now()])?;
        c.execute("DELETE FROM web_cache WHERE fetched_at < ?1", [now() - KEEP])
    })?;
    Ok(())
}

/// Frisch genug → Zwischenspeicher. Sonst laden; klappt das nicht, lieber Älteres als nichts.
/// Die Datenbank ist während der Abfrage frei. Rückgabe: (Wert, geladen am)
pub fn fetch<T: Serialize + DeserializeOwned>(db: &Database, key: &str, max_age: i64, load: impl FnOnce() -> AppResult<T>) -> AppResult<(T, i64)> {
    let old = get::<T>(db, key);
    if let Some((value, at)) = old {
        if (0..max_age).contains(&(now() - at)) {
            return Ok((value, at));
        }
        return Ok(match load() {
            Ok(fresh) => {
                put(db, key, &fresh)?;
                (fresh, now())
            }
            Err(_) => (value, at),
        });
    }
    let fresh = load()?;
    put(db, key, &fresh)?;
    Ok((fresh, now()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn uses_the_cache_and_survives_being_offline() {
        let db = Database::open_in_memory().unwrap();
        assert!(fetch::<i32>(&db, "k", HOUR, || Err(AppError::Network("aus".into()))).is_err());
        assert_eq!(fetch(&db, "k", HOUR, || Ok(1)).unwrap().0, 1);
        assert_eq!(fetch(&db, "k", HOUR, || Ok(2)).unwrap().0, 1, "noch frisch");
        db.with(|c| c.execute("UPDATE web_cache SET fetched_at = fetched_at - 7200", [])).unwrap();
        let (v, at) = fetch::<i32>(&db, "k", HOUR, || Err(AppError::Network("aus".into()))).unwrap();
        assert_eq!(v, 1);
        assert!(now() - at >= 7200, "das Alter bleibt sichtbar");
        assert_eq!(fetch(&db, "k", HOUR, || Ok(3)).unwrap().0, 3);
    }
}
