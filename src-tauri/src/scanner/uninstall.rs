//! Windows-Programmliste („Apps & Features“ / „Programme deinstallieren“) lesen.
//!
//! Daraus kommen (1) Spiele mancher Launcher (Battle.net, Rockstar, EA) und (2) Vorschläge für Spiele, die
//! ohne Launcher installiert wurden – z. B. von CD. Die Liste enthält auch Treiber und Werkzeuge, deshalb
//! sind das nur Vorschläge, die der Nutzer selbst auswählt.

use super::exe::{exe_from_icon, looks_like_game, main_exe};
use super::FoundGame;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Default)]
pub struct Entry {
    /// Name des Registry-Schlüssels (eindeutig)
    pub key: String,
    pub name: String,
    pub publisher: String,
    pub install_location: String,
    pub display_icon: String,
    pub uninstall: String,
    /// Systembestandteil, Update oder Unterpunkt eines anderen Programms
    pub hidden: bool,
}

#[cfg(windows)]
pub fn entries() -> Vec<Entry> {
    use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};
    use winreg::RegKey;
    const PATHS: [&str; 2] = [
        "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall",
        "SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall",
    ];
    let mut out = Vec::new();
    for root in [HKEY_LOCAL_MACHINE, HKEY_CURRENT_USER] {
        for path in PATHS {
            let Ok(key) = RegKey::predef(root).open_subkey(path) else { continue };
            for name in key.enum_keys().flatten() {
                let Ok(sub) = key.open_subkey(&name) else { continue };
                let s = |v: &str| sub.get_value::<String, _>(v).unwrap_or_default().trim().to_string();
                let dn = s("DisplayName");
                if dn.is_empty() {
                    continue;
                }
                let hidden = sub.get_value::<u32, _>("SystemComponent").unwrap_or(0) == 1
                    || !s("ParentKeyName").is_empty()
                    || !s("ReleaseType").is_empty();
                out.push(Entry {
                    key: name,
                    name: dn,
                    publisher: s("Publisher"),
                    install_location: s("InstallLocation").trim_matches('"').to_string(),
                    display_icon: s("DisplayIcon"),
                    uninstall: s("UninstallString"),
                    hidden,
                });
            }
        }
    }
    // Gleiche Einträge (64-/32-Bit-Ansicht) nur einmal
    out.sort_by(|a, b| a.key.cmp(&b.key));
    out.dedup_by(|a, b| a.key == b.key && a.name == b.name);
    out
}

#[cfg(not(windows))]
pub fn entries() -> Vec<Entry> {
    Vec::new()
}

impl Entry {
    /// Installationsordner: `InstallLocation`, sonst der Ordner der Symbol-.exe.
    pub fn folder(&self) -> Option<PathBuf> {
        let loc = PathBuf::from(&self.install_location);
        if !self.install_location.is_empty() && loc.is_dir() {
            return Some(loc);
        }
        exe_from_icon(&self.display_icon).and_then(|e| e.parent().map(Path::to_path_buf))
    }

    /// Start-.exe: die Symbol-.exe, wenn sie im Spielordner liegt und kein Deinstaller ist; sonst geraten.
    pub fn game_exe(&self, folder: &Path) -> Option<PathBuf> {
        exe_from_icon(&self.display_icon)
            .filter(|e| e.starts_with(folder))
            .filter(|e| !super::exe::is_skipped_exe(&e.file_name().unwrap_or_default().to_string_lossy()))
            .or_else(|| main_exe(folder, &self.name))
    }

    /// Wert eines Schalters im Deinstallationsbefehl, z. B. `--uid=fenris` oder `-uninstall=gta5`.
    pub fn uninstall_flag(&self, flag: &str) -> Option<String> {
        // ASCII-Kleinschreibung behält die Byte-Positionen bei
        let lower = self.uninstall.to_ascii_lowercase();
        let at = lower.find(&format!("{}=", flag.to_ascii_lowercase()))? + flag.len() + 1;
        let rest = &self.uninstall[at..];
        let value: String = rest.trim_start_matches('"').chars().take_while(|c| !c.is_whitespace() && *c != '"').collect();
        (!value.is_empty()).then_some(value)
    }
}

/// Programme, die sicher keine Spiele sind (Name oder Hersteller beginnt bzw. enthält …).
const NOT_GAMES_NAME: [&str; 46] = [
    "windows-treiberpaket", "windows driver package", "microsoft ", "visual c++", ".net", "directx", "redistributable",
    "runtime", "driver", "treiber", "sdk", "update for", "security update", "hotfix", "webview", "launcher", "client",
    "anticheat", "anti-cheat", "vanguard", "easyanticheat", "battleye", "game bar", "overwolf",
    // Launcher und Spiele-Werkzeuge (Spiele darin findet die Launcher-Suche)
    "steam", "ubisoft connect", "ea app", "battle.net", "gog galaxy", "rockstar games", "epic games", "curseforge",
    "modrinth", "wemod", "darkcore",
    // Entwicklerwerkzeuge
    "java ", "jdk", "jre", "python", "node.js",
    // Editoren und Hilfsprogramme von Spiele-Herstellern
    "editor", " studio", "exporter", "calibration", "uninstaller", "synthesis tool",
];
const NOT_GAMES_PUBLISHER: [&str; 13] = [
    "microsoft", "intel", "nvidia", "advanced micro devices", "realtek", "logitech", "corsair", "razer", "asus",
    "msi", "google", "apple", "eclipse",
];

