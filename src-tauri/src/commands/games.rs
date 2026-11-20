//! Commands der Spielebibliothek.

use crate::db::games::{self as repo, CategoryCount, Game, GameInput, GameSetting};
use crate::db::Database;
use crate::error::{AppError, AppResult};
use crate::launcher;
use crate::paths::AppPaths;
use serde::Serialize;
use std::path::Path;
use tauri::State;

/// Ein Spiel, wie es das Frontend bekommt: Datenbankwerte + berechnete Felder.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameDto {
    #[serde(flatten)]
    game: Game,
    /// Vollständiger Pfad zum Cover (wird im Frontend zu einer Bild-URL umgewandelt).
    cover_path: Option<String>,
    /// Existiert die hinterlegte EXE noch? (z. B. nach Deinstallation)
    exe_exists: bool,
}

fn to_dto(game: Game, paths: &AppPaths) -> GameDto {
    let cover_path = game
        .cover_file
        .as_ref()
        .map(|f| paths.covers_dir.join(f).display().to_string());
    let exe_exists = !game.exe_path.is_empty() && Path::new(&game.exe_path).is_file();
    GameDto { game, cover_path, exe_exists }
}

fn remove_cover(paths: &AppPaths, file: Option<String>) {
    if let Some(file) = file {
        // Nur einfache Dateinamen im covers-Ordner löschen – niemals Pfade von außerhalb.
        if Path::new(&file).file_name().map(|n| n == file.as_str()).unwrap_or(false) {
            let _ = std::fs::remove_file(paths.covers_dir.join(file));
        }
    }
}

#[tauri::command]
pub fn list_games(db: State<'_, Database>, paths: State<'_, AppPaths>) -> AppResult<Vec<GameDto>> {
    Ok(repo::list(&db)?.into_iter().map(|g| to_dto(g, &paths)).collect())
}

#[tauri::command]
pub fn get_game(db: State<'_, Database>, paths: State<'_, AppPaths>, id: i64) -> AppResult<GameDto> {
    Ok(to_dto(repo::get(&db, id)?, &paths))
}

#[tauri::command]
pub fn list_categories(db: State<'_, Database>) -> AppResult<Vec<CategoryCount>> {
    repo::categories(&db)
}

#[tauri::command]
pub fn create_game(db: State<'_, Database>, paths: State<'_, AppPaths>, input: GameInput) -> AppResult<GameDto> {
    let id = repo::create(&db, input)?;
    Ok(to_dto(repo::get(&db, id)?, &paths))
}

#[tauri::command]
pub fn update_game(
    db: State<'_, Database>,
    paths: State<'_, AppPaths>,
    id: i64,
    input: GameInput,
) -> AppResult<GameDto> {
    let new_cover = input.cover_file.clone();
    let old_cover = repo::update(&db, id, input)?;
    if old_cover != new_cover {
        remove_cover(&paths, old_cover);
    }
    Ok(to_dto(repo::get(&db, id)?, &paths))
}

#[tauri::command]
pub fn delete_game(db: State<'_, Database>, paths: State<'_, AppPaths>, id: i64) -> AppResult<()> {
    let cover = repo::delete(&db, id)?;
    remove_cover(&paths, cover);
    Ok(())
}

#[tauri::command]
pub fn set_game_favorite(db: State<'_, Database>, id: i64, favorite: bool) -> AppResult<()> {
    repo::set_favorite(&db, id, favorite)
}

#[tauri::command]
pub fn set_game_notes(db: State<'_, Database>, id: i64, notes: String) -> AppResult<()> {
    repo::set_notes(&db, id, &notes)
}

#[tauri::command]
pub fn get_game_settings(db: State<'_, Database>, id: i64) -> AppResult<Vec<GameSetting>> {
    repo::get_settings(&db, id)
}

#[tauri::command]
pub fn set_game_settings(db: State<'_, Database>, id: i64, settings: Vec<GameSetting>) -> AppResult<()> {
    repo::set_settings(&db, id, settings)
}

#[tauri::command]
pub fn launch_game(db: State<'_, Database>, paths: State<'_, AppPaths>, id: i64) -> AppResult<GameDto> {
    let game = repo::get(&db, id)?;
    launcher::launch(&game.exe_path, &game.launch_args, &game.install_path)?;
    repo::mark_played(&db, id)?;
    Ok(to_dto(repo::get(&db, id)?, &paths))
}

#[tauri::command]
pub fn open_game_folder(db: State<'_, Database>, id: i64) -> AppResult<()> {
    let game = repo::get(&db, id)?;
    let install = Path::new(&game.install_path);
    let folder = if !game.install_path.is_empty() && install.is_dir() {
        install.to_path_buf()
    } else if let Some(parent) = Path::new(&game.exe_path).parent().filter(|p| p.is_dir()) {
        parent.to_path_buf()
    } else {
        return Err(AppError::NotFound("Installationsordner".into()));
    };
    launcher::open_folder(&folder)
}

// ── Cover ────────────────────────────────────────────────────

const COVER_EXTENSIONS: [&str; 5] = ["png", "jpg", "jpeg", "webp", "gif"];
const COVER_MAX_BYTES: u64 = 15 * 1024 * 1024;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CoverRef {
    file: String,
    path: String,
}

/// Kopiert ein ausgewähltes Bild in den DARKCORE-Cover-Ordner.
/// So bleibt das Cover erhalten, auch wenn das Original verschoben oder gelöscht wird.
#[tauri::command]
pub fn import_cover(paths: State<'_, AppPaths>, source: String) -> AppResult<CoverRef> {
    let src = Path::new(&source);
    let ext = src
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .filter(|e| COVER_EXTENSIONS.contains(&e.as_str()))
        .ok_or_else(|| AppError::Invalid("Erlaubte Bildformate: PNG, JPG, WEBP, GIF".into()))?;
    let meta = std::fs::metadata(src)?;
    if meta.len() > COVER_MAX_BYTES {
        return Err(AppError::Invalid("Das Bild ist größer als 15 MB".into()));
    }
    let file = format!("{}.{ext}", uuid::Uuid::new_v4());
    let dest = paths.covers_dir.join(&file);
    std::fs::copy(src, &dest)?;
    Ok(CoverRef { file, path: dest.display().to_string() })
}

/// Entfernt Cover-Dateien, die keinem Spiel mehr gehören (z. B. Dialog abgebrochen).
pub fn cleanup_orphan_covers(db: &Database, paths: &AppPaths) -> AppResult<usize> {
    let used: std::collections::HashSet<String> = repo::used_cover_files(db)?.into_iter().collect();
    let mut removed = 0;
    for entry in std::fs::read_dir(&paths.covers_dir)?.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if entry.path().is_file() && !used.contains(&name) && std::fs::remove_file(entry.path()).is_ok() {
            removed += 1;
        }
    }
    Ok(removed)
}
