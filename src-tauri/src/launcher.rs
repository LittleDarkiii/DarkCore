//! Programme, Spiele und Ordner starten.

use crate::db::shortcuts::is_allowed_url;
use crate::error::{AppError, AppResult};
use std::os::windows::process::CommandExt;
use std::path::Path;
use std::process::Command;

/// Windows-Flag: kein schwarzes Konsolenfenster für Hilfsprozesse.
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
/// Windows-Fehlercode: „Der angeforderte Vorgang erfordert erhöhte Rechte“.
const ERROR_ELEVATION_REQUIRED: i32 = 740;

/// Startet ein Spiel.
/// - `.exe` wird direkt gestartet (Arbeitsordner = Installationspfad bzw. EXE-Ordner).
/// - Verknüpfungen (`.lnk`, `.url`) und Skripte überlässt DARKCORE der Windows-Shell.
/// - Braucht die EXE Administratorrechte, übernimmt die Windows-Shell (UAC-Abfrage erscheint).
pub fn launch(target: &str, args: &str, install_path: &str) -> AppResult<()> {
    let path = Path::new(target);
    if target.trim().is_empty() {
        return Err(AppError::Launch(tr!("Für dieses Spiel ist keine ausführbare Datei hinterlegt", "No executable is set for this game").into()));
    }
    // App-Links wie steam://rungameid/730 → an den zuständigen Launcher übergeben
    if is_allowed_url(target) {
        return open_url(target);
    }
    if !path.is_file() {
        return Err(AppError::Launch(trf!("Datei nicht gefunden: {target}", "File not found: {target}")));
    }

    let is_exe = path
        .extension()
        .is_some_and(|e| e.eq_ignore_ascii_case("exe"));
    if !is_exe {
        return shell_start(path, args);
    }

    let install = Path::new(install_path);
    let working_dir = if !install_path.is_empty() && install.is_dir() {
        install
    } else {
        path.parent().unwrap_or(Path::new("."))
    };

    let mut cmd = Command::new(path);
    if !args.trim().is_empty() {
        // Startparameter unverändert weitergeben (Windows-Kommandozeile).
        cmd.raw_arg(args);
    }
    cmd.current_dir(working_dir);

    match cmd.spawn() {
        Ok(_) => Ok(()),
        Err(e) if e.raw_os_error() == Some(ERROR_ELEVATION_REQUIRED) => shell_start(path, args),
        Err(e) => Err(AppError::Launch(e.to_string())),
    }
}

/// Startet eine Datei über die Windows-Shell (wie ein Doppelklick im Explorer).
fn shell_start(path: &Path, args: &str) -> AppResult<()> {
    // Sonderzeichen der Kommandozeile blockieren, damit Startparameter keine weiteren Befehle ausführen.
    if args.contains(['&', '|', '<', '>', '^', '%', '"', '\n', '\r']) {
        return Err(AppError::Launch(
            tr!("Startparameter enthalten Zeichen, die für Verknüpfungen nicht erlaubt sind (& | < > ^ % \")", "Launch options contain characters that aren't allowed for shortcuts (& | < > ^ % \")").into(),
        ));
    }
    let mut cmd = Command::new("cmd");
    cmd.raw_arg(format!("/C start \"\" \"{}\" {}", path.display(), args.trim()));
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd.spawn().map_err(|e| AppError::Launch(e.to_string()))?;
    Ok(())
}

/// Öffnet einen erlaubten Link (https://, discord://, steam:// …) mit dem zuständigen Programm.
pub fn open_url(url: &str) -> AppResult<()> {
    if !is_allowed_url(url) {
        return Err(AppError::Invalid(tr!("Diese Art von Link ist nicht erlaubt", "This type of link isn't allowed").into()));
    }
    let url = url.trim();
    // Store-Apps (shell:AppsFolder\…) startet der Explorer. Links mit „?a=b“ dagegen verschluckt er und öffnet „Dokumente“.
    if url.to_ascii_lowercase().starts_with("shell:") {
        Command::new("explorer").arg(url).spawn().map_err(|e| AppError::Launch(e.to_string()))?;
        return Ok(());
    }
    shell_open(url)
}

