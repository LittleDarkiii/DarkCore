//! Prüffeld für die Erfolge – **nur in der Demo-Version** (Kennung `com.darkcore.demo`).
//!
//! Jedes Szenario legt Spielsitzungen an und lässt sie durch die echte Berechnung laufen. Damit lässt sich ohne
//! Spielen prüfen, ob genau die erwarteten Erfolge entstehen – und dass bloßes Laufenlassen nichts bringt.
//! Alle Befehle verweigern in der echten App die Arbeit, weil sie Daten löschen.

use crate::achievements::{self, EVENT_CHANGED};
use crate::db::games::{self, GameInput};
use crate::db::sessions::{self, iso};
use crate::db::{self, Database};
use crate::error::{AppError, AppResult};
use crate::ranks;
use chrono::{DateTime, Datelike, Duration, Local, NaiveDate, TimeZone, Utc};
use rusqlite::params;
use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

/// Leuchtet im Mini-Modus auf, auch ohne laufendes Spiel (nur Demo)
const EVENT_PREVIEW: &str = "achievements://preview";

struct Scenario {
    id: &'static str,
    title: &'static str,
    /// Genau diese Erfolge müssen entstehen, keiner mehr
    expected: &'static [&'static str],
    build: fn(&Builder) -> AppResult<()>,
}

/// Ein Nutzer, der CORE wirklich erreicht hat – geprüft wird hier der Rang statt der einzelnen Erfolge
const CORE_SCENARIO: &str = "core";

