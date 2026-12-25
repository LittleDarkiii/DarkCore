//! Hintergrund-Dienst des Mod Managers: sieht alle 30 Minuten nach neuen Dateien in den Mod-Ordnern und sucht auf
//! Wunsch einmal am Tag nach Updates. Installiert oder verändert wird hier nie etwas.

use super::ModuleService;
use crate::catalog::cache;
use crate::commands::mods::{all_targets, route, EVENT_CHANGED};
use crate::db::{self, Database};
use crate::error::AppResult;
use crate::mods::{self, conflicts, modrinth};
use crate::notify::{self, Priority};
use std::sync::mpsc::{channel, RecvTimeoutError, Sender};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

/// „1“ = einmal am Tag bei Modrinth nach Updates fragen (Standard: aus)
const SETTING_UPDATES: &str = "mods.autoUpdates";
const SETTING_CHECKED: &str = "mods.updatesAt";
const SETTING_KNOWN: &str = "mods.updatesKnown";

pub struct ModsService {
    stop: Sender<()>,
}

impl ModuleService for ModsService {
    fn stop(self: Box<Self>) {
        let _ = self.stop.send(());
    }
}

impl ModsService {
    pub fn start(app: AppHandle) -> Option<Self> {
        let (stop, rx) = channel();
        std::thread::Builder::new()
            .name("darkcore-mods".into())
            .spawn(move || {
                let mut wait = Duration::from_secs(90);
                while let Err(RecvTimeoutError::Timeout) = rx.recv_timeout(wait) {
                    wait = Duration::from_secs(30 * 60);
                    let gaming = app.try_state::<crate::tracker::TrackerService>().is_some_and(|t| !t.status().running.is_empty());
                    if !gaming {
                        let _ = look(&app);
                    }
                }
            })
            .ok()?;
        Some(Self { stop })
    }
}

fn look(app: &AppHandle) -> AppResult<()> {
    let db = app.state::<Database>();
    let targets = all_targets(app)?;
    for t in &targets {
        let Ok(items) = mods::list(&db, t) else { continue };
        let fresh = mods::unseen(&db, t, &items)?;
        if fresh.is_empty() {
            continue;
        }
        let _ = app.emit(EVENT_CHANGED, ());
        let title = if fresh.len() == 1 { tr!("Neue Mod gefunden", "New mod found").to_string() } else { trf!("{} neue Mods gefunden", "{} new mods found", fresh.len()) };
        let names: Vec<&str> = items.iter().filter(|m| fresh.contains(&m.file)).map(|m| m.meta.name.as_str()).take(3).collect();
        notify::show_to(app, Priority::Normal, "mods", title, format!("{}: {}", t.name, names.join(", ")), route(&t.key));
        let issues = conflicts::find(t, &items);
        if let Some(i) = issues.iter().find(|i| i.level == conflicts::Level::Sure && i.files.iter().any(|f| fresh.contains(f))) {
            notify::show_to(app, Priority::Normal, "mods", trf!("Mod-Konflikt in {}", "Mod conflict in {}", t.name), i.title.clone(), route(&t.key));
        }
    }
    let get = |key: &str| db::settings::get(&db, key).ok().flatten();
    let last: i64 = get(SETTING_CHECKED).and_then(|s| s.parse().ok()).unwrap_or(0);
    if get(SETTING_UPDATES).as_deref() == Some("1") && !(0..cache::DAY).contains(&(cache::now() - last)) {
        let known: Vec<String> = get(SETTING_KNOWN).and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default();
        let mut now = Vec::new();
        for t in targets.iter().filter(|t| modrinth::supported(t).is_ok()) {
            let found = modrinth::updates(&db, t, &mods::list(&db, t)?)?.updates;
            // Jedes Update nur einmal melden
            let new: Vec<&str> = found.iter().filter(|u| !known.contains(&format!("{}|{}", t.key, u.version_id))).map(|u| u.name.as_str()).collect();
            if !new.is_empty() {
                let title = if new.len() == 1 { tr!("Mod-Update verfügbar", "Mod update available").to_string() } else { trf!("{} Mod-Updates verfügbar", "{} mod updates available", new.len()) };
                let names = new.iter().take(3).copied().collect::<Vec<_>>().join(", ");
                notify::show_to(app, Priority::Normal, "mods", title, format!("{}: {names}", t.name), format!("{}&tab=updates", route(&t.key)));
            }
            now.extend(found.iter().map(|u| format!("{}|{}", t.key, u.version_id)));
        }
        db::settings::set(&db, SETTING_KNOWN, &serde_json::to_string(&now).unwrap_or_default())?;
        db::settings::set(&db, SETTING_CHECKED, &cache::now().to_string())?;
    }
    Ok(())
}
