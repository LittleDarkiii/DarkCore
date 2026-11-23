//! Die „richtige“ Spiel-.exe in einem Ordner finden – für Spiele ohne Launcher-Link
//! (CD-Installationen, GOG, EA …). Durchsucht nur wenige Ebenen und überspringt Installer,
//! Updater, Absturzmelder, Anti-Cheat-Dienste usw.

use std::path::{Path, PathBuf};

/// Wörter in Dateinamen, die sicher kein Spielstart sind.
const SKIP_WORDS: [&str; 40] = [
    "unins", "uninstall", "setup", "install", "redist", "vcredist", "vc_redist", "directx", "dxsetup", "dotnet",
    "crash", "report", "updater", "update", "patcher", "helper", "service", "prereq", "easyanticheat", "battleye",
    "cleanup", "touchup", "activation", "physx", "benchmark", "register", "overlay", "webhelper", "cefprocess",
    "subprocess", "notification", "dowser", "quicksfv", "7z", "python", "java", "node", "unitycrashhandler",
    "errorreporter", "launcherpatcher",
];

/// Ordner, die keine Spieldateien enthalten (werden nicht betreten).
const SKIP_DIRS: [&str; 14] = [
    "__installer", "_commonredist", "commonredist", "redist", "redistributables", "directx", "support", "_support",
    "easyanticheat", "battleye", "prereqs", "dotnet", "vcredist", "crashreporter",
];

const MAX_DEPTH: usize = 3;
const MAX_ENTRIES: usize = 4000;

pub fn is_skipped_exe(file_name: &str) -> bool {
    let n = file_name.to_lowercase();
    // „…_BE.exe“ = BattlEye-Starter
    n.ends_with("_be.exe") || SKIP_WORDS.iter().any(|w| n.contains(w))
}

/// Nur Buchstaben und Ziffern, klein – „Grand Theft Auto V“ → „grandtheftautov“.
pub fn compact(s: &str) -> String {
    s.chars().filter(|c| c.is_alphanumeric()).flat_map(char::to_lowercase).collect()
}

/// Wie gut passt ein Dateiname zum Spielnamen? 0 = gar nicht, 3 = genau.
fn name_match(stem: &str, name: &str) -> u64 {
    let (s, n) = (compact(stem), compact(name));
    if s.is_empty() || n.is_empty() {
        return 0;
    }
    if s == n {
        return 3;
    }
    if (s.len() >= 3 && n.contains(&s)) || n.len() >= 3 && s.contains(&n) {
        return 2;
    }
    // gemeinsames Wort ab 4 Zeichen (oder Abkürzung aus Anfangsbuchstaben, z. B. „GTA5“)
    let words: Vec<String> = name.split(|c: char| !c.is_alphanumeric()).map(compact).filter(|w| w.len() >= 4).collect();
    let initials: String = name.split_whitespace().filter_map(|w| w.chars().next()).flat_map(char::to_lowercase).collect();
    if words.iter().any(|w| s.contains(w.as_str())) || (initials.len() >= 3 && s.starts_with(&initials)) {
        return 1;
    }
    0
}

struct Candidate {
    path: PathBuf,
    depth: usize,
    size: u64,
}

fn collect(dir: &Path, depth: usize, out: &mut Vec<Candidate>, budget: &mut usize) {
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        if *budget == 0 {
            return;
        }
        *budget -= 1;
        let path = entry.path();
        let Ok(ft) = entry.file_type() else { continue };
        let name = entry.file_name().to_string_lossy().to_lowercase();
        if ft.is_dir() {
            if depth < MAX_DEPTH && !SKIP_DIRS.contains(&name.as_str()) {
                collect(&path, depth + 1, out, budget);
            }
        } else if ft.is_file() && name.ends_with(".exe") && !is_skipped_exe(&name) {
            let size = entry.metadata().map(|m| m.len()).unwrap_or(0);
            out.push(Candidate { path, depth, size });
        }
    }
}

/// Wahrscheinlichste Spiel-.exe im Ordner. `name` = Spielname als Hinweis.
pub fn main_exe(dir: &Path, name: &str) -> Option<PathBuf> {
    let mut found = Vec::new();
    let mut budget = MAX_ENTRIES;
    collect(dir, 0, &mut found, &mut budget);
    found
        .into_iter()
        // Reihenfolge: Namens-Treffer, dann flacher im Ordner, dann größere Datei
        .max_by_key(|c| {
            let stem = c.path.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
            (name_match(&stem, name), MAX_DEPTH - c.depth.min(MAX_DEPTH), c.size)
        })
        .map(|c| c.path)
}

/// Eine .exe aus einem Registry-Feld wie `"C:\Spiel\game.exe",0` lesen – nur, wenn sie existiert.
pub fn exe_from_icon(icon: &str) -> Option<PathBuf> {
    let raw = icon.trim();
    let path = raw.trim_start_matches('"').split('"').next().unwrap_or(raw);
    let path = path.rsplit_once(',').filter(|(_, n)| n.trim().parse::<i32>().is_ok()).map_or(path, |(p, _)| p);
    let p = PathBuf::from(path.trim());
    (p.extension().is_some_and(|e| e.eq_ignore_ascii_case("exe")) && p.is_file()).then_some(p)
}