const SCENARIOS: &[Scenario] = &[
    Scenario {
        id: "hours",
        title: "12 Stunden in einem Spiel an 3 Tagen",
        expected: &["game-10", "streak-3"],
        build: |b| {
            let g = b.game("Elden Ring", "steam")?;
            (1..=3).try_for_each(|d| b.play(g, d, 18, 240, None))
        },
    },
    Scenario {
        id: "streak",
        title: "7 Tage hintereinander je 20 Minuten",
        expected: &["streak-3", "streak-7"],
        build: |b| {
            let g = b.game("Elden Ring", "steam")?;
            (1..=7).try_for_each(|d| b.play(g, d, 18, 20, None))
        },
    },
    Scenario {
        id: "games",
        title: "10 verschiedene Spiele je 30 Minuten",
        expected: &["games-3", "games-10", "sessions-10", "library-10"],
        build: |b| (0..10).try_for_each(|i| b.play(b.game(&format!("Testspiel {}", i + 1), "steam")?, 2 * i + 1, 18, 30, None)),
    },
    Scenario {
        id: "launchers",
        title: "Spiele aus Steam, Epic und CurseForge",
        expected: &["games-3", "launchers-2", "launchers-3"],
        build: |b| {
            let games = [("Hades II", "steam"), ("Rocket League", "epic"), ("Minecraft", "curseforge")];
            games.iter().zip(0..).try_for_each(|((name, source), i)| b.play(b.game(name, source)?, 2 * i + 1, 18, 30, None))
        },
    },
    Scenario {
        id: "completed",
        title: "Spiel mit 2,5 Stunden durchgespielt",
        expected: &["completed-1"],
        build: |b| {
            let g = b.game("Hollow Knight", "steam")?;
            b.play(g, 1, 18, 150, None)?;
            games::set_backlog(b.db, g, Some("completed"), None)
        },
    },
    Scenario {
        id: "night",
        title: "Versteckt: 5-mal nach Mitternacht losgespielt",
        expected: &["hidden-1"],
        build: |b| {
            let g = b.game("Sekiro", "steam")?;
            (0..5).try_for_each(|i| b.play(g, 2 * i + 1, 1, 30, None))
        },
    },
    Scenario {
        id: "early",
        title: "Versteckt: 5-mal früh morgens losgespielt",
        expected: &["hidden-2"],
        build: |b| {
            let g = b.game("Stardew Valley", "steam")?;
            (0..5).try_for_each(|i| b.play(g, 2 * i + 1, 6, 30, None))
        },
    },
    Scenario {
        id: "comeback",
        title: "Versteckt: nach 99 Tagen Pause zurück",
        expected: &["hidden-3"],
        build: |b| {
            let g = b.game("The Witcher 3", "gog")?;
            b.play(g, 100, 18, 60, None)?;
            b.play(g, 1, 18, 60, None)
        },
    },
    Scenario {
        id: "variety",
        title: "Versteckt: 3 Spiele an einem Tag",
        expected: &["games-3", "hidden-4"],
        build: |b| (0..3).try_for_each(|i| b.play(b.game(&format!("Testspiel {}", i + 1), "steam")?, 1, 12 + 2 * i, 30, None)),
    },
    Scenario {
        id: "christmas",
        title: "Versteckt: am 25.12. eine halbe Stunde gespielt",
        expected: &["hidden-5"],
        build: |b| b.play_at(b.game("Stardew Valley", "steam")?, b.on(12, 25, 15), 30, None),
    },
    Scenario {
        id: "newyear",
        title: "Versteckt: ins neue Jahr hineingespielt",
        expected: &["hidden-6"],
        build: |b| b.play_at(b.game("Rocket League", "epic")?, b.on(12, 31, 23), 90, None),
    },
    Scenario {
        id: "holidays-missed",
        title: "Am 23.12., 27.12. und 30.12. gespielt",
        expected: &[],
        build: |b| {
            let g = b.game("Stardew Valley", "steam")?;
            [23, 27, 30].into_iter().try_for_each(|d| b.play_at(g, b.on(12, d, 15), 60, None))
        },
    },
    Scenario {
        id: "idle",
        title: "Laufen gelassen: 20 Tage je 8 Stunden, nur 5 Minuten davon aktiv",
        expected: &[],
        build: |b| {
            let g = b.game("Elden Ring", "steam")?;
            (1..=20).try_for_each(|d| b.play(g, d, 12, 480, Some(5)))
        },
    },
    Scenario {
        id: "nonstop",
        title: "Laufen gelassen: 72 Stunden am Stück",
        expected: &[],
        build: |b| b.play(b.game("Elden Ring", "steam")?, 4, 12, 72 * 60, None),
    },
    Scenario {
        id: "restarts",
        title: "Spiel 20-mal neu gestartet",
        expected: &[],
        build: |b| {
            let g = b.game("Elden Ring", "steam")?;
            (0..20).try_for_each(|i| b.play_at(g, b.at(1, 10) + Duration::minutes(20 * i), 18, None))
        },
    },
    Scenario {
        id: "manual",
        title: "100 Stunden von Hand eingetragen",
        expected: &[],
        build: |b| {
            let g = b.game("Elden Ring", "steam")?;
            (2..=6).try_for_each(|d| sessions::add_manual(b.db, g, b.at(d, 0), 20 * 3600, "", Utc::now()).map(|_| ()))
        },
    },
    Scenario {
        id: "music-artist",
        title: "Musik: 12 Stunden Sleep Token an 4 Tagen",
        expected: &["album-5", "artist-10"],
        build: |b| {
            (1..=4).try_for_each(|d| (0..36).try_for_each(|i| b.listen(&format!("Song {}", i % 6), "Sleep Token", "Even In Arcadia", d, 10 * 60 + 5 * i, 5, None)))
        },
    },
    Scenario {
        id: "music-streak",
        title: "Musik: 7 Tage hintereinander je 20 Minuten",
        expected: &["music-streak-7"],
        build: |b| (1..=7).try_for_each(|d| b.listen("Emergence", "Sleep Token", "Even In Arcadia", d, 18 * 60, 20, None)),
    },
    Scenario {
        id: "music-artists",
        title: "Musik: 50 verschiedene Künstler",
        expected: &["artists-50"],
        build: |b| (0..50).try_for_each(|i| b.listen("Song", &format!("Künstler {}", i + 1), "", 2 * (i / 5) + 1, 18 * 60 + 12 * (i % 5), 12, None)),
    },
    Scenario {
        id: "music-loop",
        title: "Musik: ein Song 10 Tage lang je 10 Stunden in Dauerschleife",
        expected: &["music-hidden-1", "music-streak-7", "song-50"],
        build: |b| (1..=10).try_for_each(|d| (0..150).try_for_each(|i| b.listen("Loop", "Sleep Token", "", d, 10 * 60 + 4 * i, 4, None))),
    },
    Scenario {
        id: "music-gaming",
        title: "Musik: 25 Stunden beim Zocken",
        expected: &["music-gaming-25"],
        build: |b| {
            let g = b.game("Elden Ring", "steam")?;
            (0..10).try_for_each(|d| {
                (0..30).try_for_each(|i| b.listen(&format!("Song {}", i % 12), &format!("Künstler {}", i % 6), &format!("Album {}", i % 6), 2 * d + 1, 18 * 60 + 5 * i, 5, Some(g)))
            })
        },
    },
    Scenario {
        id: "music-night",
        title: "Musik, versteckt: 5 Nächte",
        expected: &["music-hidden-2"],
        build: |b| (0..5).try_for_each(|i| b.listen(&format!("Song {i}"), "Sleep Token", "", 2 * i + 1, 60, 20, None)),
    },
    Scenario {
        id: "music-all",
        title: "Musik: 260 Tage mit fast allem (37 Erfolge)",
        expected: &[
            "music-total-50", "music-total-250", "music-total-500", "music-total-1000", "music-total-2500", "music-days-30", "music-days-100",
            "music-days-250", "artist-10", "artist-50", "artist-100", "artist-250", "music-months-3", "music-months-6", "album-5", "album-25",
            "album-50", "album-100", "song-50", "song-200", "song-500", "artists-50", "artists-250", "artists-500", "songs-100", "songs-500",
            "music-streak-7", "music-streak-30", "music-streak-100", "music-gaming-25", "music-gaming-100", "music-gaming-250",
            "music-hidden-1", "music-hidden-2", "music-hidden-4", "collection-10", "collection-25",
        ],
        build: |b| {
            let g = b.game("Elden Ring", "steam")?;
            b.bulk(|b| {
                for d in 1..=260 {
                    if d <= 5 {
                        b.listen("Nachtsong", "Nachtband", "", d, 60, 20, None)?;
                    }
                    // Lieblingssong 10-mal, dann das Album (zusammen 2 Std. 40 Min.)
                    (0..10).try_for_each(|i| b.listen("Emergence", "Sleep Token", "Even In Arcadia", d, 8 * 60 + 4 * i, 4, None))?;
                    (0..6).try_for_each(|i| b.listen(&format!("Track {i}"), "Sleep Token", "Even In Arcadia", d, 9 * 60 + 20 * i, 20, None))?;
                    // Zwei neue Künstler pro Tag
                    (0..2).try_for_each(|i| b.listen("Song", &format!("Neu {d}-{i}"), "", d, 11 * 60 + 12 * i, 12, None))?;
                    // Rest des Tages beim Zocken
                    (0..14).try_for_each(|i| b.listen(&format!("Game {}", i % 7), &format!("Band {}", i % 5), "", d, 12 * 60 + 30 * i, 30, Some(g)))?;
                }
                Ok(())
            })
        },
    },
    Scenario {
        id: "all",
        title: "Spiele: 160 Tage mit fast allem (47 Erfolge)",
        expected: &[
            "game-10", "game-50", "game-100", "game-250", "game-500", "total-25", "total-100", "total-250", "total-500", "total-1000",
            "games-3", "games-10", "games-25", "fresh-3", "fresh-6", "sessions-10", "sessions-50", "sessions-250", "days-30", "days-100",
            "streak-3", "streak-7", "streak-14", "streak-30", "streak-60", "weeks-4", "weeks-12", "weekend-5", "afterwork-10", "afterwork-50",
            "library-10", "launchers-2", "launchers-3", "launchers-5", "completed-1", "completed-5", "completed-10", "hidden-1", "hidden-2",
            "hidden-3", "hidden-4", "hidden-5", "hidden-6", "hidden-8", "hidden-11", "collection-10", "collection-25",
        ],
        build: |b| {
            let sources = ["steam", "epic", "gog", "ubisoft", "ea"];
            let main = b.game("Elden Ring", "steam")?;
            let back = b.game("The Witcher 3", "gog")?;
            let others = (0..25)
                .map(|i| b.game(&format!("Testspiel {}", i + 1), sources[i % sources.len()]))
                .collect::<AppResult<Vec<_>>>()?;
            for d in 1..=160 {
                b.play(main, d, 13, 240, None)?;
                b.play(others[d as usize % others.len()], d, 18, 240, None)?;
            }
            for d in 1..=5 {
                b.play(others[d as usize + 10], d, 1, 40, None)?;
                b.play(others[d as usize + 10], d, 6, 30, None)?;
            }
            b.play(back, 260, 18, 60, None)?;
            b.play(back, 10, 23, 30, None)?;
            b.play_at(back, b.on(12, 25, 15), 30, None)?;
            b.play_at(back, b.on(12, 31, 23), 90, None)?;
            others.iter().take(10).try_for_each(|g| games::set_backlog(b.db, *g, Some("completed"), None))
        },
    },
    Scenario {
        id: "genres",
        title: "Drei Genres: Rollenspiel, Rennspiel, Horror",
        expected: &["games-3", "genres-3"],
        build: |b| {
            ["RPG", "Racing", "Horror"].iter().zip(0..).try_for_each(|(genre, i)| {
                let input = GameInput { name: format!("Testspiel {genre}"), categories: vec![(*genre).into()], ..Default::default() };
                b.play(games::create(b.db, input)?, 2 * i + 1, 18, 30, None)
            })
        },
    },
    Scenario {
        id: "long",
        title: "Einmal 3 Stunden am Stück aktiv gespielt",
        expected: &["long-1"],
        build: |b| b.play(b.game("Baldur's Gate 3", "steam")?, 1, 17, 200, Some(185)),
    },
    Scenario {
        id: "perfect",
        title: "Durchgespielt und als 100 % geschafft markiert",
        expected: &["completed-1", "perfect-1"],
        build: |b| {
            let g = b.game("Hollow Knight", "steam")?;
            b.play(g, 1, 18, 150, None)?;
            games::set_backlog(b.db, g, Some("completed"), None)?;
            games::set_perfect(b.db, g, true)
        },
    },
    Scenario {
        id: "perfect-unplayed",
        title: "100 % markiert, aber nur 20 Minuten gespielt",
        expected: &[],
        build: |b| {
            let g = b.game("Hollow Knight", "steam")?;
            b.play(g, 1, 18, 20, None)?;
            games::set_backlog(b.db, g, Some("completed"), None)?;
            games::set_perfect(b.db, g, true)
        },
    },
    Scenario {
        id: "library-manual",
        title: "40 Spiele von Hand hinzugefügt, keins gespielt",
        expected: &[],
        build: |b| (0..40).try_for_each(|i| games::create(b.db, GameInput { name: format!("Eintrag {i}"), ..Default::default() }).map(|_| ())),
    },
    Scenario {
        id: "halloween",
        title: "Versteckt: am 31.10. gespielt",
        expected: &["hidden-7"],
        build: |b| b.play_at(b.game("Phasmophobia", "steam")?, b.on(10, 31, 20), 45, None),
    },
    Scenario {
        id: CORE_SCENARIO,
        title: "Rang CORE über die echte Berechnung (rund drei Jahre Spielzeit und Musik)",
        expected: &[],
        build: build_core,
    },
];

