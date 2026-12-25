//! Spieledaten aus dem Steam-Shop – ohne Konto und ohne Schlüssel.
//!
//! Übertragen werden nur Suchbegriffe, App-IDs, Genre-Nummern, Sprache und Land (für den Preis), nie etwas
//! über den Nutzer. Die Schnittstellen sind nicht offiziell dokumentiert: Alles wird vorsichtig gelesen,
//! fehlende Angaben bleiben leer (nie geraten), und ohne Antwort gilt der Zwischenspeicher.

use super::cache;
use crate::covers;
use crate::error::{AppError, AppResult};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;

const API: &str = "https://api.steampowered.com";
const ASSETS: &str = "https://shared.akamai.steamstatic.com/store_item_assets/";
/// So viele Spiele beantwortet Steam zuverlässig in einer Anfrage
const BATCH: usize = 50;

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Price {
    /// In Cent der Landeswährung
    pub cents: i64,
    pub text: String,
    pub original_text: String,
    pub discount: i64,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Reviews {
    pub percent: i64,
    pub count: i64,
    pub label: String,
}

/// Ein Spiel, wie der Shop es beschreibt. Fehlende Angaben bleiben leer.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct StoreGame {
    pub app_id: u32,
    pub name: String,
    /// Name in der anderen Sprache (für den Abgleich)
    pub name_alt: String,
    pub description: String,
    pub developers: Vec<String>,
    pub publishers: Vec<String>,
    /// Unix-Sekunden
    pub released_at: Option<i64>,
    pub coming_soon: bool,
    /// Tag, Quartal oder Jahr steht noch nicht fest → so sagt es der Shop
    pub release_text: String,
    pub windows: bool,
    pub mac: bool,
    pub linux: bool,
    pub singleplayer: bool,
    pub multiplayer: bool,
    pub coop: bool,
    /// (Genre-Nummer, Gewicht) – das Wichtigste zuerst
    pub tags: Vec<(u32, u32)>,
    pub reviews: Option<Reviews>,
    pub free: bool,
    pub price: Option<Price>,
    pub cover: Option<String>,
    pub hero: Option<String>,
    pub header: Option<String>,
    /// Nur für Erwachsene (sexuelle Inhalte) – erscheint nie in Vorschlägen
    pub adult: bool,
    /// Preis und Angaben abgerufen am (Unix-Sekunden)
    pub fetched_at: i64,
}

impl StoreGame {
    pub fn url(app_id: u32) -> String {
        format!("https://store.steampowered.com/app/{app_id}/")
    }
}

/// Sprache und Land der Abfrage
#[derive(Debug, Clone, PartialEq)]
pub struct Locale {
    pub german: bool,
    pub country: String,
}

impl Locale {
    /// Sprache der Oberfläche, Land aus den Windows-Regionseinstellungen (bestimmt die Währung)
    pub fn current() -> Self {
        use winreg::enums::HKEY_CURRENT_USER;
        let german = !crate::i18n::is_en();
        let country = winreg::RegKey::predef(HKEY_CURRENT_USER)
            .open_subkey("Control Panel\\International\\Geo")
            .and_then(|k| k.get_value::<String, _>("Name"))
            .ok()
            .filter(|c| c.len() == 2 && c.chars().all(|c| c.is_ascii_uppercase()))
            .unwrap_or_else(|| if german { "DE" } else { "US" }.into());
        Self { german, country }
    }
    fn steam(&self) -> &'static str {
        if self.german { "german" } else { "english" }
    }
    fn other(&self) -> &'static str {
        if self.german { "english" } else { "german" }
    }
    /// Teil des Schlüssels im Zwischenspeicher
    pub fn key(&self) -> String {
        format!("{}-{}", self.steam(), self.country)
    }
}

fn call(path: &str, input: &Value) -> AppResult<Value> {
    covers::agent()
        .get(&format!("{API}{path}"))
        .query("input_json", &input.to_string())
        .call()
        .map_err(covers::network_error)?
        .into_json()
        .map_err(|e| AppError::Network(trf!("Ungültige Antwort: {e}", "Invalid response: {e}")))
}

fn context(language: &str, country: &str) -> Value {
    json!({ "language": language, "country_code": country })
}

fn data_request() -> Value {
    json!({ "include_assets": true, "include_release": true, "include_platforms": true, "include_tag_count": 20,
            "include_reviews": true, "include_basic_info": true })
}

