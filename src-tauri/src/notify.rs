//! Zentrale Stelle für Windows-Benachrichtigungen von DARKCORE.
//!
//! Regel (vereinbart): Während ein Spiel läuft, werden **gewöhnliche** Mitteilungen gesammelt und nach
//! dem Spiel angezeigt. **Wichtige** (z. B. ein selbst gestellter Timer) und **kritische**
//! (z. B. Temperaturwarnung) erscheinen sofort.

use crate::db::Database;
use crate::error::AppResult;
use rusqlite::params;
use serde::Serialize;
use std::sync::Mutex;
use tauri::{AppHandle, Manager};
use tauri_plugin_notification::NotificationExt;

/// So viele Einträge behält der Mitteilungsverlauf.
pub const MAX_LOG: i64 = 500;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Priority {
    /// Darf warten, bis kein Spiel mehr läuft (z. B. „Aktion ausgeführt“, „wenig Speicherplatz“).
    Normal,
    /// Hat der Nutzer ausdrücklich so eingestellt (z. B. Timer) → sofort.
    Important,
    /// Gefahr für die Hardware (z. B. kritische Temperatur) → sofort.
    Critical,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Message {
    pub category: &'static str,
    pub title: String,
    pub body: String,
    /// Seite der Oberfläche, die ein Klick öffnet (z. B. „/games?view=found“)
    pub route: Option<String>,
}

/// Ereignis an die Oberfläche: diese Seite öffnen
pub const EVENT_NAVIGATE: &str = "app://navigate";

/// Klick auf eine Mitteilung: DARKCORE nach vorn holen und die passende Seite öffnen.
/// Windows meldet Klicks nur, solange die Mitteilung zu sehen ist – später führt der Verlauf dorthin.
pub fn install_click_handler(app: &AppHandle) {
    let handle = app.clone();
    let _ = app.notification().on_action(move |action| {
        crate::app_window::show_main(&handle);
        if let Some(route) = action.notification().and_then(|n| n.extra().get("route")).and_then(|r| r.as_str()) {
            let _ = tauri::Emitter::emit(&handle, EVENT_NAVIGATE, route);
        }
    });
}

/// Gesammelte Mitteilungen während eines Spiels.
#[derive(Default)]
pub struct Notifier {
    pending: Mutex<Vec<Message>>,
}

/// Höchstens so viele Mitteilungen werden gesammelt (ältere fallen weg, damit nichts ausufert).
const MAX_PENDING: usize = 50;

impl Notifier {
    /// Entscheidet, ob eine Mitteilung jetzt gezeigt wird. Gibt sie zurück, wenn ja.
    fn route(&self, priority: Priority, gaming: bool, msg: Message) -> Option<Message> {
        if priority == Priority::Normal && gaming {
            let mut pending = self.pending.lock().unwrap_or_else(|e| e.into_inner());
            if pending.len() >= MAX_PENDING {
                pending.remove(0);
            }
            pending.push(msg);
            None
        } else {
            Some(msg)
        }
    }

    /// Gesammelte Mitteilungen abholen (danach ist die Liste leer).
    fn take(&self) -> Vec<Message> {
        std::mem::take(&mut *self.pending.lock().unwrap_or_else(|e| e.into_inner()))
    }
}

fn gaming(app: &AppHandle) -> bool {
    app.try_state::<crate::tracker::TrackerService>()
        .is_some_and(|t| !t.status().running.is_empty())
}

fn deliver(app: &AppHandle, msg: &Message) {
    // Der Toast selbst ist stumm – DARKCORE spielt seinen eigenen Ton (siehe sound.rs)
    let mut toast = app.notification().builder().title(&msg.title).body(&msg.body);
    if let Some(route) = &msg.route {
        toast = toast.extra("route", route);
    }
    if toast.show().is_ok() {
        crate::sound::play_configured(app);
    }
}

impl Priority {
    fn key(self) -> &'static str {
        match self {
            Priority::Normal => "normal",
            Priority::Important => "important",
            Priority::Critical => "critical",
        }
    }
}

/// Mitteilung anzeigen oder (während eines Spiels) für später sammeln. Jede Mitteilung landet im Verlauf.
pub fn show(app: &AppHandle, priority: Priority, category: &'static str, title: impl Into<String>, body: impl Into<String>) {
    send(app, priority, Message { category, title: title.into(), body: body.into(), route: None });
}

/// Wie `show`, ein Klick öffnet aber die Seite `route`.
pub fn show_to(app: &AppHandle, priority: Priority, category: &'static str, title: impl Into<String>, body: impl Into<String>, route: impl Into<String>) {
    send(app, priority, Message { category, title: title.into(), body: body.into(), route: Some(route.into()) });
}

fn send(app: &AppHandle, priority: Priority, msg: Message) {
    let now = match app.try_state::<Notifier>() {
        Some(n) => n.route(priority, gaming(app), msg.clone()),
        None => Some(msg.clone()),
    };
    if let Some(db) = app.try_state::<Database>() {
        let _ = log(&db, &msg, priority, now.is_none());
    }
    if let Some(msg) = now {
        deliver(app, &msg);
    }
}

