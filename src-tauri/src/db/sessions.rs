//! Spielsitzungen: automatisch erfasst („tracked“) oder von Hand eingetragen („manual“).

use super::Database;
use crate::error::{AppError, AppResult};
use chrono::{DateTime, Utc};
use rusqlite::{params, Row};
use serde::Serialize;

/// Kürzere automatisch erfasste Sitzungen werden verworfen (z. B. Spiel nur kurz geöffnet/abgestürzt).
pub const MIN_TRACKED_SECS: i64 = 60;
/// Obergrenze für eine einzelne, von Hand eingetragene Sitzung.
pub const MAX_MANUAL_SECS: i64 = 24 * 3600;

pub fn iso(t: DateTime<Utc>) -> String {
    t.format("%Y-%m-%dT%H:%M:%SZ").to_string()
}

pub fn parse_iso(s: &str) -> Option<DateTime<Utc>> {
    DateTime::parse_from_rfc3339(s).ok().map(|d| d.with_timezone(&Utc))
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    pub id: i64,
    pub game_id: i64,
    pub game_name: String,
    pub started_at: String,
    pub ended_at: String,
    pub duration_secs: i64,
    pub source: String,
    pub note: String,
}

/// Minimale Sitzungsdaten für die Statistik-Berechnung.
#[derive(Debug, Clone)]
pub struct StatSession {
    pub game_id: i64,
    pub started_at: DateTime<Utc>,
    pub duration_secs: i64,
}

fn row_to_session(r: &Row) -> rusqlite::Result<Session> {
    Ok(Session {
        id: r.get(0)?,
        game_id: r.get(1)?,
        game_name: r.get(2)?,
        started_at: r.get(3)?,
        ended_at: r.get(4)?,
        duration_secs: r.get(5)?,
        source: r.get(6)?,
        note: r.get(7)?,
    })
}

// ── Automatische Erfassung ───────────────────────────────────

/// Beginnt eine erfasste Sitzung und merkt sich den Start als „zuletzt gespielt“.
pub fn start_tracked(db: &Database, game_id: i64, started_at: DateTime<Utc>) -> AppResult<i64> {
    let start = iso(started_at);
    db.with(|c| {
        let tx = c.unchecked_transaction()?;
        tx.execute(
            "INSERT INTO play_sessions (game_id, started_at, ended_at, duration_secs, source)
             VALUES (?1, ?2, ?2, 0, 'tracked')",
            params![game_id, start],
        )?;
        let id = tx.last_insert_rowid();
        tx.execute(
            "UPDATE games SET last_played_at = ?1
             WHERE id = ?2 AND (last_played_at IS NULL OR last_played_at < ?1)",
            params![start, game_id],
        )?;
        // Backlog: „Will ich spielen“ wird beim ersten Start automatisch zu „Angefangen“
        tx.execute(
            "UPDATE games SET backlog_status = 'playing', backlog_updated_at = ?1
             WHERE id = ?2 AND backlog_status = 'planned'",
            params![start, game_id],
        )?;
        tx.commit()?;
        Ok(id)
    })
}

/// Laufende Sitzung, an die weitergeschrieben wird.
#[derive(Debug, Clone, PartialEq)]
pub struct Running {
    pub id: i64,
    pub started_at: DateTime<Utc>,
    /// Bereits gezählte aktive Zeit
    pub active_secs: i64,
    /// Zeit vor dem ersten Bemerken (Spiel lief schon, als DARKCORE startete). Bei fortgesetzten Sitzungen 0,
    /// sonst ließe sich durch wiederholtes Neustarten von DARKCORE aktive Zeit sammeln.
    pub unseen_secs: i64,
}

