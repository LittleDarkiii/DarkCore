//! Feedback aus der App an die DARKCORE-Website schicken (Feature-Wunsch, Fehlerbericht, sonstiges Feedback).
//!
//! Datensparsam: Übertragen werden nur Kategorie, Text, die freiwillige Kontaktangabe, die DARKCORE-Version und die
//! Sprache der Oberfläche – keine Systemdaten, keine Spiele, keine Kennung. Gesendet wird nur auf Klick.
//! Die Website stellt die Nachricht per E-Mail zu (siehe website/api/feedback.js).

use crate::error::{AppError, AppResult};
use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::AppHandle;

const FEEDBACK_URL: &str = "https://darkcore-website.vercel.app/api/feedback";
const TIMEOUT: Duration = Duration::from_secs(15);
pub const MESSAGE_MIN: usize = 10;
pub const MESSAGE_MAX: usize = 2000;
pub const CONTACT_MAX: usize = 120;
/// Mindestabstand zwischen zwei Nachrichten aus dieser App
const COOLDOWN: Duration = Duration::from_secs(60);

static LAST_SENT: Mutex<Option<Instant>> = Mutex::new(None);

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FeedbackInput {
    pub category: String,
    pub message: String,
    #[serde(default)]
    pub contact: String,
    /// Unsichtbares Formularfeld (Spam-Schutz) – muss leer bleiben
    #[serde(default)]
    pub website: String,
    /// Wie lange das Formular offen war (Spam-Schutz)
    #[serde(default)]
    pub elapsed_ms: u64,
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct Payload {
    category: String,
    message: String,
    contact: String,
    version: String,
    lang: &'static str,
    website: String,
    elapsed_ms: u64,
}

/// Eingabe prüfen und auf das Nötigste beschränken.
fn payload(input: FeedbackInput, version: &str, english: bool) -> AppResult<Payload> {
    let category = input.category.trim();
    if !matches!(category, "feature" | "bug" | "other") {
        return Err(AppError::Invalid(tr!("Bitte eine Kategorie wählen", "Please choose a category").into()));
    }
    let message = input.message.trim();
    let len = message.chars().count();
    if len < MESSAGE_MIN {
        return Err(AppError::Invalid(trf!(
            "Bitte mindestens {MESSAGE_MIN} Zeichen schreiben",
            "Please write at least {MESSAGE_MIN} characters"
        )));
    }
    if len > MESSAGE_MAX {
        return Err(AppError::Invalid(trf!("Höchstens {MESSAGE_MAX} Zeichen", "No more than {MESSAGE_MAX} characters")));
    }
    let contact = input.contact.trim();
    if contact.chars().count() > CONTACT_MAX {
        return Err(AppError::Invalid(trf!(
            "Die Kontaktangabe darf höchstens {CONTACT_MAX} Zeichen lang sein",
            "The contact may be at most {CONTACT_MAX} characters long"
        )));
    }
    Ok(Payload {
        category: category.to_string(),
        message: message.to_string(),
        contact: contact.to_string(),
        version: version.to_string(),
        lang: if english { "en" } else { "de" },
        website: input.website,
        elapsed_ms: input.elapsed_ms,
    })
}

/// Antwort der Website in eine verständliche Meldung übersetzen.
fn status_error(code: u16) -> AppError {
    match code {
        400 | 413 => AppError::Invalid(tr!("Die Nachricht wurde nicht angenommen. Bitte Länge und Inhalt prüfen.", "The message wasn't accepted. Please check its length and content.").into()),
        429 => AppError::Network(tr!("Zu viele Nachrichten in kurzer Zeit. Bitte später noch einmal versuchen.", "Too many messages in a short time. Please try again later.").into()),
        503 => AppError::Network(tr!("Feedback ist gerade nicht verfügbar. Bitte später noch einmal versuchen.", "Feedback is currently unavailable. Please try again later.").into()),
        _ => AppError::Network(tr!("Die Nachricht konnte nicht zugestellt werden. Bitte später noch einmal versuchen.", "The message couldn't be delivered. Please try again later.").into()),
    }
}

#[tauri::command]
pub async fn send_feedback(app: AppHandle, input: FeedbackInput) -> AppResult<()> {
    let body = payload(input, &app.package_info().version.to_string(), crate::i18n::is_en())?;
    {
        let last = LAST_SENT.lock().map_err(|_| AppError::Internal("feedback".into()))?;
        if let Some(t) = *last {
            if t.elapsed() < COOLDOWN {
                let wait = (COOLDOWN - t.elapsed()).as_secs().max(1);
                return Err(AppError::Invalid(trf!(
                    "Bitte warte noch {wait} Sekunden, bevor du die nächste Nachricht schickst.",
                    "Please wait {wait} more seconds before sending the next message."
                )));
            }
        }
    }
    tauri::async_runtime::spawn_blocking(move || {
        let agent = ureq::AgentBuilder::new().timeout(TIMEOUT).user_agent("DARKCORE-Feedback").build();
        match agent.post(FEEDBACK_URL).send_json(&body) {
            Ok(_) => Ok(()),
            Err(ureq::Error::Status(code, _)) => Err(status_error(code)),
            Err(ureq::Error::Transport(_)) => Err(AppError::Network(
                tr!("Keine Verbindung. Bitte Internetverbindung prüfen.", "No connection. Please check your internet connection.").into(),
            )),
        }
    })
    .await
    .map_err(|e| AppError::Internal(e.to_string()))??;
    if let Ok(mut last) = LAST_SENT.lock() {
        *last = Some(Instant::now());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn input(category: &str, message: &str, contact: &str) -> FeedbackInput {
        FeedbackInput {
            category: category.into(),
            message: message.into(),
            contact: contact.into(),
            website: String::new(),
            elapsed_ms: 9000,
        }
    }

    #[test]
    fn sends_only_the_needed_fields() {
        let p = payload(input("bug", "  Absturz beim Start von DARKCORE  ", " max@example.com "), "1.10.0", true).unwrap();
        assert_eq!(p.message, "Absturz beim Start von DARKCORE");
        assert_eq!(p.contact, "max@example.com");
        assert_eq!((p.version.as_str(), p.lang), ("1.10.0", "en"));
        let json = serde_json::to_value(&p).unwrap();
        let mut keys: Vec<_> = json.as_object().unwrap().keys().cloned().collect();
        keys.sort();
        assert_eq!(keys, ["category", "contact", "elapsedMs", "lang", "message", "version", "website"]);
    }

    #[test]
    fn checks_category_and_lengths() {
        assert!(payload(input("spam", "lang genug hier", ""), "1.0.0", false).is_err());
        assert!(payload(input("feature", "kurz", ""), "1.0.0", false).is_err());
        assert!(payload(input("feature", &"ä".repeat(MESSAGE_MAX), ""), "1.0.0", false).is_ok());
        assert!(payload(input("feature", &"ä".repeat(MESSAGE_MAX + 1), ""), "1.0.0", false).is_err());
        assert!(payload(input("other", "lang genug hier", &"x".repeat(CONTACT_MAX + 1)), "1.0.0", false).is_err());
    }

    #[test]
    fn explains_server_answers() {
        assert!(status_error(429).to_string().contains("Zu viele"));
        assert!(status_error(503).to_string().contains("nicht verfügbar"));
        assert!(status_error(500).to_string().contains("nicht zugestellt"));
    }
}
