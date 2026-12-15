//! Modul Musik: gehörte Songs speichern und auswerten (Hörzeit, Top-Songs, Top-Künstler, Musik je Spiel).
//!
//! Wie bei der Spielzeit gilt die lokale Zeit: ein Song zählt zu dem Tag, an dem er begonnen hat.

use super::Database;
use crate::db::sessions::{iso, parse_iso};
use crate::error::AppResult;
use chrono::{DateTime, Datelike, Duration, NaiveDate, TimeZone, Timelike, Utc};
use rusqlite::params;
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet, HashMap};

#[derive(Debug, Clone, PartialEq)]
pub struct PlayRow {
    pub title: String,
    pub artist: String,
    pub album: String,
    pub started_at: DateTime<Utc>,
    pub listened_secs: i64,
    pub duration_secs: Option<i64>,
    pub game_id: Option<i64>,
    /// Album-Cover (Dateiname im Cover-Ordner)
    pub art: Option<String>,
    /// Player, aus dem der Song kam (z. B. „Spotify“, „YouTube Music“)
    pub source: String,
}

pub fn insert(db: &Database, p: &PlayRow) -> AppResult<()> {
    db.with(|c| {
        c.execute(
            "INSERT INTO music_plays (title, artist, album, started_at, listened_secs, duration_secs, game_id, art, source)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6,
                     (SELECT id FROM games WHERE id = ?7), ?8, ?9)",
            params![p.title, p.artist, p.album, iso(p.started_at), p.listened_secs, p.duration_secs, p.game_id, p.art, p.source],
        )
    })?;
    Ok(())
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TrackStat {
    pub title: String,
    pub artist: String,
    pub album: String,
    pub plays: usize,
    pub secs: i64,
    /// Album-Cover (zuletzt bekanntes)
    pub art: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ArtistStat {
    pub artist: String,
    pub plays: usize,
    pub secs: i64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AlbumStat {
    pub album: String,
    pub artist: String,
    pub plays: usize,
    pub secs: i64,
    pub art: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DayBucket {
    pub start: String,
    pub secs: i64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MusicStats {
    pub from: String,
    pub to: String,
    pub total_secs: i64,
    pub plays: usize,
    pub unique_tracks: usize,
    pub top_tracks: Vec<TrackStat>,
    pub top_artists: Vec<ArtistStat>,
    pub top_albums: Vec<AlbumStat>,
    /// Hörzeit je Tag (nur für Zeiträume bis 31 Tage)
    pub daily: Vec<DayBucket>,
    /// Hörzeit je Monat (`start` = erster des Monats), vom ersten Monat mit Musik bis `to`
    pub monthly: Vec<DayBucket>,
    /// Hörzeit nach Wochentag (0 = Montag) und Stunde (0–23, Beginn des Songs, lokale Zeit)
    pub hours: Vec<Vec<i64>>,
}

const TOP: usize = 10;

/// Eine Zeile aus `music_plays` vor dem Umwandeln: Titel, Künstler, Album, Beginn, Sekunden, Länge, Spiel, Cover, Player.
type RawRow = (String, String, String, String, i64, Option<i64>, Option<i64>, Option<String>, String);

/// Alle Songs zwischen zwei UTC-Zeitpunkten (mit etwas Puffer, die genaue Tagesgrenze prüft `aggregate`).
pub fn rows_between(db: &Database, from: DateTime<Utc>, to: DateTime<Utc>, game_id: Option<i64>) -> AppResult<Vec<PlayRow>> {
    let raw: Vec<RawRow> = db.with(|c| {
        let mut stmt = c.prepare(
            "SELECT title, artist, album, started_at, listened_secs, duration_secs, game_id, art, source FROM music_plays
             WHERE started_at >= ?1 AND started_at < ?2 AND (?3 IS NULL OR game_id = ?3)",
        )?;
        let rows = stmt.query_map(params![iso(from), iso(to), game_id], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?, r.get(7)?, r.get(8)?))
        })?;
        rows.collect()
    })?;
    Ok(raw
        .into_iter()
        .filter_map(|(title, artist, album, s, listened_secs, duration_secs, game_id, art, source)| {
            Some(PlayRow { title, artist, album, started_at: parse_iso(&s)?, listened_secs, duration_secs, game_id, art, source })
        })
        .collect())
}

/// Auswertung von `from` bis einschließlich `to` (lokale Tage in der Zeitzone `tz`).
pub fn aggregate<Tz: TimeZone>(rows: &[PlayRow], tz: &Tz, from: NaiveDate, to: NaiveDate) -> MusicStats {
    let mut tracks: HashMap<(String, String), TrackStat> = HashMap::new();
    let mut artists: HashMap<String, ArtistStat> = HashMap::new();
    let mut albums: HashMap<(String, String), AlbumStat> = HashMap::new();
    let mut per_day: BTreeMap<NaiveDate, i64> = BTreeMap::new();
    let mut hours = vec![vec![0i64; 24]; 7];
    let (mut total, mut plays) = (0, 0);
    for r in rows {
        let local = r.started_at.with_timezone(tz);
        let day = local.date_naive();
        if day < from || day > to {
            continue;
        }
        total += r.listened_secs;
        plays += 1;
        *per_day.entry(day).or_default() += r.listened_secs;
        hours[local.weekday().num_days_from_monday() as usize][local.hour() as usize] += r.listened_secs;
        if !r.album.trim().is_empty() {
            let a = albums.entry((r.album.to_lowercase(), r.artist.to_lowercase())).or_insert_with(|| AlbumStat {
                album: r.album.clone(),
                artist: r.artist.clone(),
                plays: 0,
                secs: 0,
                art: None,
            });
            a.plays += 1;
            a.secs += r.listened_secs;
            if r.art.is_some() {
                a.art = r.art.clone();
            }
        }
        let t = tracks.entry((r.title.to_lowercase(), r.artist.to_lowercase())).or_insert_with(|| TrackStat {
            title: r.title.clone(),
            artist: r.artist.clone(),
            album: r.album.clone(),
            plays: 0,
            secs: 0,
            art: None,
        });
        t.plays += 1;
        t.secs += r.listened_secs;
        if r.art.is_some() {
            t.art = r.art.clone();
        }
        if !r.artist.is_empty() {
            // Mehrere Künstler („A, B“) zählen für jeden einzeln
            for name in r.artist.split(", ").map(str::trim).filter(|a| !a.is_empty()) {
                let a = artists
                    .entry(name.to_lowercase())
                    .or_insert_with(|| ArtistStat { artist: name.to_string(), plays: 0, secs: 0 });
                a.plays += 1;
                a.secs += r.listened_secs;
            }
        }
    }
    let unique_tracks = tracks.len();
    let mut top_tracks: Vec<TrackStat> = tracks.into_values().collect();
    top_tracks.sort_by(|a, b| b.plays.cmp(&a.plays).then(b.secs.cmp(&a.secs)).then(a.title.cmp(&b.title)));
    top_tracks.truncate(TOP);
    let mut top_artists: Vec<ArtistStat> = artists.into_values().collect();
    top_artists.sort_by(|a, b| b.secs.cmp(&a.secs).then(b.plays.cmp(&a.plays)).then(a.artist.cmp(&b.artist)));
    top_artists.truncate(TOP);
    let mut top_albums: Vec<AlbumStat> = albums.into_values().collect();
    top_albums.sort_by(|a, b| b.secs.cmp(&a.secs).then(b.plays.cmp(&a.plays)).then(a.album.cmp(&b.album)));
    top_albums.truncate(TOP);
    let days = (to - from).num_days();
    let daily = if (0..=31).contains(&days) {
        (0..=days)
            .map(|i| {
                let d = from + Duration::days(i);
                DayBucket { start: d.format("%Y-%m-%d").to_string(), secs: per_day.get(&d).copied().unwrap_or(0) }
            })
            .collect()
    } else {
        Vec::new()
    };
    let mut monthly = Vec::new();
    if let Some(first) = per_day.keys().next() {
        let mut m = first.with_day(1).unwrap_or(*first);
        let last = to.with_day(1).unwrap_or(to);
        while m <= last {
            let next = if m.month() == 12 {
                NaiveDate::from_ymd_opt(m.year() + 1, 1, 1)
            } else {
                NaiveDate::from_ymd_opt(m.year(), m.month() + 1, 1)
            };
            let Some(next) = next else { break };
            let secs = per_day.range(m..next).map(|(_, s)| *s).sum();
            monthly.push(DayBucket { start: m.format("%Y-%m-%d").to_string(), secs });
            m = next;
        }
    }
    MusicStats {
        from: from.format("%Y-%m-%d").to_string(),
        to: to.format("%Y-%m-%d").to_string(),
        total_secs: total,
        plays,
        unique_tracks,
        top_tracks,
        top_artists,
        top_albums,
        daily,
        monthly,
        hours,
    }
}

// ── Serien (Tage am Stück mit Musik) ─────────────────────────

#[derive(Debug, Clone, Serialize, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct Streak {
    /// Tage am Stück bis heute (zählt auch, wenn heute noch nichts lief, aber gestern)
    pub current: i64,
    pub longest: i64,
    /// Tage mit Musik insgesamt
    pub days: i64,
}