/// Sitzung für ein laufendes Spiel: Läuft noch derselbe Spielprozess (DARKCORE wurde zwischendurch neu
/// gestartet), geht die vorhandene Sitzung weiter – sonst würde die Zeit davor doppelt zählen.
pub fn resume_or_start(db: &Database, game_id: i64, started_at: DateTime<Utc>, now: DateTime<Utc>) -> AppResult<Running> {
    use rusqlite::OptionalExtension;
    type Last = (i64, String, String, i64, Option<i64>);
    let last: Option<Last> = db.with(|c| {
        c.query_row(
            "SELECT id, started_at, ended_at, duration_secs, active_secs FROM play_sessions
             WHERE game_id = ?1 AND source = 'tracked' ORDER BY ended_at DESC, id DESC LIMIT 1",
            [game_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
        )
        .optional()
    })?;
    let mut start = started_at;
    if let Some((id, s, e, secs, active)) = last {
        if let (Some(s), Some(e)) = (parse_iso(&s), parse_iso(&e)) {
            // Die Startzeit eines Prozesses kann um eine Sekunde schwanken
            if (s - started_at).num_seconds().abs() <= 2 {
                return Ok(Running { id, started_at: s, active_secs: active.unwrap_or(secs), unseen_secs: 0 });
            }
            // Überschneidung (z. B. ein Hilfsprozess lief schon länger) nicht noch einmal zählen
            start = start.max(e.min(now));
        }
    }
    let id = start_tracked(db, game_id, start)?;
    Ok(Running { id, started_at: start, active_secs: 0, unseen_secs: (now - start).num_seconds().max(0) })
}

/// Aktive Zeit einer laufenden Sitzung speichern (für die Erfolge).
pub fn set_active(db: &Database, id: i64, active_secs: i64) -> AppResult<()> {
    db.with(|c| c.execute("UPDATE play_sessions SET active_secs = MIN(?1, duration_secs) WHERE id = ?2", params![active_secs, id]))?;
    Ok(())
}

/// Schreibt den aktuellen Stand einer laufenden Sitzung (absturzsicher: bei einem Absturz
/// von DARKCORE bleibt die Spielzeit bis zum letzten Stand erhalten).
pub fn update_tracked(db: &Database, id: i64, started_at: DateTime<Utc>, now: DateTime<Utc>) -> AppResult<()> {
    let duration = (now - started_at).num_seconds().max(0);
    db.with(|c| {
        c.execute(
            "UPDATE play_sessions SET ended_at = ?1, duration_secs = ?2 WHERE id = ?3",
            params![iso(now), duration, id],
        )
    })?;
    Ok(())
}

/// Beendet eine Sitzung. Zu kurze Sitzungen werden gelöscht. Gibt true zurück, wenn sie behalten wurde.
pub fn finish_tracked(db: &Database, id: i64, started_at: DateTime<Utc>, now: DateTime<Utc>) -> AppResult<bool> {
    if (now - started_at).num_seconds() < MIN_TRACKED_SECS {
        db.with(|c| c.execute("DELETE FROM play_sessions WHERE id = ?1", [id]))?;
        return Ok(false);
    }
    update_tracked(db, id, started_at, now)?;
    Ok(true)
}

// ── Manuelle Einträge ────────────────────────────────────────

pub fn add_manual(
    db: &Database,
    game_id: i64,
    started_at: DateTime<Utc>,
    duration_secs: i64,
    note: &str,
    now: DateTime<Utc>,
) -> AppResult<i64> {
    if !(60..=MAX_MANUAL_SECS).contains(&duration_secs) {
        return Err(AppError::Invalid(tr!("Die Dauer muss zwischen 1 Minute und 24 Stunden liegen", "The duration must be between 1 minute and 24 hours").into()));
    }
    if started_at > now {
        return Err(AppError::Invalid(tr!("Der Startzeitpunkt liegt in der Zukunft", "The start time is in the future").into()));
    }
    let note = note.trim();
    if note.chars().count() > 200 {
        return Err(AppError::Invalid(tr!("Die Notiz darf höchstens 200 Zeichen lang sein", "The note may be at most 200 characters long").into()));
    }
    let ended = started_at + chrono::Duration::seconds(duration_secs);
    db.with(|c| {
        let exists: i64 = c.query_row("SELECT COUNT(*) FROM games WHERE id = ?1", [game_id], |r| r.get(0))?;
        if exists == 0 {
            return Ok(None);
        }
        let tx = c.unchecked_transaction()?;
        tx.execute(
            "INSERT INTO play_sessions (game_id, started_at, ended_at, duration_secs, source, note)
             VALUES (?1, ?2, ?3, ?4, 'manual', ?5)",
            params![game_id, iso(started_at), iso(ended), duration_secs, note],
        )?;
        let id = tx.last_insert_rowid();
        tx.execute(
            "UPDATE games SET last_played_at = ?1
             WHERE id = ?2 AND (last_played_at IS NULL OR last_played_at < ?1)",
            params![iso(started_at), game_id],
        )?;
        tx.commit()?;
        Ok(Some(id))
    })?
    .ok_or_else(|| AppError::NotFound(trf!("Spiel #{game_id}", "Game #{game_id}")))
}

pub fn delete(db: &Database, id: i64) -> AppResult<()> {
    let n = db.with(|c| c.execute("DELETE FROM play_sessions WHERE id = ?1", [id]))?;
    if n == 0 {
        return Err(AppError::NotFound(trf!("Sitzung #{id}", "Session #{id}")));
    }
    Ok(())
}

/// Alle Sitzungen eines Spiels löschen (z. B. nach versehentlicher Erfassung eines Programms).
/// Gibt die Anzahl der gelöschten Sitzungen zurück.
pub fn delete_for_game(db: &Database, game_id: i64) -> AppResult<usize> {
    db.with(|c| c.execute("DELETE FROM play_sessions WHERE game_id = ?1", [game_id]))
}

// ── Lesen ────────────────────────────────────────────────────

/// Sitzungsverlauf, neueste zuerst.
pub fn list(db: &Database, game_id: Option<i64>, limit: i64, offset: i64) -> AppResult<Vec<Session>> {
    db.with(|c| {
        let mut stmt = c.prepare(
            "SELECT s.id, s.game_id, CASE WHEN p.name IS NULL THEN g.name ELSE p.name || ' · ' || g.name END,
                    s.started_at, s.ended_at, s.duration_secs, s.source, s.note
             FROM play_sessions s JOIN games g ON g.id = s.game_id LEFT JOIN games p ON p.id = g.parent_id
             WHERE (?1 IS NULL OR s.game_id = ?1 OR g.parent_id = ?1)
             ORDER BY s.started_at DESC, s.id DESC LIMIT ?2 OFFSET ?3",
        )?;
        let rows = stmt.query_map(params![game_id, limit.clamp(1, 500), offset.max(0)], row_to_session)?;
        rows.collect()
    })
}

pub fn for_stats(db: &Database, game_id: Option<i64>) -> AppResult<Vec<StatSession>> {
    let raw: Vec<(i64, String, i64)> = db.with(|c| {
        let mut stmt = c.prepare(
            // Gesamtstatistik: Varianten (z. B. Minecraft-Modpacks) zählen beim übergeordneten Spiel.
            // Für ein einzelnes Spiel bleiben sie getrennt (Liste „Varianten“ im Spielprofil).
            "SELECT CASE WHEN ?1 IS NULL THEN COALESCE(g.parent_id, s.game_id) ELSE s.game_id END, s.started_at, s.duration_secs
             FROM play_sessions s JOIN games g ON g.id = s.game_id
             WHERE (?1 IS NULL OR s.game_id = ?1 OR g.parent_id = ?1) AND s.duration_secs > 0",
        )?;
        let rows = stmt.query_map([game_id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
        rows.collect()
    })?;
    Ok(raw
        .into_iter()
        .filter_map(|(game_id, start, duration_secs)| {
            Some(StatSession { game_id, started_at: parse_iso(&start)?, duration_secs })
        })
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::games::{self, GameInput};

    fn game(db: &Database) -> i64 {
        games::create(db, GameInput { name: "Test".into(), ..Default::default() }).unwrap()
    }

    fn t(s: &str) -> DateTime<Utc> {
        parse_iso(s).unwrap()
    }

    #[test]
    fn tracked_session_lifecycle() {
        let db = Database::open_in_memory().unwrap();
        let g = game(&db);
        let start = t("2026-11-20T18:00:00Z");
        let id = start_tracked(&db, g, start).unwrap();
        update_tracked(&db, id, start, t("2026-11-20T18:30:00Z")).unwrap();
        assert!(finish_tracked(&db, id, start, t("2026-11-20T19:00:00Z")).unwrap());

        let s = &list(&db, Some(g), 10, 0).unwrap()[0];
        assert_eq!(s.duration_secs, 3600);
        assert_eq!(s.source, "tracked");
        assert_eq!(s.ended_at, "2026-11-20T19:00:00Z");
        assert_eq!(games::get(&db, g).unwrap().last_played_at.as_deref(), Some("2026-11-20T18:00:00Z"));
    }

    #[test]
    fn restarting_darkcore_continues_the_session() {
        let db = Database::open_in_memory().unwrap();
        let g = game(&db);
        let start = t("2026-11-20T18:00:00Z");
        let a = resume_or_start(&db, g, start, t("2026-11-20T18:00:10Z")).unwrap();
        update_tracked(&db, a.id, start, t("2026-11-20T19:00:00Z")).unwrap();
        set_active(&db, a.id, 3000).unwrap();
        // Neustart: gleicher Spielprozess (Startzeit 1 s daneben)
        let b = resume_or_start(&db, g, t("2026-11-20T18:00:01Z"), t("2026-11-20T19:05:00Z")).unwrap();
        assert_eq!(b, Running { id: a.id, started_at: start, active_secs: 3000, unseen_secs: 0 });
        finish_tracked(&db, b.id, b.started_at, t("2026-11-20T20:00:00Z")).unwrap();
        assert_eq!(for_stats(&db, None).unwrap().iter().map(|s| s.duration_secs).sum::<i64>(), 2 * 3600);
        // Anderer Prozess, Startzeit liegt in der letzten Sitzung → keine Überschneidung
        let c = resume_or_start(&db, g, t("2026-11-20T19:30:00Z"), t("2026-11-20T20:10:00Z")).unwrap();
        assert_eq!((c.id != a.id, c.started_at), (true, t("2026-11-20T20:00:00Z")));
        // Ganz neue Sitzung
        let d = resume_or_start(&db, g, t("2026-11-21T10:00:00Z"), t("2026-11-21T10:00:05Z")).unwrap();
        assert_eq!((d.started_at, d.unseen_secs), (t("2026-11-21T10:00:00Z"), 5));
    }

    #[test]
    fn starting_a_planned_game_moves_it_to_playing() {
        let db = Database::open_in_memory().unwrap();
        let (planned, done) = (game(&db), game(&db));
        games::set_backlog(&db, planned, Some("planned"), None).unwrap();
        games::set_backlog(&db, done, Some("completed"), None).unwrap();
        start_tracked(&db, planned, t("2026-11-20T18:00:00Z")).unwrap();
        start_tracked(&db, done, t("2026-11-20T18:00:00Z")).unwrap();
        assert_eq!(games::get(&db, planned).unwrap().backlog_status.as_deref(), Some("playing"));
        assert_eq!(games::get(&db, done).unwrap().backlog_status.as_deref(), Some("completed"));
    }

    #[test]
    fn deletes_all_sessions_of_one_game() {
        let db = Database::open_in_memory().unwrap();
        let (a, b) = (game(&db), game(&db));
        let now = t("2026-11-20T20:00:00Z");
        add_manual(&db, a, t("2026-11-20T10:00:00Z"), 3600, "", now).unwrap();
        add_manual(&db, a, t("2026-11-19T10:00:00Z"), 3600, "", now).unwrap();
        add_manual(&db, b, t("2026-11-20T12:00:00Z"), 3600, "", now).unwrap();
        assert_eq!(delete_for_game(&db, a).unwrap(), 2);
        assert!(list(&db, Some(a), 10, 0).unwrap().is_empty());
        assert_eq!(list(&db, Some(b), 10, 0).unwrap().len(), 1);
    }

    #[test]
    fn variants_count_for_their_parent_in_overall_stats() {
        let db = Database::open_in_memory().unwrap();
        let parent = games::create(&db, GameInput { name: "Minecraft".into(), ..Default::default() }).unwrap();
        let pack = games::create(&db, GameInput { name: "Pingucraft".into(), ..Default::default() }).unwrap();
        games::set_variant(&db, pack, Some(parent), Some("c:\\x")).unwrap();
        let now = t("2026-11-20T20:00:00Z");
        add_manual(&db, pack, t("2026-11-20T10:00:00Z"), 3600, "", now).unwrap();
        // Gesamt: zählt bei „Minecraft“
        assert_eq!(for_stats(&db, None).unwrap()[0].game_id, parent);
        // Profil von Minecraft: Variante bleibt einzeln sichtbar
        assert_eq!(for_stats(&db, Some(parent)).unwrap()[0].game_id, pack);
        assert_eq!(list(&db, Some(parent), 10, 0).unwrap()[0].game_name, "Minecraft · Pingucraft");
    }

    #[test]
    fn short_tracked_sessions_are_discarded() {
        let db = Database::open_in_memory().unwrap();
        let g = game(&db);
        let start = t("2026-11-20T18:00:00Z");
        let id = start_tracked(&db, g, start).unwrap();
        assert!(!finish_tracked(&db, id, start, t("2026-11-20T18:00:30Z")).unwrap());
        assert!(list(&db, None, 10, 0).unwrap().is_empty());
    }

    #[test]
    fn manual_entries_are_validated() {
        let db = Database::open_in_memory().unwrap();
        let g = game(&db);
        let now = t("2026-11-20T20:00:00Z");
        assert!(add_manual(&db, g, t("2026-11-20T10:00:00Z"), 30, "", now).is_err()); // zu kurz
        assert!(add_manual(&db, g, t("2026-11-21T10:00:00Z"), 3600, "", now).is_err()); // Zukunft
        assert!(matches!(add_manual(&db, 999, t("2026-11-20T10:00:00Z"), 3600, "", now), Err(AppError::NotFound(_))));
        let id = add_manual(&db, g, t("2026-11-20T10:00:00Z"), 5400, " Ranked ", now).unwrap();
        let s = &list(&db, None, 10, 0).unwrap()[0];
        assert_eq!((s.id, s.duration_secs, s.note.as_str(), s.ended_at.as_str()), (id, 5400, "Ranked", "2026-11-20T11:30:00Z"));
        delete(&db, id).unwrap();
        assert!(matches!(delete(&db, id), Err(AppError::NotFound(_))));
    }

    #[test]
    fn deleting_a_game_removes_its_sessions() {
        let db = Database::open_in_memory().unwrap();
        let g = game(&db);
        add_manual(&db, g, t("2026-11-20T10:00:00Z"), 600, "", t("2026-11-20T20:00:00Z")).unwrap();
        games::delete(&db, g).unwrap();
        assert!(for_stats(&db, None).unwrap().is_empty());
    }
}
