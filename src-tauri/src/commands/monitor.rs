use crate::error::{AppError, AppResult};
use crate::monitor::{MonitorService, Snapshot};
use tauri::State;

/// Aktuelle Hardwarewerte. `null` = Messung startet gerade (erste Sekunde).
#[tauri::command]
pub fn monitor_snapshot(monitor: State<'_, MonitorService>) -> AppResult<Option<Snapshot>> {
    monitor.snapshot().map_err(AppError::Internal)
}
