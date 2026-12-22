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

/// Beim ersten Start der Demo Beispieldaten anlegen (nur wenn noch keine Spiele da sind).
pub fn seed_if_demo(identifier: &str, db: &Database) -> AppResult<()> {
    if identifier != DEMO_IDENTIFIER || db::settings::get(db, SEEDED)?.is_some() || !db::games::list(db)?.is_empty() {
        return Ok(());
    }
    seed(db, Utc::now())?;
    db::settings::set(db, SEEDED, "1")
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
    }
}
