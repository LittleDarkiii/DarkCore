//! Commands: Game Discovery und gemeinsame Spiele-Datenbank.

use crate::catalog::recommend::{self, Kind, Section};
use crate::catalog::steam::{self, Locale, Query, Sort, StoreGame};
use crate::catalog::stores::Offer;
use crate::catalog::{self, art, cache, enrich, stores, Entry};
use crate::commands::games::{blocking, sgdb_access};
use crate::db::Database;
use crate::error::{AppError, AppResult};
use crate::modules::{self, ModuleId};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use tauri::{AppHandle, Manager, State};

/// Ohne eingeschaltetes Modul fragt DARKCORE keinen Shop an.
fn online(db: &Database) -> AppResult<Locale> {
    if !modules::is_enabled(db, ModuleId::Discovery) {
        return Err(AppError::Invalid(tr!("Game Discovery ist ausgeschaltet", "Game Discovery is switched off").into()));
    }
    Ok(Locale::current())
}

#[tauri::command]
pub async fn catalog_list(app: AppHandle) -> AppResult<Vec<Entry>> {
    blocking(move || {
        let db = app.state::<Database>();
        catalog::link_library(&db)?;
        catalog::list(&db)
    })
    .await
}

/// Eigene Spiele mit Shop-Angaben ergänzen. Rückgabe: Zahl der aktualisierten Spiele.
#[tauri::command]
pub async fn catalog_enrich(app: AppHandle) -> AppResult<usize> {
    blocking(move || {
        let db = app.state::<Database>();
        let loc = online(&db)?;
        catalog::link_library(&db)?;
        enrich::run(&db, &loc, 14 * cache::DAY)
    })
    .await
}

#[tauri::command]
pub async fn discover_section(app: AppHandle, kind: Kind) -> AppResult<Section> {
    blocking(move || {
        let db = app.state::<Database>();
        let loc = online(&db)?;
        recommend::section(&db, kind, &loc)
    })
    .await
}

