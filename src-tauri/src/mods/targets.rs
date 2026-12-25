//! Mod-Ordner finden: welches Spiel hat wo seine Mods? Jede Spielart ist hier ein Adapter – neue Spiele mit
//! einem gewöhnlichen Mod-Ordner brauchen nur eine Zeile in `KNOWN`.

use super::meta::{self, Manifest, Meta};
use crate::covers::normalize_name;
use crate::db::{self, Database};
use crate::error::AppResult;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::path::{Path, PathBuf};

/// Eigene Mod-Ordner des Nutzers: JSON-Liste aus { gameId, dir }
pub const SETTING_CUSTOM: &str = "mods.custom";
/// Abgeschaltete Mods liegen in einem Nachbarordner, den das Spiel nicht liest
const OFF_SUFFIX: &str = ".darkcore-aus";
/// Minecraft-Launcher schalten Mods mit dieser Endung ab – DARKCORE macht es genauso
pub const OFF_EXT: &str = ".disabled";

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum What {
    /// Dateien mit diesen Endungen
    Files(&'static [&'static str]),
    /// Je Mod ein Ordner
    Folders,
    /// Beides
    Any(&'static [&'static str]),
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Kind {
    /// Farming Simulator (Jahr)
    Farming(u16),
    Minecraft,
    Folder(What, Manifest),
}

/// Ein Mod-Ordner eines Spiels
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Target {
    pub key: String,
    /// farming | minecraft | folder
    pub adapter: &'static str,
    pub name: String,
    /// Eintrag in der Bibliothek (falls vorhanden) – der Mod Manager legt nie selbst Spiele an
    pub game_id: Option<i64>,
    pub game_version: Option<String>,
    pub loader: Option<String>,
    pub dir: PathBuf,
    /// Launcher, der diese Mods ebenfalls verwaltet („CurseForge“, „Modrinth App“)
    pub managed_by: Option<String>,
    /// Vom Nutzer selbst angegebener Ordner
    pub custom: bool,
    /// Einzelne Mods lassen sich abschalten
    pub can_toggle: bool,
    /// Die Mods beschreiben sich selbst (Name, Version, Abhängigkeiten)
    pub has_meta: bool,
    /// Seiten, auf denen es Mods für dieses Spiel gibt (öffnen im Browser)
    pub links: Vec<Link>,
    #[serde(skip)]
    pub kind: Kind,
    /// Spielordner bzw. Prozessname, um ein laufendes Spiel zu erkennen
    #[serde(skip)]
    pub game_dir: Option<PathBuf>,
    #[serde(skip)]
    pub process: Option<String>,
}

impl Target {
    /// Ordner für abgeschaltete Mods (`None` = über die Dateiendung)
    pub fn off_dir(&self) -> Option<PathBuf> {
        if self.kind == Kind::Minecraft {
            return None;
        }
        let name = self.dir.file_name()?.to_string_lossy().to_string();
        Some(self.dir.with_file_name(format!("{name}{OFF_SUFFIX}")))
    }

    /// Ist dieser Eintrag im Mod-Ordner eine Mod?
    pub fn is_mod(&self, path: &Path, is_dir: bool) -> bool {
        let name = path.file_name().map(|n| n.to_string_lossy().to_lowercase()).unwrap_or_default();
        if name.starts_with('.') {
            return false;
        }
        let ext = |list: &[&str]| !is_dir && list.iter().any(|e| name.ends_with(&format!(".{e}")));
        match self.kind {
            Kind::Farming(_) => ext(&["zip"]) || (is_dir && path.join("modDesc.xml").is_file()),
            Kind::Minecraft => ext(&["jar", "jar.disabled"]),
            Kind::Folder(What::Files(list), _) => ext(list),
            Kind::Folder(What::Folders, m) => is_dir && m.file().is_none_or(|f| path.join(f).is_file()),
            Kind::Folder(What::Any(list), _) => is_dir || ext(list),
        }
    }

    pub fn read_meta(&self, path: &Path) -> Meta {
        match self.kind {
            Kind::Farming(_) => meta::farming(path, !crate::i18n::is_en()),
            Kind::Minecraft => meta::minecraft(path),
            Kind::Folder(_, m) => meta::other(path, m),
        }
    }

