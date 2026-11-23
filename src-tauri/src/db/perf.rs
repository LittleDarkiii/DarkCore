//! Leistungsverlauf (Performance Center): minütliche Zusammenfassungen speichern und auswerten.

use super::Database;
use crate::error::AppResult;
use rusqlite::{params, OptionalExtension};
use serde::Serialize;

/// So lange werden Minutenwerte aufbewahrt.
pub const RETENTION_DAYS: i64 = 30;
/// Danach bleiben Stundenwerte so viele Tage zusätzlich erhalten (insgesamt 30 + 365 Tage).
pub const HOURLY_EXTRA_DAYS: i64 = 365;
/// Ab dieser Spanne zeigt der Verlauf Stundenwerte statt Minutenwerte.
const HOURLY_FROM_SPAN: i64 = 31 * 86400;

#[derive(Debug, Clone, Default, PartialEq)]
pub struct MinuteRow {
    pub ts: i64,
    pub game_id: Option<i64>,
    pub cpu_avg: f64,
    pub cpu_max: f64,
    pub gpu_avg: Option<f64>,
    pub gpu_max: Option<f64>,
    pub ram_pct: f64,
    pub vram_used: Option<i64>,
    pub cpu_temp: Option<f64>,
    pub gpu_temp: Option<f64>,
    pub net_rx: f64,
    pub net_tx: f64,
    pub samples: i64,
}

