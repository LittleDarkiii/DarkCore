//! Commands der Spielebibliothek.

use crate::covers::{self, CoverCandidate, SgdbAccess};
use crate::db::games::{self as repo, CategoryCount, Game, GameInput, GameSetting};
use crate::db::Database;
use crate::error::{AppError, AppResult};
use crate::launcher;
use crate::paths::AppPaths;
use crate::tracker::TrackerService;
use serde::Serialize;
use std::path::Path;
use tauri::{AppHandle, Manager, State};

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
    // App-Links (steam://…) gelten als vorhanden – der Launcher kümmert sich um den Rest.
    let exe_exists = !game.exe_path.is_empty()
        && (Path::new(&game.exe_path).is_file() || crate::db::shortcuts::is_allowed_url(&game.exe_path));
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
    crate::catalog::link_library(&db)?;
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
    let old_name = repo::get(&db, id)?.name;
    let old_cover = repo::update(&db, id, input)?;
    if old_cover != new_cover {
        remove_cover(&paths, old_cover);
    }
    if repo::get(&db, id)?.name != old_name {
        crate::catalog::relink(&db, id)?;
    }
    Ok(to_dto(repo::get(&db, id)?, &paths))
}

#[tauri::command]
pub fn delete_game(db: State<'_, Database>, paths: State<'_, AppPaths>, id: i64) -> AppResult<()> {
    let game = repo::get(&db, id)?;
    let cover = repo::delete(&db, id)?;
    remove_cover(&paths, cover);
    // Nicht gleich wieder vorschlagen, und den Grunddatensatz aufräumen
    crate::scanner::auto::ignore_deleted(&db, &game)?;
    crate::catalog::prune(&db)?;
    Ok(())
}

#[tauri::command]
pub fn set_game_favorite(db: State<'_, Database>, id: i64, favorite: bool) -> AppResult<()> {
    repo::set_favorite(&db, id, favorite)
}

/// Spielzeit-Erfassung für ein Spiel ein-/ausschalten. Mit `delete_sessions` wird die bisher erfasste
/// Spielzeit dieses Spiels gelöscht (z. B. 500 Stunden Wallpaper Engine). Gibt die Zahl gelöschter Sitzungen zurück.
#[tauri::command]
pub fn set_game_tracking(
    db: State<'_, Database>,
    tracker: State<'_, crate::tracker::TrackerService>,
    id: i64,
    track: bool,
    delete_sessions: bool,
) -> AppResult<usize> {
    repo::set_track(&db, id, track)?;
    let deleted = if delete_sessions { crate::db::sessions::delete_for_game(&db, id)? } else { 0 };
    // Sofort neu prüfen: eine laufende Sitzung endet, ein eingeschaltetes Spiel wird erkannt
    tracker.poke();
    Ok(deleted)
}

/// Backlog-Status (planned | playing | completed | dropped, null = entfernen) und Fortschritt in %.
#[tauri::command]
pub fn set_game_backlog(db: State<'_, Database>, id: i64, status: Option<String>, progress: Option<i64>) -> AppResult<()> {
    repo::set_backlog(&db, id, status.as_deref(), progress)
}

/// Durchgespieltes Spiel als „100 % geschafft“ markieren (eigene Angabe).
#[tauri::command]
pub fn set_game_perfect(db: State<'_, Database>, id: i64, on: bool) -> AppResult<()> {
    repo::set_perfect(&db, id, on)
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
pub fn launch_game(
    db: State<'_, Database>,
    paths: State<'_, AppPaths>,
    tracker: State<'_, TrackerService>,
    id: i64,
) -> AppResult<GameDto> {
    start_game(&db, &tracker, id)?;
    Ok(to_dto(repo::get(&db, id)?, &paths))
}

fn epic_link(exe: &str) -> Option<String> {
    if !Path::new(exe).extension().is_some_and(|e| e.eq_ignore_ascii_case("exe")) {
        return None;
    }
    crate::scanner::epic::link_for_exe(exe, &crate::scanner::epic::installs())
}

/// Spiel starten – gemeinsam genutzt von der Bibliothek und von COMMAND.
pub fn start_game(db: &Database, tracker: &TrackerService, id: i64) -> AppResult<()> {
    let game = repo::get(db, id)?;
    // Direkt hinterlegte Epic-Spieldatei: über den Epic Games Launcher starten, sonst verweigern viele Spiele den Start
    match epic_link(&game.exe_path) {
        Some(link) => launcher::open_url(&link)?,
        None => launcher::launch(&game.exe_path, &game.launch_args, &game.install_path)?,
    }
    repo::mark_played(db, id)?;
    // Kurz warten, bis der Spielprozess läuft, dann gezielt erfassen.
    tracker.poke_after(std::time::Duration::from_secs(6));
    Ok(())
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
        return Err(AppError::NotFound(tr!("Installationsordner", "Install folder").into()));
    };
    launcher::open_folder(&folder)
}

