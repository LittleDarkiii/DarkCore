//! Gaming-Launcher erkennen (Steam, Riot, Epic, Ubisoft, EA, Battle.net, GOG, Rockstar und Minecraft-Launcher).
//!
//! Quellen: Windows-Registry und die Konfigurationsdateien der Launcher. Findet DARKCORE einen Launcher
//! nicht, kann der Nutzer den Pfad selbst festlegen (Einstellung `launcher.<id>.path`).

use serde::Serialize;
use std::path::{Path, PathBuf};
use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};
use winreg::RegKey;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LauncherInfo {
    pub id: &'static str,
    pub name: &'static str,
    pub exe_path: Option<String>,
    pub installed: bool,
    pub running: bool,
    /// Pfad wurde vom Nutzer festgelegt
    pub custom: bool,
}

pub struct LauncherDef {
    pub id: &'static str,
    pub name: &'static str,
    /// Prozessnamen (kleingeschrieben), an denen „läuft gerade“ erkannt wird
    pub processes: &'static [&'static str],
    detect: fn() -> Option<PathBuf>,
}

pub const LAUNCHERS: [LauncherDef; 12] = [
    LauncherDef { id: "steam", name: "Steam", processes: &["steam.exe"], detect: detect_steam },
    LauncherDef {
        id: "riot",
        name: "Riot Client",
        processes: &["riotclientservices.exe", "riotclientux.exe", "riot client.exe"],
        detect: detect_riot,
    },
    LauncherDef { id: "epic", name: "Epic Games Launcher", processes: &["epicgameslauncher.exe"], detect: detect_epic },
    LauncherDef { id: "ubisoft", name: "Ubisoft Connect", processes: &["upc.exe", "ubisoftconnect.exe"], detect: detect_ubisoft },
    LauncherDef { id: "ea", name: "EA App", processes: &["eadesktop.exe"], detect: detect_ea },
    LauncherDef { id: "battlenet", name: "Battle.net", processes: &["battle.net.exe"], detect: detect_battlenet },
    LauncherDef { id: "gog", name: "GOG Galaxy", processes: &["galaxyclient.exe"], detect: detect_gog },
    LauncherDef {
        id: "rockstar",
        name: "Rockstar Games Launcher",
        processes: &["rockstarservice.exe"],
        detect: crate::scanner::stores::rockstar_launcher,
    },
    LauncherDef { id: "minecraft", name: "Minecraft Launcher", processes: &["minecraftlauncher.exe", "minecraft.exe"], detect: detect_minecraft },
    LauncherDef { id: "curseforge", name: "CurseForge", processes: &["curseforge.exe"], detect: crate::scanner::minecraft::curseforge_exe },
    LauncherDef { id: "modrinth", name: "Modrinth App", processes: &["modrinth app.exe"], detect: crate::scanner::minecraft::modrinth_exe },
    LauncherDef { id: "lunar", name: "Lunar Client", processes: &["lunar client.exe"], detect: crate::scanner::minecraft::lunar_exe },
];

/// Minecraft Launcher: EXE der alten Installation oder der Windows-Link zur Microsoft-Store-Version.
fn detect_minecraft() -> Option<PathBuf> {
    crate::scanner::minecraft::launcher_target().map(PathBuf::from)
}

pub fn setting_key(id: &str) -> String {
    format!("launcher.{id}.path")
}

pub fn find(id: &str) -> Option<&'static LauncherDef> {
    LAUNCHERS.iter().find(|l| l.id == id)
}

/// Pfad eines Launchers: zuerst die eigene Einstellung, sonst automatische Erkennung.
pub fn resolve(def: &LauncherDef, custom: Option<&str>) -> (Option<PathBuf>, bool) {
    if let Some(p) = custom.map(str::trim).filter(|p| !p.is_empty()) {
        let path = PathBuf::from(p);
        if path.is_file() {
            return (Some(path), true);
        }
    }
    ((def.detect)(), false)
}

// ── Registry-Helfer ──────────────────────────────────────────

fn reg_string(root: winreg::HKEY, path: &str, value: &str) -> Option<String> {
    RegKey::predef(root).open_subkey(path).ok()?.get_value::<String, _>(value).ok()
}

fn existing(p: PathBuf) -> Option<PathBuf> {
    p.is_file().then_some(p)
}

