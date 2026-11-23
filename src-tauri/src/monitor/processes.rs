//! PC Monitor → Prozessübersicht (nur lesend).
//!
//! Gemessen wird nur auf Anfrage, also nur solange der Reiter „Prozesse“ offen ist. Die CPU-Last eines
//! Prozesses ergibt sich aus dem Abstand zur vorigen Abfrage; die allererste Abfrage zeigt deshalb 0 %.
//! Wird die Übersicht eine Minute lang nicht gebraucht, gibt DARKCORE den Speicher dafür wieder frei.
//! Es gibt bewusst KEINE Funktion zum Beenden von Prozessen.

use serde::Serialize;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};

/// Ohne Abfrage so lange → Prozessliste verwerfen
const DROP_AFTER: Duration = Duration::from_secs(60);

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessInfo {
    pub pid: u32,
    pub name: String,
    /// Anteil an der GESAMTEN CPU (0–100 %, wie im Task-Manager)
    pub cpu: f32,
    /// Arbeitsspeicher in Bytes
    pub memory: u64,
    /// Pfad der EXE, falls lesbar (bei Systemprozessen oft nicht)
    pub exe: Option<String>,
}

#[derive(Default)]
pub struct ProcessService {
    state: Mutex<Option<(System, Instant)>>,
}

impl ProcessService {
    pub fn list(&self) -> Vec<ProcessInfo> {
        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        if guard.as_ref().is_some_and(|(_, last)| last.elapsed() > DROP_AFTER) {
            *guard = None; // lange nicht gebraucht → neu anfangen (CPU-Werte wären sonst irreführend)
        }
        if guard.is_none() {
            let Ok(sys) = System::new() else { return Vec::new() };
            *guard = Some((sys, Instant::now()));
        }
        let Some((sys, last)) = guard.as_mut() else { return Vec::new() };
        sys.refresh_processes_specifics(
            ProcessesToUpdate::All,
            true,
            ProcessRefreshKind::nothing().with_cpu().with_memory().with_exe(UpdateKind::OnlyIfNotSet),
        );
        *last = Instant::now();
        let cores = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(1) as f32;
        let mut list: Vec<ProcessInfo> = sys
            .processes()
            .values()
            .filter(|p| p.pid().as_u32() != 0)
            .map(|p| ProcessInfo {
                pid: p.pid().as_u32(),
                name: p.name().to_string_lossy().to_string(),
                cpu: (p.cpu_usage() / cores).clamp(0.0, 100.0),
                memory: p.memory(),
                exe: p.exe().map(|e| e.display().to_string()),
            })
            .collect();
        list.sort_by(|a, b| b.cpu.total_cmp(&a.cpu).then(b.memory.cmp(&a.memory)));
        list
    }

    /// Zum Testen: Speicher sofort freigeben.
    #[cfg(test)]
    fn is_empty(&self) -> bool {
        self.state.lock().unwrap().is_none()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lists_real_processes_including_this_test() {
        let service = ProcessService::default();
        assert!(service.is_empty());
        let first = service.list();
        assert!(first.len() > 5, "Es sollten mehrere Prozesse laufen");
        let own = std::process::id();
        let me = first.iter().find(|p| p.pid == own).expect("Eigener Prozess fehlt");
        assert!(me.memory > 0);
        assert!(first.iter().all(|p| (0.0..=100.0).contains(&p.cpu)));
        std::thread::sleep(Duration::from_millis(300));
        assert!(!service.list().is_empty());
    }
}
