//! Rangsystem: IRON 1 bis IMMORTAL 3 und CORE, allein aus den freigeschalteten Erfolgen.
//!
//! - Jeder Erfolg bringt **einmal** Rangpunkte (`Def::rp`). Sie stehen danach im Punktebuch `rank_awards`,
//!   unabhängig davon, ob Spiele, Sitzungen oder der Erfolg selbst später verschwinden.
//! - Ein Rang geht nie verloren: `rank_steps` hält jede erreichte Stufe fest, die höchste gilt.
//! - Punkte und Aufstiege entstehen in derselben Transaktion wie die Freischaltung.
//!
//! Berechnung und Eichung sind in docs/RANKS.md erklärt.

use crate::achievements;
use crate::db::sessions::{self, iso};
use crate::db::Database;
use crate::error::AppResult;
use chrono::{DateTime, Duration, Local, Timelike, Utc};
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use std::collections::HashMap;

pub const NAMES: [&str; 9] = ["IRON", "BRONZE", "SILVER", "GOLD", "PLATINUM", "DIAMOND", "ASCENDANT", "IMMORTAL", "CORE"];

/// Nötige Punkte je Stufe: 3 Divisionen je Rang, zuletzt CORE. Die Abstände wachsen von Stufe zu Stufe.
pub const STEPS: [i64; 25] = [
    0, 30, 60, // IRON
    100, 150, 210, // BRONZE
    280, 360, 450, // SILVER
    550, 660, 780, // GOLD
    910, 1050, 1200, // PLATINUM
    1360, 1530, 1710, // DIAMOND
    1900, 2100, 2310, // ASCENDANT
    2530, 2760, 3000, // IMMORTAL
    3300, // CORE
];
pub const CORE: usize = STEPS.len() - 1;

/// Stufe für diese Punkte (0 = IRON 1)
pub fn step_for(rp: i64) -> usize {
    STEPS.iter().rposition(|n| rp >= *n).unwrap_or(0)
}

/// „GOLD 2“ bzw. „CORE“
pub fn label(step: usize) -> String {
    let name = NAMES[(step / 3).min(NAMES.len() - 1)];
    if step >= CORE { name.into() } else { format!("{name} {}", step % 3 + 1) }
}

/// Punkte für alles Freigeschaltete eintragen und einen Aufstieg festhalten. Mehrere Stufen auf einmal
/// ergeben **einen** Aufstieg. Mehrfach aufrufen ändert nichts.
pub fn award(c: &Connection, now: DateTime<Utc>) -> rusqlite::Result<()> {
    let at = iso(now);
    let mut open = c.prepare("SELECT id FROM ach_unlocks WHERE id NOT IN (SELECT ach_id FROM rank_awards)")?;
    let ids = open.query_map([], |r| r.get::<_, String>(0))?.collect::<rusqlite::Result<Vec<_>>>()?;
    for d in achievements::catalog().iter().filter(|d| ids.iter().any(|id| id == d.id)) {
        c.execute("INSERT OR IGNORE INTO rank_awards (ach_id, rp, awarded_at) VALUES (?1, ?2, ?3)", params![d.id, d.rp(), at])?;
    }
    let rp = total(c)?;
    let step = step_for(rp) as i64;
    let best: Option<i64> = c.query_row("SELECT MAX(step) FROM rank_steps", [], |r| r.get(0))?;
    if best.is_none_or(|b| step > b) {
        // Wer bei null anfängt, startet still in IRON 1; alles andere wird gefeiert
        let quiet = best.is_none() && step == 0;
        c.execute("INSERT INTO rank_steps (step, rp, reached_at, notified, seen) VALUES (?1, ?2, ?3, ?4, ?4)", params![step, rp, at, quiet])?;
    }
    Ok(())
}