// ── Cover ────────────────────────────────────────────────────

const COVER_EXTENSIONS: [&str; 5] = ["png", "jpg", "jpeg", "webp", "gif"];
const COVER_MAX_BYTES: u64 = 15 * 1024 * 1024;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CoverRef {
    pub(crate) file: String,
    path: String,
}

/// Kopiert eine Bilddatei in den DARKCORE-Cover-Ordner (neuer, eindeutiger Name).
/// So bleibt das Cover erhalten, auch wenn das Original verschoben oder gelöscht wird.
pub(crate) fn copy_into_covers(paths: &AppPaths, src: &Path) -> AppResult<CoverRef> {
    let ext = src
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .filter(|e| COVER_EXTENSIONS.contains(&e.as_str()))
        .ok_or_else(|| AppError::Invalid(tr!("Erlaubte Bildformate: PNG, JPG, WEBP, GIF", "Allowed image formats: PNG, JPG, WEBP, GIF").into()))?;
    let meta = std::fs::metadata(src)?;
    if meta.len() > COVER_MAX_BYTES {
        return Err(AppError::Invalid(tr!("Das Bild ist größer als 15 MB", "The image is larger than 15 MB").into()));
    }
    let file = format!("{}.{ext}", uuid::Uuid::new_v4());
    let dest = paths.covers_dir.join(&file);
    std::fs::copy(src, &dest)?;
    Ok(CoverRef { file, path: dest.display().to_string() })
}

fn write_into_covers(paths: &AppPaths, bytes: &[u8], ext: &str) -> AppResult<CoverRef> {
    let file = format!("{}.{ext}", uuid::Uuid::new_v4());
    let dest = paths.covers_dir.join(&file);
    std::fs::write(&dest, bytes)?;
    Ok(CoverRef { file, path: dest.display().to_string() })
}

#[tauri::command]
pub fn import_cover(paths: State<'_, AppPaths>, source: String) -> AppResult<CoverRef> {
    copy_into_covers(&paths, Path::new(&source))
}

// ── Automatische Cover (Steam) ───────────────────────────────

/// Holt das Cover einer Steam-App: zuerst aus dem lokalen Steam-Cache, sonst vom Steam-Bildserver.
fn fetch_steam_cover(paths: &AppPaths, app_id: u32) -> AppResult<CoverRef> {
    if let Some(local) = covers::steam_root().and_then(|root| covers::local_steam_cover(&root, app_id)) {
        if let Ok(cover) = copy_into_covers(paths, &local) {
            return Ok(cover);
        }
    }
    let bytes = covers::download_steam_cover(app_id)?;
    write_into_covers(paths, &bytes, "jpg")
}

/// Führt blockierende Arbeit (Netzwerk, Dateien) außerhalb des Oberflächen-Threads aus.
pub(crate) async fn blocking<T: Send + 'static>(f: impl FnOnce() -> AppResult<T> + Send + 'static) -> AppResult<T> {
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| AppError::Internal(e.to_string()))?
}

