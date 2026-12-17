//! Minecraft (Java Edition) in allen gängigen Launchern finden.
//!
//! Jede Variante wird ein eigener Eintrag (Vanilla, jedes CurseForge-Modpack, jedes Modrinth-Profil, Lunar Client),
//! gruppiert unter einem gemeinsamen Spiel „Minecraft“ (siehe `db::games::parent_id`).
//!
//! **Spielzeit:** Alle Launcher starten das Spiel als `javaw.exe`. Welche Variante läuft, verrät nur die
//! Befehlszeile – dort steht der Spielordner (`--gameDir …\Instances\Pingucraft`). Dieser Ordner wird als
//! Erkennungsmerkmal gespeichert (`games.match_cmd`, siehe `tracker::matcher`).

use super::FoundGame;
use std::path::{Path, PathBuf};

pub const SOURCES: [&str; 4] = ["minecraft", "curseforge", "modrinth", "lunar"];
/// Gemeinsames Spiel, unter dem alle Varianten stehen
pub const GROUP_SOURCE: &str = "group";
pub const GROUP_ID: &str = "minecraft";
pub const GROUP_NAME: &str = "Minecraft";
pub const CATEGORY: &str = "Minecraft";

/// Minecraft Launcher aus dem Microsoft Store (Paketname) – Start über Windows, nicht über eine EXE
const STORE_PACKAGE: &str = "Microsoft.4297127D64EC6_8wekyb3d8bbwe";
pub const STORE_LAUNCH: &str = "shell:AppsFolder\\Microsoft.4297127D64EC6_8wekyb3d8bbwe!Minecraft";
/// Lunar Client startet Java aus diesem Ordner – das ist eindeutiger als der Spielordner (.minecraft)
pub const LUNAR_MARKER: &str = ".lunarclient";

fn env_dir(var: &str) -> Option<PathBuf> {
    std::env::var(var).ok().map(PathBuf::from).filter(|p| p.is_dir())
}

fn existing(p: PathBuf) -> Option<PathBuf> {
    p.exists().then_some(p)
}

/// Minecraft Launcher: alte Installation (EXE) oder Microsoft-Store-Version.
pub fn launcher_target() -> Option<String> {
    let legacy = ["ProgramFiles(x86)", "ProgramFiles"]
        .iter()
        .filter_map(|v| env_dir(v))
        .map(|p| p.join("Minecraft Launcher").join("MinecraftLauncher.exe"))
        .find(|p| p.is_file());
    if let Some(p) = legacy {
        return Some(p.display().to_string());
    }
    let store = env_dir("LOCALAPPDATA")?.join("Packages").join(STORE_PACKAGE);
    store.is_dir().then(|| STORE_LAUNCH.to_string())
}

pub fn curseforge_exe() -> Option<PathBuf> {
    existing(env_dir("LOCALAPPDATA")?.join("Programs").join("CurseForge Windows").join("CurseForge.exe"))
}

pub fn modrinth_exe() -> Option<PathBuf> {
    let local = env_dir("LOCALAPPDATA")?;
    existing(local.join("Modrinth App").join("Modrinth App.exe"))
        .or_else(|| existing(local.join("Programs").join("Modrinth App").join("Modrinth App.exe")))
}

pub fn lunar_exe() -> Option<PathBuf> {
    existing(env_dir("LOCALAPPDATA")?.join("Programs").join("lunarclient").join("Lunar Client.exe"))
}

fn variant(source: &str, id: &str, name: &str, dir: &Path, target: String) -> FoundGame {
    FoundGame {
        source: source.into(),
        external_id: id.into(),
        name: name.into(),
        install_path: dir.display().to_string(),
        launch_target: target,
        launch_args: String::new(),
        in_library: false,
        suggestion: false,
        likely: true,
    }
}

/// Unterordner, die wie Spielordner aussehen (ohne versteckte Ordner), sortiert.
fn subdirs(dir: &Path) -> Vec<PathBuf> {
    let mut out: Vec<PathBuf> = std::fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.is_dir() && !p.file_name().is_some_and(|n| n.to_string_lossy().starts_with('.')))
        .collect();
    out.sort();
    out
}