    /// Teil des Schlüssels im Zwischenspeicher der Angaben
    pub fn cache_tag(&self) -> String {
        match self.kind {
            Kind::Farming(_) => format!("farming-{}", if crate::i18n::is_en() { "en" } else { "de" }),
            Kind::Minecraft => "minecraft".into(),
            Kind::Folder(_, m) => format!("{m:?}"),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Link {
    pub name: &'static str,
    pub url: String,
}

/// Windows-Ordner des Nutzers (in Tests und in der Demo ein eigener Ordner)
#[derive(Debug, Clone)]
pub struct Dirs {
    pub documents: PathBuf,
    pub roaming: PathBuf,
}

/// Ein Spiel der Bibliothek, soweit der Mod Manager es braucht
#[derive(Debug, Clone)]
pub struct GameRef {
    pub id: i64,
    pub name: String,
    pub source: String,
    pub external_id: String,
    pub install: String,
    /// Steam-App-ID aus der gemeinsamen Spiele-Datenbank
    pub steam: String,
}

pub fn games(db: &Database) -> AppResult<Vec<GameRef>> {
    db.with(|c| {
        let mut stmt = c.prepare(
            "SELECT g.id, g.name, g.source, COALESCE(g.external_id, ''), g.install_path,
                    COALESCE((SELECT s.external_id FROM catalog_store_ids s WHERE s.catalog_id = g.catalog_id AND s.store = 'steam' LIMIT 1), '')
             FROM games g WHERE g.source <> 'group' ORDER BY g.id",
        )?;
        let rows = stmt.query_map([], |r| {
            Ok(GameRef { id: r.get(0)?, name: r.get(1)?, source: r.get(2)?, external_id: r.get(3)?, install: r.get(4)?, steam: r.get(5)? })
        })?;
        rows.collect()
    })
}

fn find<'a>(games: &'a [GameRef], steam: &[&str], names: &[&str]) -> Option<&'a GameRef> {
    let is = |g: &GameRef| {
        let n = normalize_name(&g.name);
        (!g.steam.is_empty() && steam.contains(&g.steam.as_str())) || names.contains(&n.as_str())
    };
    games.iter().find(|g| is(g) && !g.install.is_empty()).or_else(|| games.iter().find(|g| is(g)))
}

fn target(key: String, adapter: &'static str, name: String, game: Option<&GameRef>, dir: PathBuf, kind: Kind) -> Target {
    // Direkt auf einem Laufwerk („H:\“) gibt es keinen Nachbarordner zum Abschalten
    let can_toggle = kind == Kind::Minecraft || dir.file_name().is_some();
    Target {
        key,
        adapter,
        name,
        game_id: game.map(|g| g.id),
        game_version: None,
        loader: None,
        dir,
        managed_by: None,
        custom: false,
        can_toggle,
        has_meta: !matches!(kind, Kind::Folder(_, Manifest::None)),
        links: match kind {
            Kind::Farming(y) => vec![Link { name: "ModHub", url: format!("https://www.farming-simulator.com/mods.php?title=fs{y}") }],
            Kind::Minecraft => vec![
                Link { name: "Modrinth", url: "https://modrinth.com/mods".into() },
                Link { name: "CurseForge", url: "https://www.curseforge.com/minecraft/search?class=mc-mods".into() },
            ],
            _ => vec![],
        },
        kind,
        game_dir: game.map(|g| PathBuf::from(&g.install)).filter(|p| !p.as_os_str().is_empty()),
        process: None,
    }
}

// ── Farming Simulator ────────────────────────────────────────

const FARMING: [(u16, &str, &str); 4] = [(2025, "25", "2300320"), (2022, "22", "1248130"), (2019, "19", "787860"), (2017, "17", "447020")];

/// `<modsDirectoryOverride active="true" directory="H:/LS25Mods"/>` aus gameSettings.xml
pub fn mods_override(xml: &str) -> Option<PathBuf> {
    let doc = roxmltree::Document::parse(xml.trim_start_matches('\u{feff}').trim_start()).ok()?;
    let node = doc.descendants().find(|n| n.has_tag_name("modsDirectoryOverride"))?;
    let active = node.attribute("active").is_some_and(|a| a.eq_ignore_ascii_case("true"));
    let dir = node.attribute("directory").map(str::trim).filter(|d| !d.is_empty())?;
    active.then(|| PathBuf::from(dir.replace('/', "\\").trim_end_matches('\\')))
}

fn farming(games: &[GameRef], dirs: &Dirs) -> Vec<Target> {
    let mut out = Vec::new();
    for (year, short, steam) in FARMING {
        let base = dirs.documents.join("My Games").join(format!("FarmingSimulator{year}"));
        let settings = std::fs::read_to_string(base.join("gameSettings.xml")).ok();
        let names = [format!("farmingsimulator{short}"), format!("landwirtschaftssimulator{short}"), format!("ls{short}"), format!("fs{short}")];
        let game = find(games, &[steam], &names.iter().map(String::as_str).collect::<Vec<_>>());
        if settings.is_none() && !base.join("mods").is_dir() {
            continue;
        }
        let dir = settings.as_deref().and_then(mods_override).unwrap_or_else(|| base.join("mods"));
        let name = game.map_or_else(|| trf!("Landwirtschafts-Simulator {short}", "Farming Simulator {short}"), |g| g.name.clone());
        let mut t = target(format!("fs:{year}"), "farming", name, game, dir, Kind::Farming(year));
        t.game_version = Some(short.to_string());
        t.process = Some(format!("farmingsimulator{year}game.exe"));
        out.push(t);
    }
    out
}

// ── Minecraft ────────────────────────────────────────────────

/// „fabric-0.20.1-1.21.11“ → „fabric“
fn loader_name(raw: &str) -> Option<String> {
    let l = raw.split('-').next()?.trim().to_lowercase();
    ["fabric", "quilt", "forge", "neoforge"].contains(&l.as_str()).then_some(l)
}

pub fn curseforge_info(text: &str) -> (Option<String>, Option<String>) {
    let v: Value = serde_json::from_str(text).unwrap_or(Value::Null);
    let version = v["gameVersion"].as_str().or_else(|| v["baseModLoader"]["minecraftVersion"].as_str()).map(str::to_string);
    (version, v["baseModLoader"]["name"].as_str().and_then(loader_name))
}

/// CurseForge-App: Datei → Seite der Mod
pub fn curseforge_sources(mods_dir: &Path) -> HashMap<String, String> {
    let v: Value = mods_dir
        .parent()
        .and_then(|d| std::fs::read(d.join("minecraftinstance.json")).ok())
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or(Value::Null);
    v["installedAddons"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|a| {
            let url = a["webSiteURL"].as_str().filter(|u| u.starts_with("https://www.curseforge.com/"))?;
            Some((a["fileNameOnDisk"].as_str()?.trim_end_matches(OFF_EXT).to_string(), url.to_string()))
        })
        .collect()
}

/// Modrinth App: Version und Loader je Profilordner aus ihrer Datenbank (nur lesend; neue und alte Struktur).
fn modrinth_info(roaming: &Path) -> HashMap<String, (String, Option<String>)> {
    use rusqlite::{Connection, OpenFlags};
    let mut out = HashMap::new();
    for app in ["ModrinthApp", "com.modrinth.theseus"] {
        let file = roaming.join(app).join("app.db");
        if !file.is_file() {
            continue;
        }
        let Ok(c) = Connection::open_with_flags(&file, OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX) else { continue };
        for sql in [
            "SELECT i.path, s.game_version, s.loader FROM instances i JOIN instance_content_sets s ON s.id = i.applied_content_set_id",
            "SELECT path, game_version, mod_loader FROM profiles",
        ] {
            let Ok(mut stmt) = c.prepare(sql) else { continue };
            let Ok(rows) = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?))) else { continue };
            for (path, version, loader) in rows.flatten() {
                out.insert(path.to_lowercase(), (version, loader_name(&loader)));
            }
        }
    }
    out
}

