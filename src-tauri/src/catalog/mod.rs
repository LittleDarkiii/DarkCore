//! Gemeinsame Spiele-Datenbank: jedes Spiel genau einmal (`catalog_games`), egal ob installiert, gekauft
//! oder nur auf der Wunschliste. Die Bibliothek (`games`) enthält weiter nur eigene Spiele und verweist hierher.
//! So sehen Spielzeit, Statistik und Erfolge nie Spiele, die der Nutzer gar nicht hat.
//!
//! Abgleich gegen Doppelte: zuerst über die Shop-ID, dann über den vereinfachten Namen (deutsch und englisch).

pub mod art;
pub mod cache;
pub mod enrich;
pub mod recommend;
pub mod steam;
pub mod stores;

use crate::covers::normalize_name;
use crate::db::Database;
use crate::error::{AppError, AppResult};
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use std::collections::HashMap;
use steam::StoreGame;

pub const STEAM: &str = "steam";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Wish {
    pub added_at: String,
    /// 1 = hoch, 2 = mittel, 3 = niedrig
    pub priority: i64,
    pub note: String,
}

/// Ein Spiel der gemeinsamen Datenbank mit allem, was DARKCORE darüber weiß.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub id: i64,
    pub name: String,
    pub store: Option<StoreGame>,
    /// Shop → ID („steam“ → „730“)
    pub store_ids: HashMap<String, String>,
    /// Einträge in der Bibliothek (mehrere = mehrere Installationen)
    pub game_ids: Vec<i64>,
    /// Gekauft: in der Bibliothek oder vom Nutzer so markiert
    pub owned: bool,
    pub installed: bool,
    pub favorite: bool,
    pub rating: Option<i64>,
    pub hidden: bool,
    pub wish: Option<Wish>,
    pub playtime_secs: i64,
    pub last_played_at: Option<String>,
}

// ── Lesen ────────────────────────────────────────────────────

pub fn list(db: &Database) -> AppResult<Vec<Entry>> {
    db.with(|c| {
        let mut stmt = c.prepare(
            "SELECT id, name, data, owned, rating, hidden, wish_at, wish_priority, wish_note
             FROM catalog_games ORDER BY name COLLATE NOCASE",
        )?;
        let mut out = stmt
            .query_map([], |r| {
                let data: Option<String> = r.get(2)?;
                let wish_at: Option<String> = r.get(6)?;
                let (priority, note) = (r.get(7)?, r.get(8)?);
                Ok(Entry {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    store: data.and_then(|d| serde_json::from_str(&d).ok()),
                    store_ids: HashMap::new(),
                    game_ids: Vec::new(),
                    owned: r.get(3)?,
                    installed: false,
                    favorite: false,
                    rating: r.get(4)?,
                    hidden: r.get(5)?,
                    wish: wish_at.map(|added_at| Wish { added_at, priority, note }),
                    playtime_secs: 0,
                    last_played_at: None,
                })
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        let index: HashMap<i64, usize> = out.iter().enumerate().map(|(i, e)| (e.id, i)).collect();

        let mut stmt = c.prepare("SELECT catalog_id, store, external_id FROM catalog_store_ids")?;
        for row in stmt.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get(1)?, r.get(2)?)))? {
            let (id, store, ext) = row?;
            if let Some(&i) = index.get(&id) {
                out[i].store_ids.insert(store, ext);
            }
        }
        // Varianten (z. B. Minecraft-Modpacks) zählen beim übergeordneten Spiel
        let mut stmt = c.prepare(
            "SELECT p.catalog_id, g.id, g.parent_id IS NULL, g.favorite, COALESCE(g.installed, 1), g.last_played_at,
                    (SELECT COALESCE(SUM(duration_secs), 0) FROM play_sessions s WHERE s.game_id = g.id)
             FROM games g JOIN games p ON p.id = COALESCE(g.parent_id, g.id)
             WHERE p.catalog_id IS NOT NULL ORDER BY g.id",
        )?;
        type Row = (i64, i64, bool, bool, bool, Option<String>, i64);
        let rows = stmt.query_map([], |r| -> rusqlite::Result<Row> {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?))
        })?;
        for row in rows {
            let (cat, game, main, favorite, installed, last, secs) = row?;
            let Some(&i) = index.get(&cat) else { continue };
            let e = &mut out[i];
            if main {
                e.game_ids.push(game);
            }
            e.owned = true;
            e.installed |= installed;
            e.favorite |= favorite;
            e.playtime_secs += secs;
            e.last_played_at = e.last_played_at.take().max(last);
        }
        Ok(out)
    })
}

