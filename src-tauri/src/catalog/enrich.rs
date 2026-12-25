//! Spiele der eigenen Bibliothek und Wunschliste mit Shop-Angaben ergänzen (Genre, Entwickler, Preis …).
//! Läuft nur mit eingeschaltetem Game Discovery und überträgt ausschließlich App-IDs bzw. Spielnamen.

use super::steam::{self, Locale};
use super::steam::StoreGame;
use super::cache;
use crate::covers::{self, normalize_name};
use crate::db::Database;
use crate::error::AppResult;
use std::collections::HashMap;
use std::time::Duration;

/// So viele Namen werden je Lauf gesucht (Rest beim nächsten Mal) – schont den Shop.
const MAX_SEARCHES: usize = 40;

/// Treffer nur bei genau gleichem Namen – lieber keine Angaben als die eines anderen Spiels.
fn exact(hits: &[(u32, String)], name: &str) -> Option<u32> {
    let wanted = normalize_name(name);
    hits.iter().find(|(_, t)| !wanted.is_empty() && normalize_name(t) == wanted).map(|(id, _)| *id)
}

/// Ergänzt Einträge, deren Angaben fehlen oder älter als `max_age` sind. Rückgabe: Zahl der aktualisierten Spiele.
pub fn run(db: &Database, loc: &Locale, max_age: i64) -> AppResult<usize> {
    let mut wanted: HashMap<u32, i64> = HashMap::new();
    let mut searches = 0;
    for (id, name, steam_id, has_data) in super::outdated(db, cache::now() - max_age)? {
        if let Some(app) = steam_id.and_then(|s| s.parse().ok()) {
            wanted.insert(app, id);
            continue;
        }
        // Ohne Treffer nur alle zwei Wochen neu suchen
        if has_data || searches >= MAX_SEARCHES {
            continue;
        }
        searches += 1;
        let Ok(hits) = covers::search_steam(&name) else { continue };
        match exact(&hits, &name) {
            Some(app) => {
                wanted.insert(app, id);
            }
            // Vielleicht heißt es dort in der anderen Sprache genau so („Farming Simulator 25“)
            None => {
                let ids: Vec<u32> = hits.iter().take(5).map(|h| h.0).collect();
                let alt = steam::items(&ids, loc).unwrap_or_default().into_iter().find(|(g, _)| normalize_name(&g.name_alt) == normalize_name(&name));
                match alt {
                    Some((g, _)) => {
                        super::upsert_store(db, &g, Some(id))?;
                    }
                    None => super::mark_checked(db, id)?,
                }
            }
        }
        std::thread::sleep(Duration::from_millis(250));
    }
    if wanted.is_empty() {
        return Ok(0);
    }
    let ids: Vec<u32> = wanted.keys().copied().collect();
    let found = steam::items(&ids, loc)?;
    let mut updated = 0;
    for (game, _) in &found {
        super::upsert_store(db, game, wanted.get(&game.app_id).copied())?;
        updated += 1;
    }
    for (app, id) in &wanted {
        if !found.iter().any(|(g, _)| g.app_id == *app) {
            super::mark_checked(db, *id)?; // im Shop nicht (mehr) sichtbar
        }
    }
    Ok(updated)
}

/// Was sich auf der Wunschliste getan hat (für Mitteilungen)
#[derive(Debug, PartialEq)]
pub enum WishNews {
    Discount { catalog_id: i64, name: String, percent: i64, price: String },
    Released { catalog_id: i64, name: String },
}

pub fn wish_news(before: &StoreGame, after: &StoreGame, catalog_id: i64) -> Option<WishNews> {
    let off = |g: &StoreGame| g.price.as_ref().map_or(0, |p| p.discount);
    if before.coming_soon && !after.coming_soon {
        return Some(WishNews::Released { catalog_id, name: after.name.clone() });
    }
    if off(after) > off(before) {
        let price = after.price.clone().unwrap_or_default();
        return Some(WishNews::Discount { catalog_id, name: after.name.clone(), percent: price.discount, price: price.text });
    }
    None
}

/// Preise der Wunschliste auffrischen und Neuigkeiten melden
pub fn refresh_wishlist(db: &Database, loc: &Locale) -> AppResult<Vec<WishNews>> {
    let before: HashMap<u32, (i64, StoreGame)> = super::list(db)?
        .into_iter()
        .filter(|e| e.wish.is_some())
        .filter_map(|e| e.store.map(|s| (s.app_id, (e.id, s))))
        .collect();
    let ids: Vec<u32> = before.keys().copied().collect();
    let mut news = Vec::new();
    for (game, _) in steam::items(&ids, loc)? {
        let Some((id, old)) = before.get(&game.app_id) else { continue };
        news.extend(wish_news(old, &game, *id));
        super::upsert_store(db, &game, Some(*id))?;
    }
    Ok(news)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::catalog::steam::Price;

    #[test]
    fn only_exact_names_match() {
        let hits = vec![(1, "Hades Soundtrack".to_string()), (2, "Hades™".to_string())];
        assert_eq!(exact(&hits, "HADES"), Some(2));
        assert_eq!(exact(&hits, "Hades 2"), None);
        assert_eq!(exact(&hits, "!!"), None);
    }

    #[test]
    fn wishlist_reports_new_discounts_and_releases_once() {
        let g = |soon: bool, off: i64| StoreGame {
            name: "X".into(),
            coming_soon: soon,
            price: Some(Price { discount: off, text: "5 €".into(), ..Default::default() }),
            ..Default::default()
        };
        assert_eq!(wish_news(&g(false, 0), &g(false, 50), 1), Some(WishNews::Discount { catalog_id: 1, name: "X".into(), percent: 50, price: "5 €".into() }));
        assert_eq!(wish_news(&g(false, 50), &g(false, 50), 1), None);
        assert_eq!(wish_news(&g(false, 50), &g(false, 0), 1), None);
        assert_eq!(wish_news(&g(true, 0), &g(false, 0), 1), Some(WishNews::Released { catalog_id: 1, name: "X".into() }));
    }

    /// `cargo test live_enrich -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn live_enrich() {
        use crate::db::games::{self, GameInput};
        let db = Database::open_in_memory().unwrap();
        for n in ["Farming Simulator 25", "VALORANT", "Hollow Knight", "Mein Eigenbau 3000"] {
            games::create(&db, GameInput { name: n.into(), ..Default::default() }).unwrap();
        }
        super::super::link_library(&db).unwrap();
        let loc = Locale { german: true, country: "DE".into() };
        run(&db, &loc, 14 * cache::DAY).unwrap();
        for e in super::super::list(&db).unwrap() {
            println!("{} → {:?}", e.name, e.store.map(|s| (s.name, s.developers, s.price)));
        }
        assert_eq!(run(&db, &loc, 14 * cache::DAY).unwrap(), 0, "kein zweites Nachfragen");
    }
}
