//! Automatische Spielcover.
//!
//! Quellen (in dieser Reihenfolge):
//! 1. Lokaler Steam-Cache – offline, für installierte Steam-Spiele.
//! 2. Steam-Shop-Suche + Steam-Bildserver – online, nur auf Klick des Nutzers.
//!    Übertragen wird dabei ausschließlich der Spielname bzw. die Steam-App-ID.

use crate::error::{AppError, AppResult};
use serde::{Deserialize, Serialize};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::time::Duration;

const USER_AGENT: &str = "DARKCORE/0.1";
const TIMEOUT: Duration = Duration::from_secs(12);
const MAX_IMAGE_BYTES: u64 = 15 * 1024 * 1024;
const COVER_FILE: &str = "library_600x900.jpg";

/// Ein Cover-Vorschlag für die Auswahl im Formular.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CoverCandidate {
    pub app_id: u32,
    pub title: String,
    /// Online-Vorschaubild (Hochformat 600×900).
    pub image_url: String,
    /// true = auf diesem PC installiert (Treffer über den EXE-Pfad).
    pub installed: bool,
}

pub fn cdn_cover_url(app_id: u32) -> String {
    format!("https://cdn.cloudflare.steamstatic.com/steam/apps/{app_id}/{COVER_FILE}")
}

// ── Steam lokal ──────────────────────────────────────────────

/// Steam-Installationsordner aus der Windows-Registry.
pub fn steam_root() -> Option<PathBuf> {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;
    let key = RegKey::predef(HKEY_CURRENT_USER).open_subkey("Software\\Valve\\Steam").ok()?;
    let path: String = key.get_value("SteamPath").ok()?;
    let path = PathBuf::from(path.replace('/', "\\"));
    path.is_dir().then_some(path)
}

/// Liest den ersten Wert zu `"key"` aus einer Valve-KeyValues-Datei (.acf/.vdf).
fn vdf_values<'a>(text: &'a str, key: &'a str) -> impl Iterator<Item = String> + 'a {
    let needle = format!("\"{key}\"");
    text.lines().filter_map(move |line| {
        let line = line.trim();
        let rest = line.strip_prefix(&needle)?.trim();
        let value = rest.strip_prefix('"')?.strip_suffix('"')?;
        Some(value.replace("\\\\", "\\"))
    })
}

/// Ermittelt die Steam-App-ID aus dem hinterlegten Startpfad eines Spiels.
/// - `.url`-Verknüpfung mit `steam://rungameid/<id>`
/// - EXE unterhalb von `…\steamapps\common\<Ordner>\` → passende `appmanifest_<id>.acf`
pub fn detect_steam_app_id(exe_path: &str) -> Option<u32> {
    let path = Path::new(exe_path);
    let ext = path.extension()?.to_str()?.to_ascii_lowercase();

    if ext == "url" {
        let text = std::fs::read_to_string(path).ok()?;
        let idx = text.find("steam://rungameid/")? + "steam://rungameid/".len();
        let digits: String = text[idx..].chars().take_while(char::is_ascii_digit).collect();
        return digits.parse().ok();
    }

    // Pfad in Bestandteile zerlegen und "steamapps\common\<Ordner>" suchen.
    let parts: Vec<_> = path.components().collect();
    let pos = parts.windows(2).position(|w| {
        w[0].as_os_str().eq_ignore_ascii_case("steamapps") && w[1].as_os_str().eq_ignore_ascii_case("common")
    })?;
    let install_dir = parts.get(pos + 2)?.as_os_str().to_str()?.to_string();
    let steamapps: PathBuf = parts[..=pos].iter().collect();

    for entry in std::fs::read_dir(&steamapps).ok()?.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if !(name.starts_with("appmanifest_") && name.ends_with(".acf")) {
            continue;
        }
        let Ok(text) = std::fs::read_to_string(entry.path()) else { continue };
        let matches = vdf_values(&text, "installdir").any(|d| d.eq_ignore_ascii_case(&install_dir));
        if matches {
            return vdf_values(&text, "appid").next()?.parse().ok();
        }
    }
    None
}

