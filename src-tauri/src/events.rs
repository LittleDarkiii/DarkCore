//! Interne Ereignis-Leitung des Backends.
//!
//! Dienste wie Spielzeit-Tracker, Timer oder Systemwächter **melden** hier, was passiert ist.
//! Module wie COMMAND **hören** zu und reagieren darauf. So muss der Tracker nichts über COMMAND wissen.
//!
//! - Ist kein Modul aktiv, hört niemand zu → ein Ereignis kostet praktisch nichts.
//! - Jeder Zuhörer bekommt eine eigene Warteschlange (Kanal) und arbeitet in seinem eigenen Thread.
//!   Ein langsamer oder abgestürzter Zuhörer bremst den Tracker deshalb nie aus.
//! - Beendet ein Modul seinen Thread, verschwindet sein Kanal beim nächsten Ereignis automatisch.

use serde::Serialize;
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::Mutex;

/// Alles, worauf Module reagieren können.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum DcEvent {
    /// Ein Spiel aus der Bibliothek wurde als laufend erkannt.
    #[serde(rename_all = "camelCase")]
    GameStarted {
        game_id: i64,
        /// Startzeit des Spielprozesses (Unix-Sekunden)
        started_at: i64,
        /// true = Das Spiel lief schon länger, bevor DARKCORE es bemerkt hat
        /// (z. B. DARKCORE wurde erst während des Spiels geöffnet). Start-Automatisierungen laufen dann nicht.
        late: bool,
    },
    /// Ein laufendes Spiel wurde beendet.
    #[serde(rename_all = "camelCase")]
    GameEnded {
        game_id: i64,
        /// Gespielte Zeit dieser Sitzung in Sekunden
        played_secs: i64,
    },
    /// Ein Gaming-Timer ist abgelaufen.
    #[serde(rename_all = "camelCase")]
    TimerFinished { timer_id: i64, label: String },
    /// Ein Messwert hat einen Grenzwert des Systemwächters überschritten.
    #[allow(dead_code)] // wird vom Systemwächter gemeldet (Phase 5)
    #[serde(rename_all = "camelCase")]
    ThresholdExceeded {
        /// z. B. "cpuTemp", "gpuTemp", "ram", "disk"
        rule: String,
        value: f64,
        threshold: f64,
    },
}

#[derive(Default)]
pub struct EventBus {
    listeners: Mutex<Vec<(&'static str, Sender<DcEvent>)>>,
}

impl EventBus {
    /// Neuer Zuhörer. Ein vorhandener Zuhörer mit gleichem Namen wird ersetzt (z. B. Modul neu gestartet).
    pub fn subscribe(&self, name: &'static str) -> Receiver<DcEvent> {
        let (tx, rx) = channel();
        let mut list = self.listeners.lock().unwrap_or_else(|e| e.into_inner());
        list.retain(|(n, _)| *n != name);
        list.push((name, tx));
        rx
    }

    /// Ereignis an alle Zuhörer schicken. Kehrt sofort zurück.
    pub fn publish(&self, event: DcEvent) {
        let mut list = self.listeners.lock().unwrap_or_else(|e| e.into_inner());
        list.retain(|(_, tx)| tx.send(event.clone()).is_ok());
    }

    pub fn listener_count(&self) -> usize {
        self.listeners.lock().unwrap_or_else(|e| e.into_inner()).len()
    }
}

/// Bequem aus jedem Dienst heraus melden (falls die Leitung noch nicht bereitsteht, passiert nichts).
pub fn publish(app: &tauri::AppHandle, event: DcEvent) {
    use tauri::Manager;
    if let Some(bus) = app.try_state::<EventBus>() {
        bus.publish(event);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn started(id: i64) -> DcEvent {
        DcEvent::GameStarted { game_id: id, started_at: 0, late: false }
    }

    #[test]
    fn every_listener_gets_every_event() {
        let bus = EventBus::default();
        let a = bus.subscribe("a");
        let b = bus.subscribe("b");
        bus.publish(started(1));
        assert_eq!(a.try_recv().unwrap(), started(1));
        assert_eq!(b.try_recv().unwrap(), started(1));
    }

    #[test]
    fn without_listeners_nothing_happens() {
        let bus = EventBus::default();
        bus.publish(started(1));
        assert_eq!(bus.listener_count(), 0);
    }

    #[test]
    fn stopped_listeners_are_removed() {
        let bus = EventBus::default();
        let a = bus.subscribe("a");
        drop(a);
        let _b = bus.subscribe("b");
        bus.publish(started(1));
        assert_eq!(bus.listener_count(), 1);
    }

    #[test]
    fn resubscribing_replaces_the_old_listener() {
        let bus = EventBus::default();
        let old = bus.subscribe("command");
        let new = bus.subscribe("command");
        bus.publish(started(2));
        assert!(old.try_recv().is_err());
        assert_eq!(new.try_recv().unwrap(), started(2));
        assert_eq!(bus.listener_count(), 1);
    }
}
