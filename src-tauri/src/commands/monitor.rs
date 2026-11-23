use crate::error::{AppError, AppResult};
use crate::monitor::processes::{ProcessInfo, ProcessService};
use crate::monitor::{MonitorService, Snapshot};
use tauri::{AppHandle, Manager, State};

/// Aktuelle Hardwarewerte. `null` = Messung startet gerade (erste Sekunde).
#[tauri::command]
pub fn monitor_snapshot(monitor: State<'_, MonitorService>) -> AppResult<Option<Snapshot>> {
    monitor.snapshot().map_err(AppError::Internal)
}

/// Laufende Prozesse mit CPU- und RAM-Verbrauch (nur lesend, nur auf Anfrage).
#[tauri::command]
pub async fn list_processes(app: AppHandle) -> AppResult<Vec<ProcessInfo>> {
    tauri::async_runtime::spawn_blocking(move || app.state::<ProcessService>().list())
        .await
        .map_err(|e| AppError::Internal(e.to_string()))
}
