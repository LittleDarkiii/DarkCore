//! Commands für Statistiken, Spielsitzungen und den Spielzeit-Tracker.

use crate::achievements::{self, Achievement};
use crate::db::sessions::{self, Session};
use crate::db::{self, Database};
use crate::error::{AppError, AppResult};
use crate::ranks;
use crate::stats::{self, Stats};
use crate::tracker::{TrackerService, TrackerStatus, SETTING_ENABLED};
use tauri::State;

/// Statistik für alle Spiele (game_id = null) oder ein einzelnes Spiel.
#[tauri::command]
pub fn get_stats(db: State<'_, Database>, game_id: Option<i64>) -> AppResult<Stats> {
    let sessions = sessions::for_stats(&db, game_id)?;
    Ok(stats::compute(&sessions, chrono::Local::now()))
}

/// Spiele-Wochenrückblick (`week_start` = beliebiger Tag der Woche, YYYY-MM-DD; ohne = letzte abgeschlossene Woche).
#[tauri::command]
pub fn games_recap(db: State<'_, Database>, week_start: Option<String>) -> AppResult<crate::recap::GameRecap> {
    let day = match week_start.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        Some(s) => crate::recap::week_start(
            chrono::NaiveDate::parse_from_str(s, "%Y-%m-%d").map_err(|_| AppError::Invalid(trf!("Ungültiges Datum: {s}", "Invalid date: {s}")))?,
        ),
        None => crate::recap::last_week_start(chrono::Local::now().date_naive()),
    };
    crate::recap::for_week(&db, day)
}

/// Alle Erfolge mit Fortschritt; neu erreichte (z. B. „durchgespielt“ im Backlog) werden dabei freigeschaltet.
#[tauri::command]
pub async fn list_achievements(db: State<'_, Database>) -> AppResult<Vec<Achievement>> {
    achievements::sync_and_list(&db)
}

/// Angepinnte Erfolge für den Mini-Modus. Schaltet nichts frei und löst keine Mitteilung aus.
#[tauri::command]
pub async fn pinned_achievements(db: State<'_, Database>, ids: Vec<String>) -> AppResult<Vec<Achievement>> {
    achievements::pinned(&db, &ids)
}

/// Die Animation für diese Erfolge wurde gezeigt.
#[tauri::command]
pub fn mark_achievements_seen(db: State<'_, Database>, ids: Vec<String>) -> AppResult<()> {
    achievements::mark_seen(&db, &ids)
}

/// Erfolge neu aus den vorhandenen Sitzungen berechnen (entfernt nicht mehr belegte).
#[tauri::command]
pub async fn recompute_achievements(db: State<'_, Database>) -> AppResult<Vec<Achievement>> {
    achievements::recompute(&db)?;
    achievements::list(&db)
}

/// Rang, Punkte und ein noch nicht gezeigter Aufstieg
#[tauri::command]
pub async fn get_rank(db: State<'_, Database>) -> AppResult<ranks::RankState> {
    ranks::state(&db)
}

/// Daten für den persönlichen Kern (CORE-Belohnung)
#[tauri::command]
pub async fn get_core(db: State<'_, Database>) -> AppResult<ranks::CoreDna> {
    ranks::core_dna(&db, chrono::Local::now())
}

#[tauri::command]
pub fn mark_rank_seen(db: State<'_, Database>) -> AppResult<()> {
    ranks::mark_seen(&db)
}

/// Ein Bereich von DARKCORE wurde geöffnet (Fenster sichtbar), für die DARKCORE-Erfolge. Bleibt auf dem PC.
#[tauri::command]
pub fn record_use(db: State<'_, Database>, area: String) -> AppResult<()> {
    achievements::record_use(&db, &area, chrono::Utc::now())
}

/// Spielzeit eines Zeitraums nach Spielen (Klick auf eine Säule). Datum als YYYY-MM-DD, `to` einschließlich.
#[tauri::command]
pub fn stats_breakdown(db: State<'_, Database>, from: String, to: String) -> AppResult<stats::Breakdown> {
    let parse = |s: &str| {
        chrono::NaiveDate::parse_from_str(s.trim(), "%Y-%m-%d").map_err(|_| AppError::Invalid(trf!("Ungültiges Datum: {s}", "Invalid date: {s}")))
    };
    let (from, to) = (parse(&from)?, parse(&to)?);
    if to < from || (to - from).num_days() > 400 {
        return Err(AppError::Invalid(tr!("Ungültiger Zeitraum", "Invalid period").into()));
    }
    let sessions = sessions::for_stats(&db, None)?;
    Ok(stats::breakdown(&sessions, &chrono::Local, from, to))
}

#[tauri::command]
pub fn list_sessions(
    db: State<'_, Database>,
    game_id: Option<i64>,
    limit: Option<i64>,
    offset: Option<i64>,
) -> AppResult<Vec<Session>> {
    sessions::list(&db, game_id, limit.unwrap_or(50), offset.unwrap_or(0))
}

/// Spielzeit von Hand eintragen. `started_at` als ISO-Zeitpunkt (z. B. aus dem Formular).
#[tauri::command]
pub fn add_manual_session(
    db: State<'_, Database>,
    game_id: i64,
    started_at: String,
    duration_minutes: i64,
    note: Option<String>,
) -> AppResult<i64> {
    let start = sessions::parse_iso(&started_at).ok_or_else(|| AppError::Invalid(tr!("Ungültiger Startzeitpunkt", "Invalid start time").into()))?;
    sessions::add_manual(
        &db,
        game_id,
        start,
        duration_minutes.saturating_mul(60),
        note.as_deref().unwrap_or(""),
        chrono::Utc::now(),
    )
}

#[tauri::command]
pub fn delete_session(db: State<'_, Database>, id: i64) -> AppResult<()> {
    sessions::delete(&db, id)
}

#[tauri::command]
pub fn tracker_status(tracker: State<'_, TrackerService>) -> TrackerStatus {
    tracker.status()
}

/// Automatische Erfassung an-/ausschalten.
#[tauri::command]
pub fn set_tracking_enabled(
    db: State<'_, Database>,
    tracker: State<'_, TrackerService>,
    enabled: bool,
) -> AppResult<()> {
    db::settings::set(&db, SETTING_ENABLED, if enabled { "1" } else { "0" })?;
    tracker.poke();
    Ok(())
}