/// Sucht in den Windows-„Programme deinstallieren“-Einträgen nach einem Programm.
fn uninstall_location(display_name: &str) -> Option<PathBuf> {
    const PATHS: [&str; 2] = [
        "SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall",
        "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall",
    ];
    for root in [HKEY_LOCAL_MACHINE, HKEY_CURRENT_USER] {
        for path in PATHS {
            let Ok(key) = RegKey::predef(root).open_subkey(path) else { continue };
            for name in key.enum_keys().flatten() {
                let Ok(sub) = key.open_subkey(&name) else { continue };
                let dn: String = sub.get_value("DisplayName").unwrap_or_default();
                if dn.eq_ignore_ascii_case(display_name) {
                    let loc: String = sub.get_value("InstallLocation").unwrap_or_default();
                    if !loc.trim().is_empty() {
                        return Some(PathBuf::from(loc.trim()));
                    }
                }
            }
        }
    }
    None
}

// ── Erkennung je Launcher ────────────────────────────────────

fn detect_steam() -> Option<PathBuf> {
    let exe = reg_string(HKEY_CURRENT_USER, "Software\\Valve\\Steam", "SteamExe")?;
    existing(PathBuf::from(exe.replace('/', "\\")))
}

/// Pfad des Riot Clients aus `RiotClientInstalls.json`.
pub fn riot_client_path() -> Option<PathBuf> {
    let text = std::fs::read_to_string("C:\\ProgramData\\Riot Games\\RiotClientInstalls.json").ok()?;
    let json: serde_json::Value = serde_json::from_str(&text).ok()?;
    ["rc_default", "rc_live"]
        .iter()
        .filter_map(|k| json.get(*k)?.as_str())
        .map(|p| PathBuf::from(p.replace('/', "\\")))
        .find(|p| p.is_file())
}

fn detect_riot() -> Option<PathBuf> {
    riot_client_path()
}

fn detect_epic() -> Option<PathBuf> {
    let rel = "Launcher\\Portal\\Binaries\\Win64\\EpicGamesLauncher.exe";
    uninstall_location("Epic Games Launcher")
        // Der neue Launcher liegt direkt im Installationsordner
        .and_then(|dir| existing(dir.join(rel)).or_else(|| existing(dir.join("EpicGamesLauncher.exe"))))
        .or_else(|| existing(PathBuf::from("C:\\Program Files (x86)\\Epic Games").join(rel)))
}

fn detect_ubisoft() -> Option<PathBuf> {
    let dir = reg_string(HKEY_LOCAL_MACHINE, "SOFTWARE\\WOW6432Node\\Ubisoft\\Launcher", "InstallDir")
        .map(PathBuf::from)
        .or_else(|| uninstall_location("Ubisoft Connect"))?;
    existing(dir.join("UbisoftConnect.exe")).or_else(|| existing(dir.join("upc.exe")))
}

fn detect_ea() -> Option<PathBuf> {
    let key = "SOFTWARE\\Electronic Arts\\EA Desktop";
    reg_string(HKEY_LOCAL_MACHINE, key, "LauncherAppPath")
        .and_then(|p| existing(PathBuf::from(p)))
        .or_else(|| reg_string(HKEY_LOCAL_MACHINE, key, "ClientPath").and_then(|p| existing(PathBuf::from(p))))
}

fn detect_battlenet() -> Option<PathBuf> {
    uninstall_location("Battle.net")
        .and_then(|dir| existing(dir.join("Battle.net Launcher.exe")))
        .or_else(|| existing(PathBuf::from("C:\\Program Files (x86)\\Battle.net\\Battle.net Launcher.exe")))
}

fn detect_gog() -> Option<PathBuf> {
    let dir = reg_string(HKEY_LOCAL_MACHINE, "SOFTWARE\\WOW6432Node\\GOG.com\\GalaxyClient\\paths", "client")?;
    existing(Path::new(&dir).join("GalaxyClient.exe"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn custom_path_wins_only_if_it_exists() {
        let def = find("gog").unwrap();
        let exe = std::env::current_exe().unwrap();
        let (path, custom) = resolve(def, Some(exe.to_str().unwrap()));
        assert_eq!(path.as_deref(), Some(exe.as_path()));
        assert!(custom);
        let (_, custom) = resolve(def, Some("C:\\gibt\\es\\nicht.exe"));
        assert!(!custom);
    }

    /// Zeigt, was auf diesem PC gefunden wird: `cargo test live_launchers -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn live_launchers() {
        for def in &LAUNCHERS {
            println!("{:<22} {:?}", def.name, (def.detect)());
        }
    }
}
