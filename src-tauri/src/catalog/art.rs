//! Bilder für Spiele, die nicht (nur) in der Bibliothek sind.
//!
//! Eigener Bild-Kanal `dcart://`: Die Oberfläche fragt eine Bildadresse an, DARKCORE lädt sie einmal von einem
//! erlaubten Server und behält sie in einem eigenen, begrenzten Zwischenspeicher (`art-cache`). Der Ordner gehört
//! nicht zum Backup und lässt sich jederzeit löschen.
//! Cover, Hintergrund, Logo und Symbol für Spiele ohne Steam-Seite kommen von SteamGridDB (nur bei genauem Namen).

use super::cache;
use crate::covers::{self, SgdbAccess};
use crate::db::Database;
use crate::error::{AppError, AppResult};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::{Condvar, Mutex};
use std::time::{Duration, SystemTime};
use tauri::http::{header, Response, StatusCode};

const MAX_CACHE_BYTES: u64 = 300 * 1024 * 1024;

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Art {
    pub cover: Option<String>,
    pub hero: Option<String>,
    pub logo: Option<String>,
    pub icon: Option<String>,
}

/// Bilder von SteamGridDB – nur wenn der Name genau passt. Einen Monat gemerkt.
pub fn sgdb(db: &Database, access: &SgdbAccess, names: &[&str]) -> AppResult<Art> {
    let Some(first) = names.iter().find(|n| !n.trim().is_empty()) else { return Ok(Art::default()) };
    let who = if matches!(access, SgdbAccess::Own(_)) { "own" } else { "svc" };
    let key = format!("art:{who}:{}", covers::normalize_name(first));
    // War eine Bildart gerade nicht abrufbar, wird das nur kurz gemerkt statt 30 Tage als „gibt es nicht“
    if let Some((art, at)) = cache::get::<Art>(db, &format!("{key}:teil")) {
        if (0..6 * cache::HOUR).contains(&(cache::now() - at)) {
            return Ok(art);
        }
    }
    let partial = std::cell::RefCell::new(None);
    let result = cache::fetch(db, &key, 30 * cache::DAY, || {
        let complete = std::cell::Cell::new(true);
        let missing = |e: AppError| {
            // Ein 404 vom Cover-Dienst heißt nicht sicher „kein Bild“: Er kann die Bildart auch noch nicht kennen
            if matches!(access, SgdbAccess::Service) || !matches!(e, AppError::NotFound(_)) {
                complete.set(false);
            }
        };
        for name in names.iter().filter(|n| !n.trim().is_empty()) {
            let games = match covers::sgdb_search(access, name) {
                Err(AppError::NotFound(_)) => continue,
                other => other?,
            };
            let Some(game) = covers::sgdb_best_match(&games, name, true) else { continue };
            // Fehlt eine Bildart (oder kennt der Cover-Dienst sie nicht), bleibt sie leer
            let image = |kind: &str| covers::sgdb_images(access, kind, game.id).map_err(missing).ok().and_then(|l| l.into_iter().next());
            let art = Art {
                cover: covers::sgdb_grids(access, game.id).map_err(missing).ok().and_then(|l| l.into_iter().next()).map(|g| g.url),
                hero: image("heroes"),
                logo: image("logos"),
                icon: image("icons"),
            };
            if !complete.get() {
                partial.replace(Some(art));
                return Err(AppError::Network(String::new()));
            }
            return Ok(art);
        }
        Ok(Art::default())
    });
    if let Some(art) = partial.into_inner() {
        cache::put(db, &format!("{key}:teil"), &art)?;
        return Ok(art);
    }
    result.map(|(art, _)| art)
}

// ── Bild-Kanal ───────────────────────────────────────────────

/// Höchstens so viele Bilder gleichzeitig laden
struct Gate {
    free: Mutex<usize>,
    ready: Condvar,
}
static GATE: Gate = Gate { free: Mutex::new(8), ready: Condvar::new() };

fn gated<T>(f: impl FnOnce() -> T) -> T {
    let mut free = GATE.free.lock().unwrap_or_else(|e| e.into_inner());
    while *free == 0 {
        free = GATE.ready.wait(free).unwrap_or_else(|e| e.into_inner());
    }
    *free -= 1;
    drop(free);
    let out = f();
    *GATE.free.lock().unwrap_or_else(|e| e.into_inner()) += 1;
    GATE.ready.notify_one();
    out
}

fn decode(s: &str) -> Option<String> {
    let mut out = Vec::with_capacity(s.len());
    let bytes = s.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            out.push(u8::from_str_radix(s.get(i + 1..i + 3)?, 16).ok()?);
            i += 3;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(out).ok()
}

