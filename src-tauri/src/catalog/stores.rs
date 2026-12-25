//! Angebote anderer Shops zu einem Spiel. Gezeigt wird nur, was der Shop gerade selbst meldet und was über den
//! Namen eindeutig zum Spiel gehört. Antwortet ein Shop nicht, fehlt er – es wird nie ein Preis geschätzt.

use super::steam::{Locale, StoreGame};
use super::cache;
use crate::covers::{self, normalize_name};
use crate::db::Database;
use crate::error::{AppError, AppResult};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Offer {
    /// steam | gog | epic
    pub store: String,
    pub title: String,
    pub url: String,
    /// Leer = der Shop nennt gerade keinen Preis (z. B. noch nicht erschienen)
    pub price: String,
    pub original: String,
    pub discount: i64,
    pub free: bool,
    pub fetched_at: i64,
}

const MAX_AGE: i64 = 6 * cache::HOUR;

/// Nur Buchstaben, Ziffern, `-` und `_` – daraus bauen wir die Produktseite.
fn safe_slug(s: &str) -> Option<&str> {
    (!s.is_empty() && s.len() <= 200 && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')).then_some(s)
}

fn matches(title: &str, wanted: &[String]) -> bool {
    let t = normalize_name(title);
    !t.is_empty() && wanted.contains(&t)
}

pub fn parse_gog(v: &Value, wanted: &[String], german: bool, now: i64) -> Option<Offer> {
    let p = v["products"].as_array()?.iter().find(|p| p["title"].as_str().is_some_and(|t| matches(t, wanted)))?;
    let slug = safe_slug(p["slug"].as_str()?)?;
    let money = |key: &str| p["price"][key].as_str().unwrap_or("").replace('\u{a0}', " ");
    let (price, base) = (money("final"), money("base"));
    let free = p["price"]["finalMoney"]["amount"].as_str().and_then(|a| a.parse::<f64>().ok()) == Some(0.0);
    let discount = p["price"]["discount"].as_str().map(|d| d.trim_matches(|c: char| !c.is_ascii_digit()).parse().unwrap_or(0)).unwrap_or(0);
    Some(Offer {
        store: "gog".into(),
        title: p["title"].as_str()?.to_string(),
        url: format!("https://www.gog.com/{}/game/{slug}", if german { "de" } else { "en" }),
        original: if discount > 0 { base } else { String::new() },
        price,
        discount,
        free,
        fetched_at: now,
    })
}

pub fn parse_epic(v: &Value, wanted: &[String], german: bool, now: i64) -> Option<Offer> {
    let list = v["data"]["Catalog"]["searchStore"]["elements"].as_array()?;
    let e = list.iter().find(|e| e["title"].as_str().is_some_and(|t| matches(t, wanted)))?;
    // Nur die Startseite des Produkts ist eine verlässliche Adresse
    let slug = safe_slug(e["catalogNs"]["mappings"][0]["pageSlug"].as_str().or_else(|| e["offerMappings"][0]["pageSlug"].as_str())?)?;
    let total = &e["price"]["totalPrice"];
    let cents = |key: &str| total[key].as_i64();
    let text = |key: &str| total["fmtPrice"][key].as_str().unwrap_or("").replace('\u{a0}', " ");
    let (now_c, before) = (cents("discountPrice"), cents("originalPrice"));
    let discount = match (now_c, before) {
        (Some(n), Some(b)) if b > n && b > 0 => 100 - (n * 100 + b / 2) / b,
        _ => 0,
    };
    Some(Offer {
        store: "epic".into(),
        title: e["title"].as_str()?.to_string(),
        url: format!("https://store.epicgames.com/{}/p/{slug}", if german { "de" } else { "en-US" }),
        price: if now_c.is_some() { text("discountPrice") } else { String::new() },
        original: if discount > 0 { text("originalPrice") } else { String::new() },
        discount,
        free: now_c == Some(0),
        fetched_at: now,
    })
}

pub fn from_steam(g: &StoreGame) -> Offer {
    let price = g.price.clone().unwrap_or_default();
    Offer {
        store: "steam".into(),
        title: g.name.clone(),
        url: StoreGame::url(g.app_id),
        price: price.text,
        original: price.original_text,
        discount: price.discount,
        free: g.free,
        fetched_at: g.fetched_at,
    }
}

/// GOG rechnet ohne Angabe alles in Dollar. Währungen, die GOG selbst anbietet, sonst Dollar.
fn gog_currency(country: &str) -> &'static str {
    match country {
        "AT" | "BE" | "BG" | "CY" | "DE" | "EE" | "ES" | "FI" | "FR" | "GR" | "HR" | "IE" | "IT" | "LT" | "LU" | "LV" | "MT" | "NL" | "PT" | "SI" | "SK" => "EUR",
        "GB" => "GBP",
        "PL" => "PLN",
        "CH" | "LI" => "CHF",
        "DK" => "DKK",
        "NO" => "NOK",
        "SE" => "SEK",
        "AU" => "AUD",
        "CA" => "CAD",
        "BR" => "BRL",
        "CZ" => "CZK",
        "HU" => "HUF",
        "JP" => "JPY",
        _ => "USD",
    }
}