fn names(v: &Value) -> Vec<String> {
    v.as_array()
        .map(|a| a.iter().filter_map(|x| x["name"].as_str()).map(|s| s.trim().to_string()).filter(|s| !s.is_empty()).collect())
        .unwrap_or_default()
}

/// Einen Eintrag der Shop-Antwort lesen. `None` = gibt es nicht (mehr) oder ist nicht sichtbar.
pub fn parse_item(v: &Value, now: i64) -> Option<(StoreGame, i64)> {
    if v["success"].as_i64() != Some(1) {
        return None;
    }
    let app_id = u32::try_from(v["appid"].as_u64().or_else(|| v["id"].as_u64())?).ok()?;
    let name = v["name"].as_str()?.trim().to_string();
    if name.is_empty() || app_id == 0 {
        return None;
    }
    let kind = v["type"].as_i64().unwrap_or(0);
    let format = v["assets"]["asset_url_format"].as_str().unwrap_or("");
    let asset = |key: &str| {
        let file = v["assets"][key].as_str().filter(|f| !f.is_empty())?;
        format.contains("${FILENAME}").then(|| format!("{ASSETS}{}", format.replace("${FILENAME}", file)))
    };
    let has = |group: &str, ids: &[i64]| {
        v["categories"][group].as_array().is_some_and(|a| a.iter().filter_map(Value::as_i64).any(|id| ids.contains(&id)))
    };
    let players = |ids: &[i64]| has("supported_player_categoryids", ids);
    let offer = &v["best_purchase_option"];
    let price = offer["formatted_final_price"].as_str().map(|text| Price {
        cents: offer["final_price_in_cents"].as_str().and_then(|c| c.parse().ok()).unwrap_or(0),
        text: text.to_string(),
        original_text: offer["formatted_original_price"].as_str().unwrap_or("").to_string(),
        discount: offer["discount_pct"].as_i64().unwrap_or(0),
    });
    let reviews = &v["reviews"]["summary_filtered"];
    let release = &v["release"];
    let coming_soon = release["is_coming_soon"].as_bool().unwrap_or(false);
    let descriptors: Vec<i64> = v["content_descriptorids"].as_array().map(|a| a.iter().filter_map(Value::as_i64).collect()).unwrap_or_default();
    Some((
        StoreGame {
            app_id,
            name,
            name_alt: String::new(),
            description: v["basic_info"]["short_description"].as_str().unwrap_or("").trim().to_string(),
            developers: names(&v["basic_info"]["developers"]),
            publishers: names(&v["basic_info"]["publishers"]),
            released_at: release["steam_release_date"].as_i64().filter(|t| *t > 0),
            coming_soon,
            release_text: match release["coming_soon_display"].as_str() {
                Some(d) if coming_soon && d != "date_full" => release["custom_release_date_message"].as_str().unwrap_or(d).to_string(),
                _ => String::new(),
            },
            windows: v["platforms"]["windows"].as_bool().unwrap_or(false),
            mac: v["platforms"]["mac"].as_bool().unwrap_or(false),
            linux: v["platforms"]["steamos_linux"].as_bool().unwrap_or(false),
            singleplayer: players(&[2]),
            multiplayer: players(&[1, 20, 27, 36, 37, 47, 49]) || players(&[9, 38, 39, 48]),
            coop: players(&[9, 38, 39, 48]),
            tags: v["tags"]
                .as_array()
                .map(|a| a.iter().filter_map(|t| Some((t["tagid"].as_u64()? as u32, t["weight"].as_u64().unwrap_or(1) as u32))).collect())
                .unwrap_or_default(),
            reviews: reviews["review_count"].as_i64().filter(|c| *c > 0).map(|count| Reviews {
                count,
                percent: reviews["percent_positive"].as_i64().unwrap_or(0),
                label: reviews["review_score_label"].as_str().unwrap_or("").to_string(),
            }),
            free: v["is_free"].as_bool().unwrap_or(false),
            price,
            cover: asset("library_capsule"),
            hero: asset("library_hero"),
            header: asset("header"),
            adult: descriptors.iter().any(|d| *d == 3 || *d == 4),
            fetched_at: now,
        },
        kind,
    ))
}

fn parse_items(v: &Value) -> Vec<(StoreGame, i64)> {
    let now = cache::now();
    v["response"]["store_items"].as_array().map(|a| a.iter().filter_map(|i| parse_item(i, now)).collect()).unwrap_or_default()
}

