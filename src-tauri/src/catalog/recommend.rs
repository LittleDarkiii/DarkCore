//! Empfehlungen: DARKCORE rechnet den Geschmack auf diesem PC aus (Spielzeit, Favoriten, Bewertungen, Wunschliste)
//! und vergleicht ihn mit Spielen aus dem Shop. An den Shop gehen nur Genre-Nummern, nie Spielzeiten oder Listen.

use super::steam::{self, Locale, Query, Sort, StoreGame};
use super::{cache, Entry};
use crate::db::Database;
use crate::error::AppResult;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Pick {
    pub game: StoreGame,
    /// Warum dieses Spiel? (leer = keine persönliche Begründung)
    pub reason: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Section {
    pub items: Vec<Pick>,
    /// Zum Titel des Bereichs, z. B. der Name des Spiels bei „Ähnlich wie …“
    pub about: String,
    pub fetched_at: i64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Kind {
    ForYou,
    Popular,
    New,
    Upcoming,
    /// Bald erscheinend und passend zu den eigenen Genres
    UpcomingForYou,
    Similar,
    NewGenres,
    Random,
}

type Vector = HashMap<u32, f64>;

/// Bekannte Genres, aus denen „Mal etwas anderes“ wählt (Steam-Nummern)
const GENRES: [u32; 28] = [
    19, 21, 122, 9, 599, 699, 701, 1664, 1667, 1625, 1774, 1662, 1716, 4328, 1666, 1752, 3799, 1645, 87918, 1743, 1687, 1698, 12472, 1628,
    1741, 29482, 1695, 3810,
];

fn vector(g: &StoreGame) -> Vector {
    let max = g.tags.iter().map(|t| t.1).max().unwrap_or(1).max(1) as f64;
    g.tags.iter().map(|(id, w)| (*id, *w as f64 / max)).collect()
}

/// Häufige Genres („Einzelspieler“, „Action“) sagen wenig aus, seltene viel.
fn rarity(pool: &[StoreGame]) -> HashMap<u32, f64> {
    let mut seen: HashMap<u32, usize> = HashMap::new();
    for g in pool {
        for (t, _) in &g.tags {
            *seen.entry(*t).or_default() += 1;
        }
    }
    seen.into_iter().map(|(t, n)| (t, (1.0 + pool.len() as f64 / n as f64).ln())).collect()
}

fn cosine(a: &Vector, b: &Vector, rarity: &HashMap<u32, f64>) -> f64 {
    let r = |t: &u32| rarity.get(t).copied().unwrap_or(1.0);
    let dot: f64 = a.iter().filter_map(|(t, x)| b.get(t).map(|y| x * y * r(t) * r(t))).sum();
    let len = |v: &Vector| v.iter().map(|(t, x)| (x * r(t)).powi(2)).sum::<f64>().sqrt();
    let n = len(a) * len(b);
    if n > 0.0 { dot / n } else { 0.0 }
}

/// Wie sehr zählt ein Spiel für den Geschmack? Negativ = mag der Nutzer nicht.
fn strength(e: &Entry) -> f64 {
    let hours = e.playtime_secs as f64 / 3600.0;
    let mut s = (1.0 + hours).ln();
    if e.favorite {
        s += 2.0;
    }
    if e.wish.is_some() {
        s += 1.0;
    }
    if let Some(r) = e.rating {
        s += (r - 3) as f64 * 1.5;
    }
    if e.hidden {
        s = -1.0;
    }
    s
}

pub struct Taste {
    pub tags: Vector,
    /// (Name, Vektor, Stärke) der Spiele, die den Geschmack prägen
    games: Vec<(String, Vector, f64)>,
}

pub fn taste(entries: &[Entry]) -> Taste {
    let mut tags = Vector::new();
    let mut games = Vec::new();
    for e in entries {
        let Some(store) = e.store.as_ref().filter(|s| !s.tags.is_empty()) else { continue };
        let s = strength(e);
        if s.abs() < 0.05 {
            continue;
        }
        let v = vector(store);
        for (t, w) in &v {
            *tags.entry(*t).or_default() += w * s;
        }
        if s > 0.5 {
            games.push((e.name.clone(), v, s));
        }
    }
    tags.retain(|_, w| *w > 0.0);
    games.sort_by(|a, b| b.2.total_cmp(&a.2));
    Taste { tags, games }
}

impl Taste {
    pub fn is_empty(&self) -> bool {
        self.tags.is_empty()
    }
    /// Die prägendsten Genres (selten zählt mehr)
    fn top(&self, n: usize, rarity: &HashMap<u32, f64>) -> Vec<u32> {
        let mut v: Vec<(u32, f64)> = self.tags.iter().map(|(t, w)| (*t, w * rarity.get(t).copied().unwrap_or(1.0))).collect();
        v.sort_by(|a, b| b.1.total_cmp(&a.1).then(a.0.cmp(&b.0)));
        v.into_iter().take(n).map(|x| x.0).collect()
    }
}

/// Bewertung mit Vorsicht: Wenige Stimmen zählen weniger.
fn quality(g: &StoreGame) -> f64 {
    let (p, n) = g.reviews.as_ref().map_or((0, 0), |r| (r.percent, r.count));
    (p as f64 * n as f64 + 70.0 * 200.0) / (n as f64 + 200.0) / 100.0
}

/// Sortiert nach Geschmack und begründet jeden Vorschlag mit einem eigenen Spiel oder den Genres.
pub fn rank(taste: &Taste, pool: &[StoreGame], names: &HashMap<u32, String>) -> Vec<Pick> {
    let rarity = rarity(pool);
    let mut scored: Vec<(f64, Pick)> = pool
        .iter()
        .map(|g| {
            let v = vector(g);
            let score = cosine(&taste.tags, &v, &rarity) * 0.75 + quality(g) * 0.25;
            let like = taste
                .games
                .iter()
                .map(|(name, gv, s)| (name, cosine(gv, &v, &rarity), s))
                .filter(|(_, c, _)| *c > 0.45)
                .max_by(|a, b| (a.1 * a.2.sqrt()).total_cmp(&(b.1 * b.2.sqrt())));
            let reason = match like {
                Some((name, _, _)) => trf!("Weil du {name} magst", "Because you like {name}"),
                None => {
                    let mut hits: Vec<(f64, &String)> = v
                        .iter()
                        .filter_map(|(t, w)| Some((w * taste.tags.get(t)? * rarity.get(t).copied().unwrap_or(1.0), names.get(t)?)))
                        .collect();
                    hits.sort_by(|a, b| b.0.total_cmp(&a.0));
                    hits.iter().take(2).map(|h| h.1.as_str()).collect::<Vec<_>>().join(", ")
                }
            };
            (score, Pick { game: g.clone(), reason })
        })
        .collect();
    scored.sort_by(|a, b| b.0.total_cmp(&a.0));
    // Abwechslung: höchstens drei Vorschläge mit derselben Begründung am Stück der Liste
    let mut used: HashMap<String, usize> = HashMap::new();
    let (mut first, mut later) = (Vec::new(), Vec::new());
    for (_, p) in scored {
        let n = used.entry(p.reason.clone()).or_default();
        *n += 1;
        if *n <= 3 { first.push(p) } else { later.push(p) }
    }
    first.append(&mut later);
    first
}

fn cached(db: &Database, q: Query, loc: &Locale) -> AppResult<(Vec<StoreGame>, i64)> {
    cache::fetch(db, &q.key(loc), cache::DAY, || steam::query(&q, loc).map(|r| r.0))
}

pub fn tag_names(db: &Database, loc: &Locale) -> AppResult<HashMap<u32, String>> {
    cache::fetch(db, &format!("tags:{}", loc.key()), 30 * cache::DAY, || steam::tags(loc)).map(|r| r.0)
}

fn popular(tags: Vec<u32>, count: u32) -> Query {
    Query { sort: Some(Sort::Popular), released: true, tags, count, ..Default::default() }
}

fn dedupe(list: Vec<StoreGame>, skip: &HashSet<u32>) -> Vec<StoreGame> {
    let mut seen = skip.clone();
    list.into_iter().filter(|g| !g.adult && seen.insert(g.app_id)).collect()
}

/// Zahl aus der Uhrzeit bzw. dem Zufall – für „Zufällig entdecken“ reicht das.
fn random(max: u32) -> u32 {
    let b = uuid::Uuid::new_v4();
    u32::from_le_bytes(b.as_bytes()[..4].try_into().unwrap_or_default()) % max.max(1)
}

fn plain(items: Vec<StoreGame>) -> Vec<Pick> {
    items.into_iter().map(|game| Pick { game, reason: String::new() }).collect()
}

pub fn section(db: &Database, kind: Kind, loc: &Locale) -> AppResult<Section> {
    let entries = super::list(db)?;
    let skip: HashSet<u32> = entries
        .iter()
        .filter(|e| e.owned || e.hidden)
        .filter_map(|e| e.store_ids.get(super::STEAM)?.parse().ok())
        .collect();
    let mine = taste(&entries);
    let now = cache::now();
    let done = |items: Vec<Pick>, about: String, fetched_at: i64| Ok(Section { items, about, fetched_at });

    match kind {
        Kind::Popular => {
            let (list, at) = cached(db, popular(vec![], 60), loc)?;
            done(plain(dedupe(list, &skip)), String::new(), at)
        }
        Kind::New => {
            let q = Query { sort: Some(Sort::PopularNew), released: true, count: 60, ..Default::default() };
            let (list, at) = cached(db, q, loc)?;
            let fresh = list.into_iter().filter(|g| g.released_at.is_some_and(|t| t > now - 90 * cache::DAY)).collect();
            done(plain(dedupe(fresh, &skip)), String::new(), at)
        }
        Kind::Upcoming | Kind::UpcomingForYou => {
            let personal = kind == Kind::UpcomingForYou;
            if personal && mine.is_empty() {
                return done(Vec::new(), String::new(), now);
            }
            let q = |tags: Vec<u32>| Query { sort: Some(Sort::Popular), upcoming: true, tags, count: 60, ..Default::default() };
            let (mut list, at) = cached(db, q(vec![]), loc)?;
            if personal {
                let rare = rarity(&list);
                for t in mine.top(3, &rare) {
                    list.extend(cached(db, q(vec![t]), loc)?.0);
                }
            }
            // Der Shop führt auch Vergessenes mit Termin in der Vergangenheit
            list.retain(|g| g.coming_soon && g.released_at.is_none_or(|t| t > now - cache::DAY));
            let list = dedupe(list, &skip);
            done(if personal { rank(&mine, &list, &tag_names(db, loc)?) } else { plain(list) }, String::new(), at)
        }
        Kind::ForYou => {
            if mine.is_empty() {
                return done(Vec::new(), String::new(), now);
            }
            let (mut pool, at) = cached(db, popular(vec![], 60), loc)?;
            let rare = rarity(&pool);
            for t in mine.top(6, &rare) {
                pool.extend(cached(db, popular(vec![t], 60), loc)?.0);
            }
            let wished: HashSet<u32> = entries.iter().filter(|e| e.wish.is_some()).filter_map(|e| e.store.as_ref().map(|s| s.app_id)).collect();
            let pool = dedupe(pool, &skip.union(&wished).copied().collect());
            done(rank(&mine, &pool, &tag_names(db, loc)?), String::new(), at)
        }
        Kind::Similar => {
            // Zuletzt gespieltes Spiel mit genug Angaben
            let base = entries
                .iter()
                .filter(|e| e.owned && !e.hidden && e.store.as_ref().is_some_and(|s| s.tags.len() >= 3))
                .max_by(|a, b| a.last_played_at.cmp(&b.last_played_at).then(a.playtime_secs.cmp(&b.playtime_secs)));
            let Some((e, s)) = base.and_then(|e| e.store.as_ref().map(|s| (e, s))) else {
                return done(Vec::new(), String::new(), now);
            };
            let (items, at) = similar(db, s, &skip, loc)?;
            done(plain(items), e.name.clone(), at)
        }
        Kind::NewGenres => {
            let names = tag_names(db, loc)?;
            let mut unknown: Vec<u32> = GENRES.iter().copied().filter(|t| names.contains_key(t)).collect();
            unknown.sort_by(|a, b| mine.tags.get(a).unwrap_or(&0.0).total_cmp(mine.tags.get(b).unwrap_or(&0.0)));
            unknown.truncate(9);
            // Jeden Tag drei andere aus den am wenigsten gespielten Genres
            let day = (now / cache::DAY) as usize;
            let (mut items, mut at, mut about) = (Vec::new(), now, Vec::new());
            for i in 0..3.min(unknown.len()) {
                let tag = unknown[(day * 3 + i) % unknown.len()];
                let (list, t) = cached(db, popular(vec![tag], 40), loc)?;
                at = at.min(t);
                about.push(names[&tag].clone());
                let good = list.into_iter().filter(|g| quality(g) > 0.8).take(8);
                items.extend(good.map(|game| Pick { game, reason: names[&tag].clone() }));
            }
            let mut seen = skip;
            items.retain(|p| seen.insert(p.game.app_id));
            done(items, about.join(" · "), at)
        }
        Kind::Random => {
            let q = Query { start: random(1500), ..popular(vec![], 60) };
            let mut list = dedupe(steam::query(&q, loc)?.0, &skip);
            list.retain(|g| g.reviews.as_ref().is_some_and(|r| r.percent >= 70 && r.count >= 100));
            for i in (1..list.len()).rev() {
                list.swap(i, random(i as u32 + 1) as usize);
            }
            list.truncate(18);
            done(plain(list), String::new(), now)
        }
    }
}

/// Spiele mit den gleichen prägenden Genres, das Ähnlichste zuerst
pub fn similar(db: &Database, game: &StoreGame, skip: &HashSet<u32>, loc: &Locale) -> AppResult<(Vec<StoreGame>, i64)> {
    let tags: Vec<u32> = game.tags.iter().take(4).map(|t| t.0).collect();
    if tags.is_empty() {
        return Ok((Vec::new(), cache::now()));
    }
    let mut at = cache::now();
    let mut pool = Vec::new();
    for pair in tags.windows(2).map(<[u32]>::to_vec).chain([tags[..tags.len().min(3)].to_vec()]) {
        let (list, t) = cached(db, popular(pair, 50), loc)?;
        at = at.min(t);
        pool.extend(list);
    }
    let mut skip = skip.clone();
    skip.insert(game.app_id);
    let pool = dedupe(pool, &skip);
    let rare = rarity(&pool);
    let v = vector(game);
    let mut scored: Vec<(f64, StoreGame)> =
        pool.into_iter().map(|g| (cosine(&v, &vector(&g), &rare) * 0.8 + quality(&g) * 0.2, g)).collect();
    scored.sort_by(|a, b| b.0.total_cmp(&a.0));
    Ok((scored.into_iter().take(18).map(|s| s.1).collect(), at))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::catalog::steam::Reviews;

    fn game(id: u32, name: &str, tags: &[(u32, u32)], percent: i64) -> StoreGame {
        StoreGame {
            app_id: id,
            name: name.into(),
            tags: tags.to_vec(),
            reviews: Some(Reviews { percent, count: 5000, label: String::new() }),
            ..Default::default()
        }
    }
    fn entry(name: &str, store: StoreGame, hours: i64) -> Entry {
        Entry {
            id: store.app_id as i64,
            name: name.into(),
            store: Some(store),
            store_ids: HashMap::new(),
            game_ids: vec![1],
            owned: true,
            installed: true,
            favorite: false,
            rating: None,
            hidden: false,
            wish: None,
            playtime_secs: hours * 3600,
            last_played_at: None,
        }
    }
    const FARM: &[(u32, u32)] = &[(599, 900), (87918, 800), (3859, 100)];
    const SHOOT: &[(u32, u32)] = &[(1774, 900), (19, 800), (3859, 100)];

    #[test]
    fn plays_a_lot_of_farming_gets_farming() {
        let t = taste(&[entry("LS25", game(1, "LS25", FARM, 90), 300), entry("Shooter", game(2, "Shooter", SHOOT, 90), 0)]);
        let pool = [game(10, "Ballerspiel", SHOOT, 95), game(11, "Hofleben", FARM, 85), game(12, "Rätsel", &[(1664, 900)], 99)];
        let r = rank(&t, &pool, &HashMap::new());
        assert_eq!(r[0].game.name, "Hofleben");
        assert_eq!(r[0].reason, "Weil du LS25 magst");
    }

    #[test]
    fn ratings_change_the_taste() {
        let mut bad = entry("Shooter", game(2, "Shooter", SHOOT, 90), 5);
        bad.rating = Some(1);
        let t = taste(&[bad, entry("LS25", game(1, "LS25", FARM, 90), 5)]);
        assert!(!t.tags.contains_key(&1774) && t.tags.contains_key(&87918));
        assert!(taste(&[]).is_empty());
        assert!(taste(&[entry("Nie gespielt", game(3, "x", FARM, 90), 0)]).is_empty(), "nur Besitz sagt nichts über Geschmack");
    }

    #[test]
    fn few_votes_count_less() {
        let mut few = game(1, "a", FARM, 100);
        few.reviews.as_mut().unwrap().count = 3;
        assert!(quality(&few) < quality(&game(2, "b", FARM, 90)));
    }

    #[test]
    fn one_reason_does_not_fill_the_list() {
        let t = taste(&[entry("LS25", game(1, "LS25", FARM, 90), 300), entry("Ego", game(2, "Ego", SHOOT, 90), 30)]);
        let mut pool: Vec<StoreGame> = (10..20).map(|i| game(i, &format!("F{i}"), FARM, 90)).collect();
        pool.push(game(30, "S", SHOOT, 80));
        let r = rank(&t, &pool, &HashMap::new());
        assert!(r.iter().position(|p| p.game.name == "S").unwrap() <= 3);
        assert_eq!(r.len(), 11);
    }

    /// `cargo test live_sections -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn live_sections() {
        use crate::db::games::{self, GameInput};
        let db = Database::open_in_memory().unwrap();
        for (n, id) in [("LS25", "2300320"), ("CS2", "730"), ("Stardew Valley", "413150")] {
            let g = games::create(&db, GameInput { name: n.into(), ..Default::default() }).unwrap();
            games::set_origin(&db, g, "steam", id).unwrap();
            games::set_favorite(&db, g, id != "730").unwrap();
        }
        super::super::link_library(&db).unwrap();
        let loc = Locale { german: true, country: "DE".into() };
        super::super::enrich::run(&db, &loc, cache::DAY).unwrap();
        let names = tag_names(&db, &loc).unwrap();
        println!("Genres: {:?}", GENRES.iter().map(|g| names.get(g)).collect::<Vec<_>>());
        for k in [Kind::ForYou, Kind::Popular, Kind::New, Kind::Upcoming, Kind::UpcomingForYou, Kind::Similar, Kind::NewGenres, Kind::Random] {
            let s = section(&db, k, &loc).unwrap();
            println!("\n{k:?} „{}“ ({})", s.about, s.items.len());
            for p in s.items.iter().take(8) {
                println!("   {} [{}] cover={}", p.game.name, p.reason, p.game.cover.is_some());
            }
            assert!(!s.items.is_empty());
            assert!(!s.items.iter().any(|p| p.game.app_id == 2300320));
        }
    }
}
