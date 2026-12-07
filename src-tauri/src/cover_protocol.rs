//! Eigener Bild-Kanal für Cover: `dccover://localhost/<datei>` (unter Windows `http://dccover.localhost/<datei>`).
//!
//! Warum nicht Tauris `asset:`-Protokoll? Dessen Freigabe-Regeln vergleichen unter Windows den aufgelösten
//! Pfad (`\\?\C:\…`) und lehnten in der installierten Version vorhandene Cover mit 403 ab. Dieser Kanal ist
//! einfacher und strenger: Er liefert **nur** Bilddateien direkt aus dem Cover-Ordner, sonst nichts.

use std::path::Path;

use tauri::http::{header, Response, StatusCode};

/// Nur einfache Dateinamen wie `3f2a….png` – keine Ordner, keine `..`, keine fremden Endungen.
pub fn mime_for(name: &str) -> Option<&'static str> {
    let valid = !name.is_empty()
        && name.len() <= 100
        && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.')
        && !name.starts_with('.');
    if !valid {
        return None;
    }
    match name.rsplit_once('.')?.1.to_ascii_lowercase().as_str() {
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "webp" => Some("image/webp"),
        "gif" => Some("image/gif"),
        _ => None,
    }
}

fn status(code: StatusCode) -> Response<Vec<u8>> {
    Response::builder().status(code).body(Vec::new()).expect("gültige Antwort")
}

/// Beantwortet eine Anfrage. `uri_path` ist der Pfad der Adresse (z. B. `/abc.png`).
pub fn respond(covers_dir: &Path, uri_path: &str) -> Response<Vec<u8>> {
    let name = uri_path.trim_start_matches('/');
    let Some(mime) = mime_for(name) else { return status(StatusCode::BAD_REQUEST) };
    match std::fs::read(covers_dir.join(name)) {
        Ok(bytes) => Response::builder()
            .header(header::CONTENT_TYPE, mime)
            // Dateinamen sind eindeutig (UUID) → Inhalt ändert sich nie, darf zwischengespeichert werden.
            .header(header::CACHE_CONTROL, "max-age=31536000, immutable")
            // Die Oberfläche darf die Pixel lesen (Akzentfarbe aus dem Album-Cover). Es sind nur Bilder.
            .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
            .body(bytes)
            .unwrap_or_else(|_| status(StatusCode::INTERNAL_SERVER_ERROR)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => status(StatusCode::NOT_FOUND),
        Err(_) => status(StatusCode::INTERNAL_SERVER_ERROR),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_only_plain_image_names() {
        assert_eq!(mime_for("3f2a-9c.png"), Some("image/png"));
        assert_eq!(mime_for("a.JPG"), Some("image/jpeg"));
        assert_eq!(mime_for("../darkcore.db"), None);
        assert_eq!(mime_for("..\\x.png"), None);
        assert_eq!(mime_for("sub/x.png"), None);
        assert_eq!(mime_for("C:x.png"), None);
        assert_eq!(mime_for(".png"), None);
        assert_eq!(mime_for("darkcore.db"), None);
        assert_eq!(mime_for(""), None);
    }

    #[test]
    fn serves_existing_cover_and_rejects_the_rest() {
        let dir = std::env::temp_dir().join(format!("dc-cover-proto-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("abc.png"), b"PNG").unwrap();
        let ok = respond(&dir, "/abc.png");
        assert_eq!(ok.status(), StatusCode::OK);
        assert_eq!(ok.body(), b"PNG");
        assert_eq!(ok.headers()[header::CONTENT_TYPE], "image/png");
        assert_eq!(ok.headers()[header::ACCESS_CONTROL_ALLOW_ORIGIN], "*");
        assert_eq!(respond(&dir, "/fehlt.png").status(), StatusCode::NOT_FOUND);
        assert_eq!(respond(&dir, "/../secret.png").status(), StatusCode::BAD_REQUEST);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
