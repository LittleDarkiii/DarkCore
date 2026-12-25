//! Spiele-Scanner: findet installierte Spiele.
//!
//! - Launcher: Steam, Epic Games, Riot, GOG, Ubisoft Connect, EA app, Battle.net, Rockstar (`stores`)
//! - Vorschläge aus der Windows-Programmliste, z. B. Spiele von CD (`uninstall`)
//! - Vom Nutzer gewählte Ordner, je Unterordner ein Spiel (`folder`)
//!
//! Gelesen werden nur lokale Verwaltungsdateien und die Registry – nichts wird verändert, nichts gesendet.
//! Launcher-Spiele starten über ihren Launcher (z. B. steam://rungameid/…), so wie es Kopierschutz und
//! Anti-Cheat erwarten.

pub mod auto;
pub mod exe;
pub mod folder;
pub mod library;
pub mod minecraft;
pub mod stores;
pub mod uninstall;

use crate::covers::{steam_root, vdf_values};
use crate::launchers::riot_client_path;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FoundGame {
    /// "steam" | "epic" | "riot" | "gog" | "ubisoft" | "ea" | "battlenet" | "rockstar" | "windows" | "folder"
    pub source: String,
    /// ID beim Launcher (Steam-App-ID, Epic-AppName, Riot-Produkt)
    pub external_id: String,
    pub name: String,
    pub install_path: String,
    /// Startziel: Link (steam://…) oder EXE
    pub launch_target: String,
    pub launch_args: String,
    /// Bereits in der Bibliothek? (wird beim Scannen gesetzt)
    #[serde(default)]
    pub in_library: bool,
    /// Kein Launcher-Treffer, sondern ein Vorschlag (Windows-Programmliste oder Ordner) – Nutzer entscheidet.
    #[serde(default)]
    pub suggestion: bool,
    /// Im Ordner liegen typische Spiel-Dateien (Engine, Spiele-Bibliotheken).
    #[serde(default)]
    pub likely: bool,
}

/// Quellen, die übernommen werden dürfen.
pub const SOURCES: [&str; 14] = [
    "steam", "epic", "riot", "gog", "ubisoft", "ea", "battlenet", "rockstar", "windows", "folder", "minecraft", "curseforge", "modrinth", "lunar",
];

// ── Steam ────────────────────────────────────────────────────

/// Steam-Hilfsprogramme, die keine Spiele sind.
const STEAM_TOOL_IDS: [&str; 6] = ["228980", "1070560", "1391110", "1628350", "1493710", "2180100"];
const STEAM_TOOL_WORDS: [&str; 8] = [
    "redistributable",
    "proton",
    "steam linux runtime",
    "steamworks",
    "dedicated server",
    "sdk",
    "workshop uploader",
    "mod tools",
];

fn is_steam_tool(app_id: &str, name: &str) -> bool {
    let n = name.to_lowercase();
    STEAM_TOOL_IDS.contains(&app_id) || STEAM_TOOL_WORDS.iter().any(|w| n.contains(w))
}

fn steam_libraries(root: &Path) -> Vec<PathBuf> {
    let mut libs = vec![root.to_path_buf()];
    if let Ok(text) = std::fs::read_to_string(root.join("steamapps").join("libraryfolders.vdf")) {
        for p in vdf_values(&text, "path") {
            let p = PathBuf::from(p);
            if p.is_dir() && !libs.iter().any(|l| l.to_string_lossy().eq_ignore_ascii_case(&p.to_string_lossy())) {
                libs.push(p);
            }
        }
    }
    libs
}

/// Liest eine `appmanifest_<id>.acf` → (App-ID, Name, Installationsordner)
pub fn parse_steam_manifest(text: &str) -> Option<(String, String, String)> {
    Some((
        vdf_values(text, "appid").next()?,
        vdf_values(text, "name").next()?,
        vdf_values(text, "installdir").next()?,
    ))
}

/// Fertig installiert? Steam setzt dafür Bit 4 in „StateFlags“ (fehlt beim ersten Herunterladen).
fn steam_complete(text: &str) -> bool {
    vdf_values(text, "StateFlags").next().and_then(|f| f.parse::<u32>().ok()).is_none_or(|f| f & 4 != 0)
}

