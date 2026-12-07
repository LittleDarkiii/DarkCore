//! Modul Systemwächter: warnt bei hohen Temperaturen, vollem Arbeitsspeicher und wenig Speicherplatz.
//!
//! - Speicherplatz: beliebig viele Regeln (bis 16), jede für ein bestimmtes Laufwerk oder für
//!   „alle internen Laufwerke“, jeweils mit eigenem Grenzwert.
//!
//! - Nutzt die Messwerte des PC Monitors (alle 5 Sekunden) – es wird nichts doppelt gemessen.
//! - Läuft nur, solange das Modul eingeschaltet ist. Ausgeschaltet meldet es sich beim Monitor ab;
//!   der Monitor schläft dann wieder, wenn sonst niemand Werte braucht.
//! - Eine Warnung kommt erst, wenn ein Grenzwert eine Mindestdauer überschritten ist. Danach kommt die
//!   nächste erst, wenn sich der Wert deutlich erholt hat UND eine Abkühlzeit vergangen ist.

use crate::db::{self, Database};
use crate::events::{self, DcEvent};
use crate::modules::ModuleService;
use crate::monitor::{MonitorService, Snapshot};
use crate::notify::{self, Priority};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{channel, RecvTimeoutError};
use std::sync::Arc;
use std::thread::JoinHandle;
use std::time::Duration;
use tauri::{AppHandle, Manager};

pub const SETTING_RULES: &str = "watchdog.rules";

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Rule {
    pub enabled: bool,
    pub threshold: f64,
}

/// Speicherplatz-Regel für ein Laufwerk. `mount` leer = alle internen (nicht entfernbaren) Laufwerke.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskRule {
    #[serde(default)]
    pub mount: String,
    pub enabled: bool,
    pub threshold: f64,
}

pub const MAX_DISK_RULES: usize = 16;

/// Alle Regeln. Temperaturen in °C, RAM in % belegt, Speicherplatz in % frei.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Rules {
    pub cpu_temp: Rule,
    pub gpu_temp: Rule,
    pub ram: Rule,
    #[serde(default)]
    pub disks: Vec<DiskRule>,
    /// Alte Einzelregel bis Version 1.2.0 – wird beim Laden in `disks` übernommen und nicht mehr gespeichert.
    #[serde(default, skip_serializing)]
    pub disk: Option<Rule>,
}

impl Default for Rules {
    fn default() -> Self {
        Self {
            cpu_temp: Rule { enabled: true, threshold: 90.0 },
            gpu_temp: Rule { enabled: true, threshold: 85.0 },
            ram: Rule { enabled: true, threshold: 90.0 },
            disks: vec![DiskRule { mount: String::new(), enabled: true, threshold: 10.0 }],
            disk: None,
        }
    }
}

/// Laufwerksbuchstaben vergleichbar machen: „d:“, „D:\“ und „D:/“ sind dasselbe Laufwerk.
pub fn normalize_mount(m: &str) -> String {
    let t = m.trim().trim_end_matches(['\\', '/']).to_uppercase();
    if t.is_empty() {
        t
    } else {
        format!("{t}\\")
    }
}

/// Wie sich eine Regel verhält.
#[derive(Debug, Clone, Copy)]
struct Kind {
    id: &'static str,
    /// Erlaubter Bereich für den Grenzwert
    range: (f64, f64),
    /// true = Warnung, wenn der Wert ÜBER dem Grenzwert liegt; false = wenn er DARUNTER liegt
    above: bool,
    /// So lange muss der Grenzwert überschritten sein (ms)
    min_ms: u64,
    /// So weit muss sich der Wert erholen, bevor wieder gewarnt werden darf
    hysteresis: f64,
    /// Mindestabstand zwischen zwei Warnungen derselben Regel (ms)
    cooldown_ms: u64,
    critical: bool,
}

