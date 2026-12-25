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

// Der Cover-Dienst erkennt die App am Präfix „DARKCORE/“.
const USER_AGENT: &str = concat!("DARKCORE/", env!("CARGO_PKG_VERSION"));
const TIMEOUT: Duration = Duration::from_secs(12);
const MAX_IMAGE_BYTES: u64 = 15 * 1024 * 1024;
const COVER_FILE: &str = "library_600x900.jpg";

/// Ein Cover-Vorschlag für die Auswahl im Formular.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CoverCandidate {
    /// Eindeutige Kennung innerhalb der Liste, z. B. "steam:730" oder "sgdb:12345".
    pub key: String,
    /// "steam" oder "steamgriddb"
    pub source: &'static str,
    pub title: String,
    /// Vorschaubild für die Anzeige.
    pub preview_url: String,
    /// Steam-App-ID (nur Quelle "steam").
    pub app_id: Option<u32>,
    /// Bildadresse zum Herunterladen (nur Quelle "steamgriddb").
    pub download_url: Option<String>,
    /// true = auf diesem PC installiert (Treffer über den EXE-Pfad).
    pub installed: bool,
}

impl CoverCandidate {
    pub fn steam(app_id: u32, title: String, installed: bool) -> Self {
        Self {
            key: format!("steam:{app_id}"),
            source: "steam",
            title,
            preview_url: cdn_cover_url(app_id),
            app_id: Some(app_id),
            download_url: None,
            installed,
        }
    }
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

/// Liest alle Werte zu `"key"` aus einer Valve-KeyValues-Datei (.acf/.vdf).
pub fn vdf_values<'a>(text: &'a str, key: &'a str) -> impl Iterator<Item = String> + 'a {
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
    // Direkter Steam-Link (z. B. vom Spiele-Scanner): steam://rungameid/730
    if let Some(rest) = exe_path.trim().to_ascii_lowercase().strip_prefix("steam://rungameid/") {
        let digits: String = rest.chars().take_while(char::is_ascii_digit).collect();
        return digits.parse().ok();
    }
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

pub(crate) fn agent() -> ureq::Agent {
    ureq::AgentBuilder::new().timeout(TIMEOUT).user_agent(USER_AGENT).build()
}

pub(crate) fn network_error(e: ureq::Error) -> AppError {
    match e {
        ureq::Error::Status(code, _) => AppError::Network(trf!("Server antwortet mit Status {code}", "Server responded with status {code}")),
        ureq::Error::Transport(t) => AppError::Network(trf!("Keine Verbindung ({})", "No connection ({})", t.kind())),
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
        .map_err(|e| AppError::Network(trf!("Ungültige Antwort: {e}", "Invalid response: {e}")))?;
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
        ureq::Error::Status(404, _) => AppError::NotFound(tr!("Für dieses Spiel gibt es bei Steam kein Hochformat-Cover", "Steam has no portrait cover for this game").into()),
        other => network_error(other),
    })?;
    if !response.content_type().starts_with("image/") {
        return Err(AppError::Network(tr!("Antwort ist kein Bild", "Response is not an image").into()));
    }
    let mut bytes = Vec::new();
    response
        .into_reader()
        .take(MAX_IMAGE_BYTES + 1)
        .read_to_end(&mut bytes)?;
    if bytes.len() as u64 > MAX_IMAGE_BYTES {
        return Err(AppError::Invalid(tr!("Bild ist größer als 15 MB", "Image is larger than 15 MB").into()));
    }
    Ok(bytes)
}

// ── SteamGridDB (optional, eigener API-Schlüssel) ────────────

const SGDB_BASE: &str = "https://www.steamgriddb.com/api/v2";
/// DARKCORE-Cover-Dienst: leitet an SteamGridDB weiter (mit dem Schlüssel des Entwicklers) und speichert
/// Antworten zwischen. Nutzer brauchen so keinen eigenen Schlüssel. Quellcode: `cover-service/`.
pub const COVER_SERVICE_BASE: &str = "https://darkcore-cover-service.vercel.app/v2";

/// Wie DARKCORE SteamGridDB erreicht.
#[derive(Debug, Clone)]
pub enum SgdbAccess {
    /// Eigener API-Schlüssel des Nutzers: direkt zu SteamGridDB.
    Own(String),
    /// Über den DARKCORE-Cover-Dienst (Standard).
    Service,
}

#[derive(Deserialize)]
struct SgdbResponse<T> {
    #[serde(default)]
    success: bool,
    data: Option<T>,
    #[serde(default)]
    errors: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SgdbGame {
    pub id: u64,
    pub name: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SgdbGrid {
    pub id: u64,
    pub url: String,
    pub thumb: String,
}

/// Führt eine SteamGridDB-Anfrage aus und entpackt die Antwort `{ success, data, errors }`.
fn sgdb_get<T: serde::de::DeserializeOwned>(access: &SgdbAccess, path: &str, query: &[(&str, &str)]) -> AppResult<T> {
    let mut req = match access {
        SgdbAccess::Own(key) => {
            let mut r = agent()
                .get(&format!("{SGDB_BASE}{path}"))
                .set("Authorization", &format!("Bearer {}", key.trim()));
            for (k, v) in query {
                r = r.query(k, v);
            }
            r
        }
        // Der Dienst setzt die Filter selbst. Ohne Parameter bleibt die Adresse gleich → Zwischenspeicher greift.
        SgdbAccess::Service => agent().get(&format!("{COVER_SERVICE_BASE}{path}")),
    };
    req = req.set("Accept", "application/json");
    let who = match access {
        SgdbAccess::Own(_) => "SteamGridDB",
        SgdbAccess::Service => tr!("Cover-Dienst", "cover service"),
    };
    let response = match req.call() {
        Ok(r) => r,
        // Fehlerantworten enthalten ebenfalls JSON mit einer Begründung.
        Err(ureq::Error::Status(code, r)) => {
            let reason = r
                .into_json::<SgdbResponse<serde_json::Value>>()
                .ok()
                .map(|b| b.errors.join(", "))
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| trf!("Status {code}", "Status {code}"));
            return Err(match (code, access) {
                (401 | 403, SgdbAccess::Own(_)) => AppError::Invalid(trf!("SteamGridDB-Schlüssel ungültig ({reason})", "SteamGridDB key invalid ({reason})")),
                (404, _) => AppError::NotFound(format!("{who}: {reason}")),
                _ => AppError::Network(format!("{who}: {reason}")),
            });
        }
        Err(e) => return Err(network_error(e)),
    };
    let body: SgdbResponse<T> = response
        .into_json()
        .map_err(|e| AppError::Network(trf!("Ungültige Antwort vom {who}: {e}", "Invalid response from {who}: {e}")))?;
    match body.data {
        Some(data) if body.success => Ok(data),
        _ => Err(AppError::Network(format!("{who}: {}", body.errors.join(", ")))),
    }
}

/// Prüft, ob ein API-Schlüssel gültig ist.
pub fn sgdb_check_key(key: &str) -> AppResult<()> {
    let key = key.trim();
    if key.is_empty() || key.len() > 200 || !key.chars().all(|c| c.is_ascii_alphanumeric()) {
        return Err(AppError::Invalid(tr!("Der Schlüssel darf nur Buchstaben und Ziffern enthalten", "The key may only contain letters and digits").into()));
    }
    sgdb_get::<Vec<SgdbGame>>(&SgdbAccess::Own(key.to_string()), "/search/autocomplete/test", &[]).map(|_| ())
}

pub fn sgdb_search(access: &SgdbAccess, term: &str) -> AppResult<Vec<SgdbGame>> {
    let term = term.trim();
    if term.is_empty() {
        return Ok(Vec::new());
    }
    // Pfadsegment sicher kodieren (Leerzeichen, Sonderzeichen …)
    let encoded: String = term
        .bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect();
    sgdb_get(access, &format!("/search/autocomplete/{encoded}"), &[])
}

/// Hochformat-Cover (600×900 bzw. 342×482), nur statische Bilder, ohne NSFW/Humor.
pub fn sgdb_grids(access: &SgdbAccess, game_id: u64) -> AppResult<Vec<SgdbGrid>> {
    sgdb_get(
        access,
        &format!("/grids/game/{game_id}"),
        &[
            ("dimensions", "600x900,342x482"),
            ("types", "static"),
            ("nsfw", "false"),
            ("humor", "false"),
        ],
    )
}

/// Weitere Bilder eines Spiels: `heroes` (Hintergrund), `logos` oder `icons`. Rückgabe: Bildadressen.
/// Der Cover-Dienst kennt sie erst ab seiner nächsten Version – bis dahin antwortet er „nicht gefunden“.
pub fn sgdb_images(access: &SgdbAccess, kind: &str, game_id: u64) -> AppResult<Vec<String>> {
    let list: Vec<SgdbGrid> =
        sgdb_get(access, &format!("/{kind}/game/{game_id}"), &[("types", "static"), ("nsfw", "false"), ("humor", "false")])?;
    Ok(list.into_iter().map(|i| if kind == "icons" { i.thumb } else { i.url }).collect())
}

/// Findet das passende SteamGridDB-Spiel: exakter Name bevorzugt, sonst (falls erlaubt) der erste Treffer.
pub fn sgdb_best_match(games: &[SgdbGame], name: &str, exact_only: bool) -> Option<SgdbGame> {
    let wanted = normalize_name(name);
    games
        .iter()
        .find(|g| normalize_name(&g.name) == wanted)
        .or_else(|| if exact_only { None } else { games.first() })
        .cloned()
}

/// Erlaubte Bild-Server für Downloads (Schutz: Frontend kann keine beliebigen Adressen abrufen lassen).
pub(crate) fn allowed_image_host(url: &str) -> bool {
    let Some(rest) = url.strip_prefix("https://") else { return false };
    let host = rest.split(['/', '?', '#']).next().unwrap_or("").to_ascii_lowercase();
    host == "steamgriddb.com"
        || host.ends_with(".steamgriddb.com")
        || host == "s3.amazonaws.com"
        || host == "cdn.cloudflare.steamstatic.com"
        || host == "shared.akamai.steamstatic.com"
        // Mod-Symbole
        || host == "cdn.modrinth.com"
}

/// Lädt ein Bild von einem erlaubten Server. Gibt Bytes + Dateiendung zurück.
pub fn download_image(url: &str) -> AppResult<(Vec<u8>, &'static str)> {
    if !allowed_image_host(url) {
        return Err(AppError::Invalid(tr!("Bildquelle nicht erlaubt", "Image source not allowed").into()));
    }
    let response = agent().get(url).call().map_err(network_error)?;
    let ext = match response.content_type() {
        "image/png" => "png",
        "image/jpeg" | "image/jpg" => "jpg",
        "image/webp" => "webp",
        "image/gif" => "gif",
        other => return Err(AppError::Network(trf!("Unerwarteter Dateityp: {other}", "Unexpected file type: {other}"))),
    };
    let mut bytes = Vec::new();
    response
        .into_reader()
        .take(MAX_IMAGE_BYTES + 1)
        .read_to_end(&mut bytes)?;
    if bytes.len() as u64 > MAX_IMAGE_BYTES {
        return Err(AppError::Invalid(tr!("Bild ist größer als 15 MB", "Image is larger than 15 MB").into()));
    }
    Ok((bytes, ext))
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
    fn only_known_image_hosts_are_allowed() {
        assert!(allowed_image_host("https://cdn2.steamgriddb.com/grid/abc.png"));
        assert!(allowed_image_host("https://s3.amazonaws.com/steamgriddb/grid/abc.png"));
        assert!(!allowed_image_host("http://cdn2.steamgriddb.com/grid/abc.png"));
        assert!(!allowed_image_host("https://evil.com/steamgriddb.com.png"));
        assert!(!allowed_image_host("https://steamgriddb.com.evil.com/x.png"));
        assert!(!allowed_image_host("file:///C:/Windows/win.ini"));
    }

    #[test]
    fn sgdb_match_prefers_exact_name() {
        let games = vec![
            SgdbGame { id: 1, name: "Valorant Fan Edition".into() },
            SgdbGame { id: 2, name: "VALORANT".into() },
        ];
        assert_eq!(sgdb_best_match(&games, "Valorant", true).map(|g| g.id), Some(2));
        assert_eq!(sgdb_best_match(&games, "Unbekannt", true).map(|g| g.id), None);
        assert_eq!(sgdb_best_match(&games, "Unbekannt", false).map(|g| g.id), Some(1));
    }

    #[test]
    fn rejects_malformed_keys_without_network() {
        assert!(matches!(sgdb_check_key(""), Err(AppError::Invalid(_))));
        assert!(matches!(sgdb_check_key("abc def"), Err(AppError::Invalid(_))));
    }

    /// Live: falscher Schlüssel muss als ungültig erkannt werden.
    #[test]
    #[ignore]
    fn live_sgdb_rejects_wrong_key() {
        assert!(matches!(sgdb_check_key("00000000000000000000000000000000"), Err(AppError::Invalid(_))));
    }

    /// Live über den Cover-Dienst: `cargo test live_cover_service -- --ignored`
    #[test]
    #[ignore = "braucht Internet"]
    fn live_cover_service() {
        // Ohne eigenen Schlüssel über den DARKCORE-Cover-Dienst (auch mit Leerzeichen im Namen)
        let games = sgdb_search(&SgdbAccess::Service, "Counter-Strike 2").unwrap();
        let game = sgdb_best_match(&games, "Counter-Strike 2", false).expect("nichts gefunden");
        let grids = sgdb_grids(&SgdbAccess::Service, game.id).unwrap();
        assert!(!grids.is_empty());
        let (bytes, ext) = download_image(&grids[0].url).unwrap();
        println!("{}: {} Cover, erstes {} KB ({ext})", game.name, grids.len(), bytes.len() / 1024);
    }

    /// Live mit echtem Schlüssel: `set STEAMGRIDDB_KEY=…` und `cargo test live_sgdb_real -- --ignored`
    #[test]
    #[ignore = "braucht Internet und STEAMGRIDDB_KEY"]
    fn live_sgdb_real_key() {
        let key = std::env::var("STEAMGRIDDB_KEY").expect("STEAMGRIDDB_KEY nicht gesetzt");
        sgdb_check_key(&key).unwrap();
        let access = SgdbAccess::Own(key);
        let games = sgdb_search(&access, "Valorant").unwrap();
        let game = sgdb_best_match(&games, "Valorant", true).expect("Valorant nicht gefunden");
        let grids = sgdb_grids(&access, game.id).unwrap();
        assert!(!grids.is_empty());
        let (bytes, ext) = download_image(&grids[0].url).unwrap();
        println!("Valorant: {} Cover, erstes {} KB ({ext}), Vorschau-Host: {}", grids.len(), bytes.len() / 1024, grids[0].thumb);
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

// ── Künstlerbilder (Modul Musik) ────────────────────────────

/// Profilbild eines Künstlers von Deezer (öffentliche Schnittstelle, ohne Konto und Schlüssel).
/// Nur ein Treffer mit (fast) gleichem Namen zählt; Deezers Platzhalterbild wird ignoriert.
pub fn deezer_artist_image(artist: &str) -> AppResult<Option<Vec<u8>>> {
    let json: serde_json::Value = agent()
        .get("https://api.deezer.com/search/artist")
        .query("q", artist)
        .query("limit", "5")
        .call()
        .map_err(network_error)?
        .into_json()
        .map_err(|e| AppError::Network(e.to_string()))?;
    let Some(url) = pick_deezer_artist(&json, artist) else { return Ok(None) };
    let mut bytes = Vec::new();
    agent()
        .get(&url)
        .call()
        .map_err(network_error)?
        .into_reader()
        .take(5_000_000)
        .read_to_end(&mut bytes)
        .map_err(|e| AppError::Network(e.to_string()))?;
    Ok((bytes.starts_with(&[0xFF, 0xD8]) || bytes.starts_with(&[0x89, b'P', b'N', b'G'])).then_some(bytes))
}

/// Passenden Künstler aus der Deezer-Antwort wählen (Name ohne Satzzeichen vergleichen).
pub fn pick_deezer_artist(json: &serde_json::Value, artist: &str) -> Option<String> {
    let norm = |s: &str| s.chars().filter(|c| c.is_alphanumeric()).flat_map(char::to_lowercase).collect::<String>();
    let wanted = norm(artist);
    json.get("data")?.as_array()?.iter().find_map(|a| {
        let name = a.get("name")?.as_str()?;
        let url = a.get("picture_medium")?.as_str()?;
        // Platzhalter ohne Bild: „/images/artist//…“
        (norm(name) == wanted && !url.contains("/artist//") && url.starts_with("https://")).then(|| url.to_string())
    })
}

#[cfg(test)]
mod deezer_tests {
    use super::pick_deezer_artist;

    #[test]
    fn picks_only_a_matching_artist_with_a_real_picture() {
        let json: serde_json::Value = serde_json::from_str(
            r#"{"data":[
                {"name":"Bring Me the Horizon","picture_medium":"https://cdn-images.dzcdn.net/images/artist/d159/250x250.jpg"},
                {"name":"Sleep Token","picture_medium":"https://cdn-images.dzcdn.net/images/artist/530a/250x250.jpg"},
                {"name":"Leer","picture_medium":"https://cdn-images.dzcdn.net/images/artist//250x250.jpg"}]}"#,
        )
        .unwrap();
        assert_eq!(pick_deezer_artist(&json, "sleep token").as_deref(), Some("https://cdn-images.dzcdn.net/images/artist/530a/250x250.jpg"));
        assert_eq!(pick_deezer_artist(&json, "Leer"), None, "Platzhalter ohne Bild");
        assert_eq!(pick_deezer_artist(&json, "Jutes"), None, "kein passender Name");
    }
}

#[cfg(test)]
mod deezer_live {
    /// Echt laden: `cargo test live_deezer -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn live_deezer() {
        for a in ["Sleep Token", "Jutes", "VINTA", "Gibtsnichtxyz123"] {
            let r = super::deezer_artist_image(a);
            println!("{a}: {:?}", r.map(|o| o.map(|b| b.len())));
        }
    }
}