fn ask_gog(name: &str, wanted: &[String], loc: &Locale) -> AppResult<Option<Offer>> {
    let v: Value = covers::agent()
        .get("https://catalog.gog.com/v1/catalog")
        .query("limit", "10")
        .query("query", &format!("like:{name}"))
        .query("productType", "in:game,pack")
        .query("countryCode", &loc.country)
        .query("currencyCode", gog_currency(&loc.country))
        .query("locale", if loc.german { "de-DE" } else { "en-US" })
        .call()
        .map_err(covers::network_error)?
        .into_json()
        .map_err(|e| AppError::Network(e.to_string()))?;
    Ok(parse_gog(&v, wanted, loc.german, cache::now()))
}

const EPIC_QUERY: &str = "query($k:String,$c:String!,$l:String){Catalog{searchStore(keywords:$k,country:$c,locale:$l,count:8,category:\"games/edition/base\"){elements{title catalogNs{mappings(pageType:\"productHome\"){pageSlug}} offerMappings{pageSlug} price(country:$c){totalPrice{discountPrice originalPrice fmtPrice(locale:$l){originalPrice discountPrice}}}}}}}";

fn ask_epic(name: &str, wanted: &[String], loc: &Locale) -> AppResult<Option<Offer>> {
    let vars = json!({ "k": name, "c": loc.country, "l": if loc.german { "de" } else { "en-US" } });
    let v: Value = covers::agent()
        .get("https://store.epicgames.com/graphql")
        .query("query", EPIC_QUERY)
        .query("variables", &vars.to_string())
        .call()
        .map_err(covers::network_error)?
        .into_json()
        .map_err(|e| AppError::Network(e.to_string()))?;
    Ok(parse_epic(&v, wanted, loc.german, cache::now()))
}

/// Alle Angebote zu einem Spiel (Steam, GOG, Epic), höchstens sechs Stunden alt.
pub fn offers(db: &Database, own_name: &str, game: Option<&StoreGame>, loc: &Locale) -> Vec<Offer> {
    let (name, alt) = game.map_or((own_name, ""), |s| (s.name.as_str(), s.name_alt.as_str()));
    let mut wanted = vec![normalize_name(name), normalize_name(alt), normalize_name(own_name)];
    wanted.retain(|w| !w.is_empty());
    if wanted.is_empty() {
        return Vec::new();
    }
    let mut out: Vec<Offer> = game.map(from_steam).into_iter().collect();
    for (store, ask) in [("gog", ask_gog as fn(&str, &[String], &Locale) -> AppResult<Option<Offer>>), ("epic", ask_epic)] {
        let key = format!("offer:{store}:{}:{}", loc.key(), wanted[0]);
        let found = cache::fetch(db, &key, MAX_AGE, || {
            // Erst der angezeigte Name, dann der in der anderen Sprache
            match ask(name, &wanted, loc)? {
                Some(o) => Ok(Some(o)),
                None if !alt.is_empty() && alt != name => ask(alt, &wanted, loc),
                None => Ok(None),
            }
        });
        // Ein veralteter Preis ist schlimmer als keiner: nach zwei Tagen ohne Antwort weglassen
        if let Ok((Some(offer), at)) = found {
            if cache::now() - at < 2 * cache::DAY {
                out.push(offer);
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_exact_game_counts() {
        let gog = json!({ "products": [
            { "slug": "hades_soundtrack", "title": "Hades Soundtrack", "price": { "final": "1,00 €", "base": "1,00 €" } },
            { "slug": "hades", "title": "Hades™", "price": { "final": "12,25\u{a0}€", "base": "24,50\u{a0}€", "discount": "-50%", "finalMoney": { "amount": "12.25" } } } ] });
        let o = parse_gog(&gog, &["hades".into()], true, 1).unwrap();
        assert_eq!((o.url.as_str(), o.price.as_str(), o.original.as_str(), o.discount, o.free), ("https://www.gog.com/de/game/hades", "12,25 €", "24,50 €", 50, false));
        assert!(parse_gog(&gog, &["hades2".into()], true, 1).is_none());
        let bad = json!({ "products": [{ "slug": "../x?y", "title": "Hades" }] });
        assert!(parse_gog(&bad, &["hades".into()], true, 1).is_none(), "keine fremden Zeichen in Adressen");
    }

    #[test]
    fn reads_epic_prices() {
        let v = json!({ "data": { "Catalog": { "searchStore": { "elements": [
            { "title": "Alan Wake 2", "catalogNs": { "mappings": [{ "pageSlug": "alan-wake-2" }] },
              "price": { "totalPrice": { "discountPrice": 1499, "originalPrice": 4999, "fmtPrice": { "originalPrice": "49,99\u{a0}€", "discountPrice": "14,99\u{a0}€" } } } } ] } } } });
        let o = parse_epic(&v, &["alanwake2".into()], true, 1).unwrap();
        assert_eq!((o.discount, o.price.as_str(), o.url.as_str()), (70, "14,99 €", "https://store.epicgames.com/de/p/alan-wake-2"));
        let none = json!({ "data": { "Catalog": { "searchStore": { "elements": [{ "title": "Alan Wake 2" }] } } } });
        assert!(parse_epic(&none, &["alanwake2".into()], true, 1).is_none(), "ohne Produktseite kein Angebot");
    }

    /// `cargo test live_stores -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn live_stores() {
        for country in ["DE", "US", "PL"] {
            let loc = Locale { german: country == "DE", country: country.into() };
            println!("{:?}", ask_gog("Stardew Valley", &["stardewvalley".into()], &loc));
            println!("{:?}", ask_epic("Hades", &["hades".into()], &loc));
        }
    }
}
