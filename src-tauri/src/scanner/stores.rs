//! Weitere Launcher: GOG Galaxy, Ubisoft Connect, EA app, Battle.net und Rockstar Games Launcher.
//!
//! Gelesen werden nur Registry-Einträge, die die Launcher selbst anlegen. Gestartet wird so, wie es der
//! jeweilige Launcher vorsieht:
//! - GOG: direkt die Spiel-.exe (GOG-Spiele sind ohne Kopierschutz)
//! - Ubisoft: `uplay://launch/<id>/0`
//! - EA: die Spiel-.exe – das Spiel meldet sich selbst bei der EA app an
//! - Battle.net: der „<Spiel> Launcher.exe“ im Spielordner (öffnet Battle.net und startet das Spiel)
//! - Rockstar: `Play….exe` im Spielordner, sonst der Rockstar Launcher mit `-launchTitleInFolder`

use super::exe::main_exe;
use super::uninstall::Entry;
use super::FoundGame;
use std::path::{Path, PathBuf};

fn found(source: &str, external_id: String, name: String, folder: &Path, target: String, args: String) -> FoundGame {
    FoundGame {
        source: source.into(),
        external_id,
        name,
        install_path: folder.display().to_string(),
        launch_target: target,
        launch_args: args,
        in_library: false,
        suggestion: false,
        likely: true,
    }
}

// ── GOG ──────────────────────────────────────────────────────

#[cfg(windows)]
pub fn scan_gog() -> Vec<FoundGame> {
    use winreg::enums::HKEY_LOCAL_MACHINE;
    use winreg::RegKey;
    let Ok(games) = RegKey::predef(HKEY_LOCAL_MACHINE).open_subkey("SOFTWARE\\WOW6432Node\\GOG.com\\Games") else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for id in games.enum_keys().flatten() {
        let Ok(k) = games.open_subkey(&id) else { continue };
        let s = |v: &str| k.get_value::<String, _>(v).unwrap_or_default().trim().to_string();
        // DLCs hängen an einem Hauptspiel
        if !s("dependsOn").is_empty() {
            continue;
        }
        let (name, folder, exe) = (s("gameName"), PathBuf::from(s("path")), PathBuf::from(s("exe")));
        if name.is_empty() || !folder.is_dir() {
            continue;
        }
        let exe = if exe.is_file() { Some(exe) } else { main_exe(&folder, &name) };
        let Some(exe) = exe else { continue };
        out.push(found("gog", id, name, &folder, exe.display().to_string(), s("launchParam")));
    }
    out
}

// ── Ubisoft Connect ─────────────────────────────────────────

#[cfg(windows)]
pub fn scan_ubisoft(uninstall: &[Entry]) -> Vec<FoundGame> {
    use winreg::enums::HKEY_LOCAL_MACHINE;
    use winreg::RegKey;
    let Ok(installs) =
        RegKey::predef(HKEY_LOCAL_MACHINE).open_subkey("SOFTWARE\\WOW6432Node\\Ubisoft\\Launcher\\Installs")
    else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for id in installs.enum_keys().flatten() {
        let Ok(k) = installs.open_subkey(&id) else { continue };
        let dir: String = k.get_value("InstallDir").unwrap_or_default();
        let folder = PathBuf::from(dir.trim().replace('/', "\\"));
        if !folder.is_dir() {
            continue;
        }
        let name = ubisoft_name(&id, &folder, uninstall);
        out.push(found("ubisoft", id.clone(), name, &folder, format!("uplay://launch/{id}/0"), String::new()));
    }
    out
}

/// Name aus dem Eintrag „Uplay Install <id>“, sonst der Ordnername.
fn ubisoft_name(id: &str, folder: &Path, uninstall: &[Entry]) -> String {
    let key = format!("Uplay Install {id}");
    uninstall
        .iter()
        .find(|e| e.key == key)
        .map(|e| e.name.clone())
        .unwrap_or_else(|| folder.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or(id.to_string()))
}

// ── EA app ───────────────────────────────────────────────────

pub fn scan_ea(uninstall: &[Entry]) -> Vec<FoundGame> {
    uninstall
        .iter()
        .filter(|e| e.uninstall.to_lowercase().contains("eainstaller"))
        .filter_map(|e| {
            let folder = e.folder()?;
            let exe = e.game_exe(&folder)?;
            Some(found("ea", e.key.clone(), e.name.clone(), &folder, exe.display().to_string(), String::new()))
        })
        .collect()
}

// ── Battle.net ───────────────────────────────────────────────

pub fn scan_battlenet(uninstall: &[Entry]) -> Vec<FoundGame> {
    uninstall
        .iter()
        .filter(|e| e.uninstall.to_lowercase().contains("blizzard uninstaller"))
        .filter_map(|e| {
            let uid = e.uninstall_flag("--uid")?;
            if uid == "battle.net" {
                return None;
            }
            let folder = e.folder()?;
            let exe = blizzard_launcher_exe(&folder).or_else(|| main_exe(&folder, &e.name))?;
            Some(found("battlenet", uid, e.name.clone(), &folder, exe.display().to_string(), String::new()))
        })
        .collect()
}

