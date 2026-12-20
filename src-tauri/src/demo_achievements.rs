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
use chrono::{DateTime, Duration, Local, NaiveDate, TimeZone, Utc};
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
        expected: &["games-3", "games-10", "sessions-10"],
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
        id: "all",
        title: "Alles freischalten (28 Erfolge)",
        expected: &[
            "game-10", "game-50", "game-100", "game-250", "total-25", "total-100", "total-500", "total-1000", "games-3", "games-10",
            "games-25", "sessions-10", "sessions-50", "sessions-250", "streak-3", "streak-7", "streak-14", "streak-30", "launchers-2",
            "launchers-3", "launchers-5", "completed-1", "completed-5", "completed-10", "hidden-1", "hidden-2", "hidden-3", "hidden-4",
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
            others.iter().take(10).try_for_each(|g| games::set_backlog(b.db, *g, Some("completed"), None))
        },
    },
];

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

    fn play(&self, game: i64, days_ago: i64, hour: i64, mins: i64, active_mins: Option<i64>) -> AppResult<()> {
        self.play_at(game, self.at(days_ago, hour), mins, active_mins)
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
    db.with(|c| c.execute_batch("DELETE FROM play_sessions; DELETE FROM ach_unlocks; DELETE FROM games;"))?;
    db::settings::set(db, "achievements.showcase", "[]")
}

/// Szenario auf leerem Stand anwenden. Gibt die IDs der freigeschalteten Erfolge zurück.
fn apply(db: &Database, s: &Scenario) -> AppResult<Vec<&'static str>> {
    clear(db)?;
    (s.build)(&Builder { db, today: Local::now().date_naive() })?;
    achievements::sync(db)?;
    Ok(achievements::list(db)?.into_iter().filter(|a| a.unlocked_at.is_some()).map(|a| a.id).collect())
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
    let names = |ids: &[&'static str]| ids.iter().map(|id| achievements::name_of(id)).collect();
    SCENARIOS
        .iter()
        .map(|s| {
            let got = apply(&db, s)?;
            Ok(CheckResult { id: s.id, title: s.title, ok: got == s.expected, expected: names(s.expected), unlocked: names(&got) })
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
    let names: Vec<_> = apply(&db, s)?.into_iter().map(achievements::name_of).collect();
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
    crate::tracker::notify_ended(&app, vec![("Elden Ring".into(), 95 * 60)], unlocked, false);
    Ok(())
}

/// Ursprüngliche Beispieldaten wiederherstellen.
#[tauri::command]
pub async fn demo_restore(app: AppHandle, db: State<'_, Database>) -> AppResult<()> {
    demo_only(&app)?;
    clear(&db)?;
    db.with(|c| c.execute("DELETE FROM music_plays", []))?;
    crate::demo::seed(&db, Utc::now())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_scenario_unlocks_exactly_what_it_promises() {
        for r in check_all().unwrap() {
            assert!(r.ok, "{}: erwartet {:?}, bekommen {:?}", r.id, r.expected, r.unlocked);
        }
    }
}