/// Drei Jahre im Zeitraffer: viele Spiele, feste Gewohnheiten, Musik und DARKCORE-Nutzung.
fn build_core(b: &Builder) -> AppResult<()> {
    const DAYS: i64 = 1100;
    const NAMES: [&str; 12] = [
        "Elden Ring", "Baldur's Gate 3", "Hades II", "The Witcher 3", "Cyberpunk 2077", "Stardew Valley", "Forza Horizon 5", "Resident Evil 4", "Civilization VI",
        "Portal 2", "Rocket League", "Minecraft",
    ];
    const GENRES: [&str; 16] = [
        "RPG", "Strategie", "Roguelike", "Souls-like", "Action", "Simulation", "Racing", "Horror", "Aufbau", "Puzzle", "Sport", "Sandbox", "Shooter", "Survival",
        "Adventure", "MMO",
    ];
    let sources = ["steam", "epic", "gog", "ubisoft", "ea", "riot"];
    let list = (0..56usize)
        .map(|i| {
            let name = NAMES.get(i).map_or_else(|| format!("Spiel {}", i + 1), |n| (*n).to_string());
            let id = games::create(b.db, GameInput { name, categories: vec![GENRES[i % GENRES.len()].into()], ..Default::default() })?;
            games::set_origin(b.db, id, sources[i % sources.len()], &format!("demo-{id}"))?;
            Ok(id)
        })
        .collect::<AppResult<Vec<_>>>()?;
    b.bulk(|b| {
        for d in (1..=DAYS).rev() {
            let day = DAYS - d;
            // Lieblingsspiel und dazu ein wechselndes, abends; alle paar Tage auch nachts oder früh
            b.play(list[0], d, 18, 150, Some(140))?;
            let other = list[1 + (day / 14) as usize % (list.len() - 1)];
            b.play(other, d, [21, 14, 20, 21, 11, 21, 16][(day % 7) as usize], if day % 7 == 4 { 200 } else { 100 }, Some(if day % 7 == 4 { 190 } else { 95 }))?;
            if day % 45 < 24 {
                b.play(list[(day % 12) as usize], d, day % 24, 20, Some(20))?;
            }
            for i in 0..6 {
                let artist = (day / 6 + i * i) % 260;
                b.listen(&format!("Song {}", (day / 3 + i) % 700), &format!("Künstler {artist}"), &format!("Album {artist}"), d, 18 * 60 + 25 * i, 25, Some(list[0]))?;
            }
            for (i, area) in achievements::AREAS.iter().enumerate() {
                if day % 60 == 0 || i < 1 + (day % 4) as usize {
                    let at = b.at(d, 17);
                    let local = b.today - Duration::days(d);
                    b.db.with(|c| c.execute("INSERT OR IGNORE INTO app_use (day, area, first_at) VALUES (?1, ?2, ?3)", params![local.to_string(), area, iso(at)]))?;
                }
            }
        }
        Ok(())
    })?;
    for (i, g) in list.iter().skip(1).take(26).enumerate() {
        games::set_backlog(b.db, *g, Some("completed"), None)?;
        if i < 10 {
            games::set_perfect(b.db, *g, true)?;
        }
    }
    Ok(())
}