fn minecraft(games: &[GameRef], found: &[crate::scanner::FoundGame], dirs: &Dirs) -> Vec<Target> {
    use crate::scanner::same_path;
    let modrinth = if found.iter().any(|f| f.source == "modrinth") { modrinth_info(&dirs.roaming) } else { HashMap::new() };
    let mut out = Vec::new();
    for f in found.iter().filter(|f| ["minecraft", "curseforge", "modrinth"].contains(&f.source.as_str())) {
        let root = PathBuf::from(&f.install_path);
        let dir = root.join("mods");
        // Vanilla ohne Mod-Ordner ist kein Fall für den Mod Manager
        if f.source == "minecraft" && !dir.is_dir() {
            continue;
        }
        let game = games.iter().find(|g| (g.source == f.source && g.external_id == f.external_id) || same_path(&g.install, &f.install_path));
        let name = if f.source == "minecraft" { "Minecraft".to_string() } else { game.map_or_else(|| f.name.clone(), |g| g.name.clone()) };
        let mut t = target(format!("mc:{}", f.install_path.to_lowercase()), "minecraft", name, game, dir, Kind::Minecraft);
        match f.source.as_str() {
            "curseforge" => {
                (t.game_version, t.loader) = std::fs::read_to_string(root.join("minecraftinstance.json")).map(|s| curseforge_info(&s)).unwrap_or_default();
                t.managed_by = Some("CurseForge".into());
            }
            "modrinth" => {
                let folder = root.file_name().map(|n| n.to_string_lossy().to_lowercase()).unwrap_or_default();
                if let Some((version, loader)) = modrinth.get(&folder) {
                    (t.game_version, t.loader) = (Some(version.clone()), loader.clone());
                }
                t.managed_by = Some("Modrinth App".into());
            }
            _ => {}
        }
        t.game_dir = Some(root);
        out.push(t);
    }
    out
}

