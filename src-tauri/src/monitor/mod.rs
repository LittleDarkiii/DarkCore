//! PC Monitor – misst Hardwarewerte in einem eigenen Hintergrund-Thread.
//!
//! Zwei Betriebsarten:
//! - **Live** (Monitor-Seite/Dashboard sichtbar): jede Sekunde messen, Werte an die Oberfläche geben.
//! - **Verlauf** (Performance Center, abschaltbar): sonst nur alle 5 Sekunden messen und pro Minute
//!   eine Zusammenfassung speichern. Ist beides aus, schläft der Thread (0 % CPU).
//! - **Systemwächter** (Modul, abschaltbar): bekommt dieselben Messwerte (alle 5 Sekunden) mit.
//!   Es wird dafür nichts doppelt gemessen.

mod cpu_clock;
mod gpu;
pub mod processes;
mod recorder;
mod sampler;
pub mod temperature;
pub mod types;

use crate::db::{self, Database};
use recorder::MinuteAggregator;
use sampler::Sampler;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::Sender;
use std::sync::{Arc, Mutex, RwLock};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};
pub use types::Snapshot;

/// Messtakt bei geöffneter Monitor-Ansicht
const LIVE_INTERVAL: Duration = Duration::from_millis(1000);
/// Messtakt nur für den Verlauf
const RECORD_INTERVAL: Duration = Duration::from_secs(5);
/// Nach dieser Zeit ohne Abfrage endet der Live-Modus
const IDLE_AFTER: Duration = Duration::from_secs(3);
pub const SETTING_RECORDING: &str = "perf.recording";

#[derive(Default)]
struct Shared {
    latest: RwLock<Option<Snapshot>>,
    error: RwLock<Option<String>>,
    last_request: Mutex<Option<Instant>>,
    recording: AtomicBool,
    /// Empfänger der Messwerte (Systemwächter). None = niemand schaut zu.
    watcher: Mutex<Option<Sender<Snapshot>>>,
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
    pub fn start(app: AppHandle) -> Self {
        let shared = Arc::new(Shared::default());
        let recording = db::settings::get(&app.state::<Database>(), SETTING_RECORDING)
            .ok()
            .flatten()
            .as_deref()
            != Some("0");
        shared.recording.store(recording, Ordering::Relaxed);
        let worker = shared.clone();
        std::thread::Builder::new()
            .name("darkcore-monitor".into())
            .spawn(move || run(app, worker))
            .expect(tr!("Monitor-Thread konnte nicht gestartet werden", "Monitor thread couldn't be started"));
        Self { shared }
    }

    /// Neuester Messpunkt. Jeder Aufruf hält den Live-Modus für weitere 3 Sekunden aktiv.
    /// `Ok(None)` = Messung startet gerade.
    pub fn snapshot(&self) -> Result<Option<Snapshot>, String> {
        *lock!(self.shared.last_request.lock()) = Some(Instant::now());
        if let Some(err) = lock!(self.shared.error.read()).clone() {
            return Err(err);
        }
        Ok(lock!(self.shared.latest.read()).clone())
    }

    pub fn is_recording(&self) -> bool {
        self.shared.recording.load(Ordering::Relaxed)
    }

    pub fn set_recording(&self, on: bool) {
        self.shared.recording.store(on, Ordering::Relaxed);
    }

    /// Systemwächter an- oder abmelden. Solange einer angemeldet ist, wird mindestens alle 5 Sekunden gemessen.
    pub fn set_watcher(&self, watcher: Option<Sender<Snapshot>>) {
        *lock!(self.shared.watcher.lock()) = watcher;
    }
}

fn live_wanted(shared: &Shared) -> bool {
    lock!(shared.last_request.lock()).is_some_and(|t| t.elapsed() < IDLE_AFTER)
}

/// Welches Spiel läuft gerade? (vom Spielzeit-Tracker)
fn running_game(app: &AppHandle) -> Option<i64> {
    app.try_state::<crate::tracker::TrackerService>()?.status().running.first().map(|r| r.game_id)
}

fn run(app: AppHandle, shared: Arc<Shared>) {
    let mut sampler: Option<Sampler> = None;
    let mut primed = false;
    let mut live = false;
    let mut agg = MinuteAggregator::default();
    let mut last_prune: Option<Instant> = None;

    loop {
        let wanted = live_wanted(&shared);
        let recording = shared.recording.load(Ordering::Relaxed);
        let watching = lock!(shared.watcher.lock()).is_some();

        if !wanted && live {
            // Live-Modus endet: alte Werte verwerfen, damit nach dem Aufwachen nichts Veraltetes erscheint.
            *lock!(shared.latest.write()) = None;
            live = false;
        }
        if !wanted && !recording && !watching {
            primed = false;
            agg = MinuteAggregator::default();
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
        if !primed {
            s.prime();
            primed = true;
            // Kurze Wartezeit, damit die erste Messung sinnvolle Raten hat.
            std::thread::sleep(Duration::from_millis(500));
        }

        let started = Instant::now();
        let snapshot = s.sample();

        if recording {
            let db = app.state::<Database>();
            if let Some(row) = agg.add(&snapshot, running_game(&app)) {
                let _ = db::perf::insert(&db, &row);
            }
            // Einmal pro Stunde alte Einträge entfernen
            if last_prune.is_none_or(|t| t.elapsed() > Duration::from_secs(3600)) {
                let _ = db::perf::prune(&db, (snapshot.timestamp / 1000) as i64);
                last_prune = Some(Instant::now());
            }
        }
        if watching {
            let mut watcher = lock!(shared.watcher.lock());
            // Systemwächter beendet → abmelden
            if watcher.as_ref().is_some_and(|tx| tx.send(snapshot.clone()).is_err()) {
                *watcher = None;
            }
        }
        if wanted {
            live = true;
            *lock!(shared.latest.write()) = Some(snapshot);
        }

        // Schlafen bis zur nächsten Messung – im Verlaufsmodus aufwachen, sobald die Oberfläche Live-Werte will.
        let interval = if wanted { LIVE_INTERVAL } else { RECORD_INTERVAL };
        while started.elapsed() < interval {
            if !wanted && live_wanted(&shared) {
                break;
            }
            std::thread::sleep(Duration::from_millis(100));
        }
    }
}