pub fn streaks(days: &BTreeSet<NaiveDate>, today: NaiveDate) -> Streak {
    let (mut longest, mut run, mut prev): (i64, i64, Option<NaiveDate>) = (0, 0, None);
    for d in days {
        run = if prev.is_some_and(|p| *d - p == Duration::days(1)) { run + 1 } else { 1 };
        longest = longest.max(run);
        prev = Some(*d);
    }
    let mut current = 0;
    let mut d = if days.contains(&today) { today } else { today - Duration::days(1) };
    while days.contains(&d) {
        current += 1;
        d -= Duration::days(1);
    }
    Streak { current, longest, days: days.len() as i64 }
}

/// Serien über alle gespeicherten Songs (lokale Tage).
pub fn streak(db: &Database, today: NaiveDate) -> AppResult<Streak> {
    let starts: Vec<String> = db.with(|c| {
        let mut stmt = c.prepare("SELECT started_at FROM music_plays")?;
        let rows = stmt.query_map([], |r| r.get(0))?;
        rows.collect()
    })?;
    let days: BTreeSet<NaiveDate> =
        starts.iter().filter_map(|s| parse_iso(s)).map(|t| t.with_timezone(&chrono::Local).date_naive()).collect();
    Ok(streaks(&days, today))
}

// ── Verlauf „Zuletzt gehört“ ────────────────────────────────

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RecentPlay {
    pub id: i64,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub started_at: String,
    pub listened_secs: i64,
    pub art: Option<String>,
    /// Spiel, das dabei lief
    pub game: Option<String>,
    /// Player, aus dem der Song kam
    pub source: String,
}