/// Windows-Ordner für gemeinsame Programmdaten (nicht immer auf C:)
fn program_data() -> PathBuf {
    std::env::var_os("ProgramData").map_or_else(|| PathBuf::from("C:\\ProgramData"), PathBuf::from)
}

/// Namen aller installierten Steam-Spiele (App-ID → Name) aus den appmanifest-Dateien.
pub fn steam_app_names() -> std::collections::HashMap<u32, String> {
    let mut names = std::collections::HashMap::new();
    let Some(root) = steam_root() else { return names };
    for lib in steam_libraries(&root) {
        let Ok(entries) = std::fs::read_dir(lib.join("steamapps")) else { continue };
        for entry in entries.flatten() {
            let file = entry.file_name().to_string_lossy().to_string();
            if !(file.starts_with("appmanifest_") && file.ends_with(".acf")) {
                continue;
            }
            if let Some((id, name, _)) = std::fs::read_to_string(entry.path()).ok().as_deref().and_then(parse_steam_manifest) {
                if let Ok(id) = id.parse() {
                    names.insert(id, name);
                }
            }
        }
    }
    names
}

pub fn scan_steam() -> Vec<FoundGame> {
    let Some(root) = steam_root() else { return Vec::new() };
    let mut found = Vec::new();
    for lib in steam_libraries(&root) {
        let steamapps = lib.join("steamapps");
        let Ok(entries) = std::fs::read_dir(&steamapps) else { continue };
        for entry in entries.flatten() {
            let file = entry.file_name().to_string_lossy().to_string();
            if !(file.starts_with("appmanifest_") && file.ends_with(".acf")) {
                continue;
            }
            let Ok(text) = std::fs::read_to_string(entry.path()) else { continue };
            let Some((app_id, name, dir)) = parse_steam_manifest(&text).filter(|_| steam_complete(&text)) else { continue };
            let install = steamapps.join("common").join(&dir);
            if is_steam_tool(&app_id, &name) || !install.is_dir() {
                continue;
            }
            found.push(FoundGame {
                source: "steam".into(),
                launch_target: format!("steam://rungameid/{app_id}"),
                external_id: app_id,
                name,
                install_path: install.display().to_string(),
                launch_args: String::new(),
                in_library: false,
                suggestion: false,
                likely: true,
            });
        }
    }
    found
}

// ── Epic Games ───────────────────────────────────────────────

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct EpicManifest {
    display_name: String,
    install_location: String,
    app_name: String,
    #[serde(default)]
    catalog_namespace: String,
    #[serde(default)]
    catalog_item_id: String,
    #[serde(default)]
    app_categories: Vec<String>,
    /// Wird gerade noch heruntergeladen
    #[serde(default, rename = "bIsIncompleteInstall")]
    incomplete: bool,
}

pub fn parse_epic_manifest(text: &str) -> Option<FoundGame> {
    let m: EpicManifest = serde_json::from_str(text).ok()?;
    if !m.app_categories.iter().any(|c| c == "games") {
        return None; // z. B. Software wie Discord
    }
    if m.incomplete {
        return None;
    }
    Some(FoundGame {
        source: "epic".into(),
        launch_target: format!(
            "com.epicgames.launcher://apps/{}%3A{}%3A{}?action=launch&silent=true",
            m.catalog_namespace, m.catalog_item_id, m.app_name
        ),
        external_id: m.app_name,
        name: m.display_name,
        install_path: m.install_location,
        launch_args: String::new(),
        in_library: false,
        suggestion: false,
        likely: true,
    })
}

pub fn scan_epic() -> Vec<FoundGame> {
    let dir = program_data().join("Epic\\EpicGamesLauncher\\Data\\Manifests");
    let Ok(entries) = std::fs::read_dir(dir) else { return Vec::new() };
    entries
        .flatten()
        .filter(|e| e.path().extension().is_some_and(|x| x.eq_ignore_ascii_case("item")))
        .filter_map(|e| parse_epic_manifest(&std::fs::read_to_string(e.path()).ok()?))
        .filter(|g| Path::new(&g.install_path).is_dir())
        .collect()
}

// ── Riot ─────────────────────────────────────────────────────

