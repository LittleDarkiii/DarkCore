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
            });
        }
    }
}

/// Neueste Screenshots aller (oder einer) Quelle(n).
pub fn list(sources: &[ScreenshotSource], only: Option<&str>, limit: usize) -> Vec<Screenshot> {
    let mut all = Vec::new();
    for s in sources.iter().filter(|s| only.is_none_or(|id| id == s.id)) {
        walk(Path::new(&s.path), 0, s.kind == "steam", &s.id, &mut all);
    }
    all.sort_by_key(|a| std::cmp::Reverse(a.modified));
    all.dedup_by(|a, b| a.path.eq_ignore_ascii_case(&b.path));
    all.truncate(limit);
    all
}

#[cfg(test)]
mod tests {
    use super::*;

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
        let all = list(&sources, None, 50);
        let names: Vec<_> = all.iter().map(|s| s.name.as_str()).collect();
        assert_eq!(all.len(), 2, "{names:?}");
        assert!(names.contains(&"a.jpg") && names.contains(&"b.PNG"));
        assert_eq!(list(&sources, Some("own"), 50).len(), 1);
        let _ = std::fs::remove_dir_all(&root);
    }
}
