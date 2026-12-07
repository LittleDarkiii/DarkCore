//! Commands: Performance Center (Verlauf) und gespeicherte Dashboard-Layouts.

use crate::db::layouts::{self, SavedLayout};
use crate::db::perf::{self, GamePerf, PerfHistory};
use crate::db::{self, Database};
use crate::error::{AppError, AppResult};
use crate::monitor::{MonitorService, SETTING_RECORDING};
use serde::Serialize;
use tauri::State;

fn now_secs() -> i64 {
    chrono::Utc::now().timestamp()
}

/// Verlauf für einen Zeitraum: "1h", "6h", "24h", "7d" oder "30d".
#[tauri::command]
pub fn get_perf_history(db: State<'_, Database>, range: String) -> AppResult<PerfHistory> {
    let (span, buckets) = match range.as_str() {
        "1h" => (3600, 60),
        "6h" => (6 * 3600, 120),
        "24h" => (86400, 144),
        "7d" => (7 * 86400, 168),
        "30d" => (30 * 86400, 180),
        // Längere Zeiträume kommen aus den Stundenwerten
        "90d" => (90 * 86400, 180),
        "1y" => (365 * 86400, 365),
        _ => return Err(AppError::Invalid(tr!("Unbekannter Zeitraum", "Unknown period").into())),
    };
    // Auf volle Minuten ausrichten, damit Zeiträume stabil bleiben
    let to = (now_secs() / 60 + 1) * 60;
    perf::history(&db, to - span, to, buckets)
}

#[tauri::command]
pub fn get_perf_games(db: State<'_, Database>) -> AppResult<Vec<GamePerf>> {
    perf::by_game(&db)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PerfInfo {
    recording: bool,
    /// Älteste Aufzeichnung (Sekunden seit 1970)
    oldest: Option<i64>,
    retention_days: i64,
    /// Danach bleiben Stundenwerte so viele Tage zusätzlich erhalten
    hourly_days: i64,
}

#[tauri::command]
pub fn get_perf_info(db: State<'_, Database>, monitor: State<'_, MonitorService>) -> AppResult<PerfInfo> {
    Ok(PerfInfo { recording: monitor.is_recording(), oldest: perf::oldest(&db)?, retention_days: perf::RETENTION_DAYS, hourly_days: perf::HOURLY_EXTRA_DAYS })
}

#[tauri::command]
pub fn set_perf_recording(db: State<'_, Database>, monitor: State<'_, MonitorService>, enabled: bool) -> AppResult<()> {
    db::settings::set(&db, SETTING_RECORDING, if enabled { "1" } else { "0" })?;
    monitor.set_recording(enabled);
    Ok(())
}

#[tauri::command]
pub fn clear_perf_history(db: State<'_, Database>) -> AppResult<usize> {
    perf::clear(&db)
}

// ── Dashboard-Layouts ────────────────────────────────────────

#[tauri::command]
pub fn list_layouts(db: State<'_, Database>) -> AppResult<Vec<SavedLayout>> {
    layouts::list(&db)
}

#[tauri::command]
pub fn save_layout(db: State<'_, Database>, name: String, layout: String) -> AppResult<Vec<SavedLayout>> {
    layouts::save(&db, &name, &layout)?;
    layouts::list(&db)
}

#[tauri::command]
pub fn delete_layout(db: State<'_, Database>, id: i64) -> AppResult<Vec<SavedLayout>> {
    layouts::delete(&db, id)?;
    layouts::list(&db)
}