// ── Spiele mit gewöhnlichem Mod-Ordner ───────────────────────

enum Base {
    Install,
    Documents,
    Roaming,
}

struct Known {
    steam: &'static [&'static str],
    names: &'static [&'static str],
    base: Base,
    path: &'static str,
    what: What,
    manifest: Manifest,
    page: (&'static str, &'static str),
}

const KNOWN: [Known; 8] = [
    Known { steam: &["413150"], names: &["stardewvalley"], base: Base::Install, path: "Mods", what: What::Folders, manifest: Manifest::Smapi, page: ("Nexus Mods", "https://www.nexusmods.com/games/stardewvalley") },
    Known { steam: &["294100"], names: &["rimworld"], base: Base::Install, path: "Mods", what: What::Folders, manifest: Manifest::RimWorld, page: ("Nexus Mods", "https://www.nexusmods.com/games/rimworld") },
    Known { steam: &["251570"], names: &["7daystodie"], base: Base::Install, path: "Mods", what: What::Folders, manifest: Manifest::SevenDays, page: ("Nexus Mods", "https://www.nexusmods.com/games/7daystodie") },
    Known { steam: &["427520"], names: &["factorio"], base: Base::Roaming, path: "Factorio\\mods", what: What::Files(&["zip"]), manifest: Manifest::Factorio, page: ("Factorio Mod Portal", "https://mods.factorio.com/") },
    Known { steam: &["227300"], names: &["eurotrucksimulator2"], base: Base::Documents, path: "Euro Truck Simulator 2\\mod", what: What::Files(&["scs", "zip"]), manifest: Manifest::None, page: ("Nexus Mods", "https://www.nexusmods.com/games/eurotrucksimulator2") },
    Known { steam: &["270880"], names: &["americantrucksimulator"], base: Base::Documents, path: "American Truck Simulator\\mod", what: What::Files(&["scs", "zip"]), manifest: Manifest::None, page: ("Nexus Mods", "https://www.nexusmods.com/games/americantrucksimulator") },
    Known { steam: &["292030"], names: &["thewitcher3wildhunt"], base: Base::Install, path: "Mods", what: What::Folders, manifest: Manifest::None, page: ("Nexus Mods", "https://www.nexusmods.com/games/witcher3") },
    Known { steam: &["1091500"], names: &["cyberpunk2077"], base: Base::Install, path: "archive\\pc\\mod", what: What::Files(&["archive"]), manifest: Manifest::None, page: ("Nexus Mods", "https://www.nexusmods.com/games/cyberpunk2077") },
];

const BEPINEX: Kind = Kind::Folder(What::Any(&["dll"]), Manifest::Thunderstore);
const CUSTOM_FILES: &[&str] = &["zip", "jar", "pak", "dll", "scs", "rar", "7z", "archive", "package", "esp", "esm", "vpk", "tmod", "mod", "lua", "asi"];