const CPU_TEMP: Kind = Kind {
    id: "cpuTemp",
    range: (50.0, 110.0),
    above: true,
    min_ms: 30_000,
    hysteresis: 5.0,
    cooldown_ms: 10 * 60_000,
    critical: true,
};
const GPU_TEMP: Kind = Kind { id: "gpuTemp", ..CPU_TEMP };
const RAM: Kind = Kind {
    id: "ram",
    range: (50.0, 99.0),
    above: true,
    min_ms: 60_000,
    hysteresis: 5.0,
    cooldown_ms: 30 * 60_000,
    critical: false,
};
const DISK: Kind = Kind {
    id: "disk",
    range: (1.0, 50.0),
    above: false,
    min_ms: 0,
    hysteresis: 2.0,
    cooldown_ms: 6 * 3_600_000,
    critical: false,
};

fn clamp_threshold(v: f64, kind: Kind) -> f64 {
    let v = if v.is_finite() { v } else { kind.range.0 };
    v.clamp(kind.range.0, kind.range.1).round()
}

impl Rules {
    /// Unsinnige Werte (z. B. von Hand in der Datenbank geändert) auf den erlaubten Bereich begrenzen
    /// und eine alte Einzelregel für Speicherplatz in die Liste übernehmen.
    pub fn sanitized(mut self) -> Self {
        for (rule, kind) in [(&mut self.cpu_temp, CPU_TEMP), (&mut self.gpu_temp, GPU_TEMP), (&mut self.ram, RAM)] {
            rule.threshold = clamp_threshold(rule.threshold, kind);
        }
        if let Some(old) = self.disk.take() {
            if self.disks.is_empty() {
                self.disks.push(DiskRule { mount: String::new(), enabled: old.enabled, threshold: old.threshold });
            }
        }
        self.disks.truncate(MAX_DISK_RULES);
        for d in &mut self.disks {
            d.mount = normalize_mount(&d.mount);
            d.threshold = clamp_threshold(d.threshold, DISK);
        }
        self
    }
}

pub fn load_rules(db: &Database) -> Rules {
    db::settings::get(db, SETTING_RULES)
        .ok()
        .flatten()
        .and_then(|raw| serde_json::from_str::<Rules>(&raw).ok())
        .unwrap_or_default()
        .sanitized()
}

pub fn save_rules(db: &Database, rules: Rules) -> crate::error::AppResult<Rules> {
    let rules = rules.sanitized();
    db::settings::set(db, SETTING_RULES, &serde_json::to_string(&rules).unwrap_or_default())?;
    Ok(rules)
}

// ── Auswertung (ohne Seiteneffekte, testbar) ──────────────────

#[derive(Debug, Default, Clone)]
struct RuleState {
    since: Option<u64>,
    /// false = es wurde gewarnt und der Wert hat sich noch nicht erholt
    disarmed: bool,
    last_alert: Option<u64>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Alert {
    pub rule: &'static str,
    pub value: f64,
    pub threshold: f64,
    pub critical: bool,
    pub title: String,
    pub body: String,
}

#[derive(Default)]
pub struct Evaluator {
    states: HashMap<String, RuleState>,
}

impl Evaluator {
    fn check(&mut self, key: &str, kind: Kind, rule: Rule, value: Option<f64>, now: u64) -> bool {
        let state = self.states.entry(key.to_string()).or_default();
        let (Some(value), true) = (value, rule.enabled) else {
            state.since = None;
            return false;
        };
        let breached = if kind.above { value >= rule.threshold } else { value <= rule.threshold };
        if !breached {
            state.since = None;
            let recovered = if kind.above {
                value < rule.threshold - kind.hysteresis
            } else {
                value > rule.threshold + kind.hysteresis
            };
            if recovered {
                state.disarmed = false;
            }
            return false;
        }
        let since = *state.since.get_or_insert(now);
        let long_enough = now.saturating_sub(since) >= kind.min_ms;
        let cooled = state.last_alert.is_none_or(|t| now.saturating_sub(t) >= kind.cooldown_ms);
        if long_enough && cooled && !state.disarmed {
            state.disarmed = true;
            state.last_alert = Some(now);
            return true;
        }
        false
    }

