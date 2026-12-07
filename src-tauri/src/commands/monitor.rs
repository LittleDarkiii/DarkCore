use crate::error::{AppError, AppResult};
use crate::monitor::processes::{ProcessInfo, ProcessService};
use crate::monitor::{MonitorService, Snapshot};
use tauri::{AppHandle, Manager, State};

/// Aktuelle Hardwarewerte. `null` = Messung startet gerade (erste Sekunde).
#[tauri::command]
pub fn monitor_snapshot(monitor: State<'_, MonitorService>) -> AppResult<Option<Snapshot>> {
    monitor.snapshot().map_err(AppError::Internal)
}

/// Offizielle Download-Seite von LibreHardwareMonitor (Open Source, MPL 2.0).
pub const LHM_DOWNLOAD: &str = "https://github.com/LibreHardwareMonitor/LibreHardwareMonitor/releases/latest";

/// Läuft LibreHardwareMonitor, und liefert er eine CPU-Temperatur? (für die Einstellungen)
#[tauri::command]
pub async fn temperature_status() -> AppResult<crate::monitor::temperature::TemperatureStatus> {
    tauri::async_runtime::spawn_blocking(crate::monitor::temperature::probe)
        .await
        .map_err(|e| AppError::Internal(e.to_string()))
}

/// Download-Seite von LibreHardwareMonitor im Browser öffnen (feste Adresse, keine beliebigen Links).
#[tauri::command]
pub fn open_lhm_download() -> AppResult<()> {
    crate::launcher::open_url(LHM_DOWNLOAD)
}

/// Prozesse beenden (nach Bestätigung in der Oberfläche). Kernprozesse und DARKCORE selbst sind gesperrt.
#[tauri::command]
pub async fn kill_processes(app: AppHandle, pids: Vec<u32>, name: String) -> AppResult<crate::monitor::processes::KillReport> {
    if pids.is_empty() || pids.len() > 500 {
        return Err(AppError::Invalid(tr!("Ungültige Prozessauswahl", "Invalid process selection").into()));
    }
    tauri::async_runtime::spawn_blocking(move || app.state::<ProcessService>().kill(&pids, &name))
        .await
        .map_err(|e| AppError::Internal(e.to_string()))?
        .map_err(AppError::Invalid)
}

/// Laufende Prozesse mit CPU- und RAM-Verbrauch (nur auf Anfrage).
#[tauri::command]
pub async fn list_processes(app: AppHandle) -> AppResult<Vec<ProcessInfo>> {
    tauri::async_runtime::spawn_blocking(move || app.state::<ProcessService>().list())
        .await
        .map_err(|e| AppError::Internal(e.to_string()))
}