struct Builder<'a> {
    db: &'a Database,
    today: NaiveDate,
}

impl Builder<'_> {
    fn game(&self, name: &str, source: &str) -> AppResult<i64> {
        let id = games::create(self.db, GameInput { name: name.into(), ..Default::default() })?;
        games::set_origin(self.db, id, source, &format!("demo-{id}"))?;
        Ok(id)
    }

    /// Zeitpunkt vor `days_ago` Tagen, zur vollen Stunde (lokale Zeit)
    fn at(&self, days_ago: i64, hour: i64) -> DateTime<Utc> {
        let day = (self.today - Duration::days(days_ago)).and_hms_opt(hour as u32, 0, 0).expect("gültige Stunde");
        Local.from_local_datetime(&day).earliest().map_or_else(|| Utc.from_utc_datetime(&day), |t| t.with_timezone(&Utc))
    }

    /// Fester Kalendertag im Vorjahr (für die Feiertage), zur vollen Stunde
    fn on(&self, month: u32, day: u32, hour: i64) -> DateTime<Utc> {
        let date = NaiveDate::from_ymd_opt(self.today.year() - 1, month, day).expect("gültiges Datum");
        self.at((self.today - date).num_days(), hour)
    }

    fn play(&self, game: i64, days_ago: i64, hour: i64, mins: i64, active_mins: Option<i64>) -> AppResult<()> {
        self.play_at(game, self.at(days_ago, hour), mins, active_mins)
    }

    /// Gehörter Song: `days_ago`, Beginn in Minuten nach Mitternacht (lokale Zeit)
    #[allow(clippy::too_many_arguments)]
    fn listen(&self, title: &str, artist: &str, album: &str, days_ago: i64, minute: i64, mins: i64, game: Option<i64>) -> AppResult<()> {
        let start = self.at(days_ago, 0) + Duration::minutes(minute);
        self.db.with(|c| {
            c.execute(
                "INSERT INTO music_plays (title, artist, album, started_at, listened_secs, duration_secs, game_id, source)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?5, ?6, 'Spotify')",
                params![title, artist, album, iso(start), mins * 60, game],
            )
        })?;
        Ok(())
    }

    /// Viele Einträge auf einmal (eine Transaktion statt Tausender einzelner Schreibvorgänge)
    fn bulk(&self, f: impl FnOnce(&Self) -> AppResult<()>) -> AppResult<()> {
        self.db.with(|c| c.execute_batch("BEGIN"))?;
        let result = f(self);
        self.db.with(|c| c.execute_batch(if result.is_ok() { "COMMIT" } else { "ROLLBACK" }))?;
        result
    }

    fn play_at(&self, game: i64, start: DateTime<Utc>, mins: i64, active_mins: Option<i64>) -> AppResult<()> {
        self.db.with(|c| {
            c.execute(
                "INSERT INTO play_sessions (game_id, started_at, ended_at, duration_secs, source, active_secs)
                 VALUES (?1, ?2, ?3, ?4, 'tracked', ?5)",
                params![game, iso(start), iso(start + Duration::minutes(mins)), mins * 60, active_mins.map(|m| m * 60)],
            )
        })?;
        Ok(())
    }
}