#[cfg(test)]
fn get(db: &Database, id: i64) -> AppResult<Entry> {
    list(db)?.into_iter().find(|e| e.id == id).ok_or_else(|| AppError::NotFound(trf!("Spiel #{id}", "Game #{id}")))
}

pub fn find_store(db: &Database, store: &str, external_id: &str) -> AppResult<Option<i64>> {
    db.with(|c| find_store_c(c, store, external_id))
}

fn find_store_c(c: &Connection, store: &str, external_id: &str) -> rusqlite::Result<Option<i64>> {
    c.query_row(
        "SELECT catalog_id FROM catalog_store_ids WHERE store = ?1 AND external_id = ?2",
        params![store, external_id],
        |r| r.get(0),
    )
    .optional()
}

/// Gleicher Name (deutsch oder englisch)? Ein Spiel mit einer anderen ID im selben Shop ist ein anderes Spiel.
fn find_name_c(c: &Connection, names: &[&str], store: &str) -> rusqlite::Result<Option<i64>> {
    for name in names.iter().filter(|n| !n.is_empty()) {
        let hit = c
            .query_row(
                "SELECT id FROM catalog_games g WHERE (norm = ?1 OR norm_alt = ?1)
                 AND NOT EXISTS (SELECT 1 FROM catalog_store_ids s WHERE s.catalog_id = g.id AND s.store = ?2)
                 ORDER BY id LIMIT 1",
                params![name, store],
                |r| r.get(0),
            )
            .optional()?;
        if hit.is_some() {
            return Ok(hit);
        }
    }
    Ok(None)
}

// ── Bibliothek verknüpfen ────────────────────────────────────

/// Herkunft in `games.source`, deren ID eindeutig ein Spiel bezeichnet
fn id_store(source: &str) -> Option<&str> {
    matches!(source, "steam" | "epic" | "gog" | "ubisoft" | "ea" | "battlenet" | "rockstar" | "riot").then_some(source)
}

/// Gibt jedem Spiel der Bibliothek seinen Grunddatensatz (idempotent). Rückgabe: neu verknüpfte Spiele.
pub fn link_library(db: &Database) -> AppResult<usize> {
    let linked = db.with(|c| {
        let tx = c.unchecked_transaction()?;
        let rows: Vec<(i64, String, String, Option<String>)> = {
            let mut stmt = tx.prepare(
                "SELECT id, name, source, external_id FROM games WHERE catalog_id IS NULL AND parent_id IS NULL ORDER BY id",
            )?;
            let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?;
            rows.collect::<rusqlite::Result<_>>()?
        };
        for (game, name, source, external) in &rows {
            // Demo-Spiele tragen erfundene IDs
            let origin = id_store(source).zip(external.as_deref()).filter(|(_, e)| !e.starts_with("demo-"));
            let norm = normalize_name(name);
            let mut found = match origin {
                Some((store, ext)) => find_store_c(&tx, store, ext)?,
                None => None,
            };
            if found.is_none() {
                found = find_name_c(&tx, &[&norm], origin.map_or("", |o| o.0))?;
            }
            let id = match found {
                Some(id) => id,
                None => {
                    tx.execute("INSERT INTO catalog_games (name, norm) VALUES (?1, ?2)", params![name, norm])?;
                    tx.last_insert_rowid()
                }
            };
            if let Some((store, ext)) = origin {
                tx.execute(
                    "INSERT OR IGNORE INTO catalog_store_ids (store, external_id, catalog_id) VALUES (?1, ?2, ?3)",
                    params![store, ext, id],
                )?;
            }
            tx.execute("UPDATE games SET catalog_id = ?1 WHERE id = ?2", params![id, game])?;
        }
        tx.commit()?;
        Ok(rows.len())
    })?;
    prune(db)?;
    Ok(linked)
}

/// Nach dem Umbenennen: Grunddatensatz neu bestimmen (nur ohne Launcher-ID, sonst bleibt das Spiel dasselbe).
pub fn relink(db: &Database, game: i64) -> AppResult<()> {
    db.with(|c| {
        c.execute(
            "UPDATE games SET catalog_id = NULL WHERE id = ?1 AND source NOT IN ('steam','epic','gog','ubisoft','ea','battlenet','rockstar','riot')",
            [game],
        )
    })?;
    link_library(db).map(|_| ())
}

