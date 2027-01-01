//! Fernsteuerung für andere Programme und Verknüpfungen – rein lokal, ohne Netzwerk.
//!
//! - `darkcore.exe --toggle-mini` schaltet den Mini-Modus um, `--open-screenshots` öffnet die Galerie.
//!   Läuft DARKCORE schon, reicht das Single-Instance-Plugin die Argumente an die laufende App weiter.
//! - Beim Start schreibt DARKCORE eine Kennung in die Einstellungen (`remote.control`). Nur wenn sie zur
//!   installierten Programmdatei passt, schicken andere Programme diese Argumente. Ältere Versionen kennen sie nicht.
//!
//! Es gibt nur diese zwei festen Befehle – keine freien Pfade oder Seitenadressen von außen.

use crate::db::{self, Database};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager};

const ARG_TOGGLE_MINI: &str = "--toggle-mini";
const ARG_SCREENSHOTS: &str = "--open-screenshots";
const SCREENSHOTS_ROUTE: &str = "/tools?view=screenshots";
const SETTING_MARKER: &str = "remote.control";
/// Erhöhen, wenn sich die Befehle so ändern, dass andere Programme das wissen müssen.
const API: u32 = 1;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Remote {
    ToggleMini,
    Screenshots,
}

/// Seite, die beim Start über die Befehlszeile verlangt wurde, bevor die Oberfläche zuhören konnte.
#[derive(Default)]
pub struct PendingRoute(Mutex<Option<String>>);

pub fn parse<I: IntoIterator<Item = S>, S: AsRef<str>>(args: I) -> Option<Remote> {
    // Das erste Argument ist immer der Programmpfad
    args.into_iter().skip(1).find_map(|a| match a.as_ref() {
        ARG_TOGGLE_MINI => Some(Remote::ToggleMini),
        ARG_SCREENSHOTS => Some(Remote::Screenshots),
        _ => None,
    })
}

/// Ein zweiter Start: Befehl ausführen, sonst wie bisher das Fenster zeigen.
pub fn second_instance(app: &AppHandle, args: &[String]) {
    match parse(args) {
        // Ohne Datenbank startet DARKCORE noch – dann gibt es auch noch nichts umzuschalten
        Some(Remote::ToggleMini) if app.try_state::<Database>().is_some() => {
            crate::app_window::toggle_mini_in_background(app)
        }
        Some(Remote::ToggleMini) => {}
        Some(Remote::Screenshots) => {
            crate::app_window::show_main(app);
            let _ = app.emit(crate::notify::EVENT_NAVIGATE, SCREENSHOTS_ROUTE);
        }
        None => crate::app_window::show_main(app),
    }
}

/// DARKCORE war noch nicht offen: Befehl aus dem eigenen Start ausführen (am Ende von `setup`).
pub fn first_instance(app: &AppHandle) {
    match parse(std::env::args()) {
        Some(Remote::ToggleMini) => {
            // Gewünscht ist nur das kleine Fenster – das große startet minimiert
            if let Some(w) = app.get_webview_window(crate::app_window::MAIN) {
                let _ = w.minimize();
            }
            crate::app_window::toggle_mini_in_background(app);
        }
        Some(Remote::Screenshots) => {
            let pending = app.state::<PendingRoute>();
            *pending.0.lock().unwrap_or_else(|e| e.into_inner()) = Some(SCREENSHOTS_ROUTE.into());
        }
        None => {}
    }
}

/// Die Oberfläche holt die vorgemerkte Seite einmal ab, sobald sie zuhört.
#[tauri::command]
pub fn take_pending_route(pending: tauri::State<'_, PendingRoute>) -> Option<String> {
    pending.0.lock().unwrap_or_else(|e| e.into_inner()).take()
}

/// Kennung für andere Programme. Größe und Änderungszeit binden sie an genau diese Programmdatei:
/// Nach einem Wechsel auf eine andere (auch ältere) Version gilt sie nicht mehr.
fn marker(exe: &std::path::Path) -> Option<String> {
    let meta = std::fs::metadata(exe).ok()?;
    let modified = meta.modified().ok()?.duration_since(std::time::UNIX_EPOCH).ok()?.as_secs();
    Some(serde_json::json!({ "api": API, "exe": exe.to_string_lossy(), "size": meta.len(), "modified": modified }).to_string())
}

pub fn announce(db: &Database) {
    if let Some(value) = std::env::current_exe().ok().and_then(|exe| marker(&exe)) {
        let _ = db::settings::set(db, SETTING_MARKER, &value);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_two_known_arguments_count() {
        assert_eq!(parse(["darkcore.exe", "--toggle-mini"]), Some(Remote::ToggleMini));
        assert_eq!(parse(["darkcore.exe", "--open-screenshots"]), Some(Remote::Screenshots));
        assert_eq!(parse(["darkcore.exe"]), None);
        assert_eq!(parse(["darkcore.exe", "--autostart"]), None);
        assert_eq!(parse(["darkcore.exe", "--open=/settings"]), None);
        assert_eq!(parse(["--toggle-mini"]), None);
        assert_eq!(parse(Vec::<String>::new()), None);
    }

    #[test]
    fn the_marker_names_the_running_program() {
        let db = Database::open_in_memory().unwrap();
        announce(&db);
        let raw = db::settings::get(&db, SETTING_MARKER).unwrap().unwrap();
        let v: serde_json::Value = serde_json::from_str(&raw).unwrap();
        let exe = std::env::current_exe().unwrap();
        assert_eq!(v["api"], 1);
        assert_eq!(v["exe"], exe.to_string_lossy().as_ref());
        assert_eq!(v["size"], std::fs::metadata(&exe).unwrap().len());
    }
}
