//! CPU-Temperatur über LibreHardwareMonitor / OpenHardwareMonitor (optional).
//!
//! Windows selbst bietet keine zuverlässige CPU-Temperatur: AMD- und Intel-Sensoren lassen sich nur mit
//! einem Kernel-Treiber auslesen. DARKCORE installiert bewusst keinen solchen Treiber (Sicherheit,
//! Anti-Cheat). Läuft aber LibreHardwareMonitor, lesen wir seine Sensorwerte:
//! - bis Version 0.9.4 (und OpenHardwareMonitor) über WMI,
//! - ab Version 0.9.5 (WMI wurde dort entfernt) über den eingebauten Webserver
//!   („Options → Remote Web Server → Run“), Adresse `http://127.0.0.1:8085/data.json`.
//!   DARKCORE fragt nur den eigenen PC ab – nie das Netzwerk.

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
/// Webserver von LibreHardwareMonitor (Standard-Port) – nur der eigene PC
pub const LHM_WEB: &str = "http://127.0.0.1:8085/data.json";
const WEB_LABEL: &str = "LibreHardwareMonitor";
const WEB_TIMEOUT: Duration = Duration::from_millis(800);

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Sensor {
    name: String,
    identifier: String,
    value: f32,
}

/// Woher die Werte kommen.
enum Source {
    Wmi(WMIConnection, &'static str),
    Web,
}

pub struct CpuTemperature {
    connection: Option<Source>,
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
                self.connection = Some(Source::Wmi(conn, label));
                return;
            }
        }
        if web_sensors().is_some() {
            self.connection = Some(Source::Web);
        }
    }

    /// Liefert (Temperatur °C, Quelle) oder None, wenn keine Quelle verfügbar ist.
    pub fn read(&mut self) -> Option<(f32, &'static str)> {
        if self.last_read.is_some_and(|t| t.elapsed() < READ_EVERY) {
            return self.cached;
        }
        self.last_read = Some(Instant::now());
        self.connect();

        let result = self.connection.as_ref().and_then(|source| match source {
            Source::Wmi(conn, label) => pick_cpu_temperature(&wmi_sensors(conn)?).map(|t| (t, *label)),
            Source::Web => pick_cpu_temperature(&web_sensors()?).map(|t| (t, WEB_LABEL)),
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

fn wmi_sensors(conn: &WMIConnection) -> Option<Vec<Sensor>> {
    conn.raw_query("SELECT Name, Identifier, Value FROM Sensor WHERE SensorType = 'Temperature'").ok()
}

/// Temperatursensoren vom Webserver (LibreHardwareMonitor ab 0.9.5). None = Webserver nicht erreichbar.
fn web_sensors() -> Option<Vec<Sensor>> {
    let agent = ureq::AgentBuilder::new().timeout(WEB_TIMEOUT).build();
    let json: serde_json::Value = agent.get(LHM_WEB).call().ok()?.into_json().ok()?;
    let mut out = Vec::new();
    collect_web_sensors(&json, &mut out);
    Some(out)
}

/// Sensorbaum von `data.json` durchgehen: Knoten mit `Type = "Temperature"` und `SensorId`.
fn collect_web_sensors(node: &serde_json::Value, out: &mut Vec<Sensor>) {
    let text = |k: &str| node.get(k).and_then(|v| v.as_str()).unwrap_or_default();
    if text("Type") == "Temperature" && !text("SensorId").is_empty() {
        // „RawValue“ enthält die Zahl in der Sprache von Windows, z. B. „48,5 °C“
        let raw = if text("RawValue").is_empty() { text("Value") } else { text("RawValue") };
        if let Some(value) = parse_number(raw) {
            out.push(Sensor { name: text("Text").to_string(), identifier: text("SensorId").to_string(), value });
        }
    }
    if let Some(children) = node.get("Children").and_then(|c| c.as_array()) {
        for c in children {
            collect_web_sensors(c, out);
        }
    }
}

/// „48,5 °C“ / „48.5 °C“ → 48.5
fn parse_number(s: &str) -> Option<f32> {
    let num: String = s.trim().chars().take_while(|c| c.is_ascii_digit() || matches!(c, ',' | '.' | '-')).collect();
    num.replace(',', ".").parse().ok()
}

/// Einmalig prüfen (unabhängig vom laufenden PC Monitor).
pub fn probe() -> TemperatureStatus {
    for (namespace, label) in SOURCES {
        let Ok(conn) = WMIConnection::with_namespace_path(namespace) else { continue };
        let sensors = wmi_sensors(&conn).unwrap_or_default();
        return TemperatureStatus { source: Some(label), temperature: pick_cpu_temperature(&sensors) };
    }
    if let Some(sensors) = web_sensors() {
        return TemperatureStatus { source: Some(WEB_LABEL), temperature: pick_cpu_temperature(&sensors) };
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
    fn reads_the_web_server_tree() {
        // Auszug aus einem echten data.json (deutsches Windows: Komma als Dezimaltrennzeichen)
        let json: serde_json::Value = serde_json::from_str(
            r#"{"id":0,"Text":"Sensor","Children":[{"id":1,"Text":"PC","Children":[
                {"id":2,"Text":"AMD Ryzen 5 4500","Children":[{"id":3,"Text":"Temperatures","Children":[
                    {"id":4,"Text":"Core (Tctl/Tdie)","SensorId":"/amdcpu/0/temperature/2","Type":"Temperature","Value":"52,4 °C","RawValue":"52,4 °C","Children":[]},
                    {"id":5,"Text":"Core #1","SensorId":"/amdcpu/0/temperature/3","Type":"Temperature","Value":"49,0 °C","RawValue":"49,0 °C","Children":[]}]},
                  {"id":6,"Text":"Load","Children":[
                    {"id":7,"Text":"CPU Total","SensorId":"/amdcpu/0/load/0","Type":"Load","Value":"12,0 %","RawValue":"12,0 %","Children":[]}]}]},
                {"id":8,"Text":"NVIDIA GeForce GTX 1070","Children":[
                    {"id":9,"Text":"GPU Core","SensorId":"/gpu-nvidia/0/temperature/0","Type":"Temperature","Value":"61.0 °C","RawValue":"61.0 °C","Children":[]}]}]}]}"#,
        )
        .unwrap();
        let mut sensors = Vec::new();
        collect_web_sensors(&json, &mut sensors);
        assert_eq!(sensors.len(), 3, "nur Temperaturen");
        assert_eq!(pick_cpu_temperature(&sensors), Some(52.4));
        assert_eq!(parse_number("61.0 °C"), Some(61.0));
        assert_eq!(parse_number("-"), None);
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