/// Offline: erkennt installierte Steam-Spiele am EXE-Pfad und übernimmt das Cover aus dem Steam-Cache.
#[tauri::command]
pub async fn detect_cover(app: AppHandle, exe_path: String) -> AppResult<Option<CoverRef>> {
    blocking(move || {
        let paths = app.state::<AppPaths>();
        let Some(app_id) = covers::detect_steam_app_id(&exe_path) else { return Ok(None) };
        let Some(local) = covers::steam_root().and_then(|r| covers::local_steam_cover(&r, app_id)) else {
            return Ok(None);
        };
        copy_into_covers(&paths, &local).map(Some)
    })
    .await
}

/// Einstellung, unter der der (optionale) SteamGridDB-Schlüssel des Nutzers liegt.
pub const SGDB_KEY_SETTING: &str = "covers.sgdbKey";

/// „0“ = DARKCORE-Cover-Dienst nicht verwenden (Standard: an).
pub const COVER_SERVICE_SETTING: &str = "covers.service";

/// Zugang zu SteamGridDB: eigener Schlüssel (falls hinterlegt), sonst der DARKCORE-Cover-Dienst.
pub(crate) fn sgdb_access(db: &Database) -> Option<SgdbAccess> {
    let get = |key| crate::db::settings::get(db, key).ok().flatten().map(|v| v.trim().to_string());
    if let Some(key) = get(SGDB_KEY_SETTING).filter(|k| !k.is_empty()) {
        return Some(SgdbAccess::Own(key));
    }
    (get(COVER_SERVICE_SETTING).as_deref() != Some("0")).then_some(SgdbAccess::Service)
}

/// Cover-Vorschläge: installiertes Steam-Spiel, SteamGridDB (Cover-Dienst oder eigener Schlüssel), Steam-Shop.
#[tauri::command]
pub async fn find_covers(app: AppHandle, name: String, exe_path: String) -> AppResult<Vec<CoverCandidate>> {
    blocking(move || {
        let access = sgdb_access(&app.state::<Database>());
        let mut installed = Vec::new();
        let mut sgdb = Vec::new();
        let mut steam = Vec::new();
        let mut errors = Vec::new();

        if let Some(app_id) = covers::detect_steam_app_id(&exe_path) {
            installed.push(CoverCandidate::steam(app_id, name.trim().to_string(), true));
        }

        if let Some(access) = &access {
            let result = covers::sgdb_search(access, &name).and_then(|games| {
                let Some(game) = covers::sgdb_best_match(&games, &name, false) else { return Ok(Vec::new()) };
                Ok(covers::sgdb_grids(access, game.id)?
                    .into_iter()
                    .take(8)
                    .map(|g| CoverCandidate {
                        key: format!("sgdb:{}", g.id),
                        source: "steamgriddb",
                        title: game.name.clone(),
                        preview_url: g.thumb,
                        app_id: None,
                        download_url: Some(g.url),
                        installed: false,
                    })
                    .collect())
            });
            match result {
                Ok(list) => sgdb = list,
                Err(AppError::NotFound(_)) => {}
                Err(e) => errors.push(e),
            }
        }

        match covers::search_steam(&name) {
            Ok(hits) => {
                steam = hits
                    .into_iter()
                    .filter(|(id, _)| !installed.iter().any(|c| c.app_id == Some(*id)))
                    .take(4)
                    .map(|(id, title)| CoverCandidate::steam(id, title, false))
                    .collect();
            }
            Err(e) => errors.push(e),
        }

        let list: Vec<_> = installed.into_iter().chain(sgdb).chain(steam).collect();
        // Nur wenn gar nichts gefunden wurde UND Fehler auftraten, den Fehler melden.
        if list.is_empty() {
            if let Some(e) = errors.into_iter().next() {
                return Err(e);
            }
        }
        Ok(list)
    })
    .await
}

/// Übernimmt einen ausgewählten Vorschlag als Cover.
#[tauri::command]
pub async fn fetch_cover(
    app: AppHandle,
    source: String,
    app_id: Option<u32>,
    url: Option<String>,
) -> AppResult<CoverRef> {
    blocking(move || {
        let paths = app.state::<AppPaths>();
        match (source.as_str(), app_id, url) {
            ("steam", Some(id), _) => fetch_steam_cover(&paths, id),
            ("steamgriddb", _, Some(url)) => {
                let (bytes, ext) = covers::download_image(&url)?;
                write_into_covers(&paths, &bytes, ext)
            }
            _ => Err(AppError::Invalid(tr!("Unbekannte Cover-Quelle", "Unknown cover source").into())),
        }
    })
    .await
}