fn obviously_not_a_game(e: &Entry) -> bool {
    let n = e.name.to_lowercase();
    let p = e.publisher.to_lowercase();
    let loc = e.install_location.to_lowercase();
    NOT_GAMES_NAME.iter().any(|w| n.contains(w))
        || NOT_GAMES_PUBLISHER.iter().any(|w| p.starts_with(w))
        // Paketverwaltung (winget) – Kommandozeilen-Werkzeuge
        || loc.contains("\\winget\\packages\\")
}

/// Einträge, die schon ein Launcher-Scan abdeckt (dort mit passendem Startweg).
pub fn handled_by_launcher(e: &Entry) -> bool {
    let u = e.uninstall.to_lowercase();
    e.key.starts_with("Steam App ")
        || e.key.starts_with("Uplay Install ")
        || u.contains("steam://uninstall")
        || u.contains("blizzard uninstaller")
        || u.contains("eainstaller")
        || u.contains("riotclientservices")
        || (u.contains("-uninstall=") && e.publisher.to_lowercase().contains("rockstar"))
        || u.contains("com.epicgames.launcher")
}

/// Vorschläge aus der Windows-Programmliste. `likely` = Spiel-Dateien im Ordner gefunden.
pub fn suggestions(all: &[Entry]) -> Vec<FoundGame> {
    let mut out = Vec::new();
    for e in all.iter().filter(|e| !e.hidden && !handled_by_launcher(e) && !obviously_not_a_game(e)) {
        let Some(folder) = e.folder() else { continue };
        let Some(exe) = e.game_exe(&folder) else { continue };
        out.push(FoundGame {
            source: "windows".into(),
            external_id: e.key.clone(),
            name: e.name.clone(),
            install_path: folder.display().to_string(),
            launch_target: exe.display().to_string(),
            launch_args: String::new(),
            in_library: false,
            suggestion: true,
            likely: looks_like_game(&folder),
        });
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(name: &str, publisher: &str, uninstall: &str) -> Entry {
        Entry { key: name.into(), name: name.into(), publisher: publisher.into(), uninstall: uninstall.into(), ..Default::default() }
    }

    #[test]
    fn filters_obvious_non_games() {
        assert!(obviously_not_a_game(&entry("Windows-Treiberpaket - Apple", "Apple", "")));
        assert!(obviously_not_a_game(&entry("Microsoft Visual C++ 2015", "Microsoft Corporation", "")));
        assert!(obviously_not_a_game(&entry("AMD Ryzen Master", "Advanced Micro Devices, Inc.", "")));
        assert!(obviously_not_a_game(&entry("Riot Vanguard", "Riot Games, Inc.", "")));
        assert!(!obviously_not_a_game(&entry("MONSTER HUNTER RISE", "CAPCOM Co., Ltd.", "")));
        assert!(!obviously_not_a_game(&entry("Gothic II", "JoWooD", "")));
        assert!(obviously_not_a_game(&entry("Ubisoft Connect", "Ubisoft", "")));
        assert!(obviously_not_a_game(&entry("DARKCORE", "", "")));
        assert!(!obviously_not_a_game(&entry("Farming Simulator 25", "GIANTS Software", "")));
        assert!(obviously_not_a_game(&entry("GIANTS Editor 10.0.14", "GIANTS Software", "")));
    }

    #[test]
    fn skips_entries_of_launchers() {
        assert!(handled_by_launcher(&Entry { key: "Steam App 730".into(), ..Default::default() }));
        assert!(handled_by_launcher(&entry("Diablo IV", "Blizzard", "\"C:\\ProgramData\\Battle.net\\Agent\\Blizzard Uninstaller.exe\" --uid=fenris")));
        assert!(handled_by_launcher(&entry("GTA V", "Rockstar Games", "\"D:\\GTA\\uninstall.exe\" -uninstall=gta5")));
        assert!(!handled_by_launcher(&entry("Gothic II", "JoWooD", "C:\\Gothic\\unins000.exe")));
    }

    #[test]
    fn reads_uninstall_flags() {
        let e = entry("x", "", "\"D:\\GTA\\uninstall.exe\" -enableFullMode -uninstall=gta5_gen9");
        assert_eq!(e.uninstall_flag("-uninstall").as_deref(), Some("gta5_gen9"));
        let b = entry("x", "", "\"C:\\x\\Blizzard Uninstaller.exe\" --lang=deDE --uid=fenris --displayname=\"Diablo IV\"");
        assert_eq!(b.uninstall_flag("--uid").as_deref(), Some("fenris"));
        assert_eq!(b.uninstall_flag("--nope"), None);
    }
}