/// Sucht das Hochformat-Cover einer App im lokalen Steam-Cache.
pub fn local_steam_cover(steam_root: &Path, app_id: u32) -> Option<PathBuf> {
    let cache = steam_root.join("appcache").join("librarycache");
    // Altes Format: librarycache\<id>_library_600x900.jpg
    let flat = cache.join(format!("{app_id}_{COVER_FILE}"));
    if flat.is_file() {
        return Some(flat);
    }
    // Neues Format: librarycache\<id>\library_600x900.jpg (ggf. in Unterordnern)
    let dir = cache.join(app_id.to_string());
    let direct = dir.join(COVER_FILE);
    if direct.is_file() {
        return Some(direct);
    }
    std::fs::read_dir(&dir)
        .ok()?
        .flatten()
        .map(|e| e.path().join(COVER_FILE))
        .find(|p| p.is_file())
}

// ── Steam online ─────────────────────────────────────────────

#[derive(Deserialize)]
struct SearchResponse {
    #[serde(default)]
    items: Vec<SearchItem>,
}

#[derive(Deserialize)]
struct SearchItem {
    id: u32,
    name: String,
    #[serde(rename = "type", default)]
    kind: String,
}

fn agent() -> ureq::Agent {
    ureq::AgentBuilder::new().timeout(TIMEOUT).user_agent(USER_AGENT).build()
}

fn network_error(e: ureq::Error) -> AppError {
    match e {
        ureq::Error::Status(code, _) => AppError::Network(format!("Server antwortet mit Status {code}")),
        ureq::Error::Transport(t) => AppError::Network(format!("Keine Verbindung ({})", t.kind())),
    }
}

/// Sucht Spiele im Steam-Shop (nur Name wird übertragen).
pub fn search_steam(term: &str) -> AppResult<Vec<(u32, String)>> {
    let term = term.trim();
    if term.is_empty() {
        return Ok(Vec::new());
    }
    let response: SearchResponse = agent()
        .get("https://store.steampowered.com/api/storesearch/")
        .query("term", term)
        .query("l", "german")
        .query("cc", "DE")
        .call()
        .map_err(network_error)?
        .into_json()
        .map_err(|e| AppError::Network(format!("Ungültige Antwort: {e}")))?;
    Ok(response
        .items
        .into_iter()
        .filter(|i| i.kind.is_empty() || i.kind == "app")
        .map(|i| (i.id, i.name))
        .collect())
}

/// Lädt das Hochformat-Cover vom Steam-Bildserver.
pub fn download_steam_cover(app_id: u32) -> AppResult<Vec<u8>> {
    let response = agent().get(&cdn_cover_url(app_id)).call().map_err(|e| match e {
        ureq::Error::Status(404, _) => AppError::NotFound("Für dieses Spiel gibt es bei Steam kein Hochformat-Cover".into()),
        other => network_error(other),
    })?;
    if !response.content_type().starts_with("image/") {
        return Err(AppError::Network("Antwort ist kein Bild".into()));
    }
    let mut bytes = Vec::new();
    response
        .into_reader()
        .take(MAX_IMAGE_BYTES + 1)
        .read_to_end(&mut bytes)?;
    if bytes.len() as u64 > MAX_IMAGE_BYTES {
        return Err(AppError::Invalid("Bild ist größer als 15 MB".into()));
    }
    Ok(bytes)
}

// ── Namensvergleich ──────────────────────────────────────────

/// Vereinfacht einen Spielnamen für den Vergleich: „Apex Legends™“ → „apexlegends“.
pub fn normalize_name(name: &str) -> String {
    name.chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect()
}