/// Typische Spiel-Dateien im Ordner (Engines, Spiele-Bibliotheken, Spiel-Archive) – Hinweis „wahrscheinlich ein Spiel“.
/// Bewusst ohne Dateien, die auch normale Programme mitbringen (z. B. `.pak` von Chromium/Electron, OpenAL).
pub fn looks_like_game(dir: &Path) -> bool {
    const FILES: [&str; 13] = [
        "unityplayer.dll", "steam_api.dll", "steam_api64.dll", "binkw32.dll", "binkw64.dll", "bink2w64.dll",
        "fmod.dll", "fmod64.dll", "fmodex.dll", "galaxy.dll", "galaxy64.dll", "data.win", "eossdk-win64-shipping.dll",
    ];
    /// Archiv-Endungen von Spiele-Engines (GIANTS, Bethesda, Valve, Rockstar, EA, Blizzard, Ubisoft, Godot, id)
    const ARCHIVES: [&str; 10] = [".gar", ".bsa", ".ba2", ".vpk", ".rpf", ".big", ".mpq", ".forge", ".pck", ".wad"];
    /// Ordner: Unreal-Archive, Anti-Cheat
    const DIRS: [&str; 3] = ["paks", "easyanticheat", "battleye"];
    let has = |d: &Path| -> bool {
        let Ok(entries) = std::fs::read_dir(d) else { return false };
        entries.flatten().take(500).any(|e| {
            let n = e.file_name().to_string_lossy().to_lowercase();
            let is_dir = e.file_type().is_ok_and(|t| t.is_dir());
            if is_dir {
                DIRS.contains(&n.as_str())
                    || (n.ends_with("_data") && e.path().join("Managed").is_dir())
                    || (n == "engine" && e.path().join("Binaries").is_dir())
            } else {
                FILES.contains(&n.as_str()) || ARCHIVES.iter().any(|x| n.ends_with(x))
            }
        })
    };
    if has(dir) {
        return true;
    }
    // eine Ebene tiefer (z. B. „bin“, „x64“, „Game“, „Content“)
    std::fs::read_dir(dir)
        .map(|es| es.flatten().take(50).filter(|e| e.path().is_dir()).any(|e| has(&e.path())))
        .unwrap_or(false)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("dc-exe-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    fn file(p: &Path, size: usize) {
        std::fs::create_dir_all(p.parent().unwrap()).unwrap();
        std::fs::write(p, vec![0u8; size]).unwrap();
    }

    #[test]
    fn skips_installers_and_helpers() {
        for n in ["unins000.exe", "Setup.exe", "vcredist_x64.exe", "CrashReporter.exe", "GTA5_Enhanced_BE.exe", "UnityCrashHandler64.exe"] {
            assert!(is_skipped_exe(n), "{n}");
        }
        for n in ["GTA5_Enhanced.exe", "PlayGTAV.exe", "witcher3.exe", "Game.exe"] {
            assert!(!is_skipped_exe(n), "{n}");
        }
    }

    #[test]
    fn prefers_matching_name_then_size() {
        let d = tmp("match");
        file(&d.join("unins000.exe"), 5000);
        file(&d.join("tool.exe"), 3000);
        file(&d.join("bin").join("x64").join("witcher3.exe"), 100);
        assert_eq!(main_exe(&d, "The Witcher 3").unwrap().file_name().unwrap(), "witcher3.exe");
        // Kein Namens-Treffer → größte Datei auf höchster Ebene
        let d2 = tmp("size");
        file(&d2.join("small.exe"), 10);
        file(&d2.join("big.exe"), 900);
        file(&d2.join("sub").join("huge.exe"), 5000);
        assert_eq!(main_exe(&d2, "Irgendwas").unwrap().file_name().unwrap(), "big.exe");
        let _ = std::fs::remove_dir_all(d);
        let _ = std::fs::remove_dir_all(d2);
    }

    #[test]
    fn matches_abbreviations() {
        assert_eq!(name_match("GTA5_Enhanced", "Grand Theft Auto V Enhanced"), 1);
        assert_eq!(name_match("NFS", "Need for Speed"), 1);
        assert_eq!(name_match("Morrowind", "The Elder Scrolls III: Morrowind"), 2);
        assert_eq!(name_match("setup", "Morrowind"), 0);
    }

    #[test]
    fn reads_exe_from_display_icon() {
        let d = tmp("icon");
        let exe = d.join("game.exe");
        file(&exe, 1);
        let icon = format!("\"{}\",0", exe.display());
        assert_eq!(exe_from_icon(&icon), Some(exe.clone()));
        assert_eq!(exe_from_icon(&exe.display().to_string()), Some(exe));
        assert_eq!(exe_from_icon("C:\\gibtsnicht\\x.exe"), None);
        assert_eq!(exe_from_icon("C:\\Windows\\icon.ico"), None);
        let _ = std::fs::remove_dir_all(d);
    }

    #[test]
    fn detects_game_files() {
        let d = tmp("markers");
        assert!(!looks_like_game(&d));
        // Chromium/Electron-Programme bringen .pak mit – kein Spiel-Hinweis
        file(&d.join("resources.pak"), 1);
        assert!(!looks_like_game(&d));
        file(&d.join("x64").join("steam_api64.dll"), 1);
        assert!(looks_like_game(&d));
        let fs = tmp("giants");
        file(&fs.join("dataS.gar"), 1);
        assert!(looks_like_game(&fs));
        let _ = std::fs::remove_dir_all(fs);
        let _ = std::fs::remove_dir_all(d);
    }
}
