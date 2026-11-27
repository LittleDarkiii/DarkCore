//! Statistik-Berechnung aus den Spielsitzungen.
//!
//! Alle Zeitangaben werden in die lokale Zeitzone umgerechnet („heute“, „diese Woche“ = wie auf deiner Uhr).
//! Eine Sitzung zählt vollständig zu dem Tag, an dem sie begonnen hat. Wochen beginnen am Montag.

use crate::db::sessions::{iso, StatSession};
use chrono::{DateTime, Datelike, Duration, NaiveDate, TimeZone, Utc};
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet, HashMap};

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Bucket {
    /// Erster Tag des Zeitraums (YYYY-MM-DD)
    pub start: String,
    pub secs: i64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct GameTotal {
    pub game_id: i64,
    pub secs: i64,
    pub sessions: usize,
    pub last_played: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SessionRecord {
    pub game_id: i64,
    pub started_at: String,
    pub duration_secs: i64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DayRecord {
    pub date: String,
    pub secs: i64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Stats {
    pub total_secs: i64,
    pub today_secs: i64,
    pub week_secs: i64,
    pub month_secs: i64,
    pub session_count: usize,
    pub avg_session_secs: i64,
    pub days_played: usize,
    pub longest_session: Option<SessionRecord>,
    pub best_day: Option<DayRecord>,
    /// Längste Serie aufeinanderfolgender Spieltage
    pub longest_streak: u32,
    /// Aktuelle Serie (zählt weiter, wenn gestern gespielt wurde und heute noch nicht)
    pub current_streak: u32,
    /// Spiele, absteigend nach Spielzeit
    pub per_game: Vec<GameTotal>,
    /// Letzte 30 Tage
    pub daily: Vec<Bucket>,
    /// Letzte 12 Wochen (Montag als Start)
    pub weekly: Vec<Bucket>,
    /// Letzte 12 Monate
    pub monthly: Vec<Bucket>,
}

/// Spielzeit eines Zeitraums nach Spielen (Klick auf eine Säule im Spielzeit-Verlauf).
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Breakdown {
    pub from: String,
    pub to: String,
    pub total_secs: i64,
    /// Absteigend nach Spielzeit
    pub games: Vec<BreakdownGame>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BreakdownGame {
    pub game_id: i64,
    pub secs: i64,
    /// Einzelne Sitzungen, früheste zuerst
    pub sessions: Vec<SessionRecord>,
}

/// Spielzeit von `from` bis einschließlich `to` (lokale Tage), nach Spielen aufgeteilt.
/// Wie überall in der Statistik zählt eine Sitzung zu dem Tag, an dem sie begonnen hat.
pub fn breakdown<Tz: TimeZone>(sessions: &[StatSession], tz: &Tz, from: NaiveDate, to: NaiveDate) -> Breakdown {
    let mut per_game: HashMap<i64, Vec<&StatSession>> = HashMap::new();
    for s in sessions {
        let day = s.started_at.with_timezone(tz).date_naive();
        if day >= from && day <= to {
            per_game.entry(s.game_id).or_default().push(s);
        }
    }
    let mut games: Vec<BreakdownGame> = per_game
        .into_iter()
        .map(|(game_id, mut list)| {
            list.sort_by_key(|s| s.started_at);
            BreakdownGame {
                game_id,
                secs: list.iter().map(|s| s.duration_secs).sum(),
                sessions: list
                    .iter()
                    .map(|s| SessionRecord { game_id, started_at: iso(s.started_at), duration_secs: s.duration_secs })
                    .collect(),
            }
        })
        .collect();
    games.sort_by(|a, b| b.secs.cmp(&a.secs).then(a.game_id.cmp(&b.game_id)));
    Breakdown {
        from: day_str(from),
        to: day_str(to),
        total_secs: games.iter().map(|g| g.secs).sum(),
        games,
    }
}

fn day_str(d: NaiveDate) -> String {
    d.format("%Y-%m-%d").to_string()
}

fn week_start(d: NaiveDate) -> NaiveDate {
    d - Duration::days(d.weekday().num_days_from_monday() as i64)
}

fn month_start(d: NaiveDate) -> NaiveDate {
    d.with_day(1).expect("Tag 1 existiert immer")
}

/// Monat um `n` zurück (n ≥ 0), immer am 1. des Monats.
fn months_back(d: NaiveDate, n: i32) -> NaiveDate {
    let total = d.year() * 12 + d.month0() as i32 - n;
    NaiveDate::from_ymd_opt(total.div_euclid(12), total.rem_euclid(12) as u32 + 1, 1).expect("gültiges Datum")
}

pub fn compute<Tz: TimeZone>(sessions: &[StatSession], now: DateTime<Tz>) -> Stats {
    let tz = now.timezone();
    let today = now.date_naive();
    let this_week = week_start(today);
    let this_month = month_start(today);

    let mut per_day: BTreeMap<NaiveDate, i64> = BTreeMap::new();
    let mut per_game: HashMap<i64, (i64, usize, DateTime<Utc>)> = HashMap::new();
    let mut longest: Option<&StatSession> = None;
    let mut total = 0;

    for s in sessions {
        let day = s.started_at.with_timezone(&tz).date_naive();
        total += s.duration_secs;
        *per_day.entry(day).or_default() += s.duration_secs;

        let entry = per_game.entry(s.game_id).or_insert((0, 0, s.started_at));
        entry.0 += s.duration_secs;
        entry.1 += 1;
        entry.2 = entry.2.max(s.started_at);

        if longest.is_none_or(|l| s.duration_secs > l.duration_secs) {
            longest = Some(s);
        }
    }

    let sum_since = |from: NaiveDate| per_day.range(from..=today).map(|(_, v)| v).sum::<i64>();

    // Serien
    let days: BTreeSet<NaiveDate> = per_day.iter().filter(|(_, v)| **v > 0).map(|(d, _)| *d).collect();
    let mut longest_streak = 0u32;
    let mut run = 0u32;
    let mut prev: Option<NaiveDate> = None;
    for d in &days {
        run = if prev.is_some_and(|p| *d - p == Duration::days(1)) { run + 1 } else { 1 };
        longest_streak = longest_streak.max(run);
        prev = Some(*d);
    }
    let mut current_streak = 0u32;
    let mut cursor = if days.contains(&today) { today } else { today - Duration::days(1) };
    while days.contains(&cursor) {
        current_streak += 1;
        cursor -= Duration::days(1);
    }

    let best_day = per_day
        .iter()
        .max_by(|a, b| a.1.cmp(b.1).then(b.0.cmp(a.0))) // bei Gleichstand der frühere Tag
        .filter(|(_, v)| **v > 0)
        .map(|(d, v)| DayRecord { date: day_str(*d), secs: *v });

    let mut games: Vec<GameTotal> = per_game
        .into_iter()
        .map(|(game_id, (secs, sessions, last))| GameTotal { game_id, secs, sessions, last_played: iso(last) })
        .collect();
    games.sort_by(|a, b| b.secs.cmp(&a.secs).then(a.game_id.cmp(&b.game_id)));

    // Diagramm-Zeiträume
    let daily = (0..30)
        .rev()
        .map(|i| {
            let d = today - Duration::days(i);
            Bucket { start: day_str(d), secs: per_day.get(&d).copied().unwrap_or(0) }
        })
        .collect();
    let weekly = (0..12)
        .rev()
        .map(|i| {
            let start = this_week - Duration::weeks(i);
            let end = start + Duration::days(6);
            Bucket { start: day_str(start), secs: per_day.range(start..=end).map(|(_, v)| v).sum() }
        })
        .collect();
    let monthly = (0..12)
        .rev()
        .map(|i| {
            let start = months_back(this_month, i);
            let end = months_back(this_month, i - 1) - Duration::days(1);
            Bucket { start: day_str(start), secs: per_day.range(start..=end).map(|(_, v)| v).sum() }
        })
        .collect();

    Stats {
        total_secs: total,
        today_secs: per_day.get(&today).copied().unwrap_or(0),
        week_secs: sum_since(this_week),
        month_secs: sum_since(this_month),
        session_count: sessions.len(),
        avg_session_secs: if sessions.is_empty() { 0 } else { total / sessions.len() as i64 },
        days_played: days.len(),
        longest_session: longest.map(|s| SessionRecord {
            game_id: s.game_id,
            started_at: iso(s.started_at),
            duration_secs: s.duration_secs,
        }),
        best_day,
        longest_streak,
        current_streak,
        per_game: games,
        daily,
        weekly,
        monthly,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::FixedOffset;

    /// Fester „Jetzt“-Zeitpunkt in deutscher Winterzeit (UTC+1): Freitag, 20.11.2026, 21:00 Uhr
    fn now() -> DateTime<FixedOffset> {
        FixedOffset::east_opt(3600).unwrap().with_ymd_and_hms(2026, 11, 20, 21, 0, 0).unwrap()
    }

    fn s(game_id: i64, utc: &str, mins: i64) -> StatSession {
        StatSession {
            game_id,
            started_at: DateTime::parse_from_rfc3339(utc).unwrap().with_timezone(&Utc),
            duration_secs: mins * 60,
        }
    }

    #[test]
    fn empty_history_is_all_zero() {
        let st = compute(&[], now());
        assert_eq!((st.total_secs, st.session_count, st.current_streak), (0, 0, 0));
        assert!(st.longest_session.is_none() && st.best_day.is_none());
        assert_eq!((st.daily.len(), st.weekly.len(), st.monthly.len()), (30, 12, 12));
        assert_eq!(st.daily.last().unwrap().start, "2026-11-20");
    }

    #[test]
    fn totals_records_and_ranking() {
        let st = compute(
            &[
                s(1, "2026-11-20T18:00:00Z", 60),  // heute
                s(2, "2026-11-20T10:00:00Z", 120), // heute
                s(1, "2026-11-16T20:00:00Z", 30),  // Montag dieser Woche
                s(1, "2026-11-02T20:00:00Z", 45),  // dieser Monat, frühere Woche
                s(2, "2026-10-15T20:00:00Z", 200), // letzter Monat
            ],
            now(),
        );
        assert_eq!(st.total_secs, (60 + 120 + 30 + 45 + 200) * 60);
        assert_eq!(st.today_secs, 180 * 60);
        assert_eq!(st.week_secs, 210 * 60);
        assert_eq!(st.month_secs, 255 * 60);
        assert_eq!(st.session_count, 5);
        assert_eq!(st.longest_session.as_ref().unwrap().duration_secs, 200 * 60);
        assert_eq!(st.best_day.as_ref().unwrap().date, "2026-10-15");
        assert_eq!(st.per_game[0].game_id, 2); // 320 Min. vor 135 Min.
        assert_eq!(st.per_game[0].sessions, 2);
        assert_eq!(st.per_game[1].last_played, "2026-11-20T18:00:00Z");
    }

    #[test]
    fn local_time_decides_the_day() {
        // 23:30 UTC am 19.11. = 00:30 Uhr am 20.11. in Deutschland → zählt zu „heute“
        let st = compute(&[s(1, "2026-11-19T23:30:00Z", 30)], now());
        assert_eq!(st.today_secs, 30 * 60);
    }

    #[test]
    fn streaks() {
        let st = compute(
            &[
                // Serie von 3 Tagen im Oktober
                s(1, "2026-10-01T18:00:00Z", 10),
                s(1, "2026-10-02T18:00:00Z", 10),
                s(1, "2026-10-03T18:00:00Z", 10),
                // aktuelle Serie: vorgestern + gestern (heute noch nicht gespielt)
                s(1, "2026-11-18T18:00:00Z", 10),
                s(1, "2026-11-19T18:00:00Z", 10),
            ],
            now(),
        );
        assert_eq!(st.longest_streak, 3);
        assert_eq!(st.current_streak, 2);
        assert_eq!(st.days_played, 5);
    }

    #[test]
    fn chart_buckets() {
        let st = compute(&[s(1, "2026-11-16T18:00:00Z", 30), s(1, "2026-01-05T18:00:00Z", 60)], now());
        let week = st.weekly.last().unwrap();
        assert_eq!((week.start.as_str(), week.secs), ("2026-11-16", 30 * 60));
        assert_eq!(st.monthly.first().unwrap().start, "2025-12-01");
        assert_eq!(st.monthly[1].start, "2026-01-01");
        assert_eq!(st.monthly[1].secs, 60 * 60);
        assert_eq!(st.monthly.last().unwrap().start, "2026-11-01");
    }

    #[test]
    fn breakdown_splits_a_day_by_game() {
        use chrono::FixedOffset;
        let tz = FixedOffset::east_opt(3600).unwrap(); // MEZ
        let at = |iso: &str| DateTime::parse_from_rfc3339(iso).unwrap().with_timezone(&Utc);
        let sessions = vec![
            StatSession { game_id: 1, started_at: at("2026-11-25T18:00:00+01:00"), duration_secs: 3600 },
            StatSession { game_id: 1, started_at: at("2026-11-25T21:00:00+01:00"), duration_secs: 1800 },
            StatSession { game_id: 2, started_at: at("2026-11-25T23:30:00+01:00"), duration_secs: 7200 }, // läuft über Mitternacht
            StatSession { game_id: 2, started_at: at("2026-11-25T23:59:59+00:00"), duration_secs: 600 }, // in MEZ schon der 26.
            StatSession { game_id: 3, started_at: at("2026-11-24T20:00:00+01:00"), duration_secs: 900 },
        ];
        let day = NaiveDate::from_ymd_opt(2026, 11, 25).unwrap();
        let b = breakdown(&sessions, &tz, day, day);
        assert_eq!(b.total_secs, 3600 + 1800 + 7200);
        assert_eq!(b.games.iter().map(|g| (g.game_id, g.secs)).collect::<Vec<_>>(), vec![(2, 7200), (1, 5400)]);
        assert_eq!(b.games[1].sessions.len(), 2);
        assert!(b.games[1].sessions[0].started_at < b.games[1].sessions[1].started_at);
        // Zeitraum über mehrere Tage (Woche)
        let week = breakdown(&sessions, &tz, day - Duration::days(1), day + Duration::days(1));
        assert_eq!(week.total_secs, 3600 + 1800 + 7200 + 600 + 900);
        assert_eq!(week.from, "2026-11-24");
    }
}
