//! Schriftarten fürs Customization Studio: installierte Windows-Schriften auflisten und eigene
//! Schriftdateien (TTF, OTF, WOFF, WOFF2) im DARKCORE-Datenordner „fonts“ ablegen.
//!
//! Eigene Schriften werden NICHT in Windows installiert – DARKCORE lädt sie nur für die eigene Oberfläche.
//! Das Frontend bekommt die Datei als Bytes (keine Datei-URL nötig).

use crate::error::{AppError, AppResult};
use crate::paths::AppPaths;
use serde::Serialize;
use std::path::{Path, PathBuf};
use tauri::State;

const MAX_BYTES: u64 = 15 * 1024 * 1024;
const MAX_FONTS: usize = 20;
const EXTENSIONS: [&str; 4] = ["ttf", "otf", "woff", "woff2"];

/// Wörter am Ende eines Registry-Namens, die nur Fett/Kursiv beschreiben („Arial Bold Italic“ → „Arial“).
/// Andere Schnitte wie „Arial Black“ oder „Segoe UI Light“ sind unter Windows eigene Familien und bleiben stehen.
/// Deutsche Windows-Versionen tragen „Fett“, „Kursiv“ und „Standard“ ein.
const STYLE_WORDS: [&str; 8] = ["regular", "bold", "italic", "oblique", "bolditalic", "fett", "kursiv", "standard"];

/// Familiennamen aus einem Eintrag unter `HKLM\…\Windows NT\CurrentVersion\Fonts` lesen,
/// z. B. „Segoe UI Semibold Italic (TrueType)“ → „Segoe UI“, „Cambria & Cambria Math (TrueType)“ → beide.
pub fn families_from_registry(name: &str) -> Vec<String> {
    let base = name.split(" (").next().unwrap_or(name);
    base.split(" & ")
        .filter_map(|part| {
            let mut words: Vec<&str> = part.split_whitespace().collect();
            while words.len() > 1 && words.last().is_some_and(|w| STYLE_WORDS.contains(&w.to_lowercase().as_str())) {
                words.pop();
            }
            let family = words.join(" ");
            (!family.is_empty() && !family.starts_with('@')).then_some(family)
        })
        .collect()
}

#[cfg(windows)]
fn registry_fonts() -> Vec<String> {
    use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};
    use winreg::RegKey;
    let mut out = Vec::new();
    for root in [HKEY_LOCAL_MACHINE, HKEY_CURRENT_USER] {
        let Ok(key) = RegKey::predef(root).open_subkey("SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts") else {
            continue;
        };
        for (name, value) in key.enum_values().flatten() {
            // Alte Bitmap-Schriften (.fon) lassen sich in der Oberfläche nicht nutzen
            if value.to_string().to_lowercase().trim_end_matches('"').ends_with(".fon") {
                continue;
            }
            out.extend(families_from_registry(&name));
        }
    }
    out
}

#[cfg(not(windows))]
fn registry_fonts() -> Vec<String> {
    Vec::new()
}

/// Installierte Windows-Schriften (Familiennamen, alphabetisch, ohne Doppelte).
#[tauri::command]
pub fn list_system_fonts() -> Vec<String> {
    let mut fonts = registry_fonts();
    fonts.sort_by_key(|f| f.to_lowercase());
    fonts.dedup_by(|a, b| a.eq_ignore_ascii_case(b));
    fonts
}

// ── Eigene Schriftdateien ────────────────────────────────────

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomFont {
    pub file: String,
    pub size: u64,
}

fn fonts_dir(paths: &AppPaths) -> AppResult<PathBuf> {
    let dir = paths.data_dir.join("fonts");
    std::fs::create_dir_all(&dir)?;
    Ok(dir)
}

/// Erkennt eine Schriftdatei an den ersten Bytes (TrueType, OpenType, WOFF, WOFF2, Font-Sammlung).
pub fn is_font(bytes: &[u8]) -> bool {
    matches!(bytes.get(..4), Some([0, 1, 0, 0] | b"true" | b"OTTO" | b"wOFF" | b"wOF2"))
}

