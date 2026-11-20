//! Spiele-Scanner: findet installierte Spiele von Steam, Epic Games und Riot.
//!
//! Gelesen werden nur die lokalen Verwaltungsdateien der Launcher – nichts wird verändert, nichts gesendet.
//! Gestartet werden die gefundenen Spiele über ihren Launcher (z. B. steam://rungameid/…), so wie es
//! Kopierschutz und Anti-Cheat erwarten.

use crate::covers::{steam_root, vdf_values};
use crate::launchers::riot_client_path;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FoundGame {
    /// "steam" | "epic" | "riot"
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
}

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
            let Some((app_id, name, dir)) = std::fs::read_to_string(entry.path()).ok().as_deref().and_then(parse_steam_manifest)
            else {
                continue;
            };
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
}

pub fn parse_epic_manifest(text: &str) -> Option<FoundGame> {
    let m: EpicManifest = serde_json::from_str(text).ok()?;
    if !m.app_categories.iter().any(|c| c == "games") {
        return None; // z. B. Software wie Discord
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
    })
}

pub fn scan_epic() -> Vec<FoundGame> {
    let dir = Path::new("C:\\ProgramData\\Epic\\EpicGamesLauncher\\Data\\Manifests");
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
    let meta = Path::new("C:\\ProgramData\\Riot Games\\Metadata");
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
        });
    }
    found
}

/// Alle Quellen zusammen, alphabetisch sortiert.
pub fn scan_all() -> Vec<FoundGame> {
    let mut all: Vec<FoundGame> = [scan_steam(), scan_epic(), scan_riot()].concat();
    all.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    all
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

    /// Echter Scan auf diesem PC: `cargo test live_scan -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn live_scan() {
        for g in scan_all() {
            println!("[{:<5}] {:<35} {}", g.source, g.name, g.install_path);
        }
    }
}
