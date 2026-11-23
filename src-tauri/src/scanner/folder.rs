//! Ordner durchsuchen: Der Nutzer wählt z. B. „D:\Spiele“. Jeder Unterordner ist ein mögliches Spiel,
//! DARKCORE schlägt darin die passende .exe vor. Gedacht für Spiele ohne Launcher (CD, eigene Installationen).

use super::exe::{looks_like_game, main_exe};
use super::FoundGame;
use std::path::Path;

pub const SETTING_FOLDERS: &str = "scan.folders";
pub const MAX_FOLDERS: usize = 10;
const MAX_SUBFOLDERS: usize = 300;

/// Ordner, die Launcher-Bibliotheken oder Systemordner sind – die decken andere Suchen ab.
const SKIP: [&str; 16] = [
    "steam", "steamlibrary", "steamapps", "epic games", "riot games", "gog galaxy", "ubisoft", "ubisoft game launcher",
    "ea games", "battle.net", "launcher", "windows", "program files", "program files (x86)", "$recycle.bin",
    "system volume information",
];

/// Ordnername lesbar machen: „Gothic_II-Gold“ → „Gothic II Gold“.
pub fn display_name(folder: &str) -> String {
    folder.replace(['_', '.'], " ").split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Ein Ordner = ein Spiel (die gewählte Wurzel selbst, falls sie direkt eine .exe enthält).
fn as_game(dir: &Path) -> Option<FoundGame> {
    let name = display_name(&dir.file_name()?.to_string_lossy());
    let exe = main_exe(dir, &name)?;
    Some(FoundGame {
        source: "folder".into(),
        external_id: exe.display().to_string(),
        name,
        install_path: dir.display().to_string(),
        launch_target: exe.display().to_string(),
        launch_args: String::new(),
        in_library: false,
        suggestion: true,
        likely: looks_like_game(dir),
    })
}

pub fn scan_folder(root: &Path) -> Vec<FoundGame> {
    let Ok(entries) = std::fs::read_dir(root) else { return Vec::new() };
    let mut out: Vec<FoundGame> = entries
        .flatten()
        .filter(|e| e.file_type().is_ok_and(|t| t.is_dir()))
        .filter(|e| !SKIP.contains(&e.file_name().to_string_lossy().to_lowercase().as_str()))
        .take(MAX_SUBFOLDERS)
        .filter_map(|e| as_game(&e.path()))
        .collect();
    // Wurzel selbst ist ein Spielordner (z. B. „D:\Spiele\Gothic“ gewählt)
    if out.is_empty() {
        out.extend(as_game(root));
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("dc-folder-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn one_game_per_subfolder() {
        let d = tmp("games");
        std::fs::create_dir_all(d.join("Gothic_II").join("System")).unwrap();
        std::fs::write(d.join("Gothic_II").join("System").join("Gothic2.exe"), [0u8; 50]).unwrap();
        std::fs::write(d.join("Gothic_II").join("unins000.exe"), [0u8; 80]).unwrap();
        std::fs::create_dir_all(d.join("Steam")).unwrap();
        std::fs::write(d.join("Steam").join("steam.exe"), [0u8; 50]).unwrap();
        std::fs::create_dir_all(d.join("Leer")).unwrap();
        let found = scan_folder(&d);
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].name, "Gothic II");
        assert!(found[0].launch_target.ends_with("Gothic2.exe"));
        assert!(found[0].suggestion);
        let _ = std::fs::remove_dir_all(d);
    }

    #[test]
    fn root_itself_can_be_the_game() {
        let d = tmp("single");
        std::fs::write(d.join("Game.exe"), [0u8; 50]).unwrap();
        let found = scan_folder(&d);
        assert_eq!(found.len(), 1);
        assert!(found[0].launch_target.ends_with("Game.exe"));
        let _ = std::fs::remove_dir_all(d);
    }
}
