//! Zuschaltbare Module (COMMAND, Systemwächter, Musik, Quiz, Game Discovery, Mod Manager).
//!
//! - Der Zustand jedes Moduls steht in den Einstellungen (`module.<id>` = "1" / "0").
//!   Fehlt der Eintrag, ist das Modul **aus** – auch bei Nutzern, die DARKCORE schon lange verwenden.
//! - Nur eingeschaltete Module haben einen laufenden Dienst. Ausgeschaltet heißt: kein Thread,
//!   keine Messung, kein Zuhörer an der Ereignis-Leitung.
//! - Ein- und Ausschalten wirkt sofort, ohne Neustart.

pub mod command;
pub mod discovery;
pub mod mods;
pub mod music;
pub mod watchdog;

use crate::db::{self, Database};
use crate::error::{AppError, AppResult};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::Mutex;
use tauri::{AppHandle, Manager};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ModuleId {
    Command,
    Watchdog,
    Music,
    Quiz,
    Discovery,
    Mods,
}

impl ModuleId {
    pub const ALL: [ModuleId; 6] =
        [ModuleId::Command, ModuleId::Watchdog, ModuleId::Music, ModuleId::Quiz, ModuleId::Discovery, ModuleId::Mods];

    pub fn key(self) -> &'static str {
        match self {
            ModuleId::Command => "command",
            ModuleId::Watchdog => "watchdog",
            ModuleId::Music => "music",
            ModuleId::Quiz => "quiz",
            ModuleId::Discovery => "discovery",
            ModuleId::Mods => "mods",
        }
    }

    pub fn setting(self) -> String {
        format!("module.{}", self.key())
    }

    pub fn parse(s: &str) -> AppResult<Self> {
        Self::ALL
            .into_iter()
            .find(|m| m.key() == s)
            .ok_or_else(|| AppError::Invalid(trf!("Unbekanntes Modul: {s}", "Unknown module: {s}")))
    }
}

/// Ist das Modul eingeschaltet? (Standard: aus)
pub fn is_enabled(db: &Database, id: ModuleId) -> bool {
    db::settings::get(db, &id.setting()).ok().flatten().as_deref() == Some("1")
}

/// Ein laufender Modul-Dienst. `stop` beendet seinen Thread und gibt alle Ressourcen frei.
pub trait ModuleService: Send {
    fn stop(self: Box<Self>);
}

/// Startet den Dienst eines Moduls (falls es einen braucht).
fn start_service(app: &AppHandle, id: ModuleId) -> Option<Box<dyn ModuleService>> {
    match id {
        // Wartet auf Spielstart/-ende und startet passende Aktionen
        ModuleId::Command => command::triggers::TriggerService::start(app.clone()).map(|s| Box::new(s) as Box<dyn ModuleService>),
        // Bekommt die Messwerte des PC Monitors und warnt bei Grenzwerten
        ModuleId::Watchdog => watchdog::WatchdogService::start(app.clone()).map(|s| Box::new(s) as Box<dyn ModuleService>),
        // Liest alle 5 s, was in Spotify läuft, und speichert gehörte Songs
        ModuleId::Music => music::MusicService::start(app.clone()).map(|s| Box::new(s) as Box<dyn ModuleService>),
        // Einmal am Tag: Preise der Wunschliste und Angaben zu eigenen Spielen
        ModuleId::Discovery => discovery::DiscoveryService::start(app.clone()).map(|s| Box::new(s) as Box<dyn ModuleService>),
        // Sieht ab und zu nach neuen Dateien in den Mod-Ordnern
        ModuleId::Mods => mods::ModsService::start(app.clone()).map(|s| Box::new(s) as Box<dyn ModuleService>),
        // Nur Seiten, kein Hintergrund-Dienst
        ModuleId::Quiz => None,
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModuleState {
    pub id: ModuleId,
    pub enabled: bool,
    /// Läuft gerade ein Hintergrund-Dienst dieses Moduls?
    pub service_running: bool,
}

#[derive(Default)]
pub struct ModuleManager {
    services: Mutex<HashMap<ModuleId, Box<dyn ModuleService>>>,
}

impl ModuleManager {
    /// Beim App-Start: nur eingeschaltete Module starten.
    pub fn start_enabled(&self, app: &AppHandle) {
        let db = app.state::<Database>();
        for id in ModuleId::ALL {
            if is_enabled(&db, id) {
                self.ensure_running(app, id);
            }
        }
    }

    fn ensure_running(&self, app: &AppHandle, id: ModuleId) {
        let mut services = self.services.lock().unwrap_or_else(|e| e.into_inner());
        if let std::collections::hash_map::Entry::Vacant(slot) = services.entry(id) {
            if let Some(service) = start_service(app, id) {
                slot.insert(service);
            }
        }
    }

    fn ensure_stopped(&self, id: ModuleId) {
        let service = self.services.lock().unwrap_or_else(|e| e.into_inner()).remove(&id);
        if let Some(service) = service {
            service.stop();
        }
    }

    pub fn set_enabled(&self, app: &AppHandle, id: ModuleId, enabled: bool) -> AppResult<()> {
        db::settings::set(&app.state::<Database>(), &id.setting(), if enabled { "1" } else { "0" })?;
        if enabled {
            self.ensure_running(app, id);
        } else {
            self.ensure_stopped(id);
        }
        Ok(())
    }

    pub fn states(&self, db: &Database) -> Vec<ModuleState> {
        let services = self.services.lock().unwrap_or_else(|e| e.into_inner());
        ModuleId::ALL
            .into_iter()
            .map(|id| ModuleState { id, enabled: is_enabled(db, id), service_running: services.contains_key(&id) })
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn modules_are_off_by_default() {
        let db = Database::open_in_memory().unwrap();
        for id in ModuleId::ALL {
            assert!(!is_enabled(&db, id), "{} sollte aus sein", id.key());
        }
    }

    #[test]
    fn module_switch_is_stored_in_settings() {
        let db = Database::open_in_memory().unwrap();
        db::settings::set(&db, &ModuleId::Command.setting(), "1").unwrap();
        assert!(is_enabled(&db, ModuleId::Command));
        assert!(!is_enabled(&db, ModuleId::Watchdog));
        db::settings::set(&db, &ModuleId::Command.setting(), "0").unwrap();
        assert!(!is_enabled(&db, ModuleId::Command));
    }

    #[test]
    fn ids_round_trip() {
        for id in ModuleId::ALL {
            assert_eq!(ModuleId::parse(id.key()).unwrap(), id);
        }
        assert!(ModuleId::parse("server").is_err());
    }
}
