//! Commands des Moduls Musik.

use crate::db::music::{self, MusicStats};
use crate::db::Database;
use crate::error::{AppError, AppResult};
use crate::modules::music::{MusicNow, NowPlaying};
use crate::paths::AppPaths;
use chrono::{NaiveDate, Utc};
use serde::Serialize;
use tauri::{AppHandle, Manager, State};

/// Künstlerbilder laden (Einstellung, Standard: an). Aus → es geht nichts ins Internet.
pub const SETTING_ARTIST_IMAGES: &str = "music.artistImages";
const MAX_LOOKUPS: usize = 12;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ArtistImage {
    pub artist: String,
    /// Dateiname im Cover-Ordner
    pub image: Option<String>,
}

fn parse(s: &str) -> AppResult<NaiveDate> {
    NaiveDate::parse_from_str(s.trim(), "%Y-%m-%d").map_err(|_| AppError::Invalid(trf!("Ungültiges Datum: {s}", "Invalid date: {s}")))
}

/// Spotify steuern: `prev`, `toggle` oder `next`. Danach liest der Musik-Dienst sofort neu.
#[tauri::command]
pub async fn music_control(action: String) -> AppResult<()> {
    if !matches!(action.as_str(), "prev" | "toggle" | "next") {
        return Err(AppError::Invalid(tr!("Unbekannte Aktion", "Unknown action").into()));
    }
    tauri::async_runtime::spawn_blocking(move || crate::modules::music::control(&action))
        .await
        .map_err(|e| AppError::Invalid(e.to_string()))?
        .map_err(AppError::Invalid)?;
    crate::modules::music::POKE.store(true, std::sync::atomic::Ordering::Relaxed);
    Ok(())
}

/// Tage am Stück mit Musik (aktuell, längste) und Tage mit Musik insgesamt.
#[tauri::command]
pub fn music_streak(db: State<'_, Database>) -> AppResult<music::Streak> {
    music::streak(&db, chrono::Local::now().date_naive())
}

/// Zuletzt gehörte Songs (neueste zuerst), mit Weiterblättern und Suche.
#[tauri::command]
pub fn music_recent(db: State<'_, Database>, limit: i64, before_id: Option<i64>, query: String) -> AppResult<Vec<music::RecentPlay>> {
    music::recent(&db, limit, before_id, &query)
}

/// Was läuft gerade in Spotify? (None = nichts oder Modul aus)
#[tauri::command]
pub fn music_now(now: State<'_, MusicNow>) -> Option<NowPlaying> {
    now.0.lock().unwrap_or_else(|e| e.into_inner()).clone()
}

/// Hörzeit, Top-Songs und Top-Künstler von `from` bis einschließlich `to` (YYYY-MM-DD), optional nur bei einem Spiel.
#[tauri::command]
pub fn music_stats(db: State<'_, Database>, from: String, to: String, game_id: Option<i64>) -> AppResult<MusicStats> {
    let (from, to) = (parse(&from)?, parse(&to)?);
    if to < from || (to - from).num_days() > 40_000 {
        return Err(AppError::Invalid(tr!("Ungültiger Zeitraum", "Invalid period").into()));
    }
    music::stats(&db, from, to, game_id)
}

/// Künstlerbilder für die angezeigten Künstler: aus dem Zwischenspeicher, sonst (falls erlaubt) von Deezer.
/// An Deezer geht nur der Künstlername; jedes Bild wird einmal geladen und lokal gespeichert.
#[tauri::command]
pub async fn music_artist_images(app: AppHandle, artists: Vec<String>) -> AppResult<Vec<ArtistImage>> {
    tauri::async_runtime::spawn_blocking(move || {
        let db = app.state::<Database>();
        let covers_dir = app.state::<AppPaths>().covers_dir.clone();
        let online = crate::db::settings::get(&db, SETTING_ARTIST_IMAGES).ok().flatten().as_deref() != Some("0");
        let now = Utc::now();
        let mut out = Vec::new();
        for artist in artists.into_iter().filter(|a| !a.trim().is_empty()).take(MAX_LOOKUPS) {
            let image = match music::cached_artist(&db, &artist, now)? {
                Some(Some(file)) if covers_dir.join(&file).is_file() => Some(file),
                Some(None) => None,
                _ if online => match crate::covers::deezer_artist_image(&artist) {
                    Ok(Some(bytes)) => {
                        let name = crate::modules::music::image_name("artist", &artist, &bytes);
                        let saved = std::fs::write(covers_dir.join(&name), &bytes).ok().map(|_| name);
                        music::store_artist(&db, &artist, saved.as_deref(), now)?;
                        saved
                    }
                    // Deezer kennt kein Bild → merken (in 7 Tagen erneut versuchen)
                    Ok(None) => {
                        music::store_artist(&db, &artist, None, now)?;
                        None
                    }
                    // Kein Internet o. Ä. → nichts merken, beim nächsten Mal erneut versuchen
                    Err(_) => None,
                },
                _ => None,
            };
            out.push(ArtistImage { artist, image });
        }
        Ok(out)
    })
    .await
    .map_err(|e| AppError::Internal(e.to_string()))?
}
