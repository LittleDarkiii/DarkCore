//! Archive sicher entpacken (ZIP, 7Z, RAR).
//!
//! - Jeder Pfad im Archiv wird geprüft. Ein Archiv, das aus seinem Ordner ausbrechen will, wird ganz abgelehnt.
//! - Begrenzte Zahl von Dateien und begrenzte Gesamtgröße, gezählt wird, was wirklich geschrieben wird.
//! - Entpackt wird in einem eigenen kurzlebigen Prozess: Bringt ein beschädigtes Archiv den Entpacker zum Absturz,
//!   betrifft das nur ihn. (Die ausgelieferte App bricht bei einem Programmfehler sonst komplett ab.)

use crate::error::{AppError, AppResult};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::Command;

const MAX_ENTRIES: usize = 50_000;
const MAX_BYTES: u64 = 20 * 1024 * 1024 * 1024;
/// Umgebungsvariablen des Entpack-Prozesses
const ENV_ARCHIVE: &str = "DARKCORE_EXTRACT_FROM";
const ENV_DEST: &str = "DARKCORE_EXTRACT_TO";
const ENV_LANG: &str = "DARKCORE_EXTRACT_LANG";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Format {
    Zip,
    SevenZ,
    Rar,
}

/// Format am Inhalt erkennen, nicht an der Endung.
pub fn format(path: &Path) -> Option<Format> {
    let mut head = [0u8; 8];
    let n = std::fs::File::open(path).ok()?.read(&mut head).ok()?;
    match &head[..n] {
        [b'P', b'K', 3, 4, ..] | [b'P', b'K', 5, 6, ..] => Some(Format::Zip),
        [b'7', b'z', 0xBC, 0xAF, 0x27, 0x1C, ..] => Some(Format::SevenZ),
        [b'R', b'a', b'r', b'!', 0x1A, 0x07, ..] => Some(Format::Rar),
        _ => None,
    }
}

const RESERVED: [&str; 22] = [
    "con", "prn", "aux", "nul", "com1", "com2", "com3", "com4", "com5", "com6", "com7", "com8", "com9", "lpt1", "lpt2", "lpt3", "lpt4",
    "lpt5", "lpt6", "lpt7", "lpt8", "lpt9",
];

/// Darf ein Datei- oder Ordnername unter Windows so heißen?
pub fn safe_name(name: &str) -> bool {
    let stem = name.split('.').next().unwrap_or("").trim().to_lowercase();
    !name.is_empty()
        && name.len() <= 240
        && name != "."
        && name != ".."
        && !name.ends_with(['.', ' '])
        && !name.chars().any(|c| c.is_control() || "<>:\"/\\|?*".contains(c))
        && !RESERVED.contains(&stem.as_str())
}

/// Pfad aus einem Archiv in den Zielordner übersetzen. `None` = unsicher (absolut, `..`, Laufwerk, verbotene Zeichen).
pub fn safe_join(dest: &Path, name: &str) -> Option<PathBuf> {
    let name = name.replace('\\', "/");
    if name.starts_with('/') {
        return None;
    }
    let mut out = dest.to_path_buf();
    let mut parts = 0;
    for part in name.split('/').filter(|p| !p.is_empty() && *p != ".") {
        if !safe_name(part) {
            return None;
        }
        out.push(part);
        parts += 1;
    }
    (parts > 0).then_some(out)
}

fn unsafe_path(name: &str) -> AppError {
    let short: String = name.chars().filter(|c| !c.is_control()).take(80).collect();
    AppError::Invalid(trf!("Das Archiv enthält einen unsicheren Pfad ({short}) und wurde nicht entpackt", "The archive contains an unsafe path ({short}) and was not extracted"))
}
fn broken(e: impl std::fmt::Display) -> AppError {
    AppError::Invalid(trf!("Das Archiv ist beschädigt oder wird nicht unterstützt ({e})", "The archive is damaged or not supported ({e})"))
}
fn locked() -> AppError {
    AppError::Invalid(tr!("Das Archiv ist mit einem Passwort geschützt", "The archive is password-protected").into())
}
fn too_big() -> AppError {
    AppError::Invalid(tr!("Das Archiv ist zu groß oder enthält zu viele Dateien", "The archive is too large or contains too many files").into())
}