fn riot_display_name(product: &str) -> String {
    match product {
        "valorant" => "VALORANT".into(),
        "league_of_legends" => "League of Legends".into(),
        "teamfighttactics" => "Teamfight Tactics".into(),
        "bacon" => "Legends of Runeterra".into(),
        "lion" => "2XKO".into(),
        other => other
            .split('_')
            .map(|w| {
                let mut c = w.chars();
                c.next().map(|f| f.to_uppercase().collect::<String>() + c.as_str()).unwrap_or_default()
            })
            .collect::<Vec<_>>()
            .join(" "),
    }
}

/// Liest `product_install_full_path` aus einer Riot-YAML-Datei.
pub fn parse_riot_install_path(yaml: &str) -> Option<String> {
    yaml.lines()
        .find_map(|l| l.trim().strip_prefix("product_install_full_path:"))
        .map(|v| v.trim().trim_matches('"').replace('/', "\\"))
        .filter(|v| !v.is_empty())
}

pub fn scan_riot() -> Vec<FoundGame> {
    let Some(client) = riot_client_path() else { return Vec::new() };
    let meta = program_data().join("Riot Games\\Metadata");
    let Ok(entries) = std::fs::read_dir(meta) else { return Vec::new() };
    let mut found = Vec::new();
    for entry in entries.flatten() {
        let folder = entry.file_name().to_string_lossy().to_string();
        // Nur die normale Version („live“), keine Testserver (PBE)
        let Some((product, "live")) = folder.split_once('.') else { continue };
        let settings = entry.path().join(format!("{folder}.product_settings.yaml"));
        let Some(install) = std::fs::read_to_string(&settings).ok().as_deref().and_then(parse_riot_install_path) else {
            continue;
        };
        if !Path::new(&install).is_dir() {
            continue;
        }
        found.push(FoundGame {
            source: "riot".into(),
            external_id: product.to_string(),
            name: riot_display_name(product),
            install_path: install,
            launch_target: client.display().to_string(),
            launch_args: format!("--launch-product={product} --launch-patchline=live"),
            in_library: false,
            suggestion: false,
            likely: true,
        });
    }
    found
}

/// Alle Quellen zusammen: erst Launcher, dann Ordner, dann Windows-Programmliste.
/// Ein Spiel, das schon eine genauere Quelle gefunden hat, erscheint nicht noch einmal als Vorschlag.
pub fn scan_all(folders: &[String]) -> Vec<FoundGame> {
    let programs = uninstall::entries();
    let launchers = [
        scan_steam(),
        scan_epic(),
        scan_riot(),
        stores::scan_gog(),
        stores::scan_ubisoft(&programs),
        stores::scan_ea(&programs),
        stores::scan_battlenet(&programs),
        stores::scan_rockstar(&programs),
        minecraft::scan(),
    ]
    .concat();
    let from_folders: Vec<FoundGame> = folders.iter().flat_map(|f| folder::scan_folder(Path::new(f))).collect();
    merge(launchers, from_folders, uninstall::suggestions(&programs))
}

/// Zusammenführen ohne Doppelte (gleicher Ordner oder gleiche Start-Datei), dann nach Namen sortieren.
pub fn merge(launchers: Vec<FoundGame>, folders: Vec<FoundGame>, windows: Vec<FoundGame>) -> Vec<FoundGame> {
    let mut all: Vec<FoundGame> = Vec::new();
    for g in launchers.into_iter().chain(folders).chain(windows) {
        let dup = all.iter().any(|a| {
            same_path(&a.install_path, &g.install_path)
                || same_path(&a.launch_target, &g.launch_target)
                || (g.suggestion && inside(&g.install_path, &a.install_path))
        });
        if !dup {
            all.push(g);
        }
    }
    all.sort_by_key(|a| a.name.to_lowercase());
    all
}

/// Liegt `path` innerhalb von `parent`?
fn inside(path: &str, parent: &str) -> bool {
    let n = |s: &str| s.trim().replace('/', "\\").trim_end_matches('\\').to_lowercase();
    let (p, root) = (n(path), n(parent));
    !root.is_empty() && p.starts_with(&format!("{root}\\"))
}