pub fn insert(db: &Database, r: &MinuteRow) -> AppResult<()> {
    db.with(|c| {
        c.execute(
            "INSERT OR REPLACE INTO perf_samples
             (ts, game_id, cpu_avg, cpu_max, gpu_avg, gpu_max, ram_pct, vram_used, cpu_temp, gpu_temp, net_rx, net_tx, samples)
             VALUES (?1, (SELECT id FROM games WHERE id = ?2), ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
            params![
                r.ts, r.game_id, r.cpu_avg, r.cpu_max, r.gpu_avg, r.gpu_max, r.ram_pct, r.vram_used,
                r.cpu_temp, r.gpu_temp, r.net_rx, r.net_tx, r.samples
            ],
        )
    })?;
    Ok(())
}

/// Verdichtet abgeschlossene Stunden aus den Minutenwerten zu Stundenwerten.
/// Rechnet ab der letzten gespeicherten Stunde neu (diese kann beim letzten Mal noch unvollständig gewesen sein).
pub fn rollup(db: &Database, now_secs: i64) -> AppResult<usize> {
    let current_hour = now_secs / 3600 * 3600;
    db.with(|c| {
        let last: Option<i64> = c.query_row("SELECT MAX(ts) FROM perf_hourly", [], |r| r.get(0))?;
        let from = last.unwrap_or(0);
        c.execute(
            "INSERT OR REPLACE INTO perf_hourly
               (ts, cpu_avg, cpu_max, gpu_avg, gpu_max, ram_pct, cpu_temp, cpu_temp_max, gpu_temp, gpu_temp_max, net_rx, net_tx, minutes)
             SELECT (ts / 3600) * 3600, AVG(cpu_avg), MAX(cpu_max), AVG(gpu_avg), MAX(gpu_max), AVG(ram_pct),
                    AVG(cpu_temp), MAX(cpu_temp), AVG(gpu_temp), MAX(gpu_temp), AVG(net_rx), AVG(net_tx), COUNT(*)
             FROM perf_samples WHERE ts >= ?1 AND ts < ?2 GROUP BY ts / 3600",
            params![from, current_hour],
        )
    })
}

/// Erst verdichten, dann Minutenwerte älter als 30 Tage und Stundenwerte älter als 395 Tage löschen.
pub fn prune(db: &Database, now_secs: i64) -> AppResult<usize> {
    rollup(db, now_secs)?;
    let minutes = db.with(|c| c.execute("DELETE FROM perf_samples WHERE ts < ?1", [now_secs - RETENTION_DAYS * 86400]))?;
    let hours = db.with(|c| {
        c.execute("DELETE FROM perf_hourly WHERE ts < ?1", [now_secs - (RETENTION_DAYS + HOURLY_EXTRA_DAYS) * 86400])
    })?;
    Ok(minutes + hours)
}

pub fn clear(db: &Database) -> AppResult<usize> {
    let minutes = db.with(|c| c.execute("DELETE FROM perf_samples", []))?;
    let hours = db.with(|c| c.execute("DELETE FROM perf_hourly", []))?;
    Ok(minutes + hours)
}

/// Ein Punkt im Diagramm. `None` = in diesem Zeitraum keine Messung (z. B. PC aus).
#[derive(Debug, Clone, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PerfPoint {
    /// Beginn des Zeitraums (Sekunden seit 1970)
    pub t: i64,
    pub cpu: Option<f64>,
    pub cpu_max: Option<f64>,
    pub gpu: Option<f64>,
    pub ram: Option<f64>,
    pub cpu_temp: Option<f64>,
    pub gpu_temp: Option<f64>,
    pub net_rx: Option<f64>,
    pub net_tx: Option<f64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PerfHistory {
    pub from: i64,
    pub to: i64,
    pub bucket_secs: i64,
    pub points: Vec<PerfPoint>,
    /// Anzahl aufgezeichneter Minuten im Zeitraum
    pub minutes: i64,
}

/// Verlauf von `from` bis `to`, verdichtet auf höchstens `buckets` Punkte.
pub fn history(db: &Database, from: i64, to: i64, buckets: i64) -> AppResult<PerfHistory> {
    let buckets = buckets.clamp(10, 500);
    let span = (to - from).max(60);
    let bucket_secs = ((span + buckets - 1) / buckets).max(60);

    // Lange Zeiträume aus den Stundenwerten (Minutenwerte gibt es nur 30 Tage)
    let hourly = span >= HOURLY_FROM_SPAN;
    let bucket_secs = if hourly { bucket_secs.max(3600) / 3600 * 3600 } else { bucket_secs };
    let n = (span + bucket_secs - 1) / bucket_secs;
    let sql = if hourly {
        "SELECT (ts - ?1) / ?2 AS b, SUM(cpu_avg * minutes) / SUM(minutes), MAX(cpu_max), AVG(gpu_avg), SUM(ram_pct * minutes) / SUM(minutes),
                AVG(cpu_temp), AVG(gpu_temp), AVG(net_rx), AVG(net_tx), SUM(minutes)
         FROM perf_hourly WHERE ts >= ?1 AND ts < ?3 GROUP BY b ORDER BY b"
    } else {
        "SELECT (ts - ?1) / ?2 AS b, AVG(cpu_avg), MAX(cpu_max), AVG(gpu_avg), AVG(ram_pct),
                AVG(cpu_temp), AVG(gpu_temp), AVG(net_rx), AVG(net_tx), COUNT(*)
         FROM perf_samples WHERE ts >= ?1 AND ts < ?3 GROUP BY b ORDER BY b"
    };
    let rows: Vec<(i64, PerfPoint, i64)> = db.with(|c| {
        let mut stmt = c.prepare(sql)?;
        let rows = stmt.query_map(params![from, bucket_secs, to], |r| {
            Ok((
                r.get::<_, i64>(0)?,
                PerfPoint {
                    t: 0,
                    cpu: r.get(1)?,
                    cpu_max: r.get(2)?,
                    gpu: r.get(3)?,
                    ram: r.get(4)?,
                    cpu_temp: r.get(5)?,
                    gpu_temp: r.get(6)?,
                    net_rx: r.get(7)?,
                    net_tx: r.get(8)?,
                },
                r.get::<_, i64>(9)?,
            ))
        })?;
        rows.collect()
    })?;

    let mut points: Vec<PerfPoint> = (0..n).map(|i| PerfPoint { t: from + i * bucket_secs, ..Default::default() }).collect();
    let mut minutes = 0;
    for (b, mut p, count) in rows {
        if let Some(slot) = points.get_mut(b as usize) {
            p.t = slot.t;
            *slot = p;
            minutes += count;
        }
    }
    Ok(PerfHistory { from, to, bucket_secs, points, minutes })
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GamePerf {
    pub game_id: i64,
    pub minutes: i64,
    pub cpu_avg: f64,
    pub gpu_avg: Option<f64>,
    pub gpu_max: Option<f64>,
    pub ram_avg: f64,
    pub cpu_temp_max: Option<f64>,
    pub gpu_temp_max: Option<f64>,
    pub last_seen: i64,
}

/// Durchschnittliche Leistung je Spiel (nur Minuten, in denen das Spiel lief).
pub fn by_game(db: &Database) -> AppResult<Vec<GamePerf>> {
    db.with(|c| {
        let mut stmt = c.prepare(
            "SELECT game_id, COUNT(*), AVG(cpu_avg), AVG(gpu_avg), MAX(gpu_max), AVG(ram_pct),
                    MAX(cpu_temp), MAX(gpu_temp), MAX(ts)
             FROM perf_samples WHERE game_id IS NOT NULL GROUP BY game_id ORDER BY COUNT(*) DESC",
        )?;
        let rows = stmt.query_map([], |r| {
            Ok(GamePerf {
                game_id: r.get(0)?,
                minutes: r.get(1)?,
                cpu_avg: r.get(2)?,
                gpu_avg: r.get(3)?,
                gpu_max: r.get(4)?,
                ram_avg: r.get(5)?,
                cpu_temp_max: r.get(6)?,
                gpu_temp_max: r.get(7)?,
                last_seen: r.get(8)?,
            })
        })?;
        rows.collect()
    })
}

/// Zeitpunkt der ältesten Aufzeichnung (für die Anzeige „Verlauf seit …“).
/// Ältester gespeicherter Zeitpunkt (Minuten- oder Stundenwerte).
pub fn oldest(db: &Database) -> AppResult<Option<i64>> {
    Ok(db
        .with(|c| {
            c.query_row(
                "SELECT MIN(t) FROM (SELECT MIN(ts) AS t FROM perf_samples UNION ALL SELECT MIN(ts) FROM perf_hourly)",
                [],
                |r| r.get::<_, Option<i64>>(0),
            )
            .optional()
        })?
        .flatten())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::games::{self, GameInput};

    fn row(ts: i64, cpu: f64, game: Option<i64>) -> MinuteRow {
        MinuteRow { ts, game_id: game, cpu_avg: cpu, cpu_max: cpu + 10.0, ram_pct: 50.0, samples: 12, ..Default::default() }
    }

    #[test]
    fn history_buckets_and_gaps() {
        let db = Database::open_in_memory().unwrap();
        let from = 1_000_000;
        insert(&db, &row(from, 10.0, None)).unwrap();
        insert(&db, &row(from + 60, 30.0, None)).unwrap();
        insert(&db, &row(from + 600, 50.0, None)).unwrap();
        // 1 Stunde in 30 Punkte → 2 Minuten pro Punkt
        let h = history(&db, from, from + 3600, 30).unwrap();
        assert_eq!(h.bucket_secs, 120);
        assert_eq!(h.points.len(), 30);
        assert_eq!(h.points[0].cpu, Some(20.0)); // Durchschnitt aus 10 und 30
        assert_eq!(h.points[0].cpu_max, Some(40.0));
        assert_eq!(h.points[1].cpu, None); // Lücke
        assert_eq!(h.points[5].cpu, Some(50.0));
        assert_eq!(h.minutes, 3);
    }

    #[test]
    fn per_game_and_pruning() {
        let db = Database::open_in_memory().unwrap();
        let g = games::create(&db, GameInput { name: "G".into(), ..Default::default() }).unwrap();
        insert(&db, &row(100, 60.0, Some(g))).unwrap();
        insert(&db, &row(160, 80.0, Some(g))).unwrap();
        insert(&db, &row(220, 5.0, None)).unwrap();
        insert(&db, &row(280, 5.0, Some(999))).unwrap(); // unbekanntes Spiel → ohne Zuordnung gespeichert
        let per = by_game(&db).unwrap();
        assert_eq!(per.len(), 1);
        assert_eq!((per[0].minutes, per[0].cpu_avg), (2, 70.0));
        assert_eq!(oldest(&db).unwrap(), Some(100));
        // Grenze bei 250 s → die Einträge 100, 160 und 220 sind zu alt
        assert_eq!(prune(&db, 250 + RETENTION_DAYS * 86400).unwrap(), 3);
        // Löschen des Spiels behält den Verlauf, nur ohne Spiel-Zuordnung
        insert(&db, &row(400, 70.0, Some(g))).unwrap();
        games::delete(&db, g).unwrap();
        assert!(by_game(&db).unwrap().is_empty());
        assert_eq!(history(&db, 0, 3600, 60).unwrap().minutes, 2);
    }

    #[test]
    fn hours_are_kept_for_a_year_after_the_minutes_expire() {
        let db = Database::open_in_memory().unwrap();
        let day = 86400;
        // Zwei Minuten in Stunde 0 und eine in Stunde 1
        insert(&db, &row(0, 20.0, None)).unwrap();
        insert(&db, &row(60, 40.0, None)).unwrap();
        insert(&db, &row(3600, 90.0, None)).unwrap();
        // Laufende Stunde wird noch nicht verdichtet
        assert_eq!(rollup(&db, 3600 + 120).unwrap(), 1);
        // 40 Tage später: Minuten weg, Stunden verdichtet und noch da
        prune(&db, 40 * day).unwrap();
        assert_eq!(db.with(|c| c.query_row("SELECT COUNT(*) FROM perf_samples", [], |r| r.get::<_, i64>(0))).unwrap(), 0);
        let h = history(&db, 0, 90 * day, 90).unwrap();
        assert_eq!(h.bucket_secs, day);
        assert_eq!(h.minutes, 3);
        // Gewichteter Durchschnitt über alle drei Minuten: (20 + 40 + 90) / 3 = 50
        assert_eq!(h.points[0].cpu, Some(50.0));
        assert_eq!(h.points[0].cpu_max, Some(100.0));
        assert_eq!(oldest(&db).unwrap(), Some(0));
        // Nach 30 + 365 Tagen sind auch die Stunden weg
        prune(&db, (RETENTION_DAYS + HOURLY_EXTRA_DAYS) * day + 7200).unwrap();
        assert_eq!(history(&db, 0, 90 * day, 90).unwrap().minutes, 0);
        assert_eq!(oldest(&db).unwrap(), None);
    }

    #[test]
    fn migration_keeps_existing_minutes_as_hours() {
        // Simuliert ein Update: Minutenwerte existieren schon, dann läuft Migration 009
        let mut conn = rusqlite::Connection::open_in_memory().unwrap();
        for sql in [
            include_str!("migrations/001_init.sql"),
            include_str!("migrations/002_games.sql"),
            include_str!("migrations/003_play_sessions.sql"),
            include_str!("migrations/004_tools.sql"),
            include_str!("migrations/005_performance.sql"),
        ] {
            conn.execute_batch(sql).unwrap();
        }
        conn.execute(
            "INSERT INTO perf_samples (ts, cpu_avg, cpu_max, ram_pct, net_rx, net_tx, samples) VALUES (7200, 30, 50, 40, 0, 0, 12), (7260, 50, 70, 60, 0, 0, 12)",
            [],
        )
        .unwrap();
        let tx = conn.transaction().unwrap();
        tx.execute_batch(include_str!("migrations/009_perf_hourly.sql")).unwrap();
        tx.commit().unwrap();
        let (ts, cpu, minutes): (i64, f64, i64) = conn
            .query_row("SELECT ts, cpu_avg, minutes FROM perf_hourly", [], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
            .unwrap();
        assert_eq!((ts, cpu, minutes), (7200, 40.0, 2));
    }
}
