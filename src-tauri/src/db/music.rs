//! Modul Musik: gehörte Songs speichern und auswerten (Hörzeit, Top-Songs, Top-Künstler, Musik je Spiel).
//!
//! Wie bei der Spielzeit gilt die lokale Zeit: ein Song zählt zu dem Tag, an dem er begonnen hat.

use super::Database;
use crate::db::sessions::{iso, parse_iso};
use crate::error::AppResult;
use chrono::{DateTime, Duration, NaiveDate, TimeZone, Utc};
use rusqlite::params;
use serde::Serialize;
use std::collections::{BTreeMap, HashMap};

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
}

pub fn insert(db: &Database, p: &PlayRow) -> AppResult<()> {
    db.with(|c| {
        c.execute(
            "INSERT INTO music_plays (title, artist, album, started_at, listened_secs, duration_secs, game_id, art)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6,
                     (SELECT id FROM games WHERE id = ?7), ?8)",
            params![p.title, p.artist, p.album, iso(p.started_at), p.listened_secs, p.duration_secs, p.game_id, p.art],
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
    /// Hörzeit je Tag (nur für Zeiträume bis 31 Tage)
    pub daily: Vec<DayBucket>,
}

const TOP: usize = 10;

/// Eine Zeile aus `music_plays` vor dem Umwandeln: Titel, Künstler, Album, Beginn, Sekunden, Länge, Spiel.
type RawRow = (String, String, String, String, i64, Option<i64>, Option<i64>, Option<String>);

/// Alle Songs zwischen zwei UTC-Zeitpunkten (mit etwas Puffer, die genaue Tagesgrenze prüft `aggregate`).
pub fn rows_between(db: &Database, from: DateTime<Utc>, to: DateTime<Utc>, game_id: Option<i64>) -> AppResult<Vec<PlayRow>> {
    let raw: Vec<RawRow> = db.with(|c| {
        let mut stmt = c.prepare(
            "SELECT title, artist, album, started_at, listened_secs, duration_secs, game_id, art FROM music_plays
             WHERE started_at >= ?1 AND started_at < ?2 AND (?3 IS NULL OR game_id = ?3)",
        )?;
        let rows = stmt.query_map(params![iso(from), iso(to), game_id], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?, r.get(7)?))
        })?;
        rows.collect()
    })?;
    Ok(raw
        .into_iter()
        .filter_map(|(title, artist, album, s, listened_secs, duration_secs, game_id, art)| {
            Some(PlayRow { title, artist, album, started_at: parse_iso(&s)?, listened_secs, duration_secs, game_id, art })
        })
        .collect())
}

/// Auswertung von `from` bis einschließlich `to` (lokale Tage in der Zeitzone `tz`).
pub fn aggregate<Tz: TimeZone>(rows: &[PlayRow], tz: &Tz, from: NaiveDate, to: NaiveDate) -> MusicStats {
    let mut tracks: HashMap<(String, String), TrackStat> = HashMap::new();
    let mut artists: HashMap<String, ArtistStat> = HashMap::new();
    let mut per_day: BTreeMap<NaiveDate, i64> = BTreeMap::new();
    let (mut total, mut plays) = (0, 0);
    for r in rows {
        let day = r.started_at.with_timezone(tz).date_naive();
        if day < from || day > to {
            continue;
        }
        total += r.listened_secs;
        plays += 1;
        *per_day.entry(day).or_default() += r.listened_secs;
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
    MusicStats {
        from: from.format("%Y-%m-%d").to_string(),
        to: to.format("%Y-%m-%d").to_string(),
        total_secs: total,
        plays,
        unique_tracks,
        top_tracks,
        top_artists,
        daily,
    }
}

/// Auswertung für einen Zeitraum in lokaler Zeit (Puffer von einem Tag für Zeitzonen).
pub fn stats(db: &Database, from: NaiveDate, to: NaiveDate, game_id: Option<i64>) -> AppResult<MusicStats> {
    let start = Utc.from_utc_datetime(&(from - Duration::days(1)).and_hms_opt(0, 0, 0).expect("gültige Zeit"));
    let end = Utc.from_utc_datetime(&(to + Duration::days(2)).and_hms_opt(0, 0, 0).expect("gültige Zeit"));
    let rows = rows_between(db, start, end, game_id)?;
    Ok(aggregate(&rows, &chrono::Local, from, to))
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
        }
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