/// Nur ein einfacher Dateiname aus unserem Ordner – kein Pfad, kein „..“.
fn safe_name(file: &str) -> AppResult<&str> {
    let ok = !file.is_empty()
        && file.len() <= 120
        && !file.contains(['/', '\\', ':'])
        && !file.starts_with('.')
        && Path::new(file)
            .extension()
            .and_then(|e| e.to_str())
            .is_some_and(|e| EXTENSIONS.contains(&e.to_ascii_lowercase().as_str()));
    ok.then_some(file).ok_or_else(|| AppError::Invalid(tr!("Ungültiger Schriftname", "Invalid font name").into()))
}

/// Dateiname aus dem Original bilden: nur Buchstaben, Ziffern, Leer-, Binde- und Unterstrich.
pub fn clean_file_name(stem: &str, ext: &str) -> String {
    let s: String = stem
        .chars()
        .map(|c| if c.is_alphanumeric() || matches!(c, ' ' | '-' | '_') { c } else { '_' })
        .take(60)
        .collect();
    let s = s.trim();
    format!("{}.{ext}", if s.is_empty() { tr!("Schrift", "Font") } else { s })
}

#[tauri::command]
pub fn list_custom_fonts(paths: State<'_, AppPaths>) -> AppResult<Vec<CustomFont>> {
    let dir = fonts_dir(&paths)?;
    let mut out: Vec<CustomFont> = std::fs::read_dir(dir)?
        .flatten()
        .filter_map(|e| {
            let file = e.file_name().to_string_lossy().to_string();
            safe_name(&file).ok()?;
            Some(CustomFont { size: e.metadata().map(|m| m.len()).unwrap_or(0), file })
        })
        .collect();
    out.sort_by_key(|f| f.file.to_lowercase());
    Ok(out)
}

/// Schriftdatei prüfen und in den Ordner „fonts“ kopieren. Gibt den gespeicherten Dateinamen zurück.
#[tauri::command]
pub fn import_font(paths: State<'_, AppPaths>, source: String) -> AppResult<String> {
    import_into(&fonts_dir(&paths)?, Path::new(source.trim().trim_matches('"')))
}

pub fn import_into(dir: &Path, src: &Path) -> AppResult<String> {
    let ext = src
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_ascii_lowercase)
        .filter(|e| EXTENSIONS.contains(&e.as_str()))
        .ok_or_else(|| AppError::Invalid(tr!("Erlaubt sind Schriftdateien: TTF, OTF, WOFF, WOFF2", "Allowed font files: TTF, OTF, WOFF, WOFF2").into()))?;
    let meta = std::fs::metadata(src)?;
    if meta.len() > MAX_BYTES {
        return Err(AppError::Invalid(tr!("Die Schriftdatei ist größer als 15 MB", "The font file is larger than 15 MB").into()));
    }
    let bytes = std::fs::read(src)?;
    if !is_font(&bytes) {
        return Err(AppError::Invalid(tr!("Die Datei ist keine gültige Schriftdatei", "The file is not a valid font file").into()));
    }
    let existing = std::fs::read_dir(dir)?.flatten().count();
    let stem = src.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
    let mut file = clean_file_name(&stem, &ext);
    // Gleiche Datei schon vorhanden → wiederverwenden; sonst eindeutigen Namen wählen
    let mut n = 2;
    while dir.join(&file).exists() {
        if std::fs::read(dir.join(&file)).ok().as_deref() == Some(bytes.as_slice()) {
            return Ok(file);
        }
        file = clean_file_name(&format!("{stem} {n}"), &ext);
        n += 1;
    }
    if existing >= MAX_FONTS {
        return Err(AppError::Invalid(trf!("Höchstens {MAX_FONTS} eigene Schriften – bitte erst eine entfernen", "No more than {MAX_FONTS} custom fonts – please remove one first")));
    }
    std::fs::write(dir.join(&file), &bytes)?;
    Ok(file)
}