pub const RECENT_MAX: i64 = 200;

/// Neueste zuerst. `before_id` = weiterblättern, `query` sucht in Titel, Künstler und Album.
pub fn recent(db: &Database, limit: i64, before_id: Option<i64>, query: &str) -> AppResult<Vec<RecentPlay>> {
    let q = query.trim();
    let like = format!("%{}%", q.replace('\\', "\\\\").replace('%', "\\%").replace('_', "\\_"));
    db.with(|c| {
        let mut stmt = c.prepare(
            "SELECT m.id, m.title, m.artist, m.album, m.started_at, m.listened_secs, m.art, g.name, m.source
             FROM music_plays m LEFT JOIN games g ON g.id = m.game_id
             WHERE (?1 IS NULL OR m.id < ?1)
               AND (?2 = '' OR m.title LIKE ?3 ESCAPE '\\' OR m.artist LIKE ?3 ESCAPE '\\' OR m.album LIKE ?3 ESCAPE '\\')
             ORDER BY m.started_at DESC, m.id DESC LIMIT ?4",
        )?;
        let rows = stmt.query_map(params![before_id, q, like, limit.clamp(1, RECENT_MAX)], |r| {
            Ok(RecentPlay {
                id: r.get(0)?,
                title: r.get(1)?,
                artist: r.get(2)?,
                album: r.get(3)?,
                started_at: r.get(4)?,
                listened_secs: r.get(5)?,
                art: r.get(6)?,
                game: r.get(7)?,
                source: r.get(8)?,
            })
        })?;
        rows.collect()
    })
}

