//! CPU-Temperatur über LibreHardwareMonitor / OpenHardwareMonitor (optional).
//!
//! Windows selbst bietet keine zuverlässige CPU-Temperatur: AMD- und Intel-Sensoren lassen sich nur mit
//! einem Kernel-Treiber auslesen. DARKCORE installiert bewusst keinen solchen Treiber (Sicherheit,
//! Anti-Cheat). Läuft aber LibreHardwareMonitor, stellt es seine Sensorwerte über WMI bereit – die lesen wir.

use serde::Deserialize;
use std::time::{Duration, Instant};
use wmi::WMIConnection;

const SOURCES: [(&str, &str); 2] = [
    ("root\\LibreHardwareMonitor", "LibreHardwareMonitor"),
    ("root\\OpenHardwareMonitor", "OpenHardwareMonitor"),
];
/// Wie oft wir nach einer Sensorquelle suchen, wenn keine läuft
const RETRY_AFTER: Duration = Duration::from_secs(30);
/// Wie oft die Temperatur gelesen wird (öfter ist unnötig)
const READ_EVERY: Duration = Duration::from_secs(2);

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Sensor {
    name: String,
    identifier: String,
    value: f32,
}

pub struct CpuTemperature {
    connection: Option<(WMIConnection, &'static str)>,
    last_connect_try: Option<Instant>,
    last_read: Option<Instant>,
    cached: Option<(f32, &'static str)>,
}

impl CpuTemperature {
    pub fn new() -> Self {
        Self { connection: None, last_connect_try: None, last_read: None, cached: None }
    }

    fn connect(&mut self) {
        if self.connection.is_some() || self.last_connect_try.is_some_and(|t| t.elapsed() < RETRY_AFTER) {
            return;
        }
        self.last_connect_try = Some(Instant::now());
        for (namespace, label) in SOURCES {
            if let Ok(conn) = WMIConnection::with_namespace_path(namespace) {
                self.connection = Some((conn, label));
                return;
            }
        }
    }

    /// Liefert (Temperatur °C, Quelle) oder None, wenn keine Quelle verfügbar ist.
    pub fn read(&mut self) -> Option<(f32, &'static str)> {
        if self.last_read.is_some_and(|t| t.elapsed() < READ_EVERY) {
            return self.cached;
        }
        self.last_read = Some(Instant::now());
        self.connect();

        let result = self.connection.as_ref().and_then(|(conn, label)| {
            let sensors: Vec<Sensor> = conn
                .raw_query("SELECT Name, Identifier, Value FROM Sensor WHERE SensorType = 'Temperature'")
                .ok()?;
            pick_cpu_temperature(&sensors).map(|t| (t, *label))
        });

        // Programm wurde beendet? Verbindung verwerfen und später neu suchen.
        if result.is_none() {
            self.connection = None;
        }
        self.cached = result;
        result
    }
}

/// Ergebnis der Prüfung für die Einstellungen: läuft LibreHardwareMonitor, und liefert er eine CPU-Temperatur?
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TemperatureStatus {
    /// Gefundene Quelle („LibreHardwareMonitor“ / „OpenHardwareMonitor“), sonst None
    pub source: Option<&'static str>,
    /// Aktuelle CPU-Temperatur, falls lesbar
    pub temperature: Option<f32>,
}

/// Einmalig prüfen (unabhängig vom laufenden PC Monitor).
pub fn probe() -> TemperatureStatus {
    for (namespace, label) in SOURCES {
        let Ok(conn) = WMIConnection::with_namespace_path(namespace) else { continue };
        let sensors: Vec<Sensor> = conn
            .raw_query("SELECT Name, Identifier, Value FROM Sensor WHERE SensorType = 'Temperature'")
            .unwrap_or_default();
        return TemperatureStatus { source: Some(label), temperature: pick_cpu_temperature(&sensors) };
    }
    TemperatureStatus { source: None, temperature: None }
}

/// Wählt den aussagekräftigsten CPU-Sensor (bevorzugt den Wert, den auch Hersteller-Tools anzeigen).
fn pick_cpu_temperature(sensors: &[Sensor]) -> Option<f32> {
    let cpu: Vec<&Sensor> = sensors
        .iter()
        .filter(|s| {
            let id = s.identifier.to_ascii_lowercase();
            (id.contains("/amdcpu/") || id.contains("/intelcpu/")) && s.value > 0.0 && s.value < 125.0
        })
        .collect();
    const PREFERRED: [&str; 5] = ["Core (Tctl/Tdie)", "CPU Package", "Core (Tdie)", "Core (Tctl)", "Core Average"];
    for name in PREFERRED {
        if let Some(s) = cpu.iter().find(|s| s.name.eq_ignore_ascii_case(name)) {
            return Some(s.value);
        }
    }
    cpu.iter().map(|s| s.value).reduce(f32::max)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn s(name: &str, id: &str, value: f32) -> Sensor {
        Sensor { name: name.into(), identifier: id.into(), value }
    }

    #[test]
    fn prefers_package_sensor_and_ignores_gpu() {
        let sensors = vec![
            s("GPU Core", "/gpu-nvidia/0/temperature/0", 70.0),
            s("Core #1", "/intelcpu/0/temperature/1", 55.0),
            s("CPU Package", "/intelcpu/0/temperature/8", 61.0),
        ];
        assert_eq!(pick_cpu_temperature(&sensors), Some(61.0));
    }

    #[test]
    fn uses_tctl_tdie_on_ryzen() {
        let sensors = vec![
            s("Core (Tctl/Tdie)", "/amdcpu/0/temperature/2", 48.5),
            s("CCD1 (Tdie)", "/amdcpu/0/temperature/3", 46.0),
        ];
        assert_eq!(pick_cpu_temperature(&sensors), Some(48.5));
    }

    #[test]
    fn ignores_implausible_values() {
        let sensors = vec![s("Core (Tctl/Tdie)", "/amdcpu/0/temperature/2", 0.0)];
        assert_eq!(pick_cpu_temperature(&sensors), None);
    }
}

#[cfg(test)]
mod live {
    /// Echte Prüfung auf diesem PC: `cargo test live_probe -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn live_probe() {
        println!("LHM-Status: {:?}", super::probe());
    }
}