/// Einträge ohne Bezug entfernen: nicht in der Bibliothek und nichts vom Nutzer gespeichert.
pub fn prune(db: &Database) -> AppResult<usize> {
    db.with(|c| {
        c.execute(
            "DELETE FROM catalog_games WHERE owned = 0 AND rating IS NULL AND hidden = 0 AND wish_at IS NULL
             AND NOT EXISTS (SELECT 1 FROM games g WHERE g.catalog_id = catalog_games.id)",
            [],
        )
    })
}

// ── Angaben aus dem Shop ─────────────────────────────────────

/// Shop-Spiel eintragen oder aktualisieren. Findet vorhandene Einträge über ID oder Namen.
/// `for_entry`: zu diesem Eintrag gehört das Spiel sicher (führt bei Bedarf zwei Einträge zusammen).
pub fn upsert_store(db: &Database, game: &StoreGame, for_entry: Option<i64>) -> AppResult<i64> {
    let data = serde_json::to_string(game).map_err(|e| AppError::Internal(e.to_string()))?;
    let (norm, norm_alt) = (normalize_name(&game.name), normalize_name(&game.name_alt));
    let ext = game.app_id.to_string();
    let now = cache::now();
    db.with(|c| {
        let tx = c.unchecked_transaction()?;
        let by_id = find_store_c(&tx, STEAM, &ext)?;
        let id = match (by_id, for_entry) {
            (Some(a), Some(b)) if a != b => {
                merge(&tx, b, a)?;
                a
            }
            (Some(a), _) => a,
            (None, Some(b)) => b,
            (None, None) => match find_name_c(&tx, &[&norm, &norm_alt], STEAM)? {
                Some(id) => id,
                None => {
                    tx.execute("INSERT INTO catalog_games (name, norm) VALUES (?1, ?2)", params![game.name, norm])?;
                    tx.last_insert_rowid()
                }
            },
        };
        tx.execute(
            "INSERT OR IGNORE INTO catalog_store_ids (store, external_id, catalog_id) VALUES (?1, ?2, ?3)",
            params![STEAM, ext, id],
        )?;
        // Der zweite Name bleibt, wenn eine spätere Abfrage ihn nicht mitbringt
        tx.execute(
            "UPDATE catalog_games SET data = ?1, data_at = ?2, norm_alt = CASE WHEN ?3 = '' THEN norm_alt ELSE ?3 END WHERE id = ?4",
            params![data, now, norm_alt, id],
        )?;
        tx.commit()?;
        Ok(id)
    })
}

/// Zwei Einträge desselben Spiels zusammenführen: `from` geht in `into` auf, eigene Angaben bleiben erhalten.
fn merge(c: &Connection, from: i64, into: i64) -> rusqlite::Result<()> {
    c.execute("UPDATE games SET catalog_id = ?2 WHERE catalog_id = ?1", params![from, into])?;
    c.execute("UPDATE OR IGNORE catalog_store_ids SET catalog_id = ?2 WHERE catalog_id = ?1", params![from, into])?;
    c.execute(
        "UPDATE catalog_games SET
            owned = MAX(owned, (SELECT owned FROM catalog_games WHERE id = ?1)),
            hidden = MAX(hidden, (SELECT hidden FROM catalog_games WHERE id = ?1)),
            rating = COALESCE(rating, (SELECT rating FROM catalog_games WHERE id = ?1)),
            wish_priority = CASE WHEN wish_at IS NULL THEN (SELECT wish_priority FROM catalog_games WHERE id = ?1) ELSE wish_priority END,
            wish_note = CASE WHEN wish_note = '' THEN (SELECT wish_note FROM catalog_games WHERE id = ?1) ELSE wish_note END,
            wish_at = COALESCE(wish_at, (SELECT wish_at FROM catalog_games WHERE id = ?1))
         WHERE id = ?2",
        params![from, into],
    )?;
    c.execute("DELETE FROM catalog_games WHERE id = ?1", [from])?;
    Ok(())
}

/// Merken, dass gesucht wurde – auch ohne Treffer, damit nicht ständig neu gefragt wird.
pub fn mark_checked(db: &Database, id: i64) -> AppResult<()> {
    db.with(|c| c.execute("UPDATE catalog_games SET data_at = ?1 WHERE id = ?2", params![cache::now(), id]))?;
    Ok(())
}