fn cache_file(dir: &Path, url: &str) -> PathBuf {
    use sha2::{Digest, Sha256};
    let hash = Sha256::digest(url.as_bytes()).iter().take(16).fold(String::new(), |s, b| s + &format!("{b:02x}"));
    dir.join(hash)
}

fn mime(bytes: &[u8]) -> Option<&'static str> {
    match bytes {
        [0x89, b'P', b'N', b'G', ..] => Some("image/png"),
        [0xFF, 0xD8, 0xFF, ..] => Some("image/jpeg"),
        [b'G', b'I', b'F', b'8', ..] => Some("image/gif"),
        _ if bytes.len() > 12 && &bytes[..4] == b"RIFF" && &bytes[8..12] == b"WEBP" => Some("image/webp"),
        _ => None,
    }
}

fn empty(code: StatusCode) -> Response<Vec<u8>> {
    Response::builder().status(code).body(Vec::new()).expect("gültige Antwort")
}

/// Beantwortet `dcart://localhost/<kodierte Bildadresse>`: aus dem Zwischenspeicher oder einmalig vom Server.
pub fn respond(dir: &Path, uri_path: &str) -> Response<Vec<u8>> {
    let Some(url) = decode(uri_path.trim_start_matches('/')).filter(|u| covers::allowed_image_host(u)) else {
        return empty(StatusCode::BAD_REQUEST);
    };
    let file = cache_file(dir, &url);
    let cached = std::fs::read(&file).ok().filter(|b| mime(b).is_some());
    let bytes = match cached {
        Some(b) => b,
        None => match gated(|| covers::download_image(&url)) {
            Ok((b, _)) if mime(&b).is_some() => {
                let _ = std::fs::create_dir_all(dir).and_then(|_| std::fs::write(&file, &b));
                b
            }
            Ok(_) => return empty(StatusCode::UNSUPPORTED_MEDIA_TYPE),
            Err(_) => return empty(StatusCode::BAD_GATEWAY),
        },
    };
    Response::builder()
        .header(header::CONTENT_TYPE, mime(&bytes).unwrap_or("image/jpeg"))
        .header(header::CACHE_CONTROL, "max-age=604800")
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .body(bytes)
        .unwrap_or_else(|_| empty(StatusCode::INTERNAL_SERVER_ERROR))
}

/// Zwischenspeicher begrenzen: die ältesten Bilder zuerst weg, bis er wieder deutlich kleiner ist.
pub fn trim(dir: &Path, max: u64) -> usize {
    let Ok(entries) = std::fs::read_dir(dir) else { return 0 };
    let mut files: Vec<(SystemTime, u64, PathBuf)> = entries
        .flatten()
        .filter_map(|e| {
            let m = e.metadata().ok().filter(|m| m.is_file())?;
            Some((m.modified().unwrap_or(SystemTime::UNIX_EPOCH), m.len(), e.path()))
        })
        .collect();
    let mut total: u64 = files.iter().map(|f| f.1).sum();
    if total <= max {
        return 0;
    }
    files.sort();
    let mut removed = 0;
    for (_, size, path) in files {
        if total <= max / 4 * 3 {
            break;
        }
        if std::fs::remove_file(path).is_ok() {
            total -= size;
            removed += 1;
        }
    }
    removed
}

pub fn trim_in_background(dir: PathBuf) {
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(40));
        trim(&dir, MAX_CACHE_BYTES);
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("dc-art-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn serves_cached_images_and_refuses_other_hosts() {
        let d = tmp("serve");
        let url = "https://shared.akamai.steamstatic.com/a/b.jpg?t=1";
        std::fs::write(cache_file(&d, url), [0xFF, 0xD8, 0xFF, 1]).unwrap();
        let r = respond(&d, "/https%3A%2F%2Fshared.akamai.steamstatic.com%2Fa%2Fb.jpg%3Ft%3D1");
        assert_eq!((r.status(), r.headers()[header::CONTENT_TYPE].to_str().unwrap()), (StatusCode::OK, "image/jpeg"));
        for bad in ["/https%3A%2F%2Fevil.com%2Fx.jpg", "/file%3A%2F%2F%2FC%3A%2Fx", "/%zz", "/", "/http%3A%2F%2Fshared.akamai.steamstatic.com%2Fx"] {
            assert_eq!(respond(&d, bad).status(), StatusCode::BAD_REQUEST, "{bad}");
        }
        let _ = std::fs::remove_dir_all(d);
    }

    #[test]
    fn the_cache_stays_small() {
        let d = tmp("trim");
        for i in 0..10 {
            std::fs::write(d.join(i.to_string()), vec![0u8; 100]).unwrap();
        }
        assert_eq!(trim(&d, 1000), 0);
        assert_eq!(trim(&d, 900), 4);
        assert_eq!(std::fs::read_dir(&d).unwrap().count(), 6);
        let _ = std::fs::remove_dir_all(d);
    }
}
