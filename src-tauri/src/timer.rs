//! Gaming-Timer im Hintergrund. Läuft im Backend, damit er auch bei minimiertem Fenster pünktlich ist
//! (Windows drosselt Zeitgeber in verborgenen Fenstern). Bei Ablauf: Windows-Benachrichtigung + Ereignis.

use crate::error::{AppError, AppResult};
use chrono::{DateTime, Duration as ChronoDuration, Utc};
use serde::Serialize;
use std::sync::atomic::{AtomicBool, AtomicI64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

pub const EVENT_FINISHED: &str = "timer://finished";
pub const EVENT_STARTED: &str = "timer://started";
const MAX_SECS: i64 = 24 * 3600;
const MAX_TIMERS: usize = 10;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TimerInfo {
    pub id: i64,
    pub label: String,
    pub duration_secs: i64,
    /// Ablaufzeitpunkt (UTC, ISO)
    pub ends_at: String,
}

struct Entry {
    info: TimerInfo,
    cancel: Arc<AtomicBool>,
}

pub struct TimerService {
    app: AppHandle,
    timers: Arc<Mutex<Vec<Entry>>>,
    next_id: AtomicI64,
}

impl TimerService {
    pub fn new(app: AppHandle) -> Self {
        Self { app, timers: Arc::new(Mutex::new(Vec::new())), next_id: AtomicI64::new(1) }
    }

    pub fn list(&self) -> Vec<TimerInfo> {
        self.timers.lock().unwrap_or_else(|e| e.into_inner()).iter().map(|e| e.info.clone()).collect()
    }

    pub fn start(&self, label: &str, duration_secs: i64) -> AppResult<TimerInfo> {
        if !(1..=MAX_SECS).contains(&duration_secs) {
            return Err(AppError::Invalid(tr!("Der Timer muss zwischen 1 Sekunde und 24 Stunden liegen", "The timer must be between 1 second and 24 hours").into()));
        }
        let label = label.trim();
        let label = if label.is_empty() { tr!("Timer", "Timer").to_string() } else { label.chars().take(60).collect() };
        let ends: DateTime<Utc> = Utc::now() + ChronoDuration::seconds(duration_secs);
        let info = TimerInfo {
            id: self.next_id.fetch_add(1, Ordering::Relaxed),
            label,
            duration_secs,
            ends_at: crate::db::sessions::iso(ends),
        };
        let cancel = Arc::new(AtomicBool::new(false));
        {
            let mut timers = self.timers.lock().unwrap_or_else(|e| e.into_inner());
            if timers.len() >= MAX_TIMERS {
                return Err(AppError::Invalid(trf!("Höchstens {MAX_TIMERS} Timer gleichzeitig", "No more than {MAX_TIMERS} timers at once")));
            }
            timers.push(Entry { info: info.clone(), cancel: cancel.clone() });
        }
        // Oberfläche informieren (z. B. wenn COMMAND einen Timer gestartet hat).
        let _ = self.app.emit(EVENT_STARTED, info.clone());

        let app = self.app.clone();
        let timers = self.timers.clone();
        let done = info.clone();
        std::thread::spawn(move || {
            // In kleinen Schritten schlafen, damit „Abbrechen“ sofort wirkt.
            while Utc::now() < ends {
                if cancel.load(Ordering::Relaxed) {
                    return;
                }
                std::thread::sleep(Duration::from_millis(250));
            }
            if cancel.load(Ordering::Relaxed) {
                return;
            }
            timers.lock().unwrap_or_else(|e| e.into_inner()).retain(|e| e.info.id != done.id);
            let notify = crate::db::settings::get(&app.state::<crate::db::Database>(), "notify.timer")
                .ok()
                .flatten()
                .as_deref()
                != Some("0");
            if notify {
                // Selbst gestellter Timer → sofort, auch während eines Spiels.
                crate::notify::show(&app, crate::notify::Priority::Important, "timer", tr!("DARKCORE · Timer abgelaufen", "DARKCORE · Timer finished"), &done.label);
            }
            crate::events::publish(
                &app,
                crate::events::DcEvent::TimerFinished { timer_id: done.id, label: done.label.clone() },
            );
            let _ = app.emit(EVENT_FINISHED, done);
        });
        Ok(info)
    }

    pub fn cancel(&self, id: i64) -> AppResult<()> {
        let mut timers = self.timers.lock().unwrap_or_else(|e| e.into_inner());
        let Some(pos) = timers.iter().position(|e| e.info.id == id) else {
            return Err(AppError::NotFound(trf!("Timer #{id}", "Timer #{id}")));
        };
        timers.remove(pos).cancel.store(true, Ordering::Relaxed);
        Ok(())
    }
}