/// Prüft einen SteamGridDB-Schlüssel (das Speichern übernimmt danach die normale Einstellung).
#[tauri::command]
pub async fn test_sgdb_key(key: String) -> AppResult<()> {
    blocking(move || covers::sgdb_check_key(&key)).await
}

/// Sucht für ein einzelnes Spiel automatisch ein Cover – nur bei eindeutigem Treffer.
/// Reihenfolge: installiertes Steam-Spiel → Steam-Shop (exakter Name) → SteamGridDB (exakter Name).
/// `Ok(None)` = nichts Passendes gefunden, `Err` = technischer Fehler (z. B. offline).
fn auto_cover_for(paths: &AppPaths, sgdb: Option<&SgdbAccess>, name: &str, exe_path: &str) -> AppResult<Option<CoverRef>> {
    if let Some(app_id) = covers::detect_steam_app_id(exe_path) {
        if let Ok(cover) = fetch_steam_cover(paths, app_id) {
            return Ok(Some(cover));
        }
    }

    let wanted = covers::normalize_name(name);
    let mut last_error = None;

    match covers::search_steam(name) {
        Ok(hits) => {
            if let Some((id, _)) = hits.into_iter().find(|(_, t)| covers::normalize_name(t) == wanted) {
                match fetch_steam_cover(paths, id) {
                    Ok(cover) => return Ok(Some(cover)),
                    Err(AppError::NotFound(_)) => {} // kein Hochformat bei Steam → SteamGridDB versuchen
                    Err(e) => last_error = Some(e),
                }
            }
        }
        Err(e) => last_error = Some(e),
    }

    if let Some(access) = sgdb {
        let result = covers::sgdb_search(access, name).and_then(|games| {
            let Some(game) = covers::sgdb_best_match(&games, name, true) else { return Ok(None) };
            let Some(grid) = covers::sgdb_grids(access, game.id)?.into_iter().next() else { return Ok(None) };
            let (bytes, ext) = covers::download_image(&grid.url)?;
            write_into_covers(paths, &bytes, ext).map(Some)
        });
        match result {
            Ok(Some(cover)) => return Ok(Some(cover)),
            Ok(None) | Err(AppError::NotFound(_)) => {}
            Err(e) => last_error = Some(e),
        }
    }

    match last_error {
        Some(e) => Err(e),
        None => Ok(None),
    }
}

#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct AutoCoverReport {
    updated: usize,
    not_found: Vec<String>,
    failed: Vec<String>,
}

/// Sucht für alle Spiele ohne Cover automatisch eines.
/// Online-Treffer werden nur übernommen, wenn der Name eindeutig passt – lieber kein Cover als ein falsches.
#[tauri::command]
pub async fn auto_fill_covers(app: AppHandle) -> AppResult<AutoCoverReport> {
    blocking(move || {
        let db = app.state::<Database>();
        let paths = app.state::<AppPaths>();
        let access = sgdb_access(&db);
        let mut report = AutoCoverReport::default();

        for game in repo::list(&db)?.into_iter().filter(|g| g.cover_file.is_none()) {
            match auto_cover_for(&paths, access.as_ref(), &game.name, &game.exe_path) {
                Ok(Some(cover)) => match repo::set_cover(&db, game.id, &cover.file) {
                    Ok(()) => report.updated += 1,
                    Err(_) => report.failed.push(game.name),
                },
                Ok(None) => report.not_found.push(game.name),
                Err(_) => report.failed.push(game.name),
            }
        }
        Ok(report)
    })
    .await
}

