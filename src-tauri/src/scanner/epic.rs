//! Epic Games Launcher: installierte Spiele und Startlinks.
//!
//! - Bisheriger Launcher: je Spiel eine `.item`-Datei unter `ProgramData\Epic\EpicGamesLauncher\Data\Manifests`.
//! - Neuer Launcher (seit Ende 2026, Datenordner `com.epicgames.eglv2`): fortlaufende Liste `installations.jsonl`;
//!   je Installation gilt die letzte Zeile. Namen und Kategorien stehen im Katalog-Zwischenspeicher daneben.
//!
//! Gelesen werden nur diese Dateien, nie Anmeldedaten.

use super::{inside, program_data, same_path, FoundGame};
use serde::Deserialize;
use serde_json::Value;
use std::collections::HashMap;
use std::path::{Path, PathBuf};

/// Eine Installation samt Start-Datei (relativ zum Ordner, kann leer sein)
#[derive(Debug, Clone)]
pub struct Install {
    pub game: FoundGame,
    pub exe: String,
}

fn found(namespace: &str, item: &str, app: String, name: String, dir: String) -> FoundGame {
    FoundGame {
        source: "epic".into(),
        launch_target: format!("com.epicgames.launcher://apps/{namespace}%3A{item}%3A{app}?action=launch&silent=true"),
        external_id: app,
        name,
        install_path: dir,
        launch_args: String::new(),
        in_library: false,
        suggestion: false,
        likely: true,
    }
}

// ── Bisheriger Launcher ──────────────────────────────────────

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Manifest {
    display_name: String,
    install_location: String,
    app_name: String,
    #[serde(default)]
    catalog_namespace: String,
    #[serde(default)]
    catalog_item_id: String,
    #[serde(default)]
    app_categories: Vec<String>,
    #[serde(default)]
    launch_executable: String,
    /// Wird gerade noch heruntergeladen
    #[serde(default, rename = "bIsIncompleteInstall")]
    incomplete: bool,
}

pub fn parse_manifest(text: &str) -> Option<Install> {
    let m: Manifest = serde_json::from_str(text).ok()?;
    // Keine Spiele, z. B. Software wie Discord
    if m.incomplete || !m.app_categories.iter().any(|c| c == "games") {
        return None;
    }
    Some(Install { game: found(&m.catalog_namespace, &m.catalog_item_id, m.app_name, m.display_name, m.install_location), exe: m.launch_executable })
}

// ── Neuer Launcher ───────────────────────────────────────────

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Entry {
    installation_id: String,
    #[serde(default)]
    deleted: bool,
    #[serde(default)]
    complete: bool,
    #[serde(default)]
    dir: String,
    #[serde(default)]
    namespace: String,
    #[serde(default)]
    item_id: String,
    #[serde(default)]
    artifact_id: String,
    #[serde(default)]
    launch_executable: String,
    /// Gesetzt bei Zusätzen und Plugins
    #[serde(default)]
    parent_installation_id: Option<String>,
}

/// Ist das laut Katalog ein Spiel? `None`, wenn der Katalog es nicht kennt.
fn is_game(item: &Value) -> Option<bool> {
    Some(item.get("categories")?.as_array()?.iter().any(|c| c.get("path").and_then(Value::as_str) == Some("games")))
}

/// `catalog`: Inhalt von `catalog-cache.json` (fehlt er, dient der Ordnername als Name)
pub fn parse_installations(text: &str, catalog: &Value) -> Vec<Install> {
    // Fortlaufende Liste: Spätere Zeilen ersetzen frühere. Unlesbare Zeilen (auch der Kopf) werden übergangen.
    let mut latest: HashMap<String, Entry> = HashMap::new();
    for e in text.lines().filter_map(|l| serde_json::from_str::<Entry>(l).ok()) {
        latest.insert(e.installation_id.clone(), e);
    }
    let mut all: Vec<Install> = latest
        .into_values()
        .filter(|e| !e.deleted && e.complete && e.parent_installation_id.is_none() && e.namespace != "ue")
        .filter(|e| !e.dir.is_empty() && !e.artifact_id.is_empty() && !e.launch_executable.is_empty())
        .filter_map(|e| {
            let item = &catalog["items"][&e.item_id]["item"];
            if is_game(item) == Some(false) {
                return None;
            }
            let folder = Path::new(&e.dir).file_name().map(|n| n.to_string_lossy().to_string());
            let name = item["title"].as_str().map(|t| t.trim().to_string()).filter(|t| !t.is_empty()).or(folder)?;
            Some(Install { game: found(&e.namespace, &e.item_id, e.artifact_id, name, e.dir), exe: e.launch_executable })
        })
        .collect();
    all.sort_by(|a, b| a.game.external_id.cmp(&b.game.external_id));
    all
}

fn new_data_dir() -> Option<PathBuf> {
    winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER)
        .open_subkey("Software\\Epic Games\\EpicGamesLauncher")
        .and_then(|k| k.get_value::<String, _>("AppDataPath"))
        .ok()
        .map(PathBuf::from)
        .filter(|p| p.is_dir())
        .or_else(|| Some(PathBuf::from(std::env::var_os("LOCALAPPDATA")?).join("com.epicgames.eglv2")))
}

// ── Gemeinsam ────────────────────────────────────────────────

