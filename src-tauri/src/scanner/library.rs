//! Gefundene Spiele mit der Bibliothek abgleichen und übernehmen – gemeinsam genutzt vom Dialog „Spiele suchen“
//! und von der automatischen Erkennung (`auto`), damit beide dieselben Regeln haben.

use super::{folder, minecraft, same_path, FoundGame, SOURCES};
use crate::commands::games::copy_into_covers;
use crate::covers;
use crate::db::games::{self as repo, GameInput};
use crate::db::{self, Database};
use crate::error::AppResult;
use crate::paths::AppPaths;
use std::path::Path;

/// Gemerkte Ordner für „Ordner durchsuchen“.
pub fn folders(db: &Database) -> Vec<String> {
    db::settings::get(db, folder::SETTING_FOLDERS)
        .ok()
        .flatten()
        .and_then(|raw| serde_json::from_str::<Vec<String>>(&raw).ok())
        .unwrap_or_default()
}

pub fn mark_in_library(db: &Database, mut found: Vec<FoundGame>) -> AppResult<Vec<FoundGame>> {
    let known = repo::known_origins(db)?;
    let known_real: Vec<_> = known.iter().map(|(_, _, install)| real_path(install)).collect();
    for g in &mut found {
        g.in_library = known.iter().any(|(source, ext, install)| {
            (source == &g.source && ext.as_deref() == Some(g.external_id.as_str())) || same_path(install, &g.install_path)
        }) || real_path(&g.install_path).is_some_and(|p| known_real.iter().flatten().any(|k| *k == p));
    }
    Ok(found)
}

/// Der echte Ort eines Ordners. Manche verschieben Spiele und lassen am alten Platz eine Verknüpfung (Junction) zurück.
fn real_path(path: &str) -> Option<std::path::PathBuf> {
    if path.trim().is_empty() {
        return None;
    }
    std::fs::canonicalize(path.trim()).ok()
}

/// Das gemeinsame Spiel „Minecraft“ (wird beim ersten Import einer Variante angelegt).
fn minecraft_parent(db: &Database, first: &FoundGame) -> AppResult<i64> {
    use minecraft::{CATEGORY, GROUP_ID, GROUP_NAME, GROUP_SOURCE};
    if let Some(id) = repo::find_origin(db, GROUP_SOURCE, GROUP_ID)? {
        return Ok(id);
    }
    // Start über den offiziellen Launcher, sonst über den Launcher der ersten Variante
    let exe = minecraft::launcher_target().unwrap_or_else(|| first.launch_target.clone());
    let id = repo::create(
        db,
        GameInput { name: GROUP_NAME.into(), exe_path: exe, categories: vec![CATEGORY.into()], ..Default::default() },
    )?;
    repo::set_origin(db, id, GROUP_SOURCE, GROUP_ID)?;
    Ok(id)
}

/// Übernimmt Spiele in die Bibliothek (schon vorhandene werden übersprungen). Steam-Spiele bekommen ihr Cover
/// direkt aus dem Steam-Cache. Rückgabe: IDs der neuen Spiele.
pub fn import(db: &Database, paths: &AppPaths, games: Vec<FoundGame>) -> AppResult<Vec<i64>> {
    // Erneut abgleichen, damit nichts doppelt importiert wird.
    let games = mark_in_library(db, games)?;
    let mut imported = Vec::new();
    for g in games.into_iter().filter(|g| !g.in_library) {
        if !SOURCES.contains(&g.source.as_str()) || g.name.trim().is_empty() {
            continue;
        }
        // Vorschläge: Start-Datei muss eine vorhandene .exe sein (die Liste kommt vom Frontend zurück)
        if matches!(g.source.as_str(), "windows" | "folder" | "gog" | "ea") {
            let exe = Path::new(&g.launch_target);
            if !exe.is_file() || !exe.extension().is_some_and(|e| e.eq_ignore_ascii_case("exe")) {
                continue;
            }
        }
        let cover_file = (g.source == "steam")
            .then(|| g.external_id.parse::<u32>().ok())
            .flatten()
            .and_then(|id| covers::steam_root().and_then(|r| covers::local_steam_cover(&r, id)))
            .and_then(|src| copy_into_covers(paths, &src).ok())
            .map(|c| c.file);
        let id = repo::create(
            db,
            GameInput {
                name: g.name.clone(),
                exe_path: g.launch_target.clone(),
                launch_args: g.launch_args.clone(),
                install_path: g.install_path.clone(),
                cover_file,
                ..Default::default()
            },
        )?;
        repo::set_origin(db, id, &g.source, &g.external_id)?;
        db.with(|c| c.execute("UPDATE games SET installed = 1 WHERE id = ?1", [id]))?;
        // Minecraft-Varianten: unter dem gemeinsamen Spiel „Minecraft“, erkannt am Spielordner in der Java-Befehlszeile
        if let Some(needle) = minecraft::match_needle(&g.source, &g.install_path) {
            let parent = minecraft_parent(db, &g)?;
            repo::set_variant(db, id, Some(parent), Some(&needle))?;
        }
        imported.push(id);
    }
    crate::catalog::link_library(db)?;
    Ok(imported)
}