/// Angaben zu bestimmten Spielen, samt Namen in der anderen Sprache. Unbekannte IDs fehlen in der Antwort.
/// Der zweite Wert ist die Art (0 = Spiel, sonst Zusatzinhalt, Demo, Programm …).
pub fn items(ids: &[u32], loc: &Locale) -> AppResult<Vec<(StoreGame, i64)>> {
    let mut out = Vec::new();
    for chunk in ids.chunks(BATCH) {
        let list: Vec<Value> = chunk.iter().map(|id| json!({ "appid": id })).collect();
        let mut found = parse_items(&call(
            "/IStoreBrowseService/GetItems/v1/",
            &json!({ "ids": list, "context": context(loc.steam(), &loc.country), "data_request": data_request() }),
        )?);
        // Zweiter Name: nice to have – scheitert die Anfrage, fehlt er eben
        if let Ok(other) = call(
            "/IStoreBrowseService/GetItems/v1/",
            &json!({ "ids": list, "context": context(loc.other(), &loc.country), "data_request": {} }),
        ) {
            let alt: HashMap<u32, String> = parse_items(&other).into_iter().map(|(g, _)| (g.app_id, g.name)).collect();
            for (g, _) in &mut found {
                g.name_alt = alt.get(&g.app_id).cloned().unwrap_or_default();
            }
        }
        out.append(&mut found);
    }
    Ok(out)
}

/// Sortierungen der Shop-Abfrage (am echten Shop geprüft)
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Sort {
    Popular = 11,
    PopularNew = 20,
    Newest = 40,
    Name = 1,
}

#[derive(Debug, Clone, Default)]
pub struct Query {
    pub sort: Option<Sort>,
    pub released: bool,
    pub upcoming: bool,
    /// Alle diese Genres müssen passen
    pub tags: Vec<u32>,
    pub start: u32,
    pub count: u32,
}

impl Query {
    pub fn key(&self, loc: &Locale) -> String {
        format!(
            "q:{}:{}:{}{}:{:?}:{}+{}",
            loc.key(),
            self.sort.map_or(0, |s| s as i32),
            self.released as u8,
            self.upcoming as u8,
            self.tags,
            self.start,
            self.count
        )
    }
}

/// Shop durchsuchen. Rückgabe: Spiele (ohne Inhalte nur für Erwachsene) und die Gesamtzahl der Treffer.
pub fn query(q: &Query, loc: &Locale) -> AppResult<(Vec<StoreGame>, i64)> {
    let mut filters = json!({ "type_filters": { "include_games": true } });
    if q.released {
        filters["released_only"] = json!(true);
    }
    if q.upcoming {
        filters["coming_soon_only"] = json!(true);
    }
    if !q.tags.is_empty() {
        filters["tagids_must_match"] = q.tags.iter().map(|t| json!({ "tagids": [t.to_string()] })).collect();
    }
    let mut body = json!({ "start": q.start, "count": q.count.clamp(1, 100), "filters": filters });
    if let Some(sort) = q.sort {
        body["sort"] = json!(sort as i32);
    }
    let v = call(
        "/IStoreQueryService/Query/v1/",
        &json!({ "query": body, "context": context(loc.steam(), &loc.country), "data_request": data_request() }),
    )?;
    let total = v["response"]["metadata"]["total_matching_records"].as_i64().unwrap_or(0);
    let games = parse_items(&v).into_iter().filter(|(g, kind)| *kind == 0 && !g.adult).map(|(g, _)| g).collect();
    Ok((games, total))
}

/// Spiele nach Namen suchen
pub fn search(term: &str, loc: &Locale) -> AppResult<Vec<StoreGame>> {
    let ids: Vec<u32> = covers::search_steam(term)?.into_iter().map(|(id, _)| id).collect();
    if ids.is_empty() {
        return Ok(Vec::new());
    }
    let mut found: Vec<StoreGame> = items(&ids, loc)?.into_iter().filter(|(g, kind)| *kind == 0 && !g.adult).map(|(g, _)| g).collect();
    // Reihenfolge der Suche beibehalten
    found.sort_by_key(|g| ids.iter().position(|id| *id == g.app_id));
    Ok(found)
}