/// Entfernt Cover-Dateien, die keinem Spiel mehr gehören (z. B. Dialog abgebrochen).
pub fn cleanup_orphan_covers(db: &Database, paths: &AppPaths) -> AppResult<usize> {
    // Zuerst Spiele bereinigen, deren Cover-Datei fehlt (sonst bleibt ein kaputtes Bild stehen).
    let _ = repo::clear_missing_covers(db, |f| paths.covers_dir.join(f).is_file());
    let mut used: std::collections::HashSet<String> = repo::used_cover_files(db)?.into_iter().collect();
    // Eigenes Dashboard-Hintergrundbild („dash.bg“ = „file:<name>“) liegt ebenfalls im Cover-Ordner
    if let Some(bg) = crate::db::settings::get(db, "dash.bg").ok().flatten() {
        if let Some(file) = bg.strip_prefix("file:") {
            used.insert(file.to_string());
        }
    }
    let mut removed = 0;
    for entry in std::fs::read_dir(&paths.covers_dir)?.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if entry.path().is_file() && !keep_cover_file(&name, &used) && std::fs::remove_file(entry.path()).is_ok() {
            removed += 1;
        }
    }
    Ok(removed)
}

/// Bleibt die Datei beim Aufräumen erhalten? Album-Cover und Künstlerbilder (Modul Musik) gehören keinem Spiel.
pub fn keep_cover_file(name: &str, used: &std::collections::HashSet<String>) -> bool {
    used.contains(name) || name.starts_with("music-") || name.starts_with("artist-")
}

/// Cover für gerade übernommene Spiele nebenbei laden (falls in den Einstellungen erwünscht)
pub fn auto_covers_in_background(app: &AppHandle, ids: Vec<i64>) {
    let app = app.clone();
    std::thread::spawn(move || {
        let db = app.state::<Database>();
        let paths = app.state::<AppPaths>();
        if crate::db::settings::get(&db, "covers.autoOnAdd").ok().flatten().as_deref() == Some("0") {
            return;
        }
        let access = sgdb_access(&db);
        for id in ids {
            let Ok(game) = repo::get(&db, id) else { continue };
            if game.cover_file.is_some() {
                continue;
            }
            if let Ok(Some(cover)) = auto_cover_for(&paths, access.as_ref(), &game.name, &game.exe_path) {
                let _ = repo::set_cover(&db, id, &cover.file);
            }
        }
        let _ = tauri::Emitter::emit(&app, crate::scanner::auto::EVENT_CHANGED, ());
    });
}

/// Lädt für ein einzelnes (gerade hinzugefügtes) Spiel ohne Cover automatisch eines.
/// Gibt das aktualisierte Spiel zurück, `None` = nichts Eindeutiges gefunden.
#[tauri::command]
pub async fn auto_cover_game(app: AppHandle, id: i64) -> AppResult<Option<GameDto>> {
    blocking(move || {
        let db = app.state::<Database>();
        let paths = app.state::<AppPaths>();
        let game = repo::get(&db, id)?;
        if game.cover_file.is_some() {
            return Ok(None);
        }
        let Some(cover) = auto_cover_for(&paths, sgdb_access(&db).as_ref(), &game.name, &game.exe_path)? else {
            return Ok(None);
        };
        repo::set_cover(&db, id, &cover.file)?;
        Ok(Some(to_dto(repo::get(&db, id)?, &paths)))
    })
    .await
}

#[cfg(test)]
mod cleanup_tests {
    use super::*;

    #[test]
    fn keeps_dashboard_background_and_music_images() {
        let base = std::env::temp_dir().join(format!("dc-cleanup-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        let paths = AppPaths::new(base.clone()).unwrap();
        let db = Database::open_in_memory().unwrap();
        for f in ["alt.png", "hintergrund.png", "music-abc.jpg", "artist-def.jpg"] {
            std::fs::write(paths.covers_dir.join(f), b"x").unwrap();
        }
        crate::db::settings::set(&db, "dash.bg", "file:hintergrund.png").unwrap();
        assert_eq!(cleanup_orphan_covers(&db, &paths).unwrap(), 1, "nur das verwaiste Bild wird gelöscht");
        assert!(!paths.covers_dir.join("alt.png").exists());
        for f in ["hintergrund.png", "music-abc.jpg", "artist-def.jpg"] {
            assert!(paths.covers_dir.join(f).exists(), "{f} muss bleiben");
        }
        let _ = std::fs::remove_dir_all(base);
    }
}