/// Einträge, deren Shop-Angaben fehlen oder älter sind: (ID, Name, Steam-ID, bereits Daten?)
pub fn outdated(db: &Database, older_than: i64) -> AppResult<Vec<(i64, String, Option<String>, bool)>> {
    db.with(|c| {
        let mut stmt = c.prepare(
            "SELECT g.id, g.name, (SELECT external_id FROM catalog_store_ids s WHERE s.catalog_id = g.id AND s.store = 'steam' LIMIT 1),
                    g.data IS NOT NULL
             FROM catalog_games g WHERE g.data_at IS NULL OR g.data_at < ?1 ORDER BY g.data_at IS NOT NULL, g.id",
        )?;
        let rows = stmt.query_map([older_than], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?;
        rows.collect()
    })
}

// ── Eigene Angaben ───────────────────────────────────────────

fn changed(n: usize, id: i64) -> AppResult<()> {
    if n == 0 {
        return Err(AppError::NotFound(trf!("Spiel #{id}", "Game #{id}")));
    }
    Ok(())
}

pub fn set_wish(db: &Database, id: i64, on: bool) -> AppResult<()> {
    let n = db.with(|c| {
        c.execute(
            if on {
                // Auf die Wunschliste setzen hebt „Kein Interesse“ auf
                "UPDATE catalog_games SET wish_at = COALESCE(wish_at, strftime('%Y-%m-%dT%H:%M:%SZ', 'now')), hidden = 0 WHERE id = ?1"
            } else {
                "UPDATE catalog_games SET wish_at = NULL, wish_note = '', wish_priority = 2 WHERE id = ?1"
            },
            [id],
        )
    })?;
    changed(n, id)
}

pub fn set_wish_details(db: &Database, id: i64, priority: i64, note: &str) -> AppResult<()> {
    if !(1..=3).contains(&priority) {
        return Err(AppError::Invalid(tr!("Unbekannte Priorität", "Unknown priority").into()));
    }
    if note.chars().count() > 1000 {
        return Err(AppError::Invalid(tr!("Die Notiz darf höchstens 1000 Zeichen lang sein", "The note may be at most 1000 characters long").into()));
    }
    let n = db.with(|c| {
        c.execute(
            "UPDATE catalog_games SET wish_priority = ?1, wish_note = ?2 WHERE id = ?3 AND wish_at IS NOT NULL",
            params![priority, note.trim(), id],
        )
    })?;
    changed(n, id)
}

pub fn set_owned(db: &Database, id: i64, owned: bool) -> AppResult<()> {
    changed(db.with(|c| c.execute("UPDATE catalog_games SET owned = ?1 WHERE id = ?2", params![owned, id]))?, id)
}

pub fn set_rating(db: &Database, id: i64, rating: Option<i64>) -> AppResult<()> {
    if rating.is_some_and(|r| !(1..=5).contains(&r)) {
        return Err(AppError::Invalid(tr!("Die Bewertung geht von 1 bis 5", "Ratings go from 1 to 5").into()));
    }
    changed(db.with(|c| c.execute("UPDATE catalog_games SET rating = ?1 WHERE id = ?2", params![rating, id]))?, id)
}

pub fn set_hidden(db: &Database, id: i64, hidden: bool) -> AppResult<()> {
    changed(db.with(|c| c.execute("UPDATE catalog_games SET hidden = ?1 WHERE id = ?2", params![hidden, id]))?, id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::games::{self, GameInput};

    fn add(db: &Database, name: &str, source: &str, ext: &str) -> i64 {
        let id = games::create(db, GameInput { name: name.into(), ..Default::default() }).unwrap();
        games::set_origin(db, id, source, ext).unwrap();
        id
    }
    fn store(app_id: u32, name: &str, en: &str) -> StoreGame {
        StoreGame { app_id, name: name.into(), name_alt: en.into(), ..Default::default() }
    }

    #[test]
    fn two_installations_share_one_entry() {
        let db = Database::open_in_memory().unwrap();
        let a = add(&db, "Hades", "steam", "1145360");
        let b = add(&db, "HADES™", "epic", "Min");
        assert_eq!(link_library(&db).unwrap(), 2);
        assert_eq!(link_library(&db).unwrap(), 0, "zweiter Lauf ändert nichts");
        let all = list(&db).unwrap();
        assert_eq!(all.len(), 1);
        assert_eq!(all[0].game_ids, vec![a, b]);
        assert_eq!(all[0].store_ids.len(), 2);
        assert!(all[0].owned);
    }

    #[test]
    fn same_name_but_other_steam_id_is_another_game() {
        let db = Database::open_in_memory().unwrap();
        add(&db, "Prey", "steam", "480490");
        add(&db, "Prey", "steam", "3970");
        link_library(&db).unwrap();
        assert_eq!(list(&db).unwrap().len(), 2);
    }

    #[test]
    fn german_and_english_names_find_the_same_game() {
        let db = Database::open_in_memory().unwrap();
        let game = add(&db, "Farming Simulator 25", "folder", "D:\\FS25\\x.exe");
        link_library(&db).unwrap();
        let id = upsert_store(&db, &store(2300320, "Landwirtschafts-Simulator 25", "Farming Simulator 25"), None).unwrap();
        let all = list(&db).unwrap();
        assert_eq!(all.len(), 1);
        assert_eq!((all[0].id, all[0].game_ids.clone()), (id, vec![game]));
        // Umgekehrt: erst auf der Wunschliste (deutsch), später englisch installiert
        let db = Database::open_in_memory().unwrap();
        let id = upsert_store(&db, &store(2300320, "Landwirtschafts-Simulator 25", "Farming Simulator 25"), None).unwrap();
        set_wish(&db, id, true).unwrap();
        add(&db, "Farming Simulator 25", "folder", "D:\\FS25\\x.exe");
        link_library(&db).unwrap();
        let all = list(&db).unwrap();
        assert_eq!(all.len(), 1);
        assert!(all[0].wish.is_some() && all[0].owned && all[0].store.is_some());
    }

    #[test]
    fn wishlist_games_never_enter_the_library() {
        let db = Database::open_in_memory().unwrap();
        let id = upsert_store(&db, &store(1, "Neu", ""), None).unwrap();
        set_wish(&db, id, true).unwrap();
        set_wish_details(&db, id, 1, " Sale abwarten ").unwrap();
        assert!(games::list(&db).unwrap().is_empty());
        let e = get(&db, id).unwrap();
        assert!(!e.owned && !e.installed);
        assert_eq!(e.wish.unwrap().note, "Sale abwarten");
        assert!(set_wish_details(&db, id, 9, "").is_err());
        set_owned(&db, id, true).unwrap();
        assert!(get(&db, id).unwrap().owned);
    }

    #[test]
    fn merging_keeps_what_the_user_entered() {
        let db = Database::open_in_memory().unwrap();
        let a = upsert_store(&db, &store(7, "Spiel A", ""), None).unwrap();
        set_owned(&db, a, true).unwrap(); // sonst räumt link_library den Eintrag weg
        let game = add(&db, "Spiel Alpha", "manual", "");
        link_library(&db).unwrap();
        let b = list(&db).unwrap().iter().find(|e| e.game_ids == [game]).unwrap().id;
        set_rating(&db, b, Some(5)).unwrap();
        set_wish(&db, b, true).unwrap();
        assert_eq!(upsert_store(&db, &store(7, "Spiel A", ""), Some(b)).unwrap(), a);
        let e = get(&db, a).unwrap();
        assert_eq!((e.rating, e.wish.is_some(), e.game_ids), (Some(5), true, vec![game]));
        assert!(get(&db, b).is_err());
    }

    #[test]
    fn deleted_games_leave_nothing_behind_unless_the_user_saved_something() {
        let db = Database::open_in_memory().unwrap();
        let (a, b) = (add(&db, "A", "manual", ""), add(&db, "B", "manual", ""));
        link_library(&db).unwrap();
        let rated = list(&db).unwrap()[1].id;
        set_rating(&db, rated, Some(4)).unwrap();
        games::delete(&db, a).unwrap();
        games::delete(&db, b).unwrap();
        prune(&db).unwrap();
        let left = list(&db).unwrap();
        assert_eq!(left.len(), 1);
        assert_eq!((left[0].id, left[0].owned), (rated, false));
    }

    #[test]
    fn variants_count_for_their_parent() {
        let db = Database::open_in_memory().unwrap();
        let mc = add(&db, "Minecraft", "group", "minecraft");
        let pack = add(&db, "Pingucraft", "curseforge", "x");
        games::set_variant(&db, pack, Some(mc), None).unwrap();
        db.with(|c| c.execute("INSERT INTO play_sessions (game_id, started_at, ended_at, duration_secs, source) VALUES (?1, '2026-01-01T10:00:00Z', '2026-01-01T11:00:00Z', 3600, 'tracked')", [pack])).unwrap();
        link_library(&db).unwrap();
        let all = list(&db).unwrap();
        assert_eq!(all.len(), 1);
        assert_eq!((all[0].playtime_secs, all[0].game_ids.clone()), (3600, vec![mc]));
    }
}