/// Pfad-Vergleich unabhängig von Groß-/Kleinschreibung und Schrägstrichen.
pub fn same_path(a: &str, b: &str) -> bool {
    let n = |s: &str| s.trim().replace('/', "\\").trim_end_matches('\\').to_lowercase();
    !a.trim().is_empty() && n(a) == n(b)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_steam_manifest_and_filters_tools() {
        let acf = "\"AppState\"\n{\n\t\"appid\"\t\t\"2591280\"\n\t\"name\"\t\t\"F1® Manager 2024\"\n\t\"installdir\"\t\t\"F1 Manager 2024\"\n}";
        assert_eq!(
            parse_steam_manifest(acf),
            Some(("2591280".into(), "F1® Manager 2024".into(), "F1 Manager 2024".into()))
        );
        assert!(is_steam_tool("228980", "Steamworks Common Redistributables"));
        assert!(is_steam_tool("1", "Proton Experimental"));
        assert!(!is_steam_tool("431960", "Wallpaper Engine"));
    }

    #[test]
    fn half_downloaded_games_do_not_count() {
        let acf = |f: &str| format!("\t\"StateFlags\"\t\t\"{f}\"");
        assert!(steam_complete(&acf("4")) && steam_complete(&acf("516")) && steam_complete(""));
        assert!(!steam_complete(&acf("1026")));
        let epic = r#"{"DisplayName":"X","InstallLocation":"D:\\X","AppName":"X","AppCategories":["games"],"bIsIncompleteInstall":true}"#;
        assert!(parse_epic_manifest(epic).is_none());
    }

    #[test]
    fn parses_epic_games_and_skips_software() {
        let game = r#"{"DisplayName":"Fortnite","InstallLocation":"D:\\Fortnite","AppName":"Fortnite",
            "CatalogNamespace":"fn","CatalogItemId":"4fe7","AppCategories":["games","applications"]}"#;
        let g = parse_epic_manifest(game).unwrap();
        assert_eq!(g.name, "Fortnite");
        assert_eq!(g.launch_target, "com.epicgames.launcher://apps/fn%3A4fe7%3AFortnite?action=launch&silent=true");
        let software = r#"{"DisplayName":"Discord","InstallLocation":"C:\\x","AppName":"d","AppCategories":["software"]}"#;
        assert!(parse_epic_manifest(software).is_none());
    }

    #[test]
    fn parses_riot_metadata() {
        let yaml = "product_install_full_path: \"D:/Riot Games/VALORANT/live\"\nproduct_install_root: \"D:/Riot Games\"";
        assert_eq!(parse_riot_install_path(yaml).as_deref(), Some("D:\\Riot Games\\VALORANT\\live"));
        assert_eq!(riot_display_name("league_of_legends"), "League of Legends");
        assert_eq!(riot_display_name("some_new_game"), "Some New Game");
    }

    #[test]
    fn compares_paths_loosely() {
        assert!(same_path("D:/Riot Games/VALORANT/live/", "d:\\riot games\\valorant\\live"));
        assert!(!same_path("", ""));
    }

    fn g(source: &str, name: &str, path: &str, suggestion: bool) -> FoundGame {
        FoundGame {
            source: source.into(),
            external_id: name.into(),
            name: name.into(),
            install_path: path.into(),
            launch_target: format!("{path}\\{name}.exe"),
            launch_args: String::new(),
            in_library: false,
            suggestion,
            likely: false,
        }
    }

    #[test]
    fn merge_drops_suggestions_already_found_by_a_launcher() {
        let all = merge(
            vec![g("rockstar", "GTA V", "D:\\GTA V", false)],
            vec![g("folder", "GTA V", "d:/gta v/", true), g("folder", "Gothic", "D:\\Spiele\\Gothic", true)],
            vec![g("windows", "Gothic II", "D:\\Spiele\\Gothic", true), g("windows", "Patch", "D:\\GTA V\\update", true)],
        );
        let names: Vec<_> = all.iter().map(|x| (x.source.as_str(), x.name.as_str())).collect();
        assert_eq!(names, vec![("folder", "Gothic"), ("rockstar", "GTA V")]);
        assert!(inside("D:\\GTA V\\update", "d:/gta v"));
        assert!(!inside("D:\\GTA VI", "D:\\GTA V"));
    }

    /// Echter Scan auf diesem PC: `cargo test live_scan -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn live_scan() {
        for g in scan_all(&[]) {
            let tag = if !g.suggestion { "Launcher" } else if g.likely { "Vorschlag+" } else { "Vorschlag" };
            println!("[{:<9}] [{:<10}] {:<40} {}  ←  {} {}", g.source, tag, g.name, g.install_path, g.launch_target, g.launch_args);
        }
    }
}
