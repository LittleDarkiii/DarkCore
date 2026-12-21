//! Commands des Moduls Musik.

use crate::db::music::{self, MusicStats};
use crate::db::Database;
use crate::error::{AppError, AppResult};
use crate::modules::music::{MusicNow, NowPlaying};
use crate::paths::AppPaths;
use chrono::{Datelike, NaiveDate, Utc};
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

/// Spiel, bei dem in der Woche am meisten Musik lief
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecapGame {
    pub game_id: i64,
    pub name: String,
    pub cover_file: Option<String>,
    /// Musik während des Spiels
    pub music_secs: i64,
    /// Spielzeit in der Woche (aus der Spielzeit-Erfassung)
    pub play_secs: i64,
}

/// Wochenrückblick: Top 5 Songs und Künstler, Spiel der Woche, Player, Vergleich zur Vorwoche.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WeekRecap {
    pub from: String,
    pub to: String,
    /// Kalenderwoche (ISO) und Jahr
    pub week: u32,
    pub year: i32,
    pub stats: MusicStats,
    pub prev_total_secs: i64,
    pub game: Option<RecapGame>,
    pub players: Vec<music::PlayerShare>,
    /// Erste Woche mit Musik (Montag) – zum Zurückblättern
    pub first_week: Option<String>,
    /// In dieser Woche freigeschaltete Musik-Erfolge
    pub achievements: Vec<crate::achievements::WeekUnlock>,
}

/// Rückblick auf eine Woche (`week_start` = beliebiger Tag der Woche, YYYY-MM-DD; ohne = letzte abgeschlossene Woche).
#[tauri::command]
pub fn music_recap(db: State<'_, Database>, week_start: Option<String>) -> AppResult<WeekRecap> {
    let today = chrono::Local::now().date_naive();
    let from = match week_start.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        Some(s) => music::week_start(parse(s)?),
        None => music::last_week_start(today),
    };
    let to = from + chrono::Duration::days(6);
    let mut stats = music::stats(&db, from, to, None)?;
    stats.top_tracks.truncate(5);
    stats.top_artists.truncate(5);
    stats.top_albums.truncate(5);
    let prev_total_secs = music::week_secs(&db, from - chrono::Duration::days(7))?;

    let rows = music::rows_between(
        &db,
        chrono::TimeZone::from_utc_datetime(&Utc, &(from - chrono::Duration::days(1)).and_hms_opt(0, 0, 0).expect("gültig")),
        chrono::TimeZone::from_utc_datetime(&Utc, &(to + chrono::Duration::days(2)).and_hms_opt(0, 0, 0).expect("gültig")),
        None,
    )?;
    let (players, games) = music::players_and_games(&rows, &chrono::Local, from, to);
    let game = match games.first() {
        Some(&(game_id, music_secs)) => match crate::db::games::get(&db, game_id) {
            Ok(g) => {
                let sessions = crate::db::sessions::for_stats(&db, Some(game_id))?;
                let play_secs = crate::stats::breakdown(&sessions, &chrono::Local, from, to).total_secs;
                Some(RecapGame { game_id, name: g.name, cover_file: g.cover_file, music_secs, play_secs })
            }
            Err(_) => None,
        },
        None => None,
    };
    let first_week = music::first_play_day(&db)?.map(|d| music::week_start(d).format("%Y-%m-%d").to_string());
    let iso = from.iso_week();
    Ok(WeekRecap {
        from: from.format("%Y-%m-%d").to_string(),
        to: to.format("%Y-%m-%d").to_string(),
        week: iso.week(),
        year: iso.year(),
        stats,
        prev_total_secs,
        game,
        players,
        first_week,
        achievements: crate::achievements::unlocked_between(&db, from, to, crate::achievements::Group::Music)?,
    })
}

/// Bild aus dem Wochenrückblick speichern (nur PNG, nur an einen vom Nutzer gewählten Ort).
#[tauri::command]
pub async fn save_png(path: String, bytes: Vec<u8>) -> AppResult<()> {
    let p = std::path::PathBuf::from(path.trim());
    let is_png = p.extension().is_some_and(|e| e.eq_ignore_ascii_case("png"));
    if !is_png || !p.is_absolute() || p.components().any(|c| matches!(c, std::path::Component::ParentDir)) {
        return Err(AppError::Invalid(tr!("Bitte einen Speicherort mit der Endung .png wählen", "Please choose a location ending in .png").into()));
    }
    if bytes.len() > 25 * 1024 * 1024 || !bytes.starts_with(&[0x89, b'P', b'N', b'G']) {
        return Err(AppError::Invalid(tr!("Ungültiges Bild", "Invalid image").into()));
    }
    tauri::async_runtime::spawn_blocking(move || std::fs::write(&p, bytes))
        .await
        .map_err(|e| AppError::Internal(e.to_string()))?
        .map_err(|e| AppError::Internal(e.to_string()))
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