/// Blizzard-Spiele bringen „<Spiel> Launcher.exe“ mit – der startet das Spiel über Battle.net.
fn blizzard_launcher_exe(folder: &Path) -> Option<PathBuf> {
    std::fs::read_dir(folder).ok()?.flatten().map(|e| e.path()).find(|p| {
        let n = p.file_name().unwrap_or_default().to_string_lossy().to_lowercase();
        n.ends_with(" launcher.exe") && p.is_file()
    })
}

// ── Rockstar Games Launcher ─────────────────────────────────

#[cfg(windows)]
pub fn rockstar_launcher() -> Option<PathBuf> {
    use winreg::enums::HKEY_LOCAL_MACHINE;
    use winreg::RegKey;
    let dir: String = RegKey::predef(HKEY_LOCAL_MACHINE)
        .open_subkey("SOFTWARE\\WOW6432Node\\Rockstar Games\\Launcher")
        .ok()?
        .get_value("InstallFolder")
        .ok()?;
    let exe = PathBuf::from(dir.trim()).join("Launcher.exe");
    exe.is_file().then_some(exe)
}

#[cfg(not(windows))]
pub fn rockstar_launcher() -> Option<PathBuf> {
    None
}

pub fn scan_rockstar(uninstall: &[Entry]) -> Vec<FoundGame> {
    let launcher = rockstar_launcher();
    uninstall
        .iter()
        .filter(|e| e.publisher.to_lowercase().contains("rockstar"))
        .filter_map(|e| {
            let title = e.uninstall_flag("-uninstall")?;
            if title == "launcher" {
                return None;
            }
            let folder = e.folder()?;
            let (target, args) = rockstar_start(&folder, launcher.as_deref())?;
            Some(found("rockstar", title, e.name.clone(), &folder, target, args))
        })
        .collect()
}

/// Startweg eines Rockstar-Spiels.
fn rockstar_start(folder: &Path, launcher: Option<&Path>) -> Option<(String, String)> {
    let play = std::fs::read_dir(folder).ok()?.flatten().map(|e| e.path()).find(|p| {
        let n = p.file_name().unwrap_or_default().to_string_lossy().to_lowercase();
        n.starts_with("play") && n.ends_with(".exe") && p.is_file()
    });
    if let Some(p) = play {
        return Some((p.display().to_string(), String::new()));
    }
    if let Some(l) = launcher {
        return Some((l.display().to_string(), format!("-launchTitleInFolder \"{}\"", folder.display())));
    }
    main_exe(folder, "").map(|p| (p.display().to_string(), String::new()))
}

#[cfg(not(windows))]
pub fn scan_gog() -> Vec<FoundGame> {
    Vec::new()
}

#[cfg(not(windows))]
pub fn scan_ubisoft(_: &[Entry]) -> Vec<FoundGame> {
    Vec::new()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("dc-stores-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn rockstar_prefers_play_exe_then_launcher() {
        let d = tmp("rockstar");
        std::fs::write(d.join("GTA5_Enhanced.exe"), [0u8; 50]).unwrap();
        let launcher = PathBuf::from("D:\\Launcher\\Launcher.exe");
        let (t, a) = rockstar_start(&d, Some(&launcher)).unwrap();
        assert_eq!(t, "D:\\Launcher\\Launcher.exe");
        assert_eq!(a, format!("-launchTitleInFolder \"{}\"", d.display()));
        std::fs::write(d.join("PlayGTAV.exe"), [0u8; 5]).unwrap();
        assert!(rockstar_start(&d, Some(&launcher)).unwrap().0.ends_with("PlayGTAV.exe"));
        let _ = std::fs::remove_dir_all(d);
    }

    #[test]
    fn battlenet_uses_the_game_launcher_exe() {
        let d = tmp("bnet");
        std::fs::write(d.join("Diablo IV.exe"), [0u8; 50]).unwrap();
        std::fs::write(d.join("Diablo IV Launcher.exe"), [0u8; 5]).unwrap();
        assert!(blizzard_launcher_exe(&d).unwrap().ends_with("Diablo IV Launcher.exe"));
        let _ = std::fs::remove_dir_all(d);
    }

    #[test]
    fn ubisoft_name_from_uninstall_entry() {
        let e = Entry { key: "Uplay Install 5059".into(), name: "Assassin's Creed Valhalla".into(), ..Default::default() };
        assert_eq!(ubisoft_name("5059", Path::new("D:\\Ubi\\ACV"), &[e]), "Assassin's Creed Valhalla");
        assert_eq!(ubisoft_name("1", Path::new("D:\\Ubi\\Far Cry 6"), &[]), "Far Cry 6");
    }
}