/// Zählt mit und bricht ab, bevor die Festplatte vollläuft („ZIP-Bombe“).
struct Budget {
    entries: usize,
    bytes: u64,
}

impl Budget {
    fn entry(&mut self) -> AppResult<()> {
        self.entries = self.entries.checked_sub(1).ok_or_else(too_big)?;
        Ok(())
    }
    fn write(&mut self, target: &Path, from: &mut dyn Read) -> AppResult<()> {
        if let Some(parent) = target.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let mut out = std::fs::OpenOptions::new().write(true).create_new(true).open(target)?;
        let mut buf = vec![0u8; 256 * 1024];
        loop {
            let n = from.read(&mut buf).map_err(broken)?;
            if n == 0 {
                return Ok(());
            }
            self.bytes = self.bytes.checked_sub(n as u64).ok_or_else(too_big)?;
            out.write_all(&buf[..n])?;
        }
    }
}

fn zip(archive: &Path, dest: &Path, budget: &mut Budget) -> AppResult<()> {
    let mut z = zip::ZipArchive::new(std::io::BufReader::new(std::fs::File::open(archive)?)).map_err(broken)?;
    for i in 0..z.len() {
        budget.entry()?;
        let mut f = z.by_index(i).map_err(|e| if e.to_string().to_lowercase().contains("password") { locked() } else { broken(e) })?;
        let name = f.name().map_err(broken)?.to_string();
        let target = safe_join(dest, &name).ok_or_else(|| unsafe_path(&name))?;
        if f.is_symlink() {
            return Err(unsafe_path(&name));
        }
        if f.is_dir() {
            std::fs::create_dir_all(&target)?;
        } else {
            budget.write(&target, &mut f)?;
        }
    }
    Ok(())
}

fn seven(archive: &Path, dest: &Path, budget: &mut Budget) -> AppResult<()> {
    let mut failed: Option<AppError> = None;
    let mut reader = sevenz_rust2::ArchiveReader::open(archive, sevenz_rust2::Password::empty())
        .map_err(|e| if e.to_string().to_lowercase().contains("password") { locked() } else { broken(e) })?;
    let result = reader.for_each_entries(|entry, data| {
        let step = (|| {
            budget.entry()?;
            let target = safe_join(dest, entry.name()).ok_or_else(|| unsafe_path(entry.name()))?;
            // Windows-Attribut „Reparse Point“ = Verknüpfung
            if entry.has_windows_attributes && entry.windows_attributes & 0x400 != 0 {
                return Err(unsafe_path(entry.name()));
            }
            if entry.is_directory() {
                std::fs::create_dir_all(&target)?;
                Ok(())
            } else {
                budget.write(&target, data)
            }
        })();
        match step {
            Ok(()) => Ok(true),
            Err(e) => {
                failed = Some(e);
                Ok(false)
            }
        }
    });
    if let Some(e) = failed {
        return Err(e);
    }
    result.map(|_| ()).map_err(|e| if e.to_string().to_lowercase().contains("password") { locked() } else { broken(e) })
}

fn rar(archive: &Path, dest: &Path, budget: &mut Budget) -> AppResult<()> {
    use unrar::error::Code;
    let fail = |e: unrar::error::UnrarError| if matches!(e.code, Code::MissingPassword | Code::BadPassword) { locked() } else { broken(e) };
    let mut open = unrar::Archive::new(archive).open_for_processing().map_err(fail)?;
    while let Some(header) = open.read_header().map_err(fail)? {
        budget.entry()?;
        let entry = header.entry();
        let name = entry.filename.to_string_lossy().to_string();
        let target = safe_join(dest, &name).ok_or_else(|| unsafe_path(&name))?;
        if entry.is_encrypted() {
            return Err(locked());
        }
        budget.bytes = budget.bytes.checked_sub(entry.unpacked_size).ok_or_else(too_big)?;
        open = if entry.is_directory() {
            std::fs::create_dir_all(&target)?;
            header.skip().map_err(fail)?
        } else {
            if let Some(parent) = target.parent() {
                std::fs::create_dir_all(parent)?;
            }
            let next = header.extract_to(&target).map_err(fail)?;
            // Nur echte Dateien behalten, keine Verknüpfungen
            if !std::fs::symlink_metadata(&target)?.is_file() {
                let _ = std::fs::remove_file(&target);
                return Err(unsafe_path(&name));
            }
            next
        };
    }
    Ok(())
}

