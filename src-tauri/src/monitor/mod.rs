//! PC Monitor – misst Hardwarewerte in einem eigenen Hintergrund-Thread.
//!
//! Ressourcen-Regel: Gemessen wird NUR, solange die Oberfläche Werte abfragt (Monitor-Seite oder
//! Dashboard-Widget sichtbar). Fragt 3 Sekunden niemand nach, schläft der Thread – 0 % CPU beim Spielen.

mod cpu_clock;
mod gpu;
mod sampler;
mod temperature;
pub mod types;

use sampler::Sampler;
use std::sync::{Arc, Mutex, RwLock};
use std::time::{Duration, Instant};
pub use types::Snapshot;

/// Messtakt
const INTERVAL: Duration = Duration::from_millis(1000);
/// Nach dieser Zeit ohne Abfrage pausiert die Messung
const IDLE_AFTER: Duration = Duration::from_secs(3);

#[derive(Default)]
struct Shared {
    latest: RwLock<Option<Snapshot>>,
    error: RwLock<Option<String>>,
    last_request: Mutex<Option<Instant>>,
}

pub struct MonitorService {
    shared: Arc<Shared>,
}

/// Der Monitor soll nie die ganze App mitreißen: verriegelte Sperren einfach weiterverwenden.
macro_rules! lock {
    ($e:expr) => {
        $e.unwrap_or_else(|poisoned| poisoned.into_inner())
    };
}

impl MonitorService {
    pub fn start() -> Self {
        let shared = Arc::new(Shared::default());
        let worker = shared.clone();
        std::thread::Builder::new()
            .name("darkcore-monitor".into())
            .spawn(move || run(worker))
            .expect("Monitor-Thread konnte nicht gestartet werden");
        Self { shared }
    }

    /// Neuester Messpunkt. Jeder Aufruf hält die Messung für weitere 3 Sekunden aktiv.
    /// `Ok(None)` = Messung startet gerade.
    pub fn snapshot(&self) -> Result<Option<Snapshot>, String> {
        *lock!(self.shared.last_request.lock()) = Some(Instant::now());
        if let Some(err) = lock!(self.shared.error.read()).clone() {
            return Err(err);
        }
        Ok(lock!(self.shared.latest.read()).clone())
    }
}

fn run(shared: Arc<Shared>) {
    let mut sampler: Option<Sampler> = None;
    let mut active = false;

    loop {
        let wanted = lock!(shared.last_request.lock()).is_some_and(|t| t.elapsed() < IDLE_AFTER);
        if !wanted {
            if active {
                // Pause: alte Werte verwerfen, damit nach dem Aufwachen nichts Veraltetes angezeigt wird.
                *lock!(shared.latest.write()) = None;
                active = false;
            }
            std::thread::sleep(Duration::from_millis(200));
            continue;
        }

        if sampler.is_none() {
            match Sampler::new() {
                Ok(s) => sampler = Some(s),
                Err(e) => {
                    *lock!(shared.error.write()) = Some(e);
                    std::thread::sleep(Duration::from_secs(5));
                    continue;
                }
            }
        }
        let s = sampler.as_mut().expect("gerade erstellt");

        if !active {
            s.prime();
            active = true;
            // Kurze Wartezeit, damit die erste Messung sinnvolle Raten hat.
            std::thread::sleep(Duration::from_millis(500));
        }

        let started = Instant::now();
        let snapshot = s.sample();
        *lock!(shared.latest.write()) = Some(snapshot);
        std::thread::sleep(INTERVAL.saturating_sub(started.elapsed()));
    }
}