/// Link an Windows übergeben (wie ein Klick). Eigener Thread, weil Windows dafür COM braucht;
/// gewartet wird nur kurz, damit die Oberfläche nie hängt.
fn shell_open(url: &str) -> AppResult<()> {
    use windows_sys::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE};
    use windows_sys::Win32::UI::Shell::ShellExecuteW;
    use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

    let wide = |s: &str| s.encode_utf16().chain(Some(0)).collect::<Vec<u16>>();
    let (verb, target) = (wide("open"), wide(url));
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        // SAFETY: `verb` und `target` sind nullterminiert und leben bis nach dem Aufruf; COM wird nur nach Erfolg freigegeben.
        let code = unsafe {
            let com = CoInitializeEx(std::ptr::null(), (COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE) as u32);
            let r = ShellExecuteW(std::ptr::null_mut(), verb.as_ptr(), target.as_ptr(), std::ptr::null(), std::ptr::null(), SW_SHOWNORMAL);
            if com >= 0 {
                CoUninitialize();
            }
            r as isize
        };
        let _ = tx.send(code);
    });
    match rx.recv_timeout(std::time::Duration::from_secs(4)) {
        // Werte bis 32 sind laut Windows Fehler, z. B. 31: kein Programm für diese Art von Link
        Ok(code) if code <= 32 => Err(AppError::Launch(trf!(
            "Windows konnte den Link nicht öffnen. Ist das passende Programm installiert? (Code {code})",
            "Windows couldn't open the link. Is the matching program installed? (code {code})"
        ))),
        _ => Ok(()),
    }
}

/// Öffnet eine Datei mit dem Standardprogramm (z. B. ein Screenshot in der Fotos-App).
pub fn open_file(path: &Path) -> AppResult<()> {
    if !path.is_file() {
        return Err(AppError::NotFound(trf!("Datei {}", "File {}", path.display())));
    }
    Command::new("explorer").arg(path).spawn().map_err(|e| AppError::Launch(e.to_string()))?;
    Ok(())
}

/// Zeigt eine Datei im Explorer an (Ordner öffnen, Datei markiert).
pub fn reveal_file(path: &Path) -> AppResult<()> {
    if !path.is_file() {
        return Err(AppError::NotFound(trf!("Datei {}", "File {}", path.display())));
    }
    let mut cmd = Command::new("explorer");
    cmd.raw_arg(format!("/select,\"{}\"", path.display()));
    cmd.spawn().map_err(|e| AppError::Launch(e.to_string()))?;
    Ok(())
}

/// Öffnet einen Ordner im Windows-Explorer.
pub fn open_folder(path: &Path) -> AppResult<()> {
    if !path.is_dir() {
        return Err(AppError::NotFound(trf!("Ordner {}", "Folder {}", path.display())));
    }
    Command::new("explorer")
        .arg(path)
        .spawn()
        .map_err(|e| AppError::Launch(e.to_string()))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn empty_and_missing_targets_are_rejected() {
        assert!(matches!(launch("", "", ""), Err(AppError::Launch(_))));
        assert!(matches!(launch("C:\\gibt\\es\\nicht.exe", "", ""), Err(AppError::Launch(_))));
    }

    /// Harmloser Echttest: bittet den Epic Games Launcher nur, nach Updates zu suchen.
    #[test]
    #[ignore = "braucht den Epic Games Launcher"]
    fn live_epic_link() {
        let game = crate::scanner::epic::scan().into_iter().next().expect("kein Epic-Spiel installiert");
        let url = game.launch_target.replace("action=launch", "action=updatecheck");
        println!("{} {:?}", game.name, open_url(&url));
    }

    #[test]
    fn shell_start_blocks_command_injection() {
        let tmp = std::env::temp_dir().join("darkcore-test.lnk");
        std::fs::write(&tmp, b"").unwrap();
        let result = launch(tmp.to_str().unwrap(), "-x & calc", "");
        std::fs::remove_file(&tmp).ok();
        assert!(matches!(result, Err(AppError::Launch(_))));
    }
}
