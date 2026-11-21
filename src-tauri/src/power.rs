//! Energiespar-Modus für die Oberfläche.
//!
//! Gemessen in Phase 9: Auch minimiert lief die Oberfläche (WebView2) weiter und brauchte CPU.
//!
//! Lösung beim Minimieren:
//! - WebView2 als unsichtbar markieren (`SetIsVisible(false)`) → die Seite meldet „hidden“.
//! - Die Oberfläche einfrieren (`TrySuspend`) → kein JavaScript, keine Zeitgeber, kein Zeichnen.
//! - WebView2 bitten, Arbeitsspeicher freizugeben (`MemoryUsageTargetLevel = Low`).
//!
//! Beim Wiederherstellen wird alles rückgängig gemacht (WebView2 setzt eingefrorene Seiten beim
//! Sichtbarwerden automatisch fort). Spielzeit-Erfassung, Timer und Verlaufsaufzeichnung laufen im
//! Backend und sind davon nicht betroffen.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use tauri::{WebviewWindow, WindowEvent};
use webview2_com::Microsoft::Web::WebView2::Win32::{
    ICoreWebView2_19, ICoreWebView2_3, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
    COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
};
use webview2_com::TrySuspendCompletedHandler;
use windows_core::Interface;

fn set_background(window: &WebviewWindow, background: bool) {
    let _ = window.with_webview(move |webview| unsafe {
        let controller = webview.controller();
        let _ = controller.SetIsVisible(!background);
        let Ok(core) = controller.CoreWebView2() else { return };
        if let Ok(core19) = core.cast::<ICoreWebView2_19>() {
            let level = if background {
                COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
            } else {
                COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
            };
            let _ = core19.SetMemoryUsageTargetLevel(level);
        }
        if let Ok(core3) = core.cast::<ICoreWebView2_3>() {
            if background {
                // Nur möglich, wenn die Seite unsichtbar ist (oben gesetzt). Ergebnis ist unkritisch.
                let handler = TrySuspendCompletedHandler::create(Box::new(|_result, _suspended| Ok(())));
                let _ = core3.TrySuspend(&handler);
            } else {
                let _ = core3.Resume();
            }
        }
    });
}

/// Schaltet beim Minimieren/Wiederherstellen automatisch zwischen Energiespar- und Normalmodus um.
pub fn install(window: WebviewWindow) {
    let in_background = Arc::new(AtomicBool::new(false));
    let w = window.clone();
    window.on_window_event(move |event| {
        if !matches!(event, WindowEvent::Resized(_) | WindowEvent::Focused(_)) {
            return;
        }
        let minimized = w.is_minimized().unwrap_or(false);
        // Nur bei echtem Wechsel umschalten
        if in_background.swap(minimized, Ordering::Relaxed) != minimized {
            set_background(&w, minimized);
        }
    });
}