    /// Prüft einen Messpunkt gegen alle Regeln. `now` in Millisekunden.
    pub fn evaluate(&mut self, rules: &Rules, s: &Snapshot, now: u64) -> Vec<Alert> {
        let mut alerts = Vec::new();
        let cpu = s.cpu.temperature.map(f64::from);
        if self.check("cpuTemp", CPU_TEMP, rules.cpu_temp, cpu, now) {
            let v = cpu.unwrap_or_default();
            alerts.push(Alert {
                rule: CPU_TEMP.id,
                value: v,
                threshold: rules.cpu_temp.threshold,
                critical: CPU_TEMP.critical,
                title: trf!("Systemwächter · CPU {v:.0} °C", "Watchdog · CPU {v:.0} °C"),
                body: trf!("Der Prozessor ist seit über 30 Sekunden heißer als {:.0} °C. Lüfter und Belüftung prüfen.", "The processor has been hotter than {:.0} °C for over 30 seconds. Check fans and airflow.",
                    rules.cpu_temp.threshold
                ),
            });
        }
        let gpu = s.gpu.as_ref().and_then(|g| g.temperature).map(f64::from);
        if self.check("gpuTemp", GPU_TEMP, rules.gpu_temp, gpu, now) {
            let v = gpu.unwrap_or_default();
            alerts.push(Alert {
                rule: GPU_TEMP.id,
                value: v,
                threshold: rules.gpu_temp.threshold,
                critical: GPU_TEMP.critical,
                title: trf!("Systemwächter · Grafikkarte {v:.0} °C", "Watchdog · Graphics card {v:.0} °C"),
                body: trf!("Die Grafikkarte ist seit über 30 Sekunden heißer als {:.0} °C. Lüfter und Belüftung prüfen.", "The graphics card has been hotter than {:.0} °C for over 30 seconds. Check fans and airflow.",
                    rules.gpu_temp.threshold
                ),
            });
        }
        let ram = (s.memory.total > 0).then(|| s.memory.used as f64 / s.memory.total as f64 * 100.0);
        if self.check("ram", RAM, rules.ram, ram, now) {
            let v = ram.unwrap_or_default();
            alerts.push(Alert {
                rule: RAM.id,
                value: v,
                threshold: rules.ram.threshold,
                critical: RAM.critical,
                title: trf!("Systemwächter · Arbeitsspeicher {v:.0} % belegt", "Watchdog · Memory {v:.0} % used"),
                body: tr!("Der Arbeitsspeicher ist seit über einer Minute fast voll. Nicht benötigte Programme schließen.", "Memory has been almost full for over a minute. Close programs you don't need.")
                    .into(),
            });
        }
        for dr in &rules.disks {
            let rule = Rule { enabled: dr.enabled, threshold: dr.threshold };
            let target = normalize_mount(&dr.mount);
            // Alle internen Laufwerke – oder genau das gewählte (dann auch ein externes)
            let disks = s.disks.iter().filter(|d| {
                d.total > 0 && if target.is_empty() { !d.removable } else { normalize_mount(&d.mount) == target }
            });
            for d in disks {
                let free = d.available as f64 / d.total as f64 * 100.0;
                // Schlüssel je Regel UND Laufwerk: zwei Regeln für dasselbe Laufwerk stören sich nicht
                let key = format!("disk:{target}:{}:{}", dr.threshold, normalize_mount(&d.mount));
                if self.check(&key, DISK, rule, Some(free), now) {
                    let gb = d.available as f64 / 1_073_741_824.0;
                    alerts.push(Alert {
                        rule: DISK.id,
                        value: free,
                        threshold: dr.threshold,
                        critical: DISK.critical,
                        title: trf!("Systemwächter · Wenig Platz auf {}", "Watchdog · Low disk space on {}", d.mount),
                        body: trf!("Nur noch {gb:.1} GB frei ({free:.0} %).", "Only {gb:.1} GB free ({free:.0} %)."),
                    });
                }
            }
        }
        alerts
    }
}

// ── Dienst ───────────────────────────────────────────────────

pub struct WatchdogService {
    app: AppHandle,
    stop: Arc<AtomicBool>,
    handle: Option<JoinHandle<()>>,
}

impl WatchdogService {
    pub fn start(app: AppHandle) -> Option<Self> {
        let (tx, rx) = channel::<Snapshot>();
        app.state::<MonitorService>().set_watcher(Some(tx));
        let stop = Arc::new(AtomicBool::new(false));
        let flag = stop.clone();
        let worker = app.clone();
        let handle = std::thread::Builder::new()
            .name("darkcore-watchdog".into())
            .spawn(move || {
                let mut evaluator = Evaluator::default();
                let started = std::time::Instant::now();
                while !flag.load(Ordering::Relaxed) {
                    match rx.recv_timeout(Duration::from_millis(500)) {
                        Ok(snapshot) => {
                            let rules = load_rules(&worker.state::<Database>());
                            let now = started.elapsed().as_millis() as u64;
                            for alert in evaluator.evaluate(&rules, &snapshot, now) {
                                let priority = if alert.critical { Priority::Critical } else { Priority::Normal };
                                notify::show(&worker, priority, "watchdog", alert.title.clone(), alert.body.clone());
                                events::publish(
                                    &worker,
                                    DcEvent::ThresholdExceeded {
                                        rule: alert.rule.into(),
                                        value: alert.value,
                                        threshold: alert.threshold,
                                    },
                                );
                            }
                        }
                        Err(RecvTimeoutError::Timeout) => {}
                        Err(RecvTimeoutError::Disconnected) => break,
                    }
                }
            })
            .ok();
        if handle.is_none() {
            app.state::<MonitorService>().set_watcher(None);
            return None;
        }
        Some(Self { app, stop, handle })
    }
}

impl ModuleService for WatchdogService {
    fn stop(mut self: Box<Self>) {
        self.stop.store(true, Ordering::Relaxed);
        // Beim Monitor abmelden → er misst nur noch, wenn ihn sonst jemand braucht
        self.app.state::<MonitorService>().set_watcher(None);
        if let Some(h) = self.handle.take() {
            let _ = h.join();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::monitor::types::{CpuStats, DiskStats, GpuStats, MemoryStats, NetworkStats};

    fn disk(mount: &str, removable: bool, free_pct: f64) -> DiskStats {
        DiskStats {
            mount: mount.into(),
            label: String::new(),
            kind: "SSD".into(),
            removable,
            total: 1000,
            available: (free_pct * 10.0) as u64,
            read_bps: 0.0,
            write_bps: 0.0,
        }
    }

    fn snap(cpu_temp: Option<f32>, gpu_temp: Option<f32>, ram_pct: f64, disk_free_pct: f64) -> Snapshot {
        Snapshot {
            timestamp: 0,
            uptime_secs: None,
            cpu: CpuStats {
                model: "Test-CPU".into(),
                physical_cores: Some(6),
                threads: 12,
                usage: 10.0,
                per_core: vec![],
                clock_mhz: None,
                base_clock_mhz: None,
                temperature: cpu_temp,
                temperature_source: None,
            },
            memory: MemoryStats { total: 1000, used: (ram_pct * 10.0) as u64, available: 0 },
            gpu: gpu_temp.map(|t| GpuStats {
                name: "Test-GPU".into(),
                source: "nvml",
                usage: None,
                temperature: Some(t),
                vram_total: None,
                vram_used: None,
                core_clock_mhz: None,
                memory_clock_mhz: None,
                power_watts: None,
                fan_percent: None,
            }),
            disks: vec![disk("C:\\", false, disk_free_pct)],
            network: NetworkStats { rx_bps: 0.0, tx_bps: 0.0, rx_session: 0, tx_session: 0 },
        }
    }

    const S: u64 = 1000;

    #[test]
    fn temperature_warns_only_after_the_minimum_duration() {
        let mut e = Evaluator::default();
        let rules = Rules::default();
        let hot = snap(Some(95.0), None, 10.0, 80.0);
        assert!(e.evaluate(&rules, &hot, 0).is_empty());
        assert!(e.evaluate(&rules, &hot, 25 * S).is_empty());
        let alerts = e.evaluate(&rules, &hot, 30 * S);
        assert_eq!(alerts.len(), 1);
        assert_eq!(alerts[0].rule, "cpuTemp");
        assert!(alerts[0].critical);
    }

    #[test]
    fn short_spikes_do_not_warn() {
        let mut e = Evaluator::default();
        let rules = Rules::default();
        assert!(e.evaluate(&rules, &snap(Some(95.0), None, 10.0, 80.0), 0).is_empty());
        assert!(e.evaluate(&rules, &snap(Some(70.0), None, 10.0, 80.0), 20 * S).is_empty());
        assert!(e.evaluate(&rules, &snap(Some(95.0), None, 10.0, 80.0), 25 * S).is_empty());
        assert!(e.evaluate(&rules, &snap(Some(95.0), None, 10.0, 80.0), 50 * S).is_empty());
    }

    #[test]
    fn no_repeated_warnings_until_cooled_down_and_recovered() {
        let mut e = Evaluator::default();
        let rules = Rules::default();
        let hot = snap(None, Some(90.0), 10.0, 80.0);
        e.evaluate(&rules, &hot, 0);
        assert_eq!(e.evaluate(&rules, &hot, 30 * S).len(), 1);
        // Bleibt heiß → keine weitere Warnung, auch nicht nach der Abkühlzeit
        assert!(e.evaluate(&rules, &hot, 20 * 60 * S).is_empty());
        // Nur knapp unter dem Grenzwert → noch nicht „erholt“
        e.evaluate(&rules, &snap(None, Some(83.0), 10.0, 80.0), 21 * 60 * S);
        e.evaluate(&rules, &hot, 22 * 60 * S);
        assert!(e.evaluate(&rules, &hot, 23 * 60 * S).is_empty());
        // Deutlich abgekühlt, dann wieder heiß → neue Warnung
        e.evaluate(&rules, &snap(None, Some(70.0), 10.0, 80.0), 24 * 60 * S);
        e.evaluate(&rules, &hot, 25 * 60 * S);
        assert_eq!(e.evaluate(&rules, &hot, 26 * 60 * S).len(), 1);
    }

    #[test]
    fn ram_and_disk_warnings_are_not_critical() {
        let mut e = Evaluator::default();
        let rules = Rules::default();
        let full = snap(None, None, 95.0, 5.0);
        let first = e.evaluate(&rules, &full, 0);
        assert_eq!(first.iter().map(|a| a.rule).collect::<Vec<_>>(), vec!["disk"]);
        let later = e.evaluate(&rules, &full, 60 * S);
        assert_eq!(later.iter().map(|a| a.rule).collect::<Vec<_>>(), vec!["ram"]);
        assert!(first.iter().chain(&later).all(|a| !a.critical));
    }

    #[test]
    fn disabled_rules_and_missing_values_never_warn() {
        let mut e = Evaluator::default();
        let mut rules = Rules::default();
        rules.gpu_temp.enabled = false;
        let s = snap(None, Some(105.0), 10.0, 80.0);
        e.evaluate(&rules, &s, 0);
        assert!(e.evaluate(&rules, &s, 60 * S).is_empty());
    }

    #[test]
    fn thresholds_are_kept_in_range() {
        let r = Rules {
            cpu_temp: Rule { enabled: true, threshold: 500.0 },
            gpu_temp: Rule { enabled: true, threshold: f64::NAN },
            ram: Rule { enabled: true, threshold: 10.0 },
            disks: vec![DiskRule { mount: "d:".into(), enabled: true, threshold: 75.4 }; 20],
            disk: None,
        }
        .sanitized();
        assert_eq!(r.cpu_temp.threshold, 110.0);
        assert_eq!(r.gpu_temp.threshold, 50.0);
        assert_eq!(r.ram.threshold, 50.0);
        assert_eq!(r.disks.len(), MAX_DISK_RULES);
        assert_eq!(r.disks[0].threshold, 50.0);
        assert_eq!(r.disks[0].mount, "D:\\");
    }

    #[test]
    fn old_single_disk_rule_is_migrated() {
        let old = r#"{"cpuTemp":{"enabled":true,"threshold":90},"gpuTemp":{"enabled":true,"threshold":85},
            "ram":{"enabled":true,"threshold":90},"disk":{"enabled":false,"threshold":15}}"#;
        let r = serde_json::from_str::<Rules>(old).unwrap().sanitized();
        assert_eq!(r.disks, vec![DiskRule { mount: String::new(), enabled: false, threshold: 15.0 }]);
        // Beim Speichern wird nur noch die neue Liste geschrieben
        let json = serde_json::to_string(&r).unwrap();
        assert!(json.contains("\"disks\"") && !json.contains("\"disk\""));
        // Alle Speicherplatz-Regeln gelöscht → bleibt leer (keine Wiederkehr der Standardregel)
        let mut none = r.clone();
        none.disks.clear();
        let back = serde_json::from_str::<Rules>(&serde_json::to_string(&none).unwrap()).unwrap().sanitized();
        assert!(back.disks.is_empty());
    }

    #[test]
    fn disk_rules_target_the_chosen_drive() {
        let mut e = Evaluator::default();
        let rules = Rules {
            disks: vec![
                DiskRule { mount: "d:".into(), enabled: true, threshold: 20.0 },
                DiskRule { mount: "D:\\".into(), enabled: true, threshold: 5.0 },
            ],
            ..Rules::default()
        };
        let mut s = snap(None, None, 10.0, 3.0); // C: fast voll – wird hier NICHT überwacht
        s.disks.push(disk("D:\\", false, 15.0));
        s.disks.push(disk("E:\\", true, 1.0));
        let alerts = e.evaluate(&rules, &s, 0);
        assert_eq!(alerts.len(), 1);
        assert!(alerts[0].title.contains("D:"));
        assert_eq!(alerts[0].threshold, 20.0);
        // D: fällt unter 5 % → die zweite Regel für dasselbe Laufwerk meldet sich zusätzlich
        s.disks[1] = disk("D:\\", false, 4.0);
        let alerts = e.evaluate(&rules, &s, 1000);
        assert_eq!(alerts.iter().map(|a| a.threshold).collect::<Vec<_>>(), vec![5.0]);
    }

    #[test]
    fn all_drives_rule_skips_removable_but_explicit_rule_checks_it() {
        let mut e = Evaluator::default();
        let mut rules = Rules::default();
        let mut s = snap(None, None, 10.0, 80.0);
        s.disks.push(disk("E:\\", true, 2.0));
        assert!(e.evaluate(&rules, &s, 0).is_empty());
        rules.disks.push(DiskRule { mount: "E:\\".into(), enabled: true, threshold: 10.0 });
        assert_eq!(e.evaluate(&rules, &s, 1000).len(), 1);
    }

    #[test]
    fn rules_are_stored_in_settings() {
        let db = Database::open_in_memory().unwrap();
        assert_eq!(load_rules(&db), Rules::default());
        let mut r = Rules::default();
        r.ram.enabled = false;
        r.disks.push(DiskRule { mount: "D:\\".into(), enabled: true, threshold: 20.0 });
        save_rules(&db, r).unwrap();
        let back = load_rules(&db);
        assert!(!back.ram.enabled);
        assert_eq!(back.disks.len(), 2);
    }
}