#[tauri::command]
pub async fn discover_tags(app: AppHandle) -> AppResult<HashMap<u32, String>> {
    blocking(move || {
        let db = app.state::<Database>();
        let loc = online(&db)?;
        recommend::tag_names(&db, &loc)
    })
    .await
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Browse {
    term: String,
    tags: Vec<u32>,
    /// "all" | "released" | "upcoming"
    status: String,
    /// "popular" | "newest" | "name"
    sort: String,
    page: u32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BrowsePage {
    items: Vec<StoreGame>,
    /// Treffer im Shop insgesamt
    total: i64,
    /// Gibt es weitere Seiten?
    more: bool,
    fetched_at: i64,
}

const PAGE: u32 = 60;

/// Den ganzen Shop durchsuchen – auch Spiele, die der Nutzer nicht hat.
#[tauri::command]
pub async fn discover_browse(app: AppHandle, input: Browse) -> AppResult<BrowsePage> {
    blocking(move || {
        let db = app.state::<Database>();
        let loc = online(&db)?;
        let term = input.term.trim().chars().take(100).collect::<String>();
        if !term.is_empty() {
            let key = format!("search:{}:{}", loc.key(), term.to_lowercase());
            let (items, at) = cache::fetch(&db, &key, cache::DAY, || steam::search(&term, &loc))?;
            return Ok(BrowsePage { total: items.len() as i64, items, more: false, fetched_at: at });
        }
        let q = Query {
            sort: Some(match input.sort.as_str() {
                "newest" => Sort::Newest,
                "name" => Sort::Name,
                _ => Sort::Popular,
            }),
            released: input.status == "released",
            upcoming: input.status == "upcoming",
            tags: input.tags.into_iter().take(5).collect(),
            start: input.page.min(100) * PAGE,
            count: PAGE,
        };
        let ((mut items, total), at) = cache::fetch(&db, &format!("b{}", q.key(&loc)), cache::DAY, || steam::query(&q, &loc))?;
        if q.upcoming {
            items.retain(|g| g.released_at.is_none_or(|t| t > cache::now() - cache::DAY));
        }
        Ok(BrowsePage { items, total, more: ((q.start + PAGE) as i64) < total, fetched_at: at })
    })
    .await
}

/// Aktuelle Angaben zu einem Spiel (höchstens sechs Stunden alt).
fn fresh_game(db: &Database, app_id: u32, loc: &Locale) -> AppResult<StoreGame> {
    let (game, _) = cache::fetch(db, &format!("item:{}:{app_id}", loc.key()), 6 * cache::HOUR, || {
        steam::items(&[app_id], loc)?
            .into_iter()
            .next()
            .map(|g| g.0)
            .ok_or_else(|| AppError::NotFound(tr!("Dieses Spiel zeigt der Steam-Shop nicht (mehr) an", "The Steam store doesn't show this game (any more)").into()))
    })?;
    if let Some(id) = catalog::find_store(db, catalog::STEAM, &app_id.to_string())? {
        catalog::upsert_store(db, &game, Some(id))?;
    }
    Ok(game)
}

#[tauri::command]
pub async fn discover_game(app: AppHandle, app_id: u32) -> AppResult<StoreGame> {
    blocking(move || {
        let db = app.state::<Database>();
        let loc = online(&db)?;
        fresh_game(&db, app_id, &loc)
    })
    .await
}

/// Alles, was die Detailseite nachlädt: Angebote, Bilder und ähnliche Spiele
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Extras {
    offers: Vec<Offer>,
    art: art::Art,
    similar: Vec<StoreGame>,
}

#[tauri::command]
pub async fn discover_extras(app: AppHandle, name: String, app_id: Option<u32>) -> AppResult<Extras> {
    blocking(move || {
        let db = app.state::<Database>();
        let loc = online(&db)?;
        let game = app_id.and_then(|id| fresh_game(&db, id, &loc).ok());
        let offers = stores::offers(&db, &name, game.as_ref(), &loc);
        let art = sgdb_access(&db)
            .and_then(|access| {
                let alt = game.as_ref().map_or("", |g| g.name_alt.as_str());
                let first = game.as_ref().map_or(name.as_str(), |g| g.name.as_str());
                art::sgdb(&db, &access, &[first, alt]).ok()
            })
            .unwrap_or_default();
        let similar = game.and_then(|g| recommend::similar(&db, &g, &HashSet::new(), &loc).ok()).map_or(Vec::new(), |s| s.0);
        Ok(Extras { offers, art, similar: similar.into_iter().take(12).collect() })
    })
    .await
}

/// Produktseite im Browser öffnen. Die Adresse baut DARKCORE selbst bzw. kommt aus dem geprüften Angebot.
#[tauri::command]
pub fn discover_open(url: String) -> AppResult<()> {
    const PAGES: [&str; 5] = [
        "https://store.steampowered.com/app/",
        "https://www.gog.com/de/game/",
        "https://www.gog.com/en/game/",
        "https://store.epicgames.com/de/p/",
        "https://store.epicgames.com/en-US/p/",
    ];
    let ok = PAGES.iter().any(|p| {
        url.strip_prefix(p).is_some_and(|rest| !rest.is_empty() && rest.len() < 200 && rest.chars().all(|c| c.is_ascii_alphanumeric() || "-_/".contains(c)))
    });
    if !ok {
        return Err(AppError::Invalid(tr!("Diese Art von Link ist nicht erlaubt", "This type of link isn't allowed").into()));
    }
    crate::launcher::open_url(&url)
}

/// Eine Änderung an den eigenen Angaben zu einem Spiel
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", tag = "type")]
pub enum Change {
    Wish { on: bool },
    #[serde(rename_all = "camelCase")]
    WishDetails { priority: i64, note: String },
    Owned { on: bool },
    Rating { value: Option<i64> },
    Hidden { on: bool },
}

/// Eigene Angaben ändern. `id` = Eintrag der Datenbank, sonst wird das Shop-Spiel `game` angelegt.
#[tauri::command]
pub fn catalog_change(db: State<'_, Database>, id: Option<i64>, game: Option<StoreGame>, change: Change) -> AppResult<Vec<Entry>> {
    let id = match (id, game) {
        (Some(id), _) => id,
        (None, Some(game)) if game.app_id > 0 && !game.name.trim().is_empty() => catalog::upsert_store(&db, &game, None)?,
        _ => return Err(AppError::Invalid(tr!("Kein Spiel angegeben", "No game given").into())),
    };
    match change {
        Change::Wish { on } => catalog::set_wish(&db, id, on)?,
        Change::WishDetails { priority, note } => catalog::set_wish_details(&db, id, priority, &note)?,
        Change::Owned { on } => catalog::set_owned(&db, id, on)?,
        Change::Rating { value } => catalog::set_rating(&db, id, value)?,
        Change::Hidden { on } => catalog::set_hidden(&db, id, on)?,
    }
    catalog::prune(&db)?;
    catalog::list(&db)
}