/// Schriftdatei für die Oberfläche laden (als Bytes).
#[tauri::command]
pub fn read_custom_font(paths: State<'_, AppPaths>, file: String) -> AppResult<tauri::ipc::Response> {
    let path = fonts_dir(&paths)?.join(safe_name(&file)?);
    if !path.is_file() {
        return Err(AppError::NotFound(trf!("Schrift {file}", "Font {file}")));
    }
    Ok(tauri::ipc::Response::new(std::fs::read(path)?))
}

#[tauri::command]
pub fn delete_custom_font(paths: State<'_, AppPaths>, file: String) -> AppResult<()> {
    let path = fonts_dir(&paths)?.join(safe_name(&file)?);
    if path.is_file() {
        std::fs::remove_file(path)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_family_names_from_registry_entries() {
        assert_eq!(families_from_registry("Segoe UI Semibold Italic (TrueType)"), vec!["Segoe UI Semibold"]);
        assert_eq!(families_from_registry("Segoe UI Bold Italic (TrueType)"), vec!["Segoe UI"]);
        assert_eq!(families_from_registry("Arial Bold (TrueType)"), vec!["Arial"]);
        assert_eq!(families_from_registry("Bahnschrift (TrueType)"), vec!["Bahnschrift"]);
        assert_eq!(families_from_registry("Cambria & Cambria Math (TrueType)"), vec!["Cambria", "Cambria Math"]);
        assert_eq!(families_from_registry("Arial Black (TrueType)"), vec!["Arial Black"]);
        assert_eq!(families_from_registry("Bold (TrueType)"), vec!["Bold"]);
        assert_eq!(families_from_registry("Bodoni MT Condensed Fett Kursiv (TrueType)"), vec!["Bodoni MT Condensed"]);
        assert_eq!(families_from_registry("Berlin Sans FB Demi Fett (TrueType)"), vec!["Berlin Sans FB Demi"]);
    }

    #[test]
    fn recognises_font_files() {
        assert!(is_font(&[0, 1, 0, 0, 9]));
        assert!(is_font(b"OTTO...."));
        assert!(is_font(b"wOF2...."));
        assert!(!is_font(b"MZ\x90\x00"));
        assert!(!is_font(b"ab"));
    }

    #[test]
    fn rejects_paths_as_names() {
        assert!(safe_name("MeineSchrift.ttf").is_ok());
        for bad in ["..\\x.ttf", "a/b.ttf", "C:x.ttf", ".hidden.ttf", "virus.exe", ""] {
            assert!(safe_name(bad).is_err(), "{bad}");
        }
        assert_eq!(clean_file_name("Cool<Font>*", "otf"), "Cool_Font__.otf");
        assert_eq!(clean_file_name("", "ttf"), "Schrift.ttf");
    }

    #[test]
    fn imports_only_real_fonts_and_reuses_duplicates() {
        let base = std::env::temp_dir().join(format!("dc-fonts-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        let (src, dir) = (base.join("src"), base.join("fonts"));
        std::fs::create_dir_all(&src).unwrap();
        std::fs::create_dir_all(&dir).unwrap();
        let font = src.join("Mein Font.ttf");
        std::fs::write(&font, [0u8, 1, 0, 0, 1, 2, 3]).unwrap();
        assert_eq!(import_into(&dir, &font).unwrap(), "Mein Font.ttf");
        assert_eq!(import_into(&dir, &font).unwrap(), "Mein Font.ttf"); // gleiche Datei → kein Duplikat
        std::fs::write(&font, [0u8, 1, 0, 0, 9, 9]).unwrap();
        assert_eq!(import_into(&dir, &font).unwrap(), "Mein Font 2.ttf");
        let fake = src.join("fake.ttf");
        std::fs::write(&fake, b"MZ not a font").unwrap();
        assert!(import_into(&dir, &fake).is_err());
        let exe = src.join("x.exe");
        std::fs::write(&exe, [0u8, 1, 0, 0]).unwrap();
        assert!(import_into(&dir, &exe).is_err());
        let _ = std::fs::remove_dir_all(base);
    }
}

#[cfg(test)]
mod live {
    /// Echte Schriftliste dieses PCs: `cargo test live_fonts -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn live_fonts() {
        let fonts = super::list_system_fonts();
        println!("{} Schriften: {}", fonts.len(), fonts.join(" | "));
    }
}