/// Auswertung für einen Zeitraum in lokaler Zeit (Puffer von einem Tag für Zeitzonen).
pub fn stats(db: &Database, from: NaiveDate, to: NaiveDate, game_id: Option<i64>) -> AppResult<MusicStats> {
    let start = Utc.from_utc_datetime(&(from - Duration::days(1)).and_hms_opt(0, 0, 0).expect("gültige Zeit"));
    let end = Utc.from_utc_datetime(&(to + Duration::days(2)).and_hms_opt(0, 0, 0).expect("gültige Zeit"));
    let rows = rows_between(db, start, end, game_id)?;
    Ok(aggregate(&rows, &chrono::Local, from, to))
}

// ── Wochenrückblick ─────────────────────────────────────────

/// Hörzeit je Player (z. B. Spotify, YouTube Music)
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PlayerShare {
    pub name: String,
    pub secs: i64,
}

/// Montag der Woche, in der `day` liegt.
pub fn week_start(day: NaiveDate) -> NaiveDate {
    day - Duration::days(day.weekday().num_days_from_monday() as i64)
}

/// Montag der letzten abgeschlossenen Woche (heute Montag → Montag vor einer Woche).
pub fn last_week_start(today: NaiveDate) -> NaiveDate {
    week_start(today) - Duration::days(7)
}

/// Hörzeit je Player und je Spiel (nur Songs, die zwischen `from` und `to` – lokale Tage – begonnen haben).
/// Spiele: (Spiel-ID, Sekunden), absteigend.
pub fn players_and_games<Tz: TimeZone>(rows: &[PlayRow], tz: &Tz, from: NaiveDate, to: NaiveDate) -> (Vec<PlayerShare>, Vec<(i64, i64)>) {
    let mut players: HashMap<String, i64> = HashMap::new();
    let mut games: HashMap<i64, i64> = HashMap::new();
    for r in rows {
        let day = r.started_at.with_timezone(tz).date_naive();
        if day < from || day > to {
            continue;
        }
        let name = if r.source.trim().is_empty() { "Spotify".to_string() } else { r.source.clone() };
        *players.entry(name).or_default() += r.listened_secs;
        if let Some(g) = r.game_id {
            *games.entry(g).or_default() += r.listened_secs;
        }
    }
    let mut players: Vec<PlayerShare> = players.into_iter().map(|(name, secs)| PlayerShare { name, secs }).collect();
    players.sort_by(|a, b| b.secs.cmp(&a.secs).then(a.name.cmp(&b.name)));
    let mut games: Vec<(i64, i64)> = games.into_iter().collect();
    games.sort_by(|a, b| b.1.cmp(&a.1).then(a.0.cmp(&b.0)));
    (players, games)
}

/// Tag des ersten gespeicherten Songs (lokal), falls es einen gibt.
pub fn first_play_day(db: &Database) -> AppResult<Option<NaiveDate>> {
    let first: Option<String> = db.with(|c| c.query_row("SELECT MIN(started_at) FROM music_plays", [], |r| r.get(0)))?;
    Ok(first.as_deref().and_then(parse_iso).map(|t| t.with_timezone(&chrono::Local).date_naive()))
}

/// Gibt es in dieser Woche gehörte Songs? (für die Montags-Mitteilung)
pub fn week_secs(db: &Database, from: NaiveDate) -> AppResult<i64> {
    Ok(stats(db, from, from + Duration::days(6), None)?.total_secs)
}

// ── Künstlerbilder (Zwischenspeicher) ───────────────────────

/// Gespeichertes Ergebnis einer früheren Suche: `Some(Some(datei))` = Bild, `Some(None)` = keins gefunden
/// (vor weniger als 7 Tagen gesucht), `None` = noch nie oder zu lange her gesucht.
pub fn cached_artist(db: &Database, name: &str, now: DateTime<Utc>) -> AppResult<Option<Option<String>>> {
    let row: Option<(Option<String>, String)> = db.with(|c| {
        let mut stmt = c.prepare("SELECT image, checked_at FROM music_artists WHERE name_key = ?1")?;
        let mut rows = stmt.query_map([name.trim().to_lowercase()], |r| Ok((r.get(0)?, r.get(1)?)))?;
        rows.next().transpose()
    })?;
    Ok(row.and_then(|(image, checked)| match image {
        Some(file) => Some(Some(file)),
        None => parse_iso(&checked).filter(|t| now - *t < Duration::days(7)).map(|_| None),
    }))
}

