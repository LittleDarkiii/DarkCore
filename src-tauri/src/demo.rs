//! Demo-Version (für Screenshots): füllt beim ersten Start einen leeren Datenbestand mit Beispieldaten.
//!
//! Läuft **nur**, wenn die App mit der Demo-Kennung gebaut wurde (`scripts/demo-build.ps1`, Kennung
//! `com.darkcore.demo`). Die echte DARKCORE-App führt diesen Code nie aus. Die Demo hat ihren eigenen Datenordner
//! (%APPDATA%\com.darkcore.demo) und berührt die Daten der echten App nicht.

use crate::db::{self, games::GameInput, music::PlayRow, sessions::iso, Database};
use crate::error::AppResult;
use chrono::{DateTime, Duration, Local, TimeZone, Timelike, Utc};
use rusqlite::params;

pub const DEMO_IDENTIFIER: &str = "com.darkcore.demo";
const SEEDED: &str = "demo.seeded";

/// Name, Kategorien, Favorit, Prozess, Backlog-Status, Fortschritt, Gewicht (wie oft gespielt)
type DemoGame = (&'static str, &'static [&'static str], bool, &'static str, Option<&'static str>, Option<i64>, u32);
/// Titel, Album, Länge in Sekunden
type DemoSong = (&'static str, &'static str, i64);

const GAMES: &[DemoGame] = &[
    ("Elden Ring", &["RPG", "Souls-like"], true, "eldenring.exe", Some("playing"), Some(65), 9),
    ("Baldur's Gate 3", &["RPG"], true, "bg3.exe", Some("playing"), Some(40), 8),
    ("Counter-Strike 2", &["Shooter", "Multiplayer"], true, "cs2.exe", None, None, 10),
    ("VALORANT", &["Shooter", "Multiplayer"], false, "valorant-win64-shipping.exe", None, None, 7),
    ("Cyberpunk 2077", &["RPG", "Open World"], false, "cyberpunk2077.exe", Some("completed"), None, 4),
    ("Hades II", &["Indie", "Roguelike"], true, "hades2.exe", Some("playing"), Some(30), 6),
    ("Hollow Knight", &["Indie", "Souls-like"], false, "hollow_knight.exe", Some("completed"), None, 2),
    ("The Witcher 3: Wild Hunt", &["RPG", "Open World"], false, "witcher3.exe", Some("completed"), None, 2),
    ("Red Dead Redemption 2", &["Open World"], false, "rdr2.exe", Some("planned"), None, 1),
    ("Rocket League", &["Multiplayer", "Sport"], false, "rocketleague.exe", None, None, 5),
    ("Stardew Valley", &["Indie", "Entspannt"], false, "stardew valley.exe", Some("dropped"), Some(25), 2),
    ("Helldivers 2", &["Shooter", "Multiplayer"], false, "helldivers2.exe", None, None, 5),
    ("Minecraft", &["Sandbox"], false, "minecraft.exe", None, None, 3),
    ("Sekiro: Shadows Die Twice", &["Souls-like"], false, "sekiro.exe", Some("planned"), None, 0),
    ("Hollow Knight: Silksong", &["Indie"], false, "silksong.exe", Some("planned"), None, 0),
    ("Apex Legends", &["Shooter", "Multiplayer"], false, "r5apex.exe", None, None, 3),
    ("Landwirtschafts-Simulator 25", &["Simulation"], false, "farmingsimulator2025game.exe", None, None, 4),
];

/// Künstler, Songs (Titel, Album, Länge in s)
const MUSIC: &[(&str, &[DemoSong])] = &[
    ("Sleep Token", &[("Emergence", "Even In Arcadia", 382), ("Damocles", "Even In Arcadia", 290), ("The Summoning", "Take Me Back To Eden", 395)]),
    ("Bring Me The Horizon", &[("Kingslayer", "POST HUMAN: SURVIVAL HORROR", 222), ("Throne", "That's The Spirit", 191)]),
    ("Linkin Park", &[("The Emptiness Machine", "From Zero", 190), ("Numb", "Meteora", 187)]),
    ("Daft Punk", &[("Giorgio by Moroder", "Random Access Memories", 544), ("Get Lucky", "Random Access Memories", 369)]),
    ("Gojira", &[("Mea Culpa (Ah! Ça ira!)", "Mea Culpa", 250)]),
    ("Billie Eilish", &[("BIRDS OF A FEATHER", "HIT ME HARD AND SOFT", 210)]),
    ("Architects", &[("Seeing Red", "the classic symptoms of a broken spirit", 238)]),
];

/// Kleiner, fester Zufallsgenerator – die Demo sieht bei jedem Start gleich aus.
struct Rng(u64);
impl Rng {
    fn next(&mut self) -> u64 {
        self.0 = self.0.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
        self.0 >> 33
    }
    fn range(&mut self, lo: i64, hi: i64) -> i64 {
        lo + (self.next() % ((hi - lo + 1) as u64)) as i64
    }
}

pub fn is_demo(identifier: &str) -> bool {
    identifier == DEMO_IDENTIFIER
}

/// Beim ersten Start der Demo Beispieldaten anlegen (nur wenn noch keine Spiele da sind).
pub fn seed_if_demo(identifier: &str, db: &Database) -> AppResult<()> {
    if identifier != DEMO_IDENTIFIER {
        return Ok(());
    }
    match db::settings::get(db, SEEDED)?.as_deref() {
        // Demo von vor 1.19.0: Beispiele für Game Discovery und Mod Manager ergänzen
        Some("1") => {
            let name = "Landwirtschafts-Simulator 25";
            if !db::games::list(db)?.iter().any(|g| g.name == name) {
                db::games::create(db, GameInput { name: name.into(), process_name: "farmingsimulator2025game.exe".into(), ..Default::default() })?;
            }
            seed_new_modules(db)?;
            seed_use(db, Utc::now())?;
            seed_showcase(db)?;
        }
        // Demo von 1.19.0: Beispiele für die DARKCORE-Erfolge ergänzen
        Some("2") => {
            seed_use(db, Utc::now())?;
            seed_showcase(db)?;
        }
        // Demo von 1.20.0: Erfolgs-Vitrine im Mini-Modus
        Some("3") => seed_showcase(db)?,
        Some(_) => return Ok(()),
        None if !db::games::list(db)?.is_empty() => return Ok(()),
        None => seed(db, Utc::now())?,
    }
    db::settings::set(db, SEEDED, "4")
}

/// Erfolgs-Vitrine im Mini-Modus mit drei Favoriten. Eigene Einstellungen aus einer älteren Demo bleiben.
fn seed_showcase(db: &Database) -> AppResult<()> {
    for (k, v) in [
        ("achievements.pinned", r#"["total-25","total-250","music-total-50"]"#),
        ("mini.items", r#"["clock","session","showcase","cpu","gpu","ram"]"#),
    ] {
        if db::settings::get(db, k)?.is_none() {
            db::settings::set(db, k, v)?;
        }
    }
    Ok(())
}

/// Beispiele für das Rangsystem: an den letzten Tagen geöffnete Bereiche, Quizrunden und ein 100-%-Spiel
fn seed_use(db: &Database, now: DateTime<Utc>) -> AppResult<()> {
    for back in 1..=16 {
        let at = now - Duration::days(back);
        for area in crate::achievements::AREAS.iter().take(3 + (back % 5) as usize) {
            crate::achievements::record_use(db, area, at)?;
        }
        if back % 3 == 0 {
            db::quiz::finish(db, "gaming", if back == 9 { 10 } else { 7 }, 10, &iso(at))?;
        }
    }
    match db::games::list(db)?.iter().find(|g| g.name == "Hollow Knight" && g.backlog_status.as_deref() == Some("completed")) {
        Some(g) => db::games::set_perfect(db, g.id, true),
        None => Ok(()),
    }
}

pub fn seed(db: &Database, now: DateTime<Utc>) -> AppResult<()> {
    let mut rng = Rng(20261217);
    let mut ids = Vec::new();
    for (name, cats, fav, process, backlog, progress, weight) in GAMES {
        let id = db::games::create(
            db,
            GameInput {
                name: (*name).into(),
                process_name: (*process).into(),
                favorite: *fav,
                categories: cats.iter().map(|c| (*c).to_string()).collect(),
                ..Default::default()
            },
        )?;
        if backlog.is_some() {
            db::games::set_backlog(db, id, *backlog, *progress)?;
        }
        // Launcher zuordnen (für die Erfolge „Verschiedene Launcher“)
        let source = match *name {
            "VALORANT" => "riot",
            "Rocket League" => "epic",
            "The Witcher 3: Wild Hunt" | "Cyberpunk 2077" => "gog",
            "Minecraft" => "minecraft",
            "Apex Legends" => "ea",
            _ => "steam",
        };
        db::games::set_origin(db, id, source, &format!("demo-{id}"))?;
        ids.push((id, *weight));
    }

    // Spielzeit der letzten 70 Tage: meist abends, an Wochenenden mehr
    let total: u32 = ids.iter().map(|(_, w)| w).sum();
    let today = now.with_timezone(&Local).date_naive();
    db.with(|c| {
        let tx = c.unchecked_transaction()?;
        for back in (0..70).rev() {
            let day = today - Duration::days(back);
            let weekend = matches!(chrono::Datelike::weekday(&day), chrono::Weekday::Sat | chrono::Weekday::Sun);
            let sessions = if rng.range(0, 9) == 0 { 0 } else { rng.range(1, if weekend { 4 } else { 2 }) };
            let mut hour = rng.range(15, 19);
            for _ in 0..sessions {
                let mut pick = rng.range(0, total as i64 - 1);
                let game = ids.iter().find(|(_, w)| {
                    pick -= *w as i64;
                    pick < 0
                });
                let Some((game_id, _)) = game else { continue };
                let mins = rng.range(25, if weekend { 210 } else { 130 });
                let local = Local.from_local_datetime(&day.and_hms_opt(hour.min(23) as u32, rng.range(0, 59) as u32, 0).expect("gültig"));
                let Some(start) = local.single().map(|t| t.with_timezone(&Utc)) else { continue };
                let end = start + Duration::minutes(mins);
                if end > now {
                    continue;
                }
                tx.execute(
                    "INSERT INTO play_sessions (game_id, started_at, ended_at, duration_secs, source) VALUES (?1, ?2, ?3, ?4, 'tracked')",
                    params![game_id, iso(start), iso(end), mins * 60],
                )?;
                tx.execute(
                    "UPDATE games SET last_played_at = ?1 WHERE id = ?2 AND (last_played_at IS NULL OR last_played_at < ?1)",
                    params![iso(start), game_id],
                )?;
                hour = (end.with_timezone(&Local).hour() as i64 + rng.range(0, 2)).min(23);
            }
        }
        tx.commit()
    })?;

    // Musik der letzten 21 Tage (für Statistik und Wochenrückblick), teils beim Spielen
    let songs: Vec<(&str, &str, &str, i64)> =
        MUSIC.iter().flat_map(|(artist, list)| list.iter().map(move |(t, a, d)| (*artist, *t, *a, *d))).collect();
    for back in (0..21).rev() {
        let day = today - Duration::days(back);
        let count = rng.range(4, 16);
        let Some(mut at) = Local
            .from_local_datetime(&day.and_hms_opt(rng.range(14, 19) as u32, rng.range(0, 59) as u32, 0).expect("gültig"))
            .single()
            .map(|t| t.with_timezone(&Utc))
        else {
            continue;
        };
        for _ in 0..count {
            // Die ersten Künstler kommen häufiger vor (sonst gäbe es keine klaren Favoriten)
            let i = (rng.range(0, songs.len() as i64 - 1).min(rng.range(0, songs.len() as i64 - 1))) as usize;
            let (artist, title, album, dur) = songs[i];
            if at + Duration::seconds(dur) > now {
                break;
            }
            db::music::insert(
                db,
                &PlayRow {
                    title: title.into(),
                    artist: artist.into(),
                    album: album.into(),
                    started_at: at,
                    listened_secs: dur,
                    duration_secs: Some(dur),
                    game_id: (rng.range(0, 2) == 0).then(|| ids[0].0),
                    art: None,
                    source: if rng.range(0, 3) == 0 { "YouTube Music".into() } else { "Spotify".into() },
                },
            )?;
            at += Duration::seconds(dur + rng.range(0, 20));
        }
    }

    seed_new_modules(db)?;
    seed_use(db, now)?;
    seed_showcase(db)?;

    // Einstellungen: Begrüßung, Ziele, Musik-Modul, keine Update-Suche (die Demo soll nicht ersetzt werden)
    for (k, v) in [
        ("user.name", "Player"),
        ("goals.weeklyHours", "15"),
        ("goals.dailyMinutes", "120"),
        ("module.music", "1"),
        ("module.quiz", "1"),
        ("update.auto", "0"),
    ] {
        db::settings::set(db, k, v)?;
    }
    Ok(())
}

/// Game Discovery und Mod Manager (seit 1.19.0): eingeschaltet, mit Beispiel-Wunschliste
fn seed_new_modules(db: &Database) -> AppResult<()> {
    // Wunschliste – Preise und Bilder holt Game Discovery beim ersten Öffnen
    crate::catalog::link_library(db)?;
    for (app_id, name, priority, note) in [
        (1903340, "Clair Obscur: Expedition 33", 1, "Soll großartig sein"),
        (526870, "Satisfactory", 2, "Auf ein Angebot warten"),
        (632470, "Disco Elysium", 3, ""),
    ] {
        let game = crate::catalog::steam::StoreGame { app_id, name: name.into(), ..Default::default() };
        let id = crate::catalog::upsert_store(db, &game, None)?;
        crate::catalog::set_wish(db, id, true)?;
        crate::catalog::set_wish_details(db, id, priority, note)?;
        // Noch keine Shop-Angaben: sonst gälten die leeren hier als frisch abgefragt
        db.with(|c| c.execute("UPDATE catalog_games SET data = NULL, data_at = NULL WHERE id = ?1", [id]))?;
    }

    db::settings::set(db, "module.discovery", "1")?;
    db::settings::set(db, "module.mods", "1")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn seeds_only_the_demo_and_only_once() {
        let db = Database::open_in_memory().unwrap();
        // Echte App: nichts passiert
        seed_if_demo("com.darkcore.app", &db).unwrap();
        assert!(db::games::list(&db).unwrap().is_empty());

        seed_if_demo(DEMO_IDENTIFIER, &db).unwrap();
        let games = db::games::list(&db).unwrap();
        assert_eq!(games.len(), GAMES.len());
        let sessions = db::sessions::for_stats(&db, None).unwrap();
        assert!(sessions.len() > 40, "{}", sessions.len());
        assert!(games.iter().any(|g| g.backlog_status.as_deref() == Some("playing")));

        // Zweiter Start: keine doppelten Daten
        seed_if_demo(DEMO_IDENTIFIER, &db).unwrap();
        assert_eq!(db::games::list(&db).unwrap().len(), GAMES.len());

        // Ältere Demo: Neues kommt dazu, nichts doppelt
        db.with(|c| c.execute("DELETE FROM games WHERE name LIKE 'Landwirt%'", [])).unwrap();
        for (k, v) in [(SEEDED, "1"), ("module.mods", "0")] {
            db::settings::set(&db, k, v).unwrap();
        }
        for _ in 0..2 {
            seed_if_demo(DEMO_IDENTIFIER, &db).unwrap();
            assert_eq!(db::games::list(&db).unwrap().len(), GAMES.len());
            assert_eq!(db::settings::get(&db, "module.mods").unwrap().as_deref(), Some("1"));
        }

        // Demo von 1.19.0: nur die Beispiele für das Rangsystem kommen dazu, und das einmal
        db.with(|c| c.execute_batch("DELETE FROM app_use; DELETE FROM quiz_runs; UPDATE games SET perfect_at = NULL")).unwrap();
        db::settings::set(&db, SEEDED, "2").unwrap();
        let sizes = || {
            ["app_use", "quiz_runs", "games WHERE perfect_at IS NOT NULL", "games", "play_sessions"]
                .map(|t| db.with(|c| c.query_row(&format!("SELECT COUNT(*) FROM {t}"), [], |r| r.get::<_, i64>(0))).unwrap())
        };
        let before = sizes();
        seed_if_demo(DEMO_IDENTIFIER, &db).unwrap();
        let after = sizes();
        assert!(after[0] > 16 && after[1] == 5 && after[2] == 1, "{after:?}");
        assert_eq!(after[3..], before[3..]);
        seed_if_demo(DEMO_IDENTIFIER, &db).unwrap();
        assert_eq!(sizes(), after);

        // Demo von 1.20.0: Vitrine kommt dazu, eine eigene Auswahl bleibt
        db.with(|c| c.execute("DELETE FROM settings WHERE key = 'achievements.pinned'", [])).unwrap();
        for (k, v) in [(SEEDED, "3"), ("mini.items", r#"["clock"]"#)] {
            db::settings::set(&db, k, v).unwrap();
        }
        seed_if_demo(DEMO_IDENTIFIER, &db).unwrap();
        assert_eq!(db::settings::get(&db, "mini.items").unwrap().as_deref(), Some(r#"["clock"]"#));
        let pins: Vec<String> = serde_json::from_str(&db::settings::get(&db, "achievements.pinned").unwrap().unwrap()).unwrap();
        assert_eq!(crate::achievements::pinned(&db, &pins).unwrap().len(), 3, "es gibt jeden Favoriten der Demo");
    }

    /// Echte Shop- und Mod-Daten der Demo als JSON für die Vorschau im Browser (`?mock`):
    /// `DARKCORE_FIXTURE=<Datei> cargo test --lib live_fixture -- --ignored`
    #[test]
    #[ignore = "fragt Steam, GOG, Epic und Modrinth"]
    fn live_fixture() {
        use crate::catalog::{self, cache, enrich, recommend, recommend::Kind, steam, stores};
        use crate::mods::{self, backup, conflicts, demo, install, modrinth, profiles, targets};
        use serde_json::{json, Value};
        let db = Database::open_in_memory().unwrap();
        seed(&db, Utc::now()).unwrap();
        let loc = steam::Locale { german: true, country: "DE".into() };
        enrich::run(&db, &loc, cache::DAY).unwrap();
        let mut sections = serde_json::Map::new();
        for (name, k) in [
            ("forYou", Kind::ForYou),
            ("popular", Kind::Popular),
            ("new", Kind::New),
            ("upcoming", Kind::Upcoming),
            ("upcomingForYou", Kind::UpcomingForYou),
            ("similar", Kind::Similar),
            ("newGenres", Kind::NewGenres),
            ("random", Kind::Random),
        ] {
            sections.insert(name.into(), json!(recommend::section(&db, k, &loc).unwrap()));
        }
        let catalog = catalog::list(&db).unwrap();
        let wish = catalog.iter().find(|e| e.wish.is_some()).unwrap();
        let store = wish.store.clone().expect("Shop-Angaben zur Wunschliste");
        let extras = json!({
            "offers": stores::offers(&db, &wish.name, Some(&store), &loc),
            "art": { "cover": null, "hero": null, "logo": null, "icon": null },
            "similar": recommend::similar(&db, &store, &Default::default(), &loc).unwrap().0.into_iter().take(12).collect::<Vec<_>>(),
        });

        let base = std::env::temp_dir().join(format!("dc-fixture-{}", std::process::id()));
        demo::seed(&base).unwrap();
        let mut infos: Vec<Value> = Vec::new();
        let mut views = serde_json::Map::new();
        let all = targets::all(&db, &demo::dirs(&base), &demo::instances(&base)).unwrap();
        for t in &all {
            let id = profiles::create(&db, t, "Mein Hof").unwrap();
            profiles::activate(&db, t, id, profiles::Unsaved::Discard, &|_, _| Ok(())).unwrap();
            let items = mods::list(&db, t).unwrap();
            let issues = conflicts::find(t, &items);
            let mut info = json!(t);
            for (k, v) in [
                ("exists", json!(true)),
                ("count", json!(items.len())),
                ("enabled", json!(items.iter().filter(|m| m.enabled).count())),
                ("size", json!(items.iter().map(|m| m.size).sum::<u64>())),
                ("sure", json!(issues.iter().filter(|i| i.level == conflicts::Level::Sure).count())),
                ("profile", json!("Mein Hof")),
            ] {
                info[k] = v;
            }
            infos.push(info);
            views.insert(t.key.clone(), json!({ "target": t, "exists": true, "running": false, "issues": issues, "profiles": profiles::all(&db, t, &items).unwrap(), "mods": items }));
        }
        let (farm, mc) = (&all[0], &all[1]);
        let farm_mods = mods::list(&db, farm).unwrap();
        let mut incoming = Vec::new();
        for (i, f) in ["FS25_DemoZaun.zip", "FS25_DemoHofsilo.zip"].iter().enumerate() {
            let stage = base.join(format!("stage{i}"));
            std::fs::create_dir_all(&stage).unwrap();
            incoming.extend(install::inspect(farm, &base.join("Zum Installieren").join(f), &stage, &farm_mods, &Default::default()).unwrap());
        }
        let backups = base.join("Backups");
        backup::create(&backups, farm, &farm_mods.iter().collect::<Vec<_>>(), "Vor dem Umbau", "manual", &|_, _| {}).unwrap();
        let out = json!({
            "games": db::games::list(&db).unwrap(),
            "catalog": catalog,
            "sections": sections,
            "tags": recommend::tag_names(&db, &loc).unwrap(),
            "browse": steam::query(&steam::Query { sort: Some(steam::Sort::Popular), count: 60, ..Default::default() }, &loc).unwrap().0,
            "extras": extras,
            "targets": infos,
            "views": views,
            "preview": { "id": "x", "items": incoming, "failed": [] },
            "backups": { "dir": backups.display().to_string(), "items": backup::all(&backups) },
            "hits": modrinth::search(mc, "minimap", 0, &[]).unwrap(),
        });
        if let Some(to) = std::env::var_os("DARKCORE_FIXTURE") {
            std::fs::write(to, serde_json::to_string(&out).unwrap()).unwrap();
        }
        let _ = std::fs::remove_dir_all(base);
    }
}
