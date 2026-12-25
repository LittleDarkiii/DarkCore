//! Hintergrund von Game Discovery: höchstens einmal am Tag eigene Spiele mit Shop-Angaben ergänzen,
//! Preise der Wunschliste auffrischen und Neues melden. Nie während eines Spiels.

use super::ModuleService;
use crate::catalog::enrich::{self, WishNews};
use crate::catalog::recommend::{self, Kind};
use crate::catalog::steam::Locale;
use crate::catalog::{self, cache};
use crate::db::{self, Database};
use crate::error::AppResult;
use crate::notify::{self, Priority};
use std::collections::HashSet;
use std::sync::mpsc::{channel, RecvTimeoutError, Sender};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

const SETTING_LAST: &str = "discovery.lastRun";
const SETTING_SEEN: &str = "discovery.lastPicks";
const SETTING_PICKS_AT: &str = "discovery.picksAt";
/// „0“ = keine Mitteilungen von Game Discovery
pub const SETTING_NOTIFY: &str = "discovery.notify";
pub const EVENT_CHANGED: &str = "catalog://changed";

pub struct DiscoveryService {
    stop: Sender<()>,
}

impl ModuleService for DiscoveryService {
    fn stop(self: Box<Self>) {
        let _ = self.stop.send(());
    }
}

fn number(db: &Database, key: &str) -> i64 {
    db::settings::get(db, key).ok().flatten().and_then(|s| s.parse().ok()).unwrap_or(0)
}

impl DiscoveryService {
    pub fn start(app: AppHandle) -> Option<Self> {
        let (stop, rx) = channel();
        std::thread::Builder::new()
            .name("darkcore-discovery".into())
            .spawn(move || {
                let mut wait = Duration::from_secs(60);
                while let Err(RecvTimeoutError::Timeout) = rx.recv_timeout(wait) {
                    wait = Duration::from_secs(15 * 60);
                    let gaming = app.try_state::<crate::tracker::TrackerService>().is_some_and(|t| !t.status().running.is_empty());
                    let db = app.state::<Database>();
                    let last = number(&db, SETTING_LAST);
                    if gaming || (0..cache::DAY).contains(&(cache::now() - last)) {
                        continue;
                    }
                    // Ohne Internet bleibt der Zeitpunkt stehen → in 15 Minuten der nächste Versuch
                    if daily(&app, &db).is_ok() {
                        let _ = db::settings::set(&db, SETTING_LAST, &cache::now().to_string());
                    }
                }
            })
            .ok()?;
        Some(Self { stop })
    }
}

/// Lohnt sich eine Mitteilung? Mindestens drei der ersten zehn Vorschläge sind neu und die letzte ist eine Woche her.
fn picks_are_news(seen: &HashSet<u32>, top: &[u32], last: i64, now: i64) -> bool {
    !seen.is_empty() && now - last >= 7 * cache::DAY && top.iter().filter(|id| !seen.contains(id)).count() >= 3
}

fn daily(app: &AppHandle, db: &Database) -> AppResult<()> {
    let loc = Locale::current();
    catalog::link_library(db)?;
    enrich::run(db, &loc, 14 * cache::DAY)?;
    let news = enrich::refresh_wishlist(db, &loc)?;
    let _ = app.emit(EVENT_CHANGED, ());
    let speak = db::settings::get(db, SETTING_NOTIFY).ok().flatten().as_deref() != Some("0");
    if speak {
        for n in news {
            match n {
                WishNews::Discount { catalog_id, name, percent, price } => notify::show_to(
                    app,
                    Priority::Normal,
                    "discovery",
                    trf!("{name}: {percent} % reduziert", "{name}: {percent}% off"),
                    trf!("Von deiner Wunschliste, jetzt {price} bei Steam", "From your wishlist, now {price} on Steam"),
                    format!("/discover/game/c{catalog_id}"),
                ),
                WishNews::Released { catalog_id, name } => notify::show_to(
                    app,
                    Priority::Normal,
                    "discovery",
                    trf!("{name} ist erschienen!", "{name} is out!"),
                    tr!("Von deiner Wunschliste", "From your wishlist"),
                    format!("/discover/game/c{catalog_id}"),
                ),
            }
        }
    }
    let picks = recommend::section(db, Kind::ForYou, &loc)?.items;
    let top: Vec<u32> = picks.iter().take(10).map(|p| p.game.app_id).collect();
    let seen: HashSet<u32> = db::settings::get(db, SETTING_SEEN)?.and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default();
    let now = cache::now();
    let tell = picks_are_news(&seen, &top, number(db, SETTING_PICKS_AT), now);
    if tell && speak {
        let names: Vec<&str> = picks.iter().filter(|p| !seen.contains(&p.game.app_id)).take(3).map(|p| p.game.name.as_str()).collect();
        notify::show_to(app, Priority::Normal, "discovery", tr!("Neue Empfehlungen für dich", "New recommendations for you"), names.join(", "), "/discover?tab=foryou");
    }
    if tell || seen.is_empty() {
        db::settings::set(db, SETTING_SEEN, &serde_json::to_string(&top).unwrap_or_default())?;
        db::settings::set(db, SETTING_PICKS_AT, &now.to_string())?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recommendations_are_announced_rarely() {
        let seen: HashSet<u32> = (1..=10).collect();
        let week = 7 * cache::DAY;
        assert!(picks_are_news(&seen, &[1, 2, 20, 21, 22], 0, week));
        assert!(!picks_are_news(&seen, &[1, 2, 20, 21, 22], 0, week - 1));
        assert!(!picks_are_news(&seen, &[1, 2, 3, 21, 22], 0, week));
        assert!(!picks_are_news(&HashSet::new(), &[1, 2, 3], 0, week), "beim ersten Mal nur merken");
    }
}