/// Alle installierten Epic-Spiele, aus dem neuen und dem bisherigen Launcher (ohne Doppelte)
pub fn installs() -> Vec<Install> {
    let mut all = Vec::new();
    if let Some(dir) = new_data_dir() {
        if let Ok(text) = std::fs::read_to_string(dir.join("installations.jsonl")) {
            let catalog = std::fs::read_to_string(dir.join("cache\\prod\\catalog-cache.json"))
                .ok()
                .and_then(|t| serde_json::from_str(&t).ok())
                .unwrap_or(Value::Null);
            all = parse_installations(&text, &catalog);
        }
    }
    if let Ok(entries) = std::fs::read_dir(program_data().join("Epic\\EpicGamesLauncher\\Data\\Manifests")) {
        for e in entries.flatten().filter(|e| e.path().extension().is_some_and(|x| x.eq_ignore_ascii_case("item"))) {
            let Some(i) = std::fs::read_to_string(e.path()).ok().as_deref().and_then(parse_manifest) else { continue };
            if !all.iter().any(|a| a.game.external_id == i.game.external_id || same_path(&a.game.install_path, &i.game.install_path)) {
                all.push(i);
            }
        }
    }
    all.retain(|i| Path::new(&i.game.install_path).is_dir());
    all
}

pub fn scan() -> Vec<FoundGame> {
    installs().into_iter().map(|i| i.game).collect()
}

/// Startlink für eine direkt hinterlegte Spieldatei. Viele Epic-Spiele (z. B. Fortnite) verweigern den direkten Start.
/// Gilt nur für die eigentliche Start-Datei und die Unreal-Spieldatei – Mod-Starter im selben Ordner bleiben, was sie sind.
pub fn link_for_exe(exe: &str, installs: &[Install]) -> Option<String> {
    let file = Path::new(exe).file_name()?.to_string_lossy().to_lowercase();
    let unreal = file.contains("-win64-shipping") && file.ends_with(".exe");
    installs
        .iter()
        .find(|i| {
            let dir = &i.game.install_path;
            inside(exe, dir) && (unreal || (!i.exe.is_empty() && same_path(exe, &format!("{}\\{}", dir.trim_end_matches(['\\', '/']), i.exe))))
        })
        .map(|i| i.game.launch_target.clone())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn line(id: &str, extra: Value) -> String {
        let mut v = json!({"installationId": id, "complete": true, "dir": format!("D:\\{id}"), "namespace": "ns", "itemId": format!("i{id}"),
            "artifactId": id, "launchExecutable": "Bin/Game.exe"});
        v.as_object_mut().unwrap().extend(extra.as_object().unwrap().clone());
        v.to_string()
    }

    #[test]
    fn old_manifests_still_work() {
        let game = r#"{"DisplayName":"Fortnite","InstallLocation":"D:\\Fortnite","AppName":"Fortnite",
            "CatalogNamespace":"fn","CatalogItemId":"4fe7","AppCategories":["games","applications"]}"#;
        let g = parse_manifest(game).unwrap().game;
        assert_eq!(g.name, "Fortnite");
        assert_eq!(g.launch_target, "com.epicgames.launcher://apps/fn%3A4fe7%3AFortnite?action=launch&silent=true");
        let software = r#"{"DisplayName":"Discord","InstallLocation":"C:\\x","AppName":"d","AppCategories":["software"]}"#;
        assert!(parse_manifest(software).is_none());
        let partial = r#"{"DisplayName":"X","InstallLocation":"D:\\X","AppName":"X","AppCategories":["games"],"bIsIncompleteInstall":true}"#;
        assert!(parse_manifest(partial).is_none());
    }

    #[test]
    fn new_list_uses_the_last_state_and_only_games() {
        let text = [
            r#"{"version":1,"writtenAt":"x","entries":3}"#.to_string(),
            line("Alt", json!({})),
            line("Sugar", json!({"dir": "D:\\Alter Ort"})),
            line("Laden", json!({"complete": false})),
            line("UE_5", json!({"namespace": "ue"})),
            line("Zusatz", json!({"parentInstallationId": "Sugar"})),
            line("Editor", json!({})),
            line("Neu", json!({"dir": "E:\\Spiele\\Mein Spiel"})),
            "kaputt".into(),
            line("Sugar", json!({"dir": "D:\\Rocket"})),
            r#"{"installationId":"Alt","deleted":true}"#.into(),
        ]
        .join("\n");
        let catalog = json!({"items": {
            "iSugar": {"item": {"title": "Rocket League", "categories": [{"path": "games"}, {"path": "applications"}]}},
            "iEditor": {"item": {"title": "ModKit", "categories": [{"path": "engines"}]}},
        }});
        let all = parse_installations(&text, &catalog);
        let got: Vec<_> = all.iter().map(|i| (i.game.name.as_str(), i.game.install_path.as_str())).collect();
        assert_eq!(got, vec![("Mein Spiel", "E:\\Spiele\\Mein Spiel"), ("Rocket League", "D:\\Rocket")]);
        assert_eq!(all[1].game.launch_target, "com.epicgames.launcher://apps/ns%3AiSugar%3ASugar?action=launch&silent=true");
    }

    #[test]
    fn direct_game_files_go_through_epic_but_mod_loaders_do_not() {
        let i = parse_installations(&line("Fortnite", json!({"launchExecutable": "FortniteGame/Binaries/Win64/FortniteBootstrapper.exe"})), &Value::Null);
        let bin = "d:\\fortnite\\FortniteGame\\Binaries\\Win64\\";
        for exe in ["FortniteClient-Win64-Shipping.exe", "FortniteClient-Win64-Shipping_EAC_EOS.exe", "FortniteBootstrapper.exe"] {
            assert!(link_for_exe(&format!("{bin}{exe}"), &i).is_some_and(|l| l.contains("%3AFortnite?action=launch")), "{exe}");
        }
        assert!(link_for_exe(&format!("{bin}skse64_loader.exe"), &i).is_none());
        assert!(link_for_exe("D:\\Fortnite2\\Game-Win64-Shipping.exe", &i).is_none());
        assert!(link_for_exe("", &i).is_none());
    }
}