/// Name eines CurseForge-Modpacks aus `minecraftinstance.json` (sonst der Ordnername).
pub fn curseforge_name(dir: &Path) -> String {
    let folder = dir.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    std::fs::read_to_string(dir.join("minecraftinstance.json"))
        .ok()
        .and_then(|t| serde_json::from_str::<serde_json::Value>(&t).ok())
        .and_then(|v| v.get("name").and_then(|n| n.as_str()).map(str::trim).filter(|n| !n.is_empty()).map(String::from))
        .unwrap_or(folder)
}

/// Alle Minecraft-Varianten auf diesem PC.
pub fn scan() -> Vec<FoundGame> {
    let mut found = Vec::new();
    // Vanilla (offizieller Launcher, Spielordner %APPDATA%\.minecraft)
    if let (Some(target), Some(appdata)) = (launcher_target(), env_dir("APPDATA")) {
        let dir = appdata.join(".minecraft");
        if dir.is_dir() {
            found.push(variant("minecraft", "vanilla", "Vanilla", &dir, target));
        }
    }
    // CurseForge-Modpacks
    if let (Some(exe), Some(home)) = (curseforge_exe(), env_dir("USERPROFILE")) {
        for dir in subdirs(&home.join("curseforge").join("minecraft").join("Instances")) {
            let id = dir.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
            found.push(variant("curseforge", &id, &curseforge_name(&dir), &dir, exe.display().to_string()));
        }
    }
    // Modrinth-Profile (neue App: ModrinthApp, ältere: com.modrinth.theseus)
    if let (Some(exe), Some(appdata)) = (modrinth_exe(), env_dir("APPDATA")) {
        for root in ["ModrinthApp", "com.modrinth.theseus"] {
            for dir in subdirs(&appdata.join(root).join("profiles")) {
                let name = dir.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
                found.push(variant("modrinth", &name, &name, &dir, exe.display().to_string()));
            }
        }
    }
    // Lunar Client
    if let (Some(exe), Some(home)) = (lunar_exe(), env_dir("USERPROFILE")) {
        found.push(variant("lunar", "lunar", "Lunar Client", &home.join(LUNAR_MARKER), exe.display().to_string()));
    }
    found
}

/// Erkennungsmerkmal in der Java-Befehlszeile: der Spielordner (Lunar: sein Java-Ordner).
pub fn match_needle(source: &str, install_path: &str) -> Option<String> {
    if !SOURCES.contains(&source) {
        return None;
    }
    if source == "lunar" {
        return Some(LUNAR_MARKER.into());
    }
    let p = install_path.trim().replace('/', "\\").trim_end_matches('\\').to_lowercase();
    (p.len() > 3 && p.contains('\\')).then_some(p)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_curseforge_pack_name() {
        let dir = std::env::temp_dir().join(format!("darkcore-cf-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("minecraftinstance.json"), r#"{"name":"Pingucraft by Basti","baseModLoader":{}}"#).unwrap();
        assert_eq!(curseforge_name(&dir), "Pingucraft by Basti");
        std::fs::remove_file(dir.join("minecraftinstance.json")).unwrap();
        assert_eq!(curseforge_name(&dir), dir.file_name().unwrap().to_string_lossy());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn needles_are_normalized_game_folders() {
        assert_eq!(
            match_needle("curseforge", "C:/Users/X/curseforge/minecraft/Instances/Pingucraft/").as_deref(),
            Some("c:\\users\\x\\curseforge\\minecraft\\instances\\pingucraft")
        );
        assert_eq!(match_needle("lunar", "").as_deref(), Some(".lunarclient"));
        assert_eq!(match_needle("steam", "C:\\Games\\X"), None);
        assert_eq!(match_needle("modrinth", "C:"), None);
    }

    /// Echt suchen: `cargo test live_minecraft -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn live_minecraft() {
        for g in scan() {
            println!("{} | {} | {} | {} | {:?}", g.source, g.name, g.install_path, g.launch_target, match_needle(&g.source, &g.install_path));
        }
    }
}
