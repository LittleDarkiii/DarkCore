//! Screenshot-Verwaltung: findet Screenshot-Ordner (Windows, Xbox Game Bar, Steam, eigene) und listet Bilder.

use serde::Serialize;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;
use winreg::enums::HKEY_CURRENT_USER;
use winreg::RegKey;

pub const SETTING_FOLDERS: &str = "screenshots.folders";
const IMAGE_EXT: [&str; 6] = ["png", "jpg", "jpeg", "webp", "bmp", "gif"];
const MAX_DEPTH: usize = 5;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScreenshotSource {
    pub id: String,
    pub name: String,
    pub path: String,
    /// "windows" | "xbox" | "steam" | "custom"
    pub kind: &'static str,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Screenshot {
    pub path: String,
    pub name: String,
    pub source_id: String,
    /// Änderungszeitpunkt (ms seit 1970)
    pub modified: u64,
    pub size: u64,
    /// Steam-Spiel (aus dem Ordner …\remote\<App-ID>\screenshots), sonst None
    pub app_id: Option<u32>,
}

/// Spiel mit Steam-Screenshots (für den Spielfilter)
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ScreenshotGame {
    pub app_id: u32,
    pub name: String,
    /// Spiel aus der DARKCORE-Bibliothek, falls zugeordnet
    pub game_id: Option<i64>,
    pub count: usize,
    /// Neuester Screenshot (ms seit 1970)
    pub newest: u64,
}

/// Windows-„Shell Folders“ aus der Registry (berücksichtigt verschobene Ordner, z. B. auf OneDrive).
fn shell_folder(name: &str) -> Option<PathBuf> {
    let key = RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey("Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Shell Folders")
        .ok()?;
    let p: String = key.get_value(name).ok()?;
    Some(PathBuf::from(p)).filter(|p| p.is_dir())
}

fn push_unique(list: &mut Vec<ScreenshotSource>, id: &str, name: &str, path: PathBuf, kind: &'static str) {
    if !path.is_dir() {
        return;
    }
    let p = path.display().to_string();
    if list.iter().any(|s| s.path.eq_ignore_ascii_case(&p)) {
        return;
    }
    list.push(ScreenshotSource { id: id.into(), name: name.into(), path: p, kind });
}

pub fn sources(custom: &[String]) -> Vec<ScreenshotSource> {
    let mut list = Vec::new();
    let home = std::env::var("USERPROFILE").map(PathBuf::from).unwrap_or_default();

    // Windows-Screenshots (Win+Druck) – eigener „Known Folder“, sonst Bilder\Screenshots
    let screenshots = shell_folder("{B7BEDE81-DF94-4682-A7D8-57A52620B86F}")
        .or_else(|| shell_folder("My Pictures").map(|p| p.join("Screenshots")));
    if let Some(p) = screenshots {
        push_unique(&mut list, "windows", tr!("Windows-Screenshots", "Windows screenshots"), p, "windows");
    }
    push_unique(&mut list, "windows-local", tr!("Bilder › Screenshots", "Pictures › Screenshots"), home.join("Pictures").join("Screenshots"), "windows");

    // Xbox Game Bar (Win+Alt+Druck)
    if let Some(videos) = shell_folder("My Video") {
        push_unique(&mut list, "xbox", "Xbox Game Bar", videos.join("Captures"), "xbox");
    }
    push_unique(&mut list, "xbox-local", "Xbox Game Bar", home.join("Videos").join("Captures"), "xbox");

    // Steam (F12): userdata\<Konto>\760\remote\<Spiel>\screenshots
    if let Some(root) = crate::covers::steam_root() {
        push_unique(&mut list, "steam", "Steam", root.join("userdata"), "steam");
    }

    for (i, folder) in custom.iter().enumerate() {
        let path = PathBuf::from(folder);
        let name = path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| folder.clone());
        push_unique(&mut list, &format!("custom-{i}"), &name, path, "custom");
    }
    list
}

fn is_image(p: &Path) -> bool {
    p.extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| IMAGE_EXT.contains(&e.to_ascii_lowercase().as_str()))
}

/// Steam-App-ID aus dem Pfad: …\760\remote\<App-ID>\screenshots\bild.jpg
pub fn steam_app_id(path: &Path) -> Option<u32> {
    let parts: Vec<_> = path.components().map(|c| c.as_os_str().to_string_lossy().to_string()).collect();
    let pos = parts.windows(2).position(|w| w[0].eq_ignore_ascii_case("remote") && w[1].chars().all(|c| c.is_ascii_digit()))?;
    parts.get(pos + 1)?.parse().ok().filter(|id| *id > 0)
}

fn walk(dir: &Path, depth: usize, steam: bool, source_id: &str, out: &mut Vec<Screenshot>) {
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        let path = entry.path();
        let Ok(meta) = entry.metadata() else { continue };
        if meta.is_dir() {
            if depth < MAX_DEPTH {
                // Im Steam-Ordner keine Vorschaubilder („thumbnails“) einsammeln
                if steam && entry.file_name().eq_ignore_ascii_case("thumbnails") {
                    continue;
                }
                walk(&path, depth + 1, steam, source_id, out);
            }
        } else if is_image(&path) {
            // Bei Steam nur Bilder aus „screenshots“-Ordnern
            if steam && !path.to_string_lossy().to_lowercase().contains("\\screenshots\\") {
                continue;
            }
            let modified = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0);
            out.push(Screenshot {
                path: path.display().to_string(),
                name: entry.file_name().to_string_lossy().to_string(),
                source_id: source_id.to_string(),
                modified,
                size: meta.len(),
                app_id: if steam { steam_app_id(&path) } else { None },
            });
        }
    }
}