pub fn store_artist(db: &Database, name: &str, image: Option<&str>, now: DateTime<Utc>) -> AppResult<()> {
    db.with(|c| {
        c.execute(
            "INSERT INTO music_artists (name_key, image, checked_at) VALUES (?1, ?2, ?3)
             ON CONFLICT (name_key) DO UPDATE SET image = excluded.image, checked_at = excluded.checked_at",
            params![name.trim().to_lowercase(), image, iso(now)],
        )
    })?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::FixedOffset;

    fn row(title: &str, artist: &str, at: &str, secs: i64, game: Option<i64>) -> PlayRow {
        PlayRow {
            title: title.into(),
            artist: artist.into(),
            album: "A".into(),
            started_at: DateTime::parse_from_rfc3339(at).unwrap().with_timezone(&Utc),
            listened_secs: secs,
            duration_secs: Some(200),
            game_id: game,
            art: None,
            source: "Spotify".into(),
        }
    }

    #[test]
    fn migration_017_shortens_artists_of_other_players() {
        let db = Database::open_in_memory().unwrap();
        db.with(|c| {
            c.execute_batch(
                "INSERT INTO music_plays (title, artist, album, started_at, listened_secs, source) VALUES
                 ('F', 'K/DA, League of Legends, i-dle', 'F', '2026-12-15T10:00:00Z', 100, 'Spotifast'),
                 ('G', 'Tyler, The Creator, Kali Uchis', 'G', '2026-12-15T10:05:00Z', 100, 'Spotifast'),
                 ('H', 'A, B', 'H', '2026-12-15T10:10:00Z', 100, 'Spotify');",
            )?;
            c.execute_batch(include_str!("migrations/017_music_main_artist.sql"))
        })
        .unwrap();
        let artists: Vec<String> = db
            .with(|c| c.prepare("SELECT artist FROM music_plays ORDER BY title")?.query_map([], |r| r.get(0))?.collect())
            .unwrap();
        assert_eq!(artists, ["K/DA", "Tyler, The Creator, Kali Uchis", "A, B"]);
    }

    #[test]
    fn recap_weeks_players_and_games() {
        let d = |s: &str| NaiveDate::parse_from_str(s, "%Y-%m-%d").unwrap();
        // Dienstag 15.12.2026 → Woche ab Mo 14.12., letzte Woche ab Mo 7.12.
        assert_eq!(week_start(d("2026-12-15")), d("2026-12-14"));
        assert_eq!(last_week_start(d("2026-12-15")), d("2026-12-07"));
        // Montag selbst: die Woche davor ist die letzte abgeschlossene
        assert_eq!(last_week_start(d("2026-12-14")), d("2026-12-07"));

        let mut yt = row("B", "Y", "2026-12-08T20:00:00Z", 300, None);
        yt.source = "YouTube Music".into();
        let rows = vec![
            row("A", "X", "2026-12-07T20:00:00Z", 200, Some(3)),
            row("A", "X", "2026-12-09T20:00:00Z", 200, Some(3)),
            yt,
            row("C", "Z", "2026-12-14T20:00:00Z", 999, Some(4)), // nächste Woche
        ];
        let (players, games) = players_and_games(&rows, &Utc, d("2026-12-07"), d("2026-12-13"));
        assert_eq!(players, vec![PlayerShare { name: "Spotify".into(), secs: 400 }, PlayerShare { name: "YouTube Music".into(), secs: 300 }]);
        assert_eq!(games, vec![(3, 400)]);
    }

    #[test]
    fn counts_top_tracks_and_artists_per_local_day() {
        let tz = FixedOffset::east_opt(3600).unwrap();
        let rows = vec![
            row("Emergence", "Sleep Token", "2026-12-07T18:00:00+01:00", 380, Some(1)),
            row("emergence", "Sleep Token", "2026-12-07T19:00:00+01:00", 200, None),
            row("Vore", "Sleep Token", "2026-12-07T20:00:00+01:00", 300, None),
            row("Duett", "A, B", "2026-12-07T21:00:00+01:00", 100, None),
            row("Spät", "C", "2026-12-07T23:30:00+00:00", 100, None), // in MEZ schon der 8.
        ];
        let day = NaiveDate::from_ymd_opt(2026, 12, 7).unwrap();
        let s = aggregate(&rows, &tz, day, day);
        assert_eq!(s.total_secs, 980);
        assert_eq!(s.plays, 4);
        assert_eq!(s.unique_tracks, 3);
        assert_eq!((s.top_tracks[0].title.as_str(), s.top_tracks[0].plays, s.top_tracks[0].secs), ("Emergence", 2, 580));
        assert_eq!(s.top_artists[0].artist, "Sleep Token");
        assert_eq!(s.top_artists[0].secs, 880);
        assert!(s.top_artists.iter().any(|a| a.artist == "A") && s.top_artists.iter().any(|a| a.artist == "B"));
        assert_eq!(s.daily, vec![DayBucket { start: "2026-12-07".into(), secs: 980 }]);
    }

    #[test]
    fn long_ranges_have_no_daily_buckets() {
        let tz = FixedOffset::east_opt(0).unwrap();
        let from = NaiveDate::from_ymd_opt(2026, 1, 1).unwrap();
        let s = aggregate(&[], &tz, from, from + Duration::days(200));
        assert!(s.daily.is_empty());
        assert_eq!(aggregate(&[], &tz, from, from + Duration::days(6)).daily.len(), 7);
        assert!(s.monthly.is_empty());
    }

    #[test]
    fn monthly_buckets_from_first_music_until_end() {
        let tz = FixedOffset::east_opt(3600).unwrap();
        let rows = vec![
            row("A", "X", "2025-11-30T23:30:00+00:00", 100, None), // MEZ: 1. Dezember
            row("B", "X", "2025-12-15T12:00:00+01:00", 50, None),
            row("C", "X", "2026-02-02T12:00:00+01:00", 30, None),
        ];
        let from = NaiveDate::from_ymd_opt(2000, 1, 1).unwrap();
        let to = NaiveDate::from_ymd_opt(2026, 3, 4).unwrap();
        let s = aggregate(&rows, &tz, from, to);
        let got: Vec<(&str, i64)> = s.monthly.iter().map(|b| (b.start.as_str(), b.secs)).collect();
        assert_eq!(got, vec![("2025-12-01", 150), ("2026-01-01", 0), ("2026-02-01", 30), ("2026-03-01", 0)]);
    }

    #[test]
    fn stores_and_reads_plays_with_game_filter() {
        let db = Database::open_in_memory().unwrap();
        db.with(|c| c.execute("INSERT INTO games (id, name) VALUES (1, 'VALORANT')", [])).unwrap();
        insert(&db, &row("Emergence", "Sleep Token", "2026-12-07T18:00:00Z", 380, Some(1))).unwrap();
        insert(&db, &row("Vore", "Sleep Token", "2026-12-07T19:00:00Z", 300, None)).unwrap();
        // gelöschtes/unbekanntes Spiel → ohne Spiel speichern statt Fehler
        insert(&db, &row("X", "Y", "2026-12-07T20:00:00Z", 60, Some(99))).unwrap();
        let from = DateTime::parse_from_rfc3339("2026-12-07T00:00:00Z").unwrap().with_timezone(&Utc);
        let to = from + Duration::days(1);
        assert_eq!(rows_between(&db, from, to, None).unwrap().len(), 3);
        let game = rows_between(&db, from, to, Some(1)).unwrap();
        assert_eq!(game.len(), 1);
        assert_eq!(game[0].title, "Emergence");
    }

    #[test]
    fn caches_artist_images_and_retries_misses_later() {
        let db = Database::open_in_memory().unwrap();
        let now = DateTime::parse_from_rfc3339("2026-12-07T12:00:00Z").unwrap().with_timezone(&Utc);
        assert_eq!(cached_artist(&db, "Sleep Token", now).unwrap(), None);
        store_artist(&db, "Sleep Token", Some("artist-1.jpg"), now).unwrap();
        assert_eq!(cached_artist(&db, "sleep token ", now).unwrap(), Some(Some("artist-1.jpg".into())));
        store_artist(&db, "Unbekannt", None, now).unwrap();
        assert_eq!(cached_artist(&db, "Unbekannt", now + Duration::days(3)).unwrap(), Some(None));
        assert_eq!(cached_artist(&db, "Unbekannt", now + Duration::days(8)).unwrap(), None, "nach 7 Tagen neu suchen");
    }

    #[test]
    fn albums_and_hours_heatmap() {
        let tz = FixedOffset::east_opt(3600).unwrap();
        let mut a = row("Emergence", "Sleep Token", "2026-12-07T19:30:00+01:00", 300, None); // Montag 19 Uhr
        a.art = Some("music-a.jpg".into());
        let b = row("Vore", "Sleep Token", "2026-12-07T19:50:00+01:00", 200, None);
        let mut c = row("Ohne", "X", "2026-12-08T08:00:00+01:00", 50, None); // Dienstag 8 Uhr, ohne Album
        c.album = String::new();
        let from = NaiveDate::from_ymd_opt(2026, 12, 7).unwrap();
        let s = aggregate(&[a, b, c], &tz, from, from + Duration::days(1));
        assert_eq!(s.top_albums.len(), 1, "Songs ohne Album zählen nicht als Album");
        assert_eq!((s.top_albums[0].plays, s.top_albums[0].secs), (2, 500));
        assert_eq!(s.top_albums[0].art.as_deref(), Some("music-a.jpg"));
        assert_eq!(s.hours.len(), 7);
        assert_eq!(s.hours[0][19], 500);
        assert_eq!(s.hours[1][8], 50);
        assert_eq!(s.hours.iter().flatten().sum::<i64>(), s.total_secs);
    }

    #[test]
    fn streaks_count_consecutive_days() {
        let d = |n: u32| NaiveDate::from_ymd_opt(2026, 12, n).unwrap();
        let days: BTreeSet<NaiveDate> = [1, 2, 3, 5, 6, 7].into_iter().map(d).collect();
        assert_eq!(streaks(&days, d(7)), Streak { current: 3, longest: 3, days: 6 });
        assert_eq!(streaks(&days, d(8)).current, 3, "heute noch nichts gehört – Serie läuft noch");
        assert_eq!(streaks(&days, d(9)).current, 0);
        let days: BTreeSet<NaiveDate> = [1, 2, 3, 4, 6].into_iter().map(d).collect();
        assert_eq!(streaks(&days, d(6)), Streak { current: 1, longest: 4, days: 5 });
        assert_eq!(streaks(&BTreeSet::new(), d(6)), Streak::default());
    }

    #[test]
    fn recent_plays_with_paging_search_and_game() {
        let db = Database::open_in_memory().unwrap();
        db.with(|c| c.execute("INSERT INTO games (id, name) VALUES (1, 'VALORANT')", [])).unwrap();
        insert(&db, &row("Emergence", "Sleep Token", "2026-12-07T18:00:00Z", 380, Some(1))).unwrap();
        insert(&db, &row("Vore", "Sleep Token", "2026-12-07T19:00:00Z", 300, None)).unwrap();
        insert(&db, &row("100%_Echt", "Z", "2026-12-07T20:00:00Z", 60, None)).unwrap();
        let all = recent(&db, 50, None, "").unwrap();
        assert_eq!(all.iter().map(|p| p.title.as_str()).collect::<Vec<_>>(), ["100%_Echt", "Vore", "Emergence"]);
        assert_eq!(all[2].game.as_deref(), Some("VALORANT"));
        let page = recent(&db, 1, Some(all[0].id), "").unwrap();
        assert_eq!(page[0].title, "Vore");
        assert_eq!(recent(&db, 50, None, "sleep").unwrap().len(), 2);
        assert_eq!(recent(&db, 50, None, "%").unwrap().len(), 1, "% wird wörtlich gesucht");
        assert_eq!(recent(&db, 50, None, "_").unwrap().len(), 1);
    }

    #[test]
    fn top_tracks_carry_the_album_cover() {
        let tz = FixedOffset::east_opt(0).unwrap();
        let mut a = row("Emergence", "Sleep Token", "2026-12-07T10:00:00Z", 100, None);
        let mut b = a.clone();
        a.art = Some("music-1.jpg".into());
        b.started_at += Duration::hours(1);
        let day = NaiveDate::from_ymd_opt(2026, 12, 7).unwrap();
        let s = aggregate(&[a, b], &tz, day, day);
        assert_eq!(s.top_tracks[0].art.as_deref(), Some("music-1.jpg"));
    }
}