// ── Mitteilungsverlauf ───────────────────────────────────────

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LogEntry {
    pub id: i64,
    pub category: String,
    pub title: String,
    pub body: String,
    pub priority: String,
    pub deferred: bool,
    pub created_at: String,
    pub route: Option<String>,
}

pub fn log(db: &Database, msg: &Message, priority: Priority, deferred: bool) -> AppResult<()> {
    db.with(|c| {
        c.execute(
            "INSERT INTO ntf_log (category, title, body, priority, deferred, route) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![msg.category, msg.title, msg.body, priority.key(), deferred as i64, msg.route],
        )?;
        c.execute("DELETE FROM ntf_log WHERE id NOT IN (SELECT id FROM ntf_log ORDER BY id DESC LIMIT ?1)", [MAX_LOG])
    })?;
    Ok(())
}

pub fn list_log(db: &Database, category: Option<&str>, limit: i64) -> AppResult<Vec<LogEntry>> {
    db.with(|c| {
        let mut stmt = c.prepare(
            "SELECT id, category, title, body, priority, deferred, created_at, route FROM ntf_log
             WHERE (?1 IS NULL OR category = ?1) ORDER BY id DESC LIMIT ?2",
        )?;
        let rows = stmt.query_map(params![category, limit.clamp(1, MAX_LOG)], |r| {
            Ok(LogEntry {
                id: r.get(0)?,
                category: r.get(1)?,
                title: r.get(2)?,
                body: r.get(3)?,
                priority: r.get(4)?,
                deferred: r.get::<_, i64>(5)? != 0,
                created_at: r.get(6)?,
                route: r.get(7)?,
            })
        })?;
        rows.collect()
    })
}

pub fn clear_log(db: &Database) -> AppResult<usize> {
    db.with(|c| c.execute("DELETE FROM ntf_log", []))
}

/// Nach dem Spiel: Gesammeltes zeigen. Eine Mitteilung erscheint unverändert, mehrere als Zusammenfassung.
pub fn flush(app: &AppHandle) {
    let Some(n) = app.try_state::<Notifier>() else { return };
    let pending = n.take();
    match pending.len() {
        0 => {}
        1 => deliver(app, &pending[0]),
        count => {
            let lines: Vec<String> = pending.iter().rev().take(3).map(|m| format!("• {}", m.title)).collect();
            let more = if count > 3 { trf!("\n… und {} weitere", "\n… and {} more", count - 3) } else { String::new() };
            deliver(
                app,
                &Message {
                    category: "summary",
                    title: trf!("DARKCORE · {count} Mitteilungen während deines Spiels", "DARKCORE · {count} notifications during your game"),
                    body: format!("{}{more}", lines.join("\n")),
                    route: Some("/settings?to=set-notify".into()),
                },
            );
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn msg(t: &str) -> Message {
        Message { category: "test", title: t.into(), body: String::new(), route: Some("/games".into()) }
    }

    #[test]
    fn normal_messages_wait_while_gaming() {
        let n = Notifier::default();
        assert_eq!(n.route(Priority::Normal, true, msg("a")), None);
        assert_eq!(n.take(), vec![msg("a")]);
        assert!(n.take().is_empty());
    }

    #[test]
    fn important_and_critical_messages_show_immediately() {
        let n = Notifier::default();
        assert_eq!(n.route(Priority::Important, true, msg("Timer")), Some(msg("Timer")));
        assert_eq!(n.route(Priority::Critical, true, msg("Heiß")), Some(msg("Heiß")));
        assert_eq!(n.route(Priority::Normal, false, msg("Ohne Spiel")), Some(msg("Ohne Spiel")));
        assert!(n.take().is_empty());
    }

    #[test]
    fn log_keeps_the_latest_entries() {
        let db = Database::open_in_memory().unwrap();
        for i in 0..(MAX_LOG + 2) {
            log(&db, &msg(&i.to_string()), Priority::Normal, i % 2 == 0).unwrap();
        }
        let all = list_log(&db, None, 1000).unwrap();
        assert_eq!(all.len() as i64, MAX_LOG);
        assert_eq!(all[0].title, (MAX_LOG + 1).to_string());
        assert_eq!(all[0].route.as_deref(), Some("/games"));
        assert_eq!(list_log(&db, Some("test"), 5).unwrap().len(), 5);
        assert!(list_log(&db, Some("timer"), 5).unwrap().is_empty());
        assert_eq!(clear_log(&db).unwrap() as i64, MAX_LOG);
    }

    #[test]
    fn collection_is_limited() {
        let n = Notifier::default();
        for i in 0..(MAX_PENDING + 5) {
            n.route(Priority::Normal, true, msg(&i.to_string()));
        }
        let all = n.take();
        assert_eq!(all.len(), MAX_PENDING);
        assert_eq!(all[0].title, "5");
    }
}