fn clear(db: &Database) -> AppResult<()> {
    db.with(|c| c.execute_batch("DELETE FROM play_sessions; DELETE FROM music_plays; DELETE FROM ach_unlocks; DELETE FROM games;
             DELETE FROM rank_awards; DELETE FROM rank_steps; DELETE FROM app_use; DELETE FROM quiz_runs;"))?;
    db::settings::set(db, "achievements.showcase", "[]")
}

/// Szenario auf leerem Stand anwenden. Gibt die IDs der freigeschalteten Erfolge zurück.
fn apply(db: &Database, s: &Scenario, today: NaiveDate) -> AppResult<Vec<&'static str>> {
    clear(db)?;
    (s.build)(&Builder { db, today })?;
    Ok(achievements::sync_and_list(db)?.into_iter().filter(|a| a.unlocked_at.is_some()).map(|a| a.id).collect())
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CheckResult {
    id: &'static str,
    title: &'static str,
    ok: bool,
    expected: Vec<&'static str>,
    unlocked: Vec<&'static str>,
}

/// Alle Szenarien in einer Datenbank im Arbeitsspeicher durchrechnen – die Demo-Daten bleiben unberührt.
fn check_all() -> AppResult<Vec<CheckResult>> {
    let db = Database::open_in_memory()?;
    // Fester Tag: Sonst lägen rund um Weihnachten auch andere Szenarien in den Feiertagen
    let today = NaiveDate::from_ymd_opt(2026, 6, 15).expect("gültiges Datum");
    let names = |ids: &[&'static str]| ids.iter().map(|id| achievements::name_of(id)).collect();
    SCENARIOS
        .iter()
        .map(|s| {
            let got = apply(&db, s, today)?;
            if s.id == CORE_SCENARIO {
                let rank = ranks::state(&db)?;
                let label = ranks::label(rank.step as usize);
                return Ok(CheckResult {
                    id: s.id,
                    title: s.title,
                    ok: rank.step as usize == ranks::CORE,
                    expected: vec![ranks::NAMES[8]],
                    unlocked: vec![ranks::NAMES.iter().find(|n| label.starts_with(**n)).copied().unwrap_or("")],
                });
            }
            let (mut a, mut e) = (got.clone(), s.expected.to_vec());
            a.sort_unstable();
            e.sort_unstable();
            Ok(CheckResult { id: s.id, title: s.title, ok: a == e, expected: names(s.expected), unlocked: names(&got) })
        })
        .collect()
}

fn demo_only(app: &AppHandle) -> AppResult<()> {
    if app.config().identifier == crate::demo::DEMO_IDENTIFIER {
        Ok(())
    } else {
        Err(AppError::Invalid("Nur in der Demo-Version verfügbar".into()))
    }
}

#[tauri::command]
pub async fn demo_check(app: AppHandle) -> AppResult<Vec<CheckResult>> {
    demo_only(&app)?;
    check_all()
}

/// Szenario in der Demo ausführen (ersetzt deren Spiele und Sitzungen). Gibt die neuen Erfolge zurück.
#[tauri::command]
pub async fn demo_run(app: AppHandle, db: State<'_, Database>, id: String) -> AppResult<Vec<&'static str>> {
    demo_only(&app)?;
    let s = SCENARIOS.iter().find(|s| s.id == id).ok_or_else(|| AppError::NotFound(id))?;
    let names: Vec<_> = apply(&db, s, Local::now().date_naive())?.into_iter().map(achievements::name_of).collect();
    let _ = app.emit(EVENT_CHANGED, &names);
    if !names.is_empty() {
        let _ = app.emit(EVENT_PREVIEW, &names);
    }
    Ok(names)
}

/// „Spiel beendet“: die echte Mitteilung mit den noch nicht gemeldeten Erfolgen.
#[tauri::command]
pub async fn demo_game_ended(app: AppHandle, db: State<'_, Database>) -> AppResult<()> {
    demo_only(&app)?;
    let unlocked = achievements::take_unnotified(&db)?;
    crate::tracker::notify_ended(&app, vec![("Elden Ring".into(), 95 * 60)], unlocked, ranks::take_unnotified(&db)?, false);
    Ok(())
}

/// Ursprüngliche Beispieldaten wiederherstellen.
#[tauri::command]
pub async fn demo_restore(app: AppHandle, db: State<'_, Database>) -> AppResult<()> {
    demo_only(&app)?;
    clear(&db)?;
    crate::demo::seed(&db, Utc::now())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Echte Berechnung als JSON für die Vorschau im Browser (`?mock`), einmal die Demo und einmal CORE:
    /// `DARKCORE_RANK_FIXTURE=<Datei> cargo test --lib live_rank_fixture -- --ignored`
    #[test]
    #[ignore = "schreibt eine Datei"]
    fn live_rank_fixture() {
        use serde_json::json;
        let today = Local::now().date_naive();
        let snap = |db: &Database| {
            json!({
                "achievements": achievements::list(db).unwrap(),
                "rank": ranks::state(db).unwrap(),
                "core": ranks::core_dna(db, Local::now()).unwrap(),
                "games": games::list(db).unwrap(),
            })
        };
        let db = Database::open_in_memory().unwrap();
        crate::demo::seed(&db, Utc::now()).unwrap();
        achievements::sync(&db).unwrap();
        let demo = snap(&db);
        apply(&db, SCENARIOS.iter().find(|s| s.id == CORE_SCENARIO).unwrap(), today).unwrap();
        let out = json!({ "demo": demo, "core": snap(&db) });
        std::fs::write(std::env::var("DARKCORE_RANK_FIXTURE").unwrap(), out.to_string()).unwrap();
    }

    #[test]
    fn every_scenario_unlocks_exactly_what_it_promises() {
        let bad: Vec<_> = check_all().unwrap().into_iter().filter(|r| !r.ok).collect();
        for r in &bad {
            println!("{}: erwartet {:?}, bekommen {:?}", r.id, r.expected, r.unlocked);
        }
        assert!(bad.is_empty());
    }
}