fn known(games: &[GameRef], dirs: &Dirs) -> Vec<Target> {
    let mut out = Vec::new();
    for k in &KNOWN {
        let Some(g) = find(games, k.steam, k.names) else { continue };
        let base = match k.base {
            Base::Install if g.install.is_empty() => continue,
            Base::Install => PathBuf::from(&g.install),
            Base::Documents => dirs.documents.clone(),
            Base::Roaming => dirs.roaming.clone(),
        };
        let dir = base.join(k.path);
        // Der Ordner darüber muss da sein, sonst wurde das Spiel noch nie gestartet
        if !dir.is_dir() && !dir.parent().is_some_and(Path::is_dir) {
            continue;
        }
        let mut t = target(format!("game:{}", g.id), "folder", g.name.clone(), Some(g), dir, Kind::Folder(k.what, k.manifest));
        t.links = vec![Link { name: k.page.0, url: k.page.1.into() }];
        out.push(t);
    }
    // Mod-Loader BepInEx: Wo er installiert ist, liegen die Mods immer an derselben Stelle
    for g in games.iter().filter(|g| !g.install.is_empty()) {
        let dir = Path::new(&g.install).join("BepInEx").join("plugins");
        if dir.is_dir() && !out.iter().any(|t| t.game_id == Some(g.id)) {
            let mut t = target(format!("game:{}", g.id), "folder", g.name.clone(), Some(g), dir, BEPINEX);
            t.loader = Some("BepInEx".into());
            t.links = vec![Link { name: "Thunderstore", url: "https://thunderstore.io/".into() }];
            out.push(t);
        }
    }
    out
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Custom {
    pub game_id: i64,
    pub dir: String,
}

pub fn custom(db: &Database) -> Vec<Custom> {
    db::settings::get(db, SETTING_CUSTOM).ok().flatten().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default()
}

/// Alle Mod-Ordner auf diesem PC. `instances`: gefundene Minecraft-Installationen
pub fn all(db: &Database, dirs: &Dirs, instances: &[crate::scanner::FoundGame]) -> AppResult<Vec<Target>> {
    let games = games(db)?;
    let mut out = farming(&games, dirs);
    out.extend(minecraft(&games, instances, dirs));
    out.extend(known(&games, dirs));
    for c in custom(db) {
        let Some(g) = games.iter().find(|g| g.id == c.game_id) else { continue };
        let kind = Kind::Folder(What::Any(CUSTOM_FILES), Manifest::None);
        let mut t = target(format!("own:{}", g.id), "folder", g.name.clone(), Some(g), PathBuf::from(&c.dir), kind);
        t.custom = true;
        out.push(t);
    }
    Ok(out)
}

/// Läuft das Spiel gerade? Dann darf an seinen Mods nichts verändert werden.
pub fn running(t: &Target) -> bool {
    use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};
    let Ok(mut sys) = System::new() else { return false };
    let java = t.kind == Kind::Minecraft;
    let what = ProcessRefreshKind::nothing().with_exe(UpdateKind::Always);
    sys.refresh_processes_specifics(ProcessesToUpdate::All, true, if java { what.with_cmd(UpdateKind::Always) } else { what });
    let norm = |p: &Path| p.display().to_string().replace('/', "\\").to_lowercase();
    let dir = t.game_dir.as_deref().map(norm).filter(|d| d.len() > 3);
    sys.processes().values().any(|p| {
        let name = p.name().to_string_lossy().to_lowercase();
        if t.process.as_deref() == Some(name.as_str()) {
            return true;
        }
        let Some(dir) = &dir else { return false };
        if java {
            return name.starts_with("java") && p.cmd().iter().any(|a| a.to_string_lossy().replace('/', "\\").to_lowercase().contains(dir.as_str()));
        }
        p.exe().is_some_and(|e| norm(e).starts_with(&format!("{}\\", dir.trim_end_matches('\\'))))
    })
}

#[cfg(test)]
pub mod tests {
    use super::super::extract::tests::tmp;
    use super::*;

    pub fn farming_target(dir: &Path) -> Target {
        target("fs:2025".into(), "farming", "LS25".into(), None, dir.to_path_buf(), Kind::Farming(2025))
    }
    pub fn minecraft_target(dir: &Path, version: &str, loader: &str) -> Target {
        let mut t = target("mc:test".into(), "minecraft", "Test".into(), None, dir.to_path_buf(), Kind::Minecraft);
        (t.game_version, t.loader) = (Some(version.into()), Some(loader.into()));
        t
    }
    pub fn folder_target(dir: &Path, manifest: Manifest) -> Target {
        target("game:1".into(), "folder", "Test".into(), None, dir.to_path_buf(), Kind::Folder(What::Folders, manifest))
    }
    pub fn bepinex_target(dir: &Path) -> Target {
        target("game:2".into(), "folder", "Test".into(), None, dir.to_path_buf(), BEPINEX)
    }

