//! Fenster-Verhalten: Symbol im Infobereich (Tray), „Schließen = im Hintergrund weiterlaufen“ und Mini-Modus.
//!
//! - Schließen blendet DARKCORE nur aus (abschaltbar). Spielzeit-Erfassung, Leistungsverlauf und Timer
//!   laufen im Backend weiter – so entstehen keine Lücken im Performance-Verlauf. Die Oberfläche schläft
//!   dabei (siehe power.rs). Beenden geht über das Tray-Menü.
//! - Mini-Modus: kleines Fenster immer im Vordergrund (Uhr, Spielzeit der Sitzung, Systemwerte).
//!   Es nutzt dieselbe Oberfläche (index.html) und erkennt sich an seiner Fensterkennung „mini“.

use crate::db::{self, Database};
use std::sync::Mutex;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{
    AppHandle, Emitter, Manager, PhysicalPosition, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
    WindowEvent,
};

pub const MAIN: &str = "main";
pub const MINI: &str = "mini";
/// "1" (Standard) = Schließen blendet nur aus; "0" = Schließen beendet DARKCORE.
pub const SETTING_CLOSE_TO_TRAY: &str = "app.closeToTray";
/// Hinweis „läuft im Hintergrund weiter“ wurde schon einmal gezeigt
const SETTING_TRAY_HINT: &str = "app.trayHintShown";
/// Letzte Position des Mini-Fensters ("x,y", physische Pixel)
const SETTING_MINI_POS: &str = "mini.position";
const MINI_WIDTH: f64 = 248.0;
const MINI_HEIGHT: f64 = 180.0;

/// Letzte Position des Mini-Fensters (wird beim Schließen gespeichert, nicht bei jeder Bewegung).
static MINI_POS: Mutex<Option<PhysicalPosition<i32>>> = Mutex::new(None);

fn setting(app: &AppHandle, key: &str) -> Option<String> {
    db::settings::get(&app.state::<Database>(), key)
        .ok()
        .flatten()
}

pub fn close_to_tray(app: &AppHandle) -> bool {
    setting(app, SETTING_CLOSE_TO_TRAY).as_deref() != Some("0")
}

/// Hauptfenster zeigen (aus dem Tray, vom Mini-Fenster oder bei einem zweiten Start).
pub fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(MAIN) {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
        crate::power::set(&w, false);
    }
}

/// Hauptfenster in den Hintergrund (Tray). Die Oberfläche schläft, das Backend misst weiter.
fn hide_main(app: &AppHandle, w: &WebviewWindow) {
    let _ = w.hide();
    crate::power::set(w, true);
    // Beim ersten Mal erklären, wo DARKCORE geblieben ist
    if setting(app, SETTING_TRAY_HINT).is_none() {
        let _ = db::settings::set(&app.state::<Database>(), SETTING_TRAY_HINT, "1");
        // Nicht im Fenster-Ereignis selbst (Haupt-Thread) – Mitteilung und Ton auf eigenem Thread
        let app = app.clone();
        std::thread::spawn(move || {
            crate::notify::show(
            &app,
            crate::notify::Priority::Important,
            "app",
            tr!("DARKCORE läuft im Hintergrund weiter", "DARKCORE keeps running in the background"),
            tr!(
                "Spielzeit und Leistungsverlauf werden weiter erfasst. Öffnen oder beenden über das Symbol im Infobereich.",
                "Playtime and performance history keep being recorded. Open or quit via the icon in the notification area."
            ),
        )
        });
    }
}

/// Tray-Symbol anlegen und das Schließen des Hauptfensters abfangen.
pub fn install(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(
        app,
        "open",
        tr!("DARKCORE öffnen", "Open DARKCORE"),
        true,
        None::<&str>,
    )?;
    let mini = MenuItem::with_id(
        app,
        "mini",
        tr!("Mini-Modus ein/aus", "Toggle mini mode"),
        true,
        None::<&str>,
    )?;
    let quit = MenuItem::with_id(app, "quit", tr!("Beenden", "Quit"), true, None::<&str>)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&open, &mini, &separator, &quit])?;

    let mut tray = TrayIconBuilder::with_id("darkcore")
        // Demo (eigene Kennung, Bernstein-Icon) auch am Tooltip erkennbar
        .tooltip(if app.config().identifier == crate::demo::DEMO_IDENTIFIER { "DARKCORE Demo" } else { "DARKCORE" })
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "open" => show_main(app),
            // Nicht hier im Menü-Ereignis bauen: unter Windows würde das die App blockieren (eigener Thread)
            "mini" => toggle_mini_in_background(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;

    if let Some(main) = app.get_webview_window(MAIN) {
        let handle = app.clone();
        let w = main.clone();
        main.on_window_event(move |event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                if close_to_tray(&handle) {
                    hide_main(&handle, &w);
                } else {
                    // Wirklich beenden – auch das Mini-Fenster schließt dann mit.
                    handle.exit(0);
                }
            }
        });
    }
    Ok(())
}