/// Entpacken im selben Prozess (der Entpack-Prozess und die Tests rufen das auf).
pub fn extract_here(archive: &Path, dest: &Path) -> AppResult<()> {
    std::fs::create_dir_all(dest)?;
    let mut budget = Budget { entries: MAX_ENTRIES, bytes: MAX_BYTES };
    match format(archive) {
        Some(Format::Zip) => zip(archive, dest, &mut budget)?,
        Some(Format::SevenZ) => seven(archive, dest, &mut budget)?,
        Some(Format::Rar) => rar(archive, dest, &mut budget)?,
        None => return Err(AppError::Invalid(tr!("Dieses Dateiformat wird nicht unterstützt (möglich: ZIP, 7Z, RAR)", "This file format isn't supported (possible: ZIP, 7Z, RAR)").into())),
    }
    // Manche beschädigten Archive wirken einfach leer
    if budget.entries == MAX_ENTRIES {
        return Err(AppError::Invalid(tr!("Das Archiv ist leer oder beschädigt", "The archive is empty or damaged").into()));
    }
    Ok(())
}

/// Ganz am Anfang von `main`: Ist dies der Entpack-Prozess? Dann entpacken und beenden.
pub fn child_main() -> Option<i32> {
    let archive = std::env::var_os(ENV_ARCHIVE)?;
    let dest = std::env::var_os(ENV_DEST)?;
    crate::i18n::set(&std::env::var(ENV_LANG).unwrap_or_default());
    Some(match extract_here(Path::new(&archive), Path::new(&dest)) {
        Ok(()) => 0,
        Err(e) => {
            let text = match e {
                AppError::Invalid(m) => m,
                other => other.to_string(),
            };
            eprintln!("DC-ERROR:{}", text.replace(['\r', '\n'], " "));
            2
        }
    })
}

fn spawn(archive: &Path, dest: &Path, args: &[&str]) -> AppResult<()> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let out = Command::new(std::env::current_exe()?)
        .args(args)
        .env(ENV_ARCHIVE, archive)
        .env(ENV_DEST, dest)
        .env(ENV_LANG, if crate::i18n::is_en() { "en" } else { "de" })
        .creation_flags(CREATE_NO_WINDOW)
        .output()?;
    if out.status.success() {
        return Ok(());
    }
    let err = String::from_utf8_lossy(&out.stderr);
    match err.lines().find_map(|l| l.trim().strip_prefix("DC-ERROR:")) {
        Some(m) => Err(AppError::Invalid(m.to_string())),
        None => Err(broken(tr!("Entpacker abgebrochen", "extractor stopped"))),
    }
}