    fn game(id: i64, name: &str, install: &Path, steam: &str) -> GameRef {
        GameRef { id, name: name.into(), source: "steam".into(), external_id: steam.into(), install: install.display().to_string(), steam: steam.into() }
    }

    #[test]
    fn finds_the_real_farming_folder() {
        let xml = "\u{feff}<?xml version=\"1.0\"?>\n<gameSettings>\n<modsDirectoryOverride active=\"true\" directory=\"H:/LS25Mods/\"/></gameSettings>";
        assert_eq!(mods_override(xml), Some(PathBuf::from("H:\\LS25Mods")));
        assert_eq!(mods_override(&xml.replace("true", "false")), None);
        assert_eq!(mods_override("kaputt"), None);

        let d = tmp("fs");
        let base = d.join("My Games").join("FarmingSimulator2025");
        std::fs::create_dir_all(&base).unwrap();
        std::fs::write(base.join("gameSettings.xml"), xml).unwrap();
        std::fs::create_dir_all(d.join("My Games").join("FarmingSimulator2022").join("mods")).unwrap();
        let dirs = Dirs { documents: d.clone(), roaming: d.clone() };
        let games = [game(7, "Landwirtschafts-Simulator 25", &d, "")];
        let t = farming(&games, &dirs);
        assert_eq!(t.len(), 2);
        assert_eq!((t[0].game_id, t[0].dir.clone()), (Some(7), PathBuf::from("H:\\LS25Mods")));
        assert_eq!(t[0].off_dir().unwrap(), PathBuf::from("H:\\LS25Mods.darkcore-aus"));
        assert_eq!((t[1].game_id, t[1].dir.clone()), (None, d.join("My Games").join("FarmingSimulator2022").join("mods")));
        let _ = std::fs::remove_dir_all(d);
    }

    #[test]
    fn reads_launcher_details() {
        assert_eq!(curseforge_info(r#"{"gameVersion":"1.21.10","baseModLoader":{"name":"neoforge-21.10.52-beta"}}"#), (Some("1.21.10".into()), Some("neoforge".into())));
        assert_eq!(curseforge_info("{}"), (None, None));
        let d = tmp("mrdb");
        std::fs::create_dir_all(d.join("ModrinthApp")).unwrap();
        let c = rusqlite::Connection::open(d.join("ModrinthApp").join("app.db")).unwrap();
        c.execute_batch("CREATE TABLE instances (path TEXT, applied_content_set_id TEXT); CREATE TABLE instance_content_sets (id TEXT, game_version TEXT, loader TEXT);
            INSERT INTO instances VALUES ('Mein Pack', 'a'); INSERT INTO instance_content_sets VALUES ('a', '26.2', 'fabric');").unwrap();
        drop(c);
        assert_eq!(modrinth_info(&d).get("mein pack"), Some(&("26.2".to_string(), Some("fabric".to_string()))));
        let _ = std::fs::remove_dir_all(d);
    }

    #[test]
    fn known_games_and_loaders() {
        let d = tmp("known");
        let (stardew, valheim) = (d.join("Stardew"), d.join("Valheim"));
        std::fs::create_dir_all(stardew.join("Mods").join("A")).unwrap();
        std::fs::create_dir_all(valheim.join("BepInEx").join("plugins")).unwrap();
        let dirs = Dirs { documents: d.clone(), roaming: d.clone() };
        let t = known(&[game(1, "Stardew Valley", &stardew, "413150"), game(2, "Valheim", &valheim, "892970"), game(3, "Hades", &d, "1145360")], &dirs);
        assert_eq!(t.iter().map(|t| (t.game_id, t.loader.is_some())).collect::<Vec<_>>(), vec![(Some(1), false), (Some(2), true)]);
        assert!(!t[0].is_mod(&stardew.join("Mods").join("A"), true), "ohne manifest.json keine Mod");
        let root = target("x".into(), "folder", "x".into(), None, PathBuf::from("H:\\"), BEPINEX);
        assert!(!root.can_toggle && root.off_dir().is_none());
        let _ = std::fs::remove_dir_all(d);
    }
}