// ── Mini-Modus ───────────────────────────────────────────────

fn parse_pos(raw: &str) -> Option<PhysicalPosition<i32>> {
    let (x, y) = raw.split_once(',')?;
    Some(PhysicalPosition::new(
        x.trim().parse().ok()?,
        y.trim().parse().ok()?,
    ))
}

/// Liegt der Punkt auf einem angeschlossenen Bildschirm? (Sonst wäre das Fenster unerreichbar.)
fn on_screen(app: &AppHandle, p: PhysicalPosition<i32>) -> bool {
    app.available_monitors()
        .unwrap_or_default()
        .iter()
        .any(|m| {
            let (pos, size) = (m.position(), m.size());
            p.x >= pos.x
                && p.y >= pos.y
                && p.x < pos.x + size.width as i32 - 40
                && p.y < pos.y + size.height as i32 - 40
        })
}

/// Standardplatz: oben rechts auf dem Hauptbildschirm.
fn default_pos(app: &AppHandle) -> Option<PhysicalPosition<i32>> {
    let m = app.primary_monitor().ok().flatten()?;
    let scale = m.scale_factor();
    let margin = (24.0 * scale) as i32;
    let width = (MINI_WIDTH * scale) as i32;
    Some(PhysicalPosition::new(
        m.position().x + m.size().width as i32 - width - margin,
        m.position().y + margin + (40.0 * scale) as i32,
    ))
}

fn save_mini_pos(app: &AppHandle) {
    let pos = *MINI_POS.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(p) = pos {
        let _ = db::settings::set(
            &app.state::<Database>(),
            SETTING_MINI_POS,
            &format!("{},{}", p.x, p.y),
        );
    }
}

pub fn open_mini(app: &AppHandle) -> tauri::Result<()> {
    if let Some(w) = app.get_webview_window(MINI) {
        let _ = w.show();
        let _ = w.set_focus();
        return Ok(());
    }
    let window = WebviewWindowBuilder::new(app, MINI, WebviewUrl::App("index.html".into()))
        .title("DARKCORE Mini")
        .inner_size(MINI_WIDTH, MINI_HEIGHT)
        .decorations(false)
        .resizable(false)
        .maximizable(false)
        .minimizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        // Durchsichtig: die Oberfläche malt den Hintergrund selbst (Deckkraft einstellbar).
        // Ohne Schatten, sonst zeichnet Windows einen Rahmen um die durchsichtigen Teile.
        .shadow(false)
        .transparent(true)
        .focused(false)
        .visible(false)
        .build()?;
    let pos = setting(app, SETTING_MINI_POS)
        .and_then(|r| parse_pos(&r))
        .filter(|p| on_screen(app, *p))
        .or_else(|| default_pos(app));
    if let Some(p) = pos {
        let _ = window.set_position(p);
        *MINI_POS.lock().unwrap_or_else(|e| e.into_inner()) = Some(p);
    }
    let handle = app.clone();
    window.on_window_event(move |event| match event {
        WindowEvent::Moved(p) => *MINI_POS.lock().unwrap_or_else(|e| e.into_inner()) = Some(*p),
        WindowEvent::Destroyed => {
            save_mini_pos(&handle);
            let _ = handle.emit("mini://open", false);
        }
        _ => {}
    });
    // Erst zeigen, wenn die Position stimmt (kein Springen)
    let _ = window.show();
    let _ = app.emit("mini://open", true);
    Ok(())
}

pub fn close_mini(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(MINI) {
        save_mini_pos(app);
        let _ = w.destroy();
    }
}

/// Mini-Modus ein/aus aus einem Ereignis heraus (Tray-Menü).
///
/// Wichtig: Unter Windows darf ein Fenster nicht in einem synchronen Command oder Ereignis-Handler gebaut werden,
/// sonst wartet die App auf sich selbst und hängt (siehe Tauri-Doku zu `WebviewWindowBuilder`).
/// Deshalb geschieht das auf einem eigenen Thread; die Commands dafür sind `async`.
pub fn toggle_mini_in_background(app: &AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || {
        let _ = toggle_mini(&app);
    });
}

/// Mini-Modus ein/aus. Gibt zurück, ob er jetzt offen ist.
/// Nie im Haupt-Thread aufrufen (async Command oder eigener Thread), siehe `toggle_mini_in_background`.
pub fn toggle_mini(app: &AppHandle) -> tauri::Result<bool> {
    if app.get_webview_window(MINI).is_some() {
        close_mini(app);
        Ok(false)
    } else {
        open_mini(app)?;
        Ok(true)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_saved_positions() {
        assert_eq!(parse_pos("120,-40"), Some(PhysicalPosition::new(120, -40)));
        assert_eq!(parse_pos(" 5 , 7 "), Some(PhysicalPosition::new(5, 7)));
        assert_eq!(parse_pos("kaputt"), None);
        assert_eq!(parse_pos("1,x"), None);
    }
}