/// Namen aller gängigen Genres (Nummer → Name)
pub fn tags(loc: &Locale) -> AppResult<HashMap<u32, String>> {
    let v: Value = covers::agent()
        .get(&format!("{API}/IStoreService/GetMostPopularTags/v1/"))
        .query("language", loc.steam())
        .call()
        .map_err(covers::network_error)?
        .into_json()
        .map_err(|e| AppError::Network(trf!("Ungültige Antwort: {e}", "Invalid response: {e}")))?;
    let tags: HashMap<u32, String> = v["response"]["tags"]
        .as_array()
        .map(|a| a.iter().filter_map(|t| Some((t["tagid"].as_u64()? as u32, t["name"].as_str()?.to_string()))).collect())
        .unwrap_or_default();
    if tags.is_empty() {
        return Err(AppError::Network(tr!("Steam hat keine Genres geliefert", "Steam returned no genres").into()));
    }
    Ok(tags)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample() -> Value {
        json!({ "id": 2300320, "success": 1, "name": " Landwirtschafts-Simulator 25 ", "appid": 2300320, "type": 0,
            "content_descriptorids": [5],
            "categories": { "supported_player_categoryids": [2, 1, 9, 38] },
            "reviews": { "summary_filtered": { "review_count": 43356, "percent_positive": 88, "review_score_label": "Sehr positiv" } },
            "basic_info": { "short_description": "Text", "publishers": [{ "name": "GIANTS Software" }], "developers": [{ "name": "GIANTS Software" }] },
            "tags": [{ "tagid": 599, "weight": 938 }, { "tagid": 87918, "weight": 763 }],
            "assets": { "asset_url_format": "steam/apps/2300320/${FILENAME}?t=1", "library_capsule": "abc/library_capsule.jpg" },
            "release": { "steam_release_date": 1731414840 }, "platforms": { "windows": true, "mac": true },
            "best_purchase_option": { "final_price_in_cents": "2499", "formatted_final_price": "24,99€" } })
    }

    #[test]
    fn reads_a_real_store_item() {
        let (g, kind) = parse_item(&sample(), 7).unwrap();
        assert_eq!((g.name.as_str(), kind, g.fetched_at), ("Landwirtschafts-Simulator 25", 0, 7));
        assert_eq!(g.cover.as_deref(), Some("https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/2300320/abc/library_capsule.jpg?t=1"));
        assert_eq!(g.hero, None, "nichts erfinden");
        assert_eq!(g.price.as_ref().unwrap().cents, 2499);
        assert!(g.singleplayer && g.multiplayer && g.coop && g.mac && !g.linux && !g.adult && !g.coming_soon);
        assert_eq!(g.tags[0], (599, 938));
    }

    #[test]
    fn missing_or_broken_items_are_skipped() {
        assert!(parse_item(&json!({ "id": 1, "success": 2 }), 0).is_none());
        assert!(parse_item(&json!({ "id": 1, "success": 1 }), 0).is_none());
        let (g, _) = parse_item(&json!({ "id": 5, "success": 1, "name": "X" }), 0).unwrap();
        assert_eq!((g.price, g.reviews, g.cover, g.released_at), (None, None, None, None));
        let mut adult = sample();
        adult["content_descriptorids"] = json!([3]);
        assert!(parse_item(&adult, 0).unwrap().0.adult);
        assert!(parse_items(&json!({ "response": {} })).is_empty());
    }

    /// Echte Abfragen: `cargo test live_steam -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn live_steam() {
        let loc = Locale { german: true, country: "DE".into() };
        let (g, _) = items(&[2300320], &loc).unwrap().remove(0);
        println!("{} / {} {:?}", g.name, g.name_alt, g.price);
        assert_eq!(g.name_alt, "Farming Simulator 25");
        let (up, total) = query(&Query { sort: Some(Sort::Popular), upcoming: true, count: 10, ..Default::default() }, &loc).unwrap();
        println!("{total}: {:?}", up.iter().map(|g| (&g.name, &g.release_text)).collect::<Vec<_>>());
        let (new, _) = query(&Query { sort: Some(Sort::PopularNew), released: true, count: 10, ..Default::default() }, &loc).unwrap();
        println!("{:?}", new.iter().map(|g| (&g.name, g.reviews.as_ref().map(|r| r.count))).collect::<Vec<_>>());
        let farming = query(&Query { sort: Some(Sort::Popular), released: true, tags: vec![87918], count: 10, ..Default::default() }, &loc).unwrap().0;
        assert!(farming.iter().all(|g| g.tags.iter().any(|t| t.0 == 87918)), "Genre-Filter wirkt");
        assert!(!search("Stardew Valley", &loc).unwrap().is_empty());
        println!("Genres: {}", tags(&loc).unwrap().len());
        println!("Region: {:?}", Locale::current());
    }
}
