//! Datenstrukturen eines Messzeitpunkts. `None` bedeutet immer: Wert ist auf diesem System
//! nicht messbar – das Frontend zeigt dann „Nicht verfügbar“ statt eines erfundenen Werts.

use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    /// Zeitpunkt der Messung (Millisekunden seit 1970, UTC)
    pub timestamp: u64,
    pub uptime_secs: Option<u64>,
    pub cpu: CpuStats,
    pub memory: MemoryStats,
    pub gpu: Option<GpuStats>,
    pub disks: Vec<DiskStats>,
    pub network: NetworkStats,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CpuStats {
    pub model: String,
    pub physical_cores: Option<usize>,
    pub threads: usize,
    /// Gesamtauslastung in Prozent (0–100)
    pub usage: f32,
    /// Auslastung je logischem Kern in Prozent
    pub per_core: Vec<f32>,
    /// Tatsächlicher Takt in MHz (Basistakt × Leistungszähler, wie im Task-Manager)
    pub clock_mhz: Option<u32>,
    /// Basistakt in MHz
    pub base_clock_mhz: Option<u32>,
    pub temperature: Option<f32>,
    /// Woher die Temperatur stammt (z. B. „LibreHardwareMonitor“)
    pub temperature_source: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MemoryStats {
    pub total: u64,
    pub used: u64,
    pub available: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GpuStats {
    pub name: String,
    /// "nvml" (NVIDIA-Treiber) oder "windows" (herstellerunabhängig, weniger Details)
    pub source: &'static str,
    pub usage: Option<f32>,
    pub temperature: Option<f32>,
    pub vram_total: Option<u64>,
    pub vram_used: Option<u64>,
    pub core_clock_mhz: Option<u32>,
    pub memory_clock_mhz: Option<u32>,
    pub power_watts: Option<f32>,
    pub fan_percent: Option<u32>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskStats {
    /// Laufwerksbuchstabe, z. B. "C:\"
    pub mount: String,
    /// Datenträgerbezeichnung (kann leer sein)
    pub label: String,
    /// "SSD", "HDD" oder "Unbekannt"
    pub kind: String,
    pub removable: bool,
    pub total: u64,
    pub available: u64,
    /// Bytes pro Sekunde
    pub read_bps: f64,
    pub write_bps: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkStats {
    /// Download in Bytes pro Sekunde
    pub rx_bps: f64,
    /// Upload in Bytes pro Sekunde
    pub tx_bps: f64,
    /// Summe seit Beginn der Messung (Bytes)
    pub rx_session: u64,
    pub tx_session: u64,
}
