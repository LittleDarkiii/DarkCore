//! PC Monitor → Prozessübersicht mit „Beenden“ (wie im Task-Manager).
//!
//! Gemessen wird nur auf Anfrage, also nur solange der Reiter „Prozesse“ offen ist. Die CPU-Last eines
//! Prozesses ergibt sich aus dem Abstand zur vorigen Abfrage; die allererste Abfrage zeigt deshalb 0 %.
//! Wird die Übersicht eine Minute lang nicht gebraucht, gibt DARKCORE den Speicher dafür wieder frei.
//!
//! Beenden: nur nach Bestätigung in der Oberfläche. Windows-Kernprozesse und DARKCORE selbst sind gesperrt –
//! ihr Beenden würde Windows abstürzen lassen bzw. DARKCORE schließen. Vor dem Beenden wird geprüft, dass
//! unter der PID noch derselbe Prozess läuft (PIDs werden von Windows wiederverwendet).

use serde::Serialize;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};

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
    /// Darf nicht beendet werden (Windows-Kernprozess oder DARKCORE selbst)
    pub protected: bool,
}

/// Prozesse, deren Beenden Windows zum Absturz bringt oder abmeldet (Bluescreen „CRITICAL_PROCESS_DIED“).
const CRITICAL: [&str; 16] = [
    "system", "registry", "secure system", "memory compression", "smss.exe", "csrss.exe", "wininit.exe",
    "winlogon.exe", "services.exe", "lsass.exe", "lsaiso.exe", "svchost.exe", "fontdrvhost.exe", "dwm.exe",
    "sihost.exe", "system idle process",
];

/// Darf dieser Prozess beendet werden?
pub fn is_protected(pid: u32, name: &str) -> bool {
    pid <= 4 || pid == std::process::id() || CRITICAL.contains(&name.to_lowercase().as_str())
}

#[derive(Debug, Default, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KillReport {
    /// Erfolgreich beendet
    pub killed: u32,
    /// Läuft schon nicht mehr (oder PID gehört inzwischen einem anderen Prozess)
    pub gone: u32,
    /// Windows hat das Beenden verweigert (meist: Prozess läuft mit Administratorrechten)
    pub denied: u32,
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
                protected: is_protected(p.pid().as_u32(), &p.name().to_string_lossy()),
            })
            .collect();
        list.sort_by(|a, b| b.cpu.total_cmp(&a.cpu).then(b.memory.cmp(&a.memory)));
        list
    }

    /// Prozesse beenden. `name` muss zum Prozess passen, sonst wird er nicht angerührt.
    pub fn kill(&self, pids: &[u32], name: &str) -> Result<KillReport, String> {
        if is_protected(u32::MAX, name) {
            return Err(trf!("„{name}“ ist ein Windows-Kernprozess und kann nicht beendet werden", "“{name}” is a core Windows process and can't be ended"));
        }
        let Ok(mut sys) = System::new() else { return Err(tr!("Prozessliste nicht lesbar", "Process list can't be read").into()) };
        let ids: Vec<Pid> = pids.iter().map(|p| Pid::from_u32(*p)).collect();
        sys.refresh_processes_specifics(ProcessesToUpdate::Some(&ids), true, ProcessRefreshKind::nothing());
        let mut report = KillReport::default();
        for pid in ids {
            match sys.process(pid) {
                Some(p) if p.name().to_string_lossy().eq_ignore_ascii_case(name) => {
                    if is_protected(pid.as_u32(), name) {
                        return Err(trf!("„{name}“ kann nicht beendet werden", "“{name}” can't be ended"));
                    }
                    if p.kill() {
                        report.killed += 1;
                    } else {
                        report.denied += 1;
                    }
                }
                _ => report.gone += 1,
            }
        }
        Ok(report)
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
        assert!(me.protected, "DARKCORE selbst darf nicht beendet werden");
    }

    #[test]
    fn protects_windows_core_processes() {
        for n in ["csrss.exe", "WINLOGON.EXE", "svchost.exe", "System"] {
            assert!(is_protected(1234, n), "{n}");
        }
        assert!(is_protected(4, "irgendwas.exe"));
        assert!(!is_protected(1234, "chrome.exe"));
        assert!(!is_protected(1234, "explorer.exe"));
        assert!(ProcessService::default().kill(&[1234], "csrss.exe").is_err());
    }

    #[test]
    fn kills_a_real_child_process_but_not_a_wrong_name() {
        let mut child = std::process::Command::new("ping")
            .args(["-n", "30", "127.0.0.1"])
            .stdout(std::process::Stdio::null())
            .spawn()
            .unwrap();
        let pid = child.id();
        let service = ProcessService::default();
        // Falscher Name → wird nicht angerührt
        let r = service.kill(&[pid], "chrome.exe").unwrap();
        assert_eq!((r.killed, r.gone), (0, 1));
        assert!(child.try_wait().unwrap().is_none(), "Prozess muss noch laufen");
        // Richtiger Name → beendet
        let r = service.kill(&[pid], "PING.EXE").unwrap();
        assert_eq!(r.killed, 1);
        let status = child.wait().unwrap();
        assert!(!status.success());
    }
}