// ── Tests ────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("darkcore-covers-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn normalizes_names() {
        assert_eq!(normalize_name("Apex Legends™"), "apexlegends");
        assert_eq!(normalize_name("Counter-Strike 2"), "counterstrike2");
        assert_eq!(normalize_name("  "), "");
    }

    #[test]
    fn reads_vdf_values() {
        let text = "\"AppState\"\n{\n\t\"appid\"\t\t\"1172470\"\n\t\"installdir\"\t\t\"Apex Legends\"\n}";
        assert_eq!(vdf_values(text, "appid").next().as_deref(), Some("1172470"));
        assert_eq!(vdf_values(text, "installdir").next().as_deref(), Some("Apex Legends"));
        assert!(vdf_values(text, "fehlt").next().is_none());
    }

    #[test]
    fn detects_app_id_from_url_shortcut() {
        let dir = temp_dir("url");
        let file = dir.join("Game.url");
        std::fs::write(&file, "[InternetShortcut]\r\nURL=steam://rungameid/730\r\n").unwrap();
        assert_eq!(detect_steam_app_id(file.to_str().unwrap()), Some(730));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn detects_app_id_from_install_folder() {
        let lib = temp_dir("lib");
        let steamapps = lib.join("steamapps");
        let game_dir = steamapps.join("common").join("Apex Legends");
        std::fs::create_dir_all(&game_dir).unwrap();
        std::fs::write(
            steamapps.join("appmanifest_1172470.acf"),
            "\"AppState\"\n{\n\t\"appid\"\t\t\"1172470\"\n\t\"installdir\"\t\t\"Apex Legends\"\n}",
        )
        .unwrap();
        let exe = game_dir.join("r5apex.exe");
        assert_eq!(detect_steam_app_id(exe.to_str().unwrap()), Some(1172470));
        assert_eq!(detect_steam_app_id("C:\\Games\\Other\\game.exe"), None);
        let _ = std::fs::remove_dir_all(&lib);
    }

    /// Echter Online-Test – läuft nur mit `cargo test -- --ignored` (braucht Internet).
    #[test]
    #[ignore]
    fn live_steam_search_and_download() {
        let hits = search_steam("Apex Legends").unwrap();
        let (id, _) = hits
            .iter()
            .find(|(_, t)| normalize_name(t) == "apexlegends")
            .expect("Apex Legends nicht gefunden");
        assert_eq!(*id, 1172470);
        let bytes = download_steam_cover(*id).unwrap();
        assert!(bytes.len() > 10_000);
        assert_eq!(&bytes[..2], &[0xFF, 0xD8], "kein JPEG");
    }

    /// Echter Test gegen die lokale Steam-Installation (falls vorhanden).
    #[test]
    #[ignore]
    fn live_local_steam_cache() {
        let root = steam_root().expect("Steam nicht installiert");
        let cache = root.join("appcache").join("librarycache");
        let first_id: u32 = std::fs::read_dir(&cache)
            .unwrap()
            .flatten()
            .filter_map(|e| e.file_name().to_str()?.parse().ok())
            .find(|id| local_steam_cover(&root, *id).is_some())
            .expect("kein lokales Cover gefunden");
        println!("Steam: {} · Beispiel-App {first_id}", root.display());
    }

    #[test]
    fn finds_local_cover_in_both_cache_layouts() {
        let root = temp_dir("root");
        let cache = root.join("appcache").join("librarycache");
        std::fs::create_dir_all(cache.join("10").join("abc123")).unwrap();
        std::fs::write(cache.join("10").join("abc123").join(COVER_FILE), b"x").unwrap();
        std::fs::write(cache.join(format!("20_{COVER_FILE}")), b"x").unwrap();
        assert!(local_steam_cover(&root, 10).is_some());
        assert!(local_steam_cover(&root, 20).is_some());
        assert!(local_steam_cover(&root, 30).is_none());
        let _ = std::fs::remove_dir_all(&root);
    }
}