/// Archiv in einen leeren Ordner entpacken. Bei einem Fehler bleibt nichts Halbes zurück.
pub fn extract(archive: &Path, dest: &Path) -> AppResult<()> {
    let result = if cfg!(test) { extract_here(archive, dest) } else { spawn(archive, dest, &[]) };
    if result.is_err() {
        let _ = std::fs::remove_dir_all(dest);
    }
    result
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use zip::write::SimpleFileOptions;

    pub fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("dc-mods-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }
    pub fn make_zip(path: &Path, files: &[(&str, &[u8])]) {
        let mut z = zip::ZipWriter::new(std::fs::File::create(path).unwrap());
        for (name, data) in files {
            z.start_file(*name, SimpleFileOptions::default()).unwrap();
            z.write_all(data).unwrap();
        }
        z.finish().unwrap();
    }
    pub fn make_7z(path: &Path, files: &[(&str, &[u8])]) {
        let mut w = sevenz_rust2::ArchiveWriter::create(path).unwrap();
        for (name, data) in files {
            w.push_archive_entry(sevenz_rust2::ArchiveEntry::new_file(name), Some(*data)).unwrap();
        }
        w.finish().unwrap();
    }

    #[test]
    fn rejects_paths_that_leave_the_folder() {
        let d = Path::new("C:\\ziel");
        assert_eq!(safe_join(d, "a/b.txt"), Some(d.join("a").join("b.txt")));
        assert_eq!(safe_join(d, "./a\\b.txt"), Some(d.join("a").join("b.txt")));
        for bad in ["../x", "a/../../x", "..\\x", "/etc/x", "\\\\server\\x", "C:\\x", "C:x", "a/b:stream", "con", "NUL.txt", "a/aux.zip", "x.", "x ", "", "a\0b", "a/\u{7}"] {
            assert_eq!(safe_join(d, bad), None, "{bad:?}");
        }
    }

    #[test]
    fn unpacks_zip_and_7z_and_refuses_traversal() {
        let d = tmp("unpack");
        let files: &[(&str, &[u8])] = &[("mod/a.txt", b"eins"), ("b.txt", b"zwei")];
        make_zip(&d.join("ok.zip"), files);
        make_7z(&d.join("ok.7z"), files);
        // Endung egal, der Inhalt zählt
        std::fs::copy(d.join("ok.7z"), d.join("falsch.zip")).unwrap();
        for a in ["ok.zip", "ok.7z", "falsch.zip"] {
            let out = d.join(format!("{a}-out"));
            extract_here(&d.join(a), &out).unwrap();
            assert_eq!(std::fs::read(out.join("mod/a.txt")).unwrap(), b"eins", "{a}");
        }
        let evil: &[(&str, &[u8])] = &[("gut.txt", b"x"), ("../../boese.txt", b"x")];
        make_zip(&d.join("evil.zip"), evil);
        make_7z(&d.join("evil.7z"), evil);
        for a in ["evil.zip", "evil.7z"] {
            let out = d.join("evil").join("tief").join("out");
            assert!(extract(&d.join(a), &out).unwrap_err().to_string().contains("unsicheren Pfad"), "{a}");
            assert!(!out.exists() && !d.join("evil").join("boese.txt").exists(), "{a}");
        }
        let _ = std::fs::remove_dir_all(d);
    }

    /// Echte RAR-Dateien (aus den Beispielen der unrar-Bibliothek), eine davon mit verändertem Namen
    #[test]
    fn unpacks_rar_and_refuses_traversal_and_passwords() {
        let d = tmp("rar");
        let save = |name: &str, hex: &str| {
            let bytes: Vec<u8> = (0..hex.len()).step_by(2).map(|i| u8::from_str_radix(&hex[i..i + 2], 16).unwrap()).collect();
            std::fs::write(d.join(name), bytes).unwrap();
        };
        save("v4.rar", "526172211a0700cf907300000d000000000000000f0c7420802700150000000b0000000345f37dc6a48a07471d330700a481000056455253494f4e0c008fec8a45cc23c848088362fe5fdd5c5388f072c43d7b00400700");
        extract(&d.join("v4.rar"), &d.join("v4")).unwrap();
        assert_eq!(std::fs::read(d.join("v4").join("VERSION")).unwrap(), b"unrar-0.4.0");
        save("v5.rar", "526172211a0701003392b5e50a01050600050101808000953487cb3702030b8700048700a4830247972cb280000119756e69636f646566696c656e616d65e29da4efb88f2e7478740a031385dbdb6627261b25666f6f6261720a1d77565103050400");
        extract(&d.join("v5.rar"), &d.join("v5")).unwrap();
        assert_eq!(std::fs::read(d.join("v5").join("unicodefilename❤️.txt")).unwrap(), b"foobar\n");
        save("geheim.rar", "526172211a0700cf907300000d00000000000000d3d97424843200200000001200000003f38a036e2d8103471d330a00a48100002e67697469676e6f72658904ba8c930643221f3985f96f255f39cfe9212406563c124f9006cafcd962d85ff0c72332a52e6dc43d7b00400700");
        assert!(extract(&d.join("geheim.rar"), &d.join("g")).unwrap_err().to_string().contains("Passwort"));
        save("evil.rar", "526172211a0700cf907300000d00000000000000abeb7420802700150000000b0000000345f37dc6a48a07471d330700a48100002e2e5c412e74780c008fec8a45cc23c848088362fe5fdd5c5388f072c43d7b00400700");
        assert!(extract(&d.join("evil.rar"), &d.join("tief").join("out")).unwrap_err().to_string().contains("unsicheren Pfad"));
        assert!(!d.join("tief").join("A.tx").exists());
        let _ = std::fs::remove_dir_all(d);
    }

    #[test]
    fn broken_archives_are_errors_not_crashes() {
        let d = tmp("broken");
        let data: Vec<u8> = (0..200_000u32).map(|i| (i.wrapping_mul(2654435761) >> 13) as u8).collect();
        make_zip(&d.join("a.zip"), &[("a.bin", &data)]);
        make_7z(&d.join("a.7z"), &[("a.bin", &data)]);
        std::fs::write(d.join("text.zip"), b"kein Archiv").unwrap();
        std::fs::write(d.join("leer.7z"), b"").unwrap();
        std::fs::write(d.join("kopf.rar"), b"Rar!\x1A\x07\x01\x00kaputt").unwrap();
        for a in ["text.zip", "leer.7z", "kopf.rar"] {
            assert!(extract(&d.join(a), &d.join("out")).is_err(), "{a}");
        }
        for a in ["a.zip", "a.7z"] {
            let good = std::fs::read(d.join(a)).unwrap();
            for cut in [good.len() / 2, good.len() - 10, 40] {
                std::fs::write(d.join("cut"), &good[..cut]).unwrap();
                assert!(extract(&d.join("cut"), &d.join("out")).is_err(), "{a} bei {cut}");
                assert!(!d.join("out").exists());
            }
            let mut flipped = good.clone();
            let mid = flipped.len() / 2;
            flipped[mid] ^= 0xFF;
            std::fs::write(d.join("flip"), &flipped).unwrap();
            assert!(extract(&d.join("flip"), &d.join("out")).is_err(), "{a}: Prüfsumme");
        }
        let _ = std::fs::remove_dir_all(d);
    }

    #[test]
    fn size_limit_stops_bombs() {
        let d = tmp("bomb");
        make_zip(&d.join("b.zip"), &[("a", &[0u8; 5000]), ("b", &[0u8; 5000])]);
        let mut small = Budget { entries: 10, bytes: 6000 };
        assert!(zip(&d.join("b.zip"), &d.join("o1"), &mut small).is_err());
        let mut few = Budget { entries: 1, bytes: 60_000 };
        assert!(zip(&d.join("b.zip"), &d.join("o2"), &mut few).is_err());
        let _ = std::fs::remove_dir_all(d);
    }

    /// Wird nur vom nächsten Test als eigener Prozess gestartet.
    #[test]
    #[ignore]
    fn child_entry() {
        if std::env::var_os("DARKCORE_TEST_CRASH").is_some() {
            std::process::abort();
        }
        if let Some(code) = child_main() {
            std::process::exit(code);
        }
    }

    #[test]
    fn extraction_works_in_its_own_process() {
        let d = tmp("child");
        make_zip(&d.join("ok.zip"), &[("a.txt", b"eins")]);
        std::fs::write(d.join("bad.zip"), b"PK\x03\x04kaputt").unwrap();
        let args = ["--exact", "mods::extract::tests::child_entry", "--ignored", "--nocapture"];
        spawn(&d.join("ok.zip"), &d.join("out"), &args).unwrap();
        assert_eq!(std::fs::read(d.join("out/a.txt")).unwrap(), b"eins");
        let e = spawn(&d.join("bad.zip"), &d.join("out2"), &args).unwrap_err().to_string();
        assert!(e.contains("beschädigt"), "{e}");
        let _ = std::fs::remove_dir_all(d);
    }
}
