//! Spiele-Wochenrückblick: Auswertung einer Woche (Montag–Sonntag, lokale Zeit) und Hinweis ab Montag.
//!
//! Varianten (z. B. Minecraft-Modpacks) zählen beim übergeordneten Spiel; dazu wird die meistgespielte
//! Variante genannt („Minecraft · meist Pingucraft“).

use crate::db::sessions::{iso, parse_iso};
use crate::db::{self, Database};
use crate::error::AppResult;
use chrono::{DateTime, Datelike, Duration, NaiveDate, TimeZone, Utc};
use rusqlite::params;
use serde::Serialize;
use std::collections::{BTreeMap, HashMap};
use tauri::{AppHandle, Manager};

pub const SETTING_NOTIFIED: &str = "games.recapNotified";

/// Eine Sitzung für den Rückblick: Spiel, übergeordnetes Spiel, Beginn, Dauer
#[derive(Debug, Clone)]
pub struct Row {
    pub game_id: i64,
    pub parent_id: Option<i64>,
    pub started_at: DateTime<Utc>,
    pub secs: i64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TopGame {
    pub game_id: i64,
    pub secs: i64,
    pub sessions: usize,
    /// Meistgespielte Variante (nur bei Spielen mit Varianten): Spiel-ID und Sekunden
    pub top_variant: Option<(i64, i64)>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LongestSession {
    pub game_id: i64,
    pub secs: i64,
    pub started_at: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct GameRecap {
    pub from: String,
    pub to: String,
    pub week: u32,
    pub year: i32,
    pub total_secs: i64,
    pub prev_total_secs: i64,
    pub sessions: usize,
    pub days_played: usize,
    /// Spielzeit je Tag (Mo–So)
    pub daily: Vec<i64>,
    pub top_games: Vec<TopGame>,
    pub longest: Option<LongestSession>,
    /// Durchgespielte Spiele dieser Woche (Backlog)
    pub completed: Vec<i64>,
    /// In dieser Woche freigeschaltete Erfolge
    pub achievements: Vec<crate::achievements::WeekUnlock>,
    /// Montag der ersten Woche mit Spielzeit – zum Zurückblättern
    pub first_week: Option<String>,
}

pub fn week_start(day: NaiveDate) -> NaiveDate {
    day - Duration::days(day.weekday().num_days_from_monday() as i64)
}

/// Montag der letzten abgeschlossenen Woche.
pub fn last_week_start(today: NaiveDate) -> NaiveDate {
    week_start(today) - Duration::days(7)
}

fn day_secs<Tz: TimeZone>(rows: &[Row], tz: &Tz, from: NaiveDate) -> i64 {
    rows.iter()
        .filter(|r| {
            let d = r.started_at.with_timezone(tz).date_naive();
            d >= from && d < from + Duration::days(7)
        })
        .map(|r| r.secs)
        .sum()
}

/// Rückblick auf die Woche ab `from` (Montag) aus den Sitzungen (dürfen auch andere Wochen enthalten).
pub fn compute<Tz: TimeZone>(rows: &[Row], tz: &Tz, from: NaiveDate) -> GameRecap {
    let to = from + Duration::days(6);
    let week: Vec<&Row> = rows
        .iter()
        .filter(|r| {
            let d = r.started_at.with_timezone(tz).date_naive();
            d >= from && d <= to
        })
        .collect();
    let mut daily = vec![0i64; 7];
    let mut per: BTreeMap<i64, (i64, usize, HashMap<i64, i64>)> = BTreeMap::new();
    let mut longest: Option<&Row> = None;
    for r in &week {
        let d = r.started_at.with_timezone(tz).date_naive();
        daily[(d - from).num_days() as usize] += r.secs;
        let key = r.parent_id.unwrap_or(r.game_id);
        let e = per.entry(key).or_insert((0, 0, HashMap::new()));
        e.0 += r.secs;
        e.1 += 1;
        if r.parent_id.is_some() {
            *e.2.entry(r.game_id).or_default() += r.secs;
        }
        if longest.is_none_or(|l| r.secs > l.secs) {
            longest = Some(r);
        }
    }
    let mut top: Vec<TopGame> = per
        .into_iter()
        .map(|(game_id, (secs, sessions, variants))| TopGame {
            game_id,
            secs,
            sessions,
            top_variant: variants.into_iter().max_by(|a, b| a.1.cmp(&b.1).then(b.0.cmp(&a.0))),
        })
        .collect();
    top.sort_by(|a, b| b.secs.cmp(&a.secs).then(a.game_id.cmp(&b.game_id)));
    top.truncate(5);
    let iso_week = from.iso_week();
    GameRecap {
        from: from.format("%Y-%m-%d").to_string(),
        to: to.format("%Y-%m-%d").to_string(),
        week: iso_week.week(),
        year: iso_week.year(),
        total_secs: daily.iter().sum(),
        prev_total_secs: day_secs(rows, tz, from - Duration::days(7)),
        sessions: week.len(),
        days_played: daily.iter().filter(|s| **s > 0).count(),
        daily,
        top_games: top,
        longest: longest.map(|r| LongestSession {
            game_id: r.parent_id.unwrap_or(r.game_id),
            secs: r.secs,
            started_at: iso(r.started_at),
        }),
        completed: Vec::new(),
        achievements: Vec::new(),
        first_week: None,
    }
}

/// Sitzungen ab `since` (mit übergeordnetem Spiel).
fn rows_since(db: &Database, since: DateTime<Utc>) -> AppResult<Vec<Row>> {
    let raw: Vec<(i64, Option<i64>, String, i64)> = db.with(|c| {
        let mut stmt = c.prepare(
            "SELECT s.game_id, g.parent_id, s.started_at, s.duration_secs FROM play_sessions s
             JOIN games g ON g.id = s.game_id WHERE s.started_at >= ?1 AND s.duration_secs > 0",
        )?;
        let rows = stmt.query_map(params![iso(since)], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?;
        rows.collect()
    })?;
    Ok(raw
        .into_iter()
        .filter_map(|(game_id, parent_id, s, secs)| Some(Row { game_id, parent_id, started_at: parse_iso(&s)?, secs }))
        .collect())
}

/// Rückblick für die Woche ab `from` (Montag, lokale Zeit) aus der Datenbank.
pub fn for_week(db: &Database, from: NaiveDate) -> AppResult<GameRecap> {
    // Vorwoche mit Puffer für Zeitzonen
    let since = Utc.from_utc_datetime(&(from - Duration::days(9)).and_hms_opt(0, 0, 0).expect("gültig"));
    let rows = rows_since(db, since)?;
    let mut recap = compute(&rows, &chrono::Local, from);
    let (start, end) = (from.format("%Y-%m-%d").to_string(), (from + Duration::days(7)).format("%Y-%m-%d").to_string());
    recap.completed = db.with(|c| {
        let mut stmt = c.prepare(
            "SELECT id FROM games WHERE backlog_status = 'completed' AND backlog_updated_at >= ?1 AND backlog_updated_at < ?2",
        )?;
        let rows = stmt.query_map(params![start, end], |r| r.get(0))?;
        rows.collect()
    })?;
    recap.achievements = crate::achievements::unlocked_between(db, from, from + Duration::days(6), crate::achievements::Group::Games)?;
    let first: Option<String> = db.with(|c| c.query_row("SELECT MIN(started_at) FROM play_sessions", [], |r| r.get(0)))?;
    recap.first_week = first
        .as_deref()
        .and_then(parse_iso)
        .map(|t| week_start(t.with_timezone(&chrono::Local).date_naive()).format("%Y-%m-%d").to_string());
    Ok(recap)
}

/// Ab Montag einmal pro Woche: „Dein Spiele-Wochenrückblick ist da“ – nur wenn in der Vorwoche gespielt wurde.
pub fn notify_if_due(app: &AppHandle, today: NaiveDate) {
    let db = app.state::<Database>();
    let week = last_week_start(today);
    let key = week.format("%Y-%m-%d").to_string();
    if db::settings::get(&db, SETTING_NOTIFIED).ok().flatten().as_deref() == Some(key.as_str()) {
        return;
    }
    let _ = db::settings::set(&db, SETTING_NOTIFIED, &key);
    let Ok(recap) = for_week(&db, week) else { return };
    if recap.total_secs <= 0 {
        return;
    }
    let (h, m) = (recap.total_secs / 3600, recap.total_secs % 3600 / 60);
    let time = if h > 0 { trf!("{h} Std. {m} Min.", "{h} h {m} min") } else { trf!("{m} Min.", "{m} min") };
    let kw = recap.week;
    crate::notify::show(
        app,
        crate::notify::Priority::Normal,
        "session",
        tr!("DARKCORE · Dein Spiele-Wochenrückblick ist da", "DARKCORE · Your weekly gaming recap is here"),
        trf!("KW {kw}: {time} gespielt – jetzt in den Statistiken ansehen.", "Week {kw}: {time} played – check it out in Statistics."),
    );
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::FixedOffset;

    fn at(s: &str) -> DateTime<Utc> {
        DateTime::parse_from_rfc3339(s).unwrap().with_timezone(&Utc)
    }
    fn row(game_id: i64, parent_id: Option<i64>, s: &str, mins: i64) -> Row {
        Row { game_id, parent_id, started_at: at(s), secs: mins * 60 }
    }

    #[test]
    fn sums_the_week_and_groups_variants() {
        let tz = FixedOffset::east_opt(3600).unwrap();
        let from = NaiveDate::from_ymd_opt(2026, 12, 7).unwrap(); // Montag
        let rows = vec![
            row(1, None, "2026-12-07T18:00:00Z", 60),
            row(11, Some(10), "2026-12-08T18:00:00Z", 90), // Minecraft · Pingucraft
            row(12, Some(10), "2026-12-09T18:00:00Z", 30), // Minecraft · Juhu
            row(11, Some(10), "2026-12-12T18:00:00Z", 45),
            row(1, None, "2026-12-03T18:00:00Z", 100), // Vorwoche
            row(2, None, "2026-12-14T18:00:00Z", 500), // nächste Woche
        ];
        let r = compute(&rows, &tz, from);
        assert_eq!(r.total_secs, (60 + 90 + 30 + 45) * 60);
        assert_eq!(r.prev_total_secs, 100 * 60);
        assert_eq!((r.sessions, r.days_played, r.week), (4, 4, 50));
        assert_eq!(r.top_games[0].game_id, 10);
        assert_eq!(r.top_games[0].secs, 165 * 60);
        assert_eq!(r.top_games[0].top_variant, Some((11, 135 * 60)));
        assert_eq!(r.top_games[1].top_variant, None);
        assert_eq!(r.longest.as_ref().map(|l| (l.game_id, l.secs)), Some((10, 90 * 60)));
        assert_eq!(r.daily, vec![3600, 5400, 1800, 0, 0, 2700, 0]);
    }

    #[test]
    fn last_week_is_the_previous_monday() {
        let d = |s| NaiveDate::parse_from_str(s, "%Y-%m-%d").unwrap();
        assert_eq!(last_week_start(d("2026-12-17")), d("2026-12-07"));
        assert_eq!(last_week_start(d("2026-12-14")), d("2026-12-07"));
    }
}
