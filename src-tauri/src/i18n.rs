//! Sprache für Texte aus dem Backend (Fehlermeldungen, Windows-Mitteilungen).
//! Die Oberfläche legt die Sprache fest und speichert sie als Einstellung `ui.language.resolved`
//! („de“ oder „en“). Beim Start liest DARKCORE sie aus der Datenbank, bei Änderungen sofort.
//!
//! Texte stehen direkt im Code nebeneinander: `tr!("Deutsch", "English")`, mit Platzhaltern
//! `trf!("{n} Spiele", "{n} games")` (wie `format!`).

use std::sync::atomic::{AtomicBool, Ordering};

/// Einstellung, in der die Oberfläche die aktive Sprache ablegt
pub const RESOLVED_SETTING: &str = "ui.language.resolved";

static ENGLISH: AtomicBool = AtomicBool::new(false);

/// Englisch aktiv? (Sonst Deutsch)
pub fn is_en() -> bool {
    ENGLISH.load(Ordering::Relaxed)
}

/// „en“ → Englisch, alles andere → Deutsch
fn wants_english(lang: &str) -> bool {
    lang.trim().eq_ignore_ascii_case("en")
}

/// Sprache setzen
pub fn set(lang: &str) {
    ENGLISH.store(wants_english(lang), Ordering::Relaxed);
}

/// Fester Text in der aktiven Sprache (`&'static str`)
#[macro_export]
macro_rules! tr {
    ($de:literal, $en:literal $(,)?) => {
        if $crate::i18n::is_en() {
            $en
        } else {
            $de
        }
    };
}

/// Text mit Platzhaltern in der aktiven Sprache (`String`, wie `format!`)
#[macro_export]
macro_rules! trf {
    ($de:literal, $en:literal $(, $arg:expr)* $(,)?) => {
        if $crate::i18n::is_en() {
            format!($en $(, $arg)*)
        } else {
            format!($de $(, $arg)*)
        }
    };
}

#[cfg(test)]
mod tests {
    use super::*;

    // Die Sprache ist global – Tests schalten sie nicht um, damit parallele Tests deutsche Meldungen sehen.
    #[test]
    fn reads_language_and_formats_in_german_by_default() {
        assert!(wants_english("en"));
        assert!(wants_english(" EN "));
        assert!(!wants_english("de"));
        assert!(!wants_english("fr"));
        assert!(!is_en());
        let n = 3;
        assert_eq!(tr!("Spiel", "Game"), "Spiel");
        assert_eq!(trf!("{n} Spiele", "{n} games"), "3 Spiele");
        assert_eq!(trf!("{} von {}", "{} of {}", 1, 2), "1 von 2");
    }
}
