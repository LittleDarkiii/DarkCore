//! Zentrale Stelle für Windows-Benachrichtigungen von DARKCORE.
//!
//! Regel (vereinbart): Während ein Spiel läuft, werden **gewöhnliche** Mitteilungen gesammelt und nach
//! dem Spiel angezeigt. **Wichtige** (z. B. ein selbst gestellter Timer) und **kritische**
//! (z. B. Temperaturwarnung) erscheinen sofort.

use std::sync::Mutex;
use tauri::{AppHandle, Manager};
use tauri_plugin_notification::NotificationExt;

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
    let _ = app.notification().builder().title(&msg.title).body(&msg.body).show();
}

/// Mitteilung anzeigen oder (während eines Spiels) für später sammeln.
pub fn show(app: &AppHandle, priority: Priority, category: &'static str, title: impl Into<String>, body: impl Into<String>) {
    let msg = Message { category, title: title.into(), body: body.into() };
    let now = match app.try_state::<Notifier>() {
        Some(n) => n.route(priority, gaming(app), msg),
        None => Some(msg),
    };
    if let Some(msg) = now {
        deliver(app, &msg);
    }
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
            let more = if count > 3 { format!("\n… und {} weitere", count - 3) } else { String::new() };
            deliver(
                app,
                &Message {
                    category: "summary",
                    title: format!("DARKCORE · {count} Mitteilungen während deines Spiels"),
                    body: format!("{}{more}", lines.join("\n")),
                },
            );
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn msg(t: &str) -> Message {
        Message { category: "test", title: t.into(), body: String::new() }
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