fn total(c: &Connection) -> rusqlite::Result<i64> {
    c.query_row("SELECT COALESCE(SUM(rp), 0) FROM rank_awards", [], |r| r.get(0))
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Reached {
    pub step: i64,
    pub rp: i64,
    pub reached_at: String,
}

/// Noch nicht gezeigter Aufstieg. `from` = None: erste Einstufung aus den bisherigen Erfolgen.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Promotion {
    pub from: Option<i64>,
    pub to: i64,
    /// Punkte seit der zuletzt gezeigten Stufe
    pub gained: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RankState {
    pub rp: i64,
    /// Höchste je erreichte Stufe – das ist zugleich der aktuelle Rang
    pub step: i64,
    pub steps: [i64; 25],
    pub history: Vec<Reached>,
    pub promotion: Option<Promotion>,
}

pub fn state(db: &Database) -> AppResult<RankState> {
    db.with(|c| {
        let rp = total(c)?;
        let mut stmt = c.prepare("SELECT step, rp, reached_at, seen FROM rank_steps ORDER BY step")?;
        let rows = stmt.query_map([], |r| Ok((Reached { step: r.get(0)?, rp: r.get(1)?, reached_at: r.get(2)? }, r.get::<_, bool>(3)?)))?;
        let rows = rows.collect::<rusqlite::Result<Vec<_>>>()?;
        let last_seen = rows.iter().rfind(|r| r.1).map(|r| &r.0);
        let promotion = rows.last().filter(|r| !r.1).map(|(to, _)| Promotion {
            from: last_seen.map(|r| r.step),
            to: to.step,
            gained: rp - last_seen.map_or(0, |r| r.rp),
        });
        Ok(RankState { rp, step: rows.last().map_or(0, |r| r.0.step), steps: STEPS, promotion, history: rows.into_iter().map(|r| r.0).collect() })
    })
}

/// Der Aufstieg wurde gezeigt.
pub fn mark_seen(db: &Database) -> AppResult<()> {
    db.with(|c| c.execute("UPDATE rank_steps SET seen = 1, notified = 1", []).map(|_| ()))
}

/// Text für die Windows-Mitteilung, falls ein Aufstieg noch nicht gemeldet wurde – und als gemeldet markieren.
pub fn take_unnotified(db: &Database) -> AppResult<Option<String>> {
    db.with(|c| {
        let new: Option<(i64, bool)> = c
            .query_row("SELECT step, (SELECT COUNT(*) FROM rank_steps) = 1 FROM rank_steps WHERE notified = 0 ORDER BY step DESC LIMIT 1", [], |r| Ok((r.get(0)?, r.get(1)?)))
            .optional()?;
        c.execute("UPDATE rank_steps SET notified = 1 WHERE notified = 0", [])?;
        Ok(new.map(|(step, first)| {
            let rank = label(step as usize);
            if first {
                trf!("Dein Rang: {rank}", "Your rank: {rank}")
            } else {
                trf!("Rangaufstieg: {rank}", "Rank up: {rank}")
            }
        }))
    })
}

/// Woraus der persönliche Kern (CORE-Belohnung) gebaut wird – alles aus der eigenen Spielgeschichte.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CoreDna {
    /// Spielzeit je Stunde des Tages (Ortszeit), in Sekunden
    pub hours: Vec<i64>,
    /// Die meistgespielten Spiele, höchstens 5
    pub games: Vec<CoreGame>,
    pub total_secs: i64,
    pub days_played: usize,
    pub longest_streak: u32,
    pub completed: i64,
    /// Erster erfasster Spieltag
    pub since: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CoreGame {
    pub name: String,
    pub secs: i64,
}

pub fn core_dna(db: &Database, now: DateTime<Local>) -> AppResult<CoreDna> {
    let sessions = sessions::for_stats(db, None)?;
    let stats = crate::stats::compute(&sessions, now);
    let mut hours = vec![0i64; 24];
    for s in &sessions {
        // Auf die Stunden verteilen, in denen wirklich gespielt wurde (sehr lange Sitzungen nur ihr erster Tag)
        let (mut at, mut left) = (s.started_at.with_timezone(&Local), s.duration_secs.min(24 * 3600));
        while left > 0 {
            let part = left.min(3600 - i64::from(at.minute() * 60 + at.second()));
            hours[at.hour() as usize] += part;
            left -= part;
            at += Duration::seconds(part);
        }
    }
    let (names, completed) = db.with(|c| {
        let mut stmt = c.prepare("SELECT id, name FROM games")?;
        let names = stmt.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))?.collect::<rusqlite::Result<HashMap<_, _>>>()?;
        let completed = c.query_row("SELECT COUNT(DISTINCT COALESCE(parent_id, id)) FROM games WHERE backlog_status = 'completed'", [], |r| r.get(0))?;
        Ok((names, completed))
    })?;
    Ok(CoreDna {
        hours,
        games: stats.per_game.iter().take(5).filter_map(|g| Some(CoreGame { name: names.get(&g.game_id)?.clone(), secs: g.secs })).collect(),
        total_secs: stats.total_secs,
        days_played: stats.days_played,
        longest_streak: stats.longest_streak,
        completed,
        since: sessions.iter().map(|s| s.started_at).min().map(iso),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::achievements::{catalog, Group};
    use chrono::TimeZone;

    fn unlock(db: &Database, id: &str) {
        db.with(|c| {
            c.execute("INSERT INTO ach_unlocks (id, unlocked_at) VALUES (?1, '2026-01-01T00:00:00Z')", [id])?;
            award(c, Utc::now())
        })
        .unwrap();
    }

    /// Umstieg an einer KOPIE einer echten Datenbank, dazu die Laufzeit mit 100.000 gehörten Songs:
    /// `DARKCORE_DB_COPY=<Datei> cargo test --lib live_rank_migration -- --ignored --nocapture`
    #[test]
    #[ignore = "braucht die Kopie einer echten Datenbank"]
    fn live_rank_migration() {
        use crate::achievements::{list, recompute, sync, sync_and_list};
        let path = std::path::PathBuf::from(std::env::var_os("DARKCORE_DB_COPY").expect("DARKCORE_DB_COPY"));
        let tables = ["games", "play_sessions", "music_plays", "quiz_runs", "settings"];
        let count = |c: &Connection, t: &str| c.query_row(&format!("SELECT COUNT(*) FROM {t}"), [], |r| r.get::<_, i64>(0)).unwrap();
        let unlocks = |c: &Connection| -> Vec<(String, String)> {
            let mut s = c.prepare("SELECT id, unlocked_at FROM ach_unlocks ORDER BY id").unwrap();
            let rows = s.query_map([], |r| Ok((r.get(0)?, r.get(1)?))).unwrap();
            rows.collect::<Result<_, _>>().unwrap()
        };
        let (rows, old) = {
            let c = Connection::open(&path).unwrap();
            (tables.map(|t| count(&c, t)), unlocks(&c))
        };
        let db = Database::open(&path).unwrap();
        db.with(|c| Ok(assert_eq!((tables.map(|t| count(c, t)), unlocks(c)), (rows, old.clone())))).unwrap();
        sync(&db).unwrap();
        let first = state(&db).unwrap();
        let now = db.with(|c| Ok(unlocks(c))).unwrap();
        assert!(old.iter().all(|o| now.contains(o)), "kein Erfolg und kein Datum geändert");
        println!("{} Erfolge vorher, {} nachher, {} RP = {}", old.len(), now.len(), first.rp, label(first.step as usize));
        assert!(sync(&db).unwrap().is_empty());
        assert_eq!(state(&db).unwrap().rp, first.rp);
        recompute(&db).unwrap();
        assert!(state(&db).unwrap().rp >= first.rp);
        assert!(state(&db).unwrap().step >= first.step);
        db.with(|c| Ok(assert_eq!(c.query_row("PRAGMA integrity_check", [], |r| r.get::<_, String>(0))?, "ok"))).unwrap();
        let timed = |what: &str| {
            let t = std::time::Instant::now();
            let shown = serde_json::to_value(sync_and_list(&db).unwrap()).unwrap();
            println!("{what}: {} ms", t.elapsed().as_millis());
            assert_eq!(shown, serde_json::to_value(list(&db).unwrap()).unwrap());
        };
        timed("Liste mit echten Daten");
        db.with(|c| {
            c.execute_batch(
                "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 100000)
                 INSERT INTO music_plays (title, artist, album, started_at, listened_secs)
                 SELECT 'Song ' || (i % 4000), 'Künstler ' || (i % 300), 'Album ' || (i % 600), strftime('%Y-%m-%dT%H:%M:%SZ', '2024-01-01', '+' || (i * 9) || ' minutes'), 200 FROM n;",
            )
        })
        .unwrap();
        timed("Liste mit 100.000 Songs mehr");
        timed("noch einmal");
    }

    /// Die Oberfläche meldet Bereiche mit den Kennungen ihrer Navigation: Beide Listen müssen gleich sein.
    #[test]
    fn areas_match_the_navigation() {
        let nav = include_str!("../../src/app/navigation.ts");
        let ids: Vec<&str> = nav.lines().filter_map(|l| l.strip_prefix("    id: \"")?.split('"').next()).collect();
        assert_eq!(ids, crate::achievements::AREAS);
    }

    #[test]
    fn steps_grow_and_names_fit() {
        assert!(STEPS.windows(2).all(|w| w[0] < w[1]));
        let gaps: Vec<i64> = STEPS.windows(2).map(|w| w[1] - w[0]).collect();
        assert!(gaps.windows(2).all(|w| w[0] <= w[1]), "{gaps:?}");
        for (i, need) in STEPS.iter().enumerate() {
            assert_eq!(step_for(*need), i);
            assert_eq!(step_for(need - 1), i.saturating_sub(1));
        }
        let names: Vec<String> = (0..STEPS.len()).map(label).collect();
        assert_eq!((names[0].as_str(), names[10].as_str(), names[23].as_str(), names[24].as_str()), ("IRON 1", "GOLD 2", "IMMORTAL 3", "CORE"));
        assert_eq!(step_for(99_999), CORE);
    }

    #[test]
    fn harder_achievements_give_more_and_core_needs_no_module() {
        let rp = |id: &str| catalog().iter().find(|d| d.id == id).unwrap().rp();
        assert_eq!((rp("game-10"), rp("game-50"), rp("total-500"), rp("total-1000")), (10, 25, 90, 225));
        assert_eq!((rp("hidden-5"), rp("streak-14"), rp("streak-30")), (35, 60, 225));
        let sum = |f: &dyn Fn(&str, Group) -> bool| catalog().iter().filter(|d| f(d.id, d.group())).map(|d| d.rp()).sum::<i64>();
        let all = sum(&|_, _| true);
        // Ohne ein einziges Zusatz-Modul und ohne Geheime
        let modules = ["quiz", "command", "mods", "wishes", "areas-15"];
        let plain = sum(&|id, g| g != Group::Music && !id.contains("hidden") && !modules.iter().any(|m| id.starts_with(m)));
        println!("alle {all}, ohne Module und Geheime {plain}, CORE {}", STEPS[CORE]);
        assert!(plain > STEPS[CORE] * 12 / 10, "{plain}");
        // Die Zeit bis CORE sichert achievements::tests::ranks_take_the_time_they_should ab
        assert!(STEPS[CORE] * 3 > all, "{all}");
    }

    #[test]
    fn points_come_once_and_a_rank_is_never_lost() {
        let db = Database::open_in_memory().unwrap();
        db.with(|c| award(c, Utc::now())).unwrap();
        let s = state(&db).unwrap();
        assert_eq!((s.rp, s.step, s.promotion, s.history.len()), (0, 0, None, 1), "neu: still in IRON 1");

        unlock(&db, "game-10");
        assert_eq!(state(&db).unwrap().rp, 10);
        unlock(&db, "game-50");
        unlock(&db, "completed-10");
        let s = state(&db).unwrap();
        assert_eq!((s.rp, s.step), (95, step_for(95) as i64));
        assert_eq!(s.promotion, Some(Promotion { from: Some(0), to: s.step, gained: 95 }), "mehrere Stufen = ein Aufstieg");
        assert_eq!(take_unnotified(&db).unwrap().as_deref(), Some(format!("Rangaufstieg: {}", label(s.step as usize)).as_str()));
        assert_eq!(take_unnotified(&db).unwrap(), None);
        mark_seen(&db).unwrap();

        // Erfolge weg, Punkte und Rang bleiben; erneutes Freischalten bringt nichts
        db.with(|c| c.execute("DELETE FROM ach_unlocks", [])).unwrap();
        db.with(|c| award(c, Utc::now())).unwrap();
        unlock(&db, "completed-10");
        assert_eq!(state(&db).unwrap(), RankState { promotion: None, ..s });
    }

    #[test]
    fn existing_users_get_one_placement() {
        let db = Database::open_in_memory().unwrap();
        db.with(|c| c.execute_batch("INSERT INTO ach_unlocks (id, unlocked_at) SELECT value, '2026-01-01T00:00:00Z' FROM json_each('[\"total-1000\",\"streak-30\",\"gibt-es-nicht\"]')")).unwrap();
        db.with(|c| award(c, Utc::now())).unwrap();
        let s = state(&db).unwrap();
        assert_eq!((s.rp, s.history.len()), (450, 1));
        assert_eq!(s.promotion, Some(Promotion { from: None, to: s.step, gained: 450 }));
        assert!(take_unnotified(&db).unwrap().unwrap().starts_with("Dein Rang: "));
    }

    #[test]
    fn core_is_built_from_real_sessions() {
        let db = Database::open_in_memory().unwrap();
        let game = |name: &str| crate::db::games::create(&db, crate::db::games::GameInput { name: name.into(), ..Default::default() }).unwrap();
        let (a, b) = (game("Elden Ring"), game("Hades II"));
        let start = Local.with_ymd_and_hms(2026, 6, 1, 20, 30, 0).unwrap().with_timezone(&Utc);
        for (id, day, mins) in [(a, 0, 90), (a, 1, 60), (b, 1, 30)] {
            let at = start + Duration::days(day);
            sessions::start_tracked(&db, id, at).and_then(|s| sessions::finish_tracked(&db, s, at, at + Duration::minutes(mins))).unwrap();
        }
        crate::db::games::set_backlog(&db, b, Some("completed"), None).unwrap();
        let dna = core_dna(&db, Local.with_ymd_and_hms(2026, 6, 3, 12, 0, 0).unwrap()).unwrap();
        assert_eq!((dna.hours[20], dna.hours[21], dna.hours.iter().sum::<i64>()), (90 * 60, 90 * 60, 180 * 60));
        assert_eq!((dna.games[0].name.as_str(), dna.games[0].secs, dna.completed, dna.longest_streak), ("Elden Ring", 150 * 60, 1, 2));
    }

    #[test]
    fn every_single_step_can_be_reached_and_is_stored() {
        let db = Database::open_in_memory().unwrap();
        for (i, need) in STEPS.iter().enumerate() {
            db.with(|c| {
                c.execute("DELETE FROM rank_awards", [])?;
                if *need > 0 {
                    c.execute("INSERT INTO rank_awards (ach_id, rp, awarded_at) VALUES ('x', ?1, '')", [need])?;
                }
                award(c, Utc::now())
            })
            .unwrap();
            let s = state(&db).unwrap();
            assert_eq!((s.step as usize, s.history.len()), (i, i + 1));
        }
    }
}