/// Neueste Screenshots aller (oder einer) Quelle(n), optional nur eines Steam-Spiels.
pub fn list(sources: &[ScreenshotSource], only: Option<&str>, app: Option<u32>, limit: usize) -> Vec<Screenshot> {
    let mut all = Vec::new();
    for s in sources.iter().filter(|s| only.is_none_or(|id| id == s.id)) {
        // Spielfilter: nur Steam-Ordner kennen Spiele
        if app.is_some() && s.kind != "steam" {
            continue;
        }
        walk(Path::new(&s.path), 0, s.kind == "steam", &s.id, &mut all);
    }
    if let Some(app) = app {
        all.retain(|s| s.app_id == Some(app));
    }
    all.sort_by_key(|a| std::cmp::Reverse(a.modified));
    all.dedup_by(|a, b| a.path.eq_ignore_ascii_case(&b.path));
    all.truncate(limit);
    all
}

/// Alle Steam-Spiele mit Screenshots, neueste zuerst. `name_of` liefert (Name, Bibliotheks-ID) zu einer App-ID.
pub fn steam_games(sources: &[ScreenshotSource], name_of: impl Fn(u32) -> (Option<String>, Option<i64>)) -> Vec<ScreenshotGame> {
    let mut all = Vec::new();
    for s in sources.iter().filter(|s| s.kind == "steam") {
        walk(Path::new(&s.path), 0, true, &s.id, &mut all);
    }
    all.dedup_by(|a, b| a.path.eq_ignore_ascii_case(&b.path));
    let mut by_app: std::collections::HashMap<u32, (usize, u64)> = std::collections::HashMap::new();
    for shot in &all {
        if let Some(id) = shot.app_id {
            let e = by_app.entry(id).or_insert((0, 0));
            e.0 += 1;
            e.1 = e.1.max(shot.modified);
        }
    }
    let mut games: Vec<ScreenshotGame> = by_app
        .into_iter()
        .map(|(app_id, (count, newest))| {
            let (name, game_id) = name_of(app_id);
            let name = name.unwrap_or_else(|| trf!("Steam-Spiel {app_id}", "Steam game {app_id}"));
            ScreenshotGame { app_id, name, game_id, count, newest }
        })
        .collect();
    games.sort_by(|a, b| b.newest.cmp(&a.newest).then(a.app_id.cmp(&b.app_id)));
    games
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_steam_app_id_from_the_path() {
        let p = Path::new("C:\\Steam\\userdata\\1\\760\\remote\\1172470\\screenshots\\a.jpg");
        assert_eq!(steam_app_id(p), Some(1172470));
        assert_eq!(steam_app_id(Path::new("C:\\Bilder\\remote\\x\\a.jpg")), None);
        assert_eq!(steam_app_id(Path::new("C:\\Bilder\\a.jpg")), None);
    }

    #[test]
    fn lists_images_newest_first_and_respects_steam_layout() {
        let root = std::env::temp_dir().join(format!("darkcore-shots-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let steam = root.join("userdata").join("1").join("760").join("remote").join("730");
        std::fs::create_dir_all(steam.join("screenshots").join("thumbnails")).unwrap();
        std::fs::write(steam.join("screenshots").join("a.jpg"), b"x").unwrap();
        std::fs::write(steam.join("screenshots").join("thumbnails").join("a.jpg"), b"x").unwrap();
        std::fs::write(steam.join("notes.txt"), b"x").unwrap();
        let own = root.join("own");
        std::fs::create_dir_all(&own).unwrap();
        std::fs::write(own.join("b.PNG"), b"x").unwrap();
        std::fs::write(own.join("c.txt"), b"x").unwrap();

        let sources = vec![
            ScreenshotSource { id: "steam".into(), name: "Steam".into(), path: root.join("userdata").display().to_string(), kind: "steam" },
            ScreenshotSource { id: "own".into(), name: "Eigene".into(), path: own.display().to_string(), kind: "custom" },
        ];
        let all = list(&sources, None, None, 50);
        let names: Vec<_> = all.iter().map(|s| s.name.as_str()).collect();
        assert_eq!(all.len(), 2, "{names:?}");
        assert!(names.contains(&"a.jpg") && names.contains(&"b.PNG"));
        assert_eq!(list(&sources, Some("own"), None, 50).len(), 1);
        // Spielfilter: nur Steam-Bilder dieses Spiels
        let only = list(&sources, None, Some(730), 50);
        assert_eq!((only.len(), only[0].app_id), (1, Some(730)));
        assert!(list(&sources, None, Some(570), 50).is_empty());
        let games = steam_games(&sources, |id| (Some(format!("Spiel {id}")), None));
        assert_eq!(games.len(), 1);
        assert_eq!((games[0].app_id, games[0].count, games[0].name.as_str()), (730, 1, "Spiel 730"));
        let _ = std::fs::remove_dir_all(&root);
    }
}
