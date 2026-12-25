//! Mod Manager.
//!
//! Grundsatz: Die Dateien auf der Festplatte sind die Wahrheit. DARKCORE liest den Mod-Ordner jedes Mal frisch,
//! andere Programme dürfen also weiter daran arbeiten. Verändert wird nur auf Klick, nie während das Spiel läuft,
//! und jede Verschiebung wird vorher notiert, damit ein Stromausfall nichts halb Fertiges hinterlässt.

pub mod backup;
pub mod conflicts;
pub mod demo;
pub mod extract;
pub mod install;
pub mod meta;
pub mod modrinth;
pub mod profiles;
pub mod targets;

use crate::db::Database;
use crate::error::{AppError, AppResult};
use meta::Meta;
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::UNIX_EPOCH;
use targets::{Target, OFF_EXT};

/// Eine Mod im Ordner eines Spiels
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModItem {
    /// Datei- oder Ordnername ohne „.disabled“ – bleibt beim Ein- und Ausschalten gleich
    pub file: String,
    pub path: PathBuf,
    pub enabled: bool,
    pub folder: bool,
    pub size: u64,
    /// Zuletzt geändert (Unix-Sekunden)
    pub modified: i64,
    /// Mit DARKCORE installiert am (ISO), sonst unbekannt
    pub installed_at: Option<String>,
    /// modrinth | curseforge | file | "" (unbekannt)
    pub source: String,
    pub url: String,
    pub project_id: String,
    pub version_id: String,
    pub meta: Meta,
}

/// Vorschau einer Installation: wartet auf die Bestätigung
pub struct Staged {
    pub target: String,
    pub dir: PathBuf,
    pub items: Vec<install::Incoming>,
}

#[derive(Default)]
pub struct ModState {
    /// Nur eine Änderung an Mods gleichzeitig
    pub busy: Mutex<()>,
    pub staged: Mutex<HashMap<String, Staged>>,
}

/// Größe eines Ordners (ohne Verknüpfungen zu folgen)
pub fn tree_size(path: &Path) -> u64 {
    let Ok(m) = std::fs::symlink_metadata(path) else { return 0 };
    if !m.is_dir() {
        return m.len();
    }
    std::fs::read_dir(path).map(|d| d.flatten().map(|e| tree_size(&e.path())).sum()).unwrap_or(0)
}

fn read_cached(db: &Database, t: &Target, path: &Path, file: &str, size: u64, stamp: u128) -> Meta {
    let key = format!("{}|{file}|{size}|{stamp}", t.cache_tag());
    let hit: Option<String> = db.with(|c| c.query_row("SELECT meta FROM mod_cache WHERE key = ?1", [&key], |r| r.get(0)).optional()).ok().flatten();
    if let Some(m) = hit.and_then(|s| serde_json::from_str(&s).ok()) {
        return m;
    }
    let meta = t.read_meta(path);
    if let Ok(s) = serde_json::to_string(&meta) {
        let _ = db.with(|c| c.execute("INSERT OR REPLACE INTO mod_cache (key, meta) VALUES (?1, ?2)", params![key, s]));
    }
    meta
}

/// Alle Mods eines Spiels, ein- und ausgeschaltet. Fehlt der Ordner, ist die Liste leer.
pub fn list(db: &Database, t: &Target) -> AppResult<Vec<ModItem>> {
    type Info = (Option<String>, String, String, String, String);
    let infos: HashMap<String, Info> = db.with(|c| {
        let mut stmt = c.prepare("SELECT file, installed_at, source, url, project_id, version_id FROM mod_info WHERE target = ?1")?;
        let rows = stmt.query_map([&t.key], |r| Ok((r.get(0)?, (r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?))))?;
        rows.collect()
    })?;
    let curse = if t.managed_by.as_deref() == Some("CurseForge") { targets::curseforge_sources(&t.dir) } else { HashMap::new() };
    let mut out = Vec::new();
    let places = [(Some(t.dir.clone()), true), (t.off_dir(), false)];
    for (dir, on) in places.into_iter().filter_map(|(d, on)| d.map(|d| (d, on))) {
        let entries = match std::fs::read_dir(&dir) {
            Ok(e) => e,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => continue,
            Err(e) => return Err(e.into()),
        };
        for entry in entries.flatten() {
            let path = entry.path();
            let Ok(m) = std::fs::metadata(&path) else { continue };
            if !t.is_mod(&path, m.is_dir()) {
                continue;
            }
            let name = entry.file_name().to_string_lossy().to_string();
            let off = t.off_dir().is_none() && name.to_lowercase().ends_with(OFF_EXT);
            let file = if off { name[..name.len() - OFF_EXT.len()].to_string() } else { name };
            let changed = m.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).unwrap_or_default();
            let modified = changed.as_secs() as i64;
            let size = if m.is_dir() { tree_size(&path) } else { m.len() };
            // Auf Sekunden genau reicht nicht: Eine gleich große Datei kann in derselben Sekunde ersetzt worden sein
            let meta = read_cached(db, t, &path, &file, size, changed.as_nanos());
            let (installed_at, mut source, mut url, project_id, version_id) = infos.get(&file).cloned().unwrap_or_default();
            if let (true, Some(page)) = (source.is_empty(), curse.get(&file)) {
                (source, url) = ("curseforge".into(), page.clone());
            }
            out.push(ModItem { file, path, enabled: on && !off, folder: m.is_dir(), size, modified, installed_at, source, url, project_id, version_id, meta });
        }
    }
    out.sort_by_cached_key(|m| (m.meta.name.to_lowercase(), m.file.to_lowercase(), !m.enabled));
    Ok(out)
}

/// Sicherstellen, dass das Spiel nicht läuft
pub fn ensure_idle(t: &Target) -> AppResult<()> {
    if targets::running(t) {
        return Err(AppError::Invalid(trf!("{} läuft gerade. Bitte zuerst das Spiel beenden.", "{} is running. Please close the game first.", t.name)));
    }
    Ok(())
}

// ── Ein- und Ausschalten ─────────────────────────────────────

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Move {
    pub from: PathBuf,
    pub to: PathBuf,
}

/// Wo liegt die Mod, wenn sie ein- bzw. ausgeschaltet ist?
pub fn place(t: &Target, file: &str, enabled: bool) -> AppResult<PathBuf> {
    if !extract::safe_name(file) {
        return Err(AppError::Invalid(tr!("Ungültiger Dateiname", "Invalid file name").into()));
    }
    if enabled {
        return Ok(t.dir.join(file));
    }
    if t.kind == targets::Kind::Minecraft {
        return Ok(t.dir.join(format!("{file}{OFF_EXT}")));
    }
    t.off_dir()
        .map(|d| d.join(file))
        .ok_or_else(|| AppError::Invalid(tr!("In diesem Mod-Ordner lassen sich Mods nicht abschalten", "Mods can't be turned off in this mod folder").into()))
}

/// Nötige Verschiebungen, damit genau die Mods in `want` eingeschaltet sind.
pub fn plan(t: &Target, items: &[ModItem], want: &HashSet<String>) -> AppResult<Vec<Move>> {
    let mut moves = Vec::new();
    for m in items.iter().filter(|m| m.enabled != want.contains(&m.file)) {
        let to = place(t, &m.file, !m.enabled)?;
        if to.exists() {
            return Err(AppError::Invalid(trf!(
                "„{}“ gibt es doppelt, einmal ein- und einmal ausgeschaltet. Bitte zuerst eine davon entfernen.",
                "“{}” exists twice, once enabled and once disabled. Please remove one of them first.",
                m.file
            )));
        }
        moves.push(Move { from: m.path.clone(), to });
    }
    Ok(moves)
}

fn undo(moves: &[Move]) -> bool {
    moves.iter().rev().fold(true, |ok, m| if !m.from.exists() && m.to.exists() { std::fs::rename(&m.to, &m.from).is_ok() && ok } else { ok })
}

/// Verschiebt alles oder nichts. Der Plan steht vorher in der Datenbank.
pub fn apply(db: &Database, moves: &[Move]) -> AppResult<()> {
    if moves.is_empty() {
        return Ok(());
    }
    let plan = serde_json::to_string(moves).map_err(|e| AppError::Internal(e.to_string()))?;
    let id = db.with(|c| {
        c.execute("INSERT INTO mod_journal (plan) VALUES (?1)", [&plan])?;
        Ok(c.last_insert_rowid())
    })?;
    let mut result = Ok(());
    for (i, m) in moves.iter().enumerate() {
        let step = m.to.parent().map_or(Ok(()), std::fs::create_dir_all).and_then(|_| {
            if m.to.exists() {
                return Err(std::io::Error::from(std::io::ErrorKind::AlreadyExists));
            }
            std::fs::rename(&m.from, &m.to)
        });
        if let Err(e) = step {
            let clean = undo(&moves[..i]);
            let name = m.from.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
            result = Err(AppError::Invalid(if clean {
                trf!("„{name}“ ließ sich nicht verschieben ({e}). Es wurde nichts verändert.", "“{name}” couldn't be moved ({e}). Nothing was changed.")
            } else {
                trf!("„{name}“ ließ sich nicht verschieben ({e}). Ein Teil liegt noch im Ordner für ausgeschaltete Mods.", "“{name}” couldn't be moved ({e}). Some files are still in the folder for disabled mods.")
            }));
            break;
        }
    }
    db.with(|c| c.execute("DELETE FROM mod_journal WHERE id = ?1", [id]))?;
    result
}

/// Beim Start: eine unterbrochene Verschiebung rückgängig machen. Rückgabe: Zahl der betroffenen Vorgänge.
pub fn recover(db: &Database) -> AppResult<usize> {
    let rows: Vec<(i64, String)> = db.with(|c| {
        let mut stmt = c.prepare("SELECT id, plan FROM mod_journal ORDER BY id DESC")?;
        let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
        rows.collect()
    })?;
    for (id, plan) in &rows {
        if let Ok(moves) = serde_json::from_str::<Vec<Move>>(plan) {
            undo(&moves);
            // Halb installierte neue Dateien wegräumen (nie den Ordner mit den Originalen)
            for m in &moves {
                let fresh = m.from.ancestors().find(|a| a.ends_with("neu") && a.parent().is_some_and(|p| p.to_string_lossy().contains(install::TMP_MARK)));
                if let Some(dir) = fresh {
                    let _ = std::fs::remove_dir_all(dir);
                }
            }
        }
        db.with(|c| c.execute("DELETE FROM mod_journal WHERE id = ?1", [id]))?;
    }
    Ok(rows.len())
}

/// Einzelne Mods ein- oder ausschalten
pub fn set_enabled(db: &Database, t: &Target, files: &[String], on: bool) -> AppResult<()> {
    let items = list(db, t)?;
    let mut want: HashSet<String> = items.iter().filter(|m| m.enabled).map(|m| m.file.clone()).collect();
    for f in files {
        if on {
            want.insert(f.clone());
        } else {
            want.remove(f);
        }
    }
    apply(db, &plan(t, &items, &want)?)
}

/// Herkunft merken
pub fn set_info(db: &Database, t: &Target, file: &str, source: &str, project: &str, version: &str, url: &str, installed: bool) -> AppResult<()> {
    db.with(|c| {
        c.execute(
            "INSERT INTO mod_info (target, file, source, project_id, version_id, url, installed_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, CASE WHEN ?7 THEN strftime('%Y-%m-%dT%H:%M:%SZ', 'now') END)
             ON CONFLICT (target, file) DO UPDATE SET source = excluded.source, project_id = excluded.project_id,
                version_id = excluded.version_id, url = excluded.url, installed_at = COALESCE(excluded.installed_at, installed_at)",
            params![t.key, file, source, project, version, url, installed],
        )
    })?;
    Ok(())
}

pub fn forget(db: &Database, t: &Target, file: &str) -> AppResult<()> {
    db.with(|c| c.execute("DELETE FROM mod_info WHERE target = ?1 AND file = ?2", params![t.key, file]))?;
    Ok(())
}

/// Neue Dateien seit dem letzten Blick (beim ersten Mal keine) – für die Mitteilung „neue Mod gefunden“.
pub fn unseen(db: &Database, t: &Target, items: &[ModItem]) -> AppResult<Vec<String>> {
    db.with(|c| {
        let known: HashSet<String> = {
            let mut stmt = c.prepare("SELECT file FROM mod_seen WHERE target = ?1")?;
            let rows = stmt.query_map([&t.key], |r| r.get(0))?;
            rows.collect::<rusqlite::Result<_>>()?
        };
        let tx = c.unchecked_transaction()?;
        tx.execute("DELETE FROM mod_seen WHERE target = ?1", [&t.key])?;
        // Leerer Eintrag = Ordner schon einmal angesehen (auch wenn er leer war)
        for file in std::iter::once("").chain(items.iter().map(|m| m.file.as_str())) {
            tx.execute("INSERT OR IGNORE INTO mod_seen (target, file) VALUES (?1, ?2)", params![t.key, file])?;
        }
        tx.commit()?;
        Ok(if known.is_empty() { vec![] } else { items.iter().filter(|m| !known.contains(&m.file)).map(|m| m.file.clone()).collect() })
    })
}

#[cfg(test)]
pub mod tests {
    use super::extract::tests::{make_zip, tmp};
    use super::targets::tests::{farming_target, minecraft_target};
    use super::*;

    pub fn fs_mod(dir: &Path, file: &str, title: &str, version: &str, deps: &[&str]) {
        std::fs::create_dir_all(dir).unwrap();
        let deps: String = deps.iter().map(|d| format!("<dependency>{d}</dependency>")).collect();
        let xml = format!("<modDesc descVersion=\"100\"><version>{version}</version><title><de>{title}</de></title><dependencies>{deps}</dependencies></modDesc>");
        make_zip(&dir.join(file), &[("modDesc.xml", xml.as_bytes())]);
    }
    pub fn mc_mod(dir: &Path, file: &str, json: &str) {
        std::fs::create_dir_all(dir).unwrap();
        make_zip(&dir.join(file), &[("fabric.mod.json", json.as_bytes())]);
    }
    fn on(items: &[ModItem]) -> Vec<&str> {
        items.iter().filter(|m| m.enabled).map(|m| m.file.as_str()).collect()
    }

    #[test]
    fn switching_moves_files_out_of_the_games_sight() {
        let d = tmp("toggle");
        let t = farming_target(&d.join("mods"));
        fs_mod(&t.dir, "FS25_A.zip", "A", "1.0", &[]);
        fs_mod(&t.dir, "FS25_B.zip", "B", "1.0", &[]);
        std::fs::write(t.dir.join("notiz.txt"), "").unwrap();
        let db = Database::open_in_memory().unwrap();
        assert_eq!(list(&db, &t).unwrap().len(), 2);
        set_enabled(&db, &t, &["FS25_A.zip".into()], false).unwrap();
        let items = list(&db, &t).unwrap();
        assert_eq!((items.len(), on(&items)), (2, vec!["FS25_B.zip"]));
        assert!(!t.dir.join("FS25_A.zip").exists() && d.join("mods.darkcore-aus").join("FS25_A.zip").is_file());
        set_enabled(&db, &t, &["FS25_A.zip".into()], true).unwrap();
        assert_eq!(on(&list(&db, &t).unwrap()).len(), 2);

        let mc = minecraft_target(&d.join("mc"), "1.21", "fabric");
        mc_mod(&mc.dir, "sodium.jar", r#"{"id":"sodium","version":"1"}"#);
        set_enabled(&db, &mc, &["sodium.jar".into()], false).unwrap();
        assert!(mc.dir.join("sodium.jar.disabled").is_file());
        let items = list(&db, &mc).unwrap();
        assert_eq!((items[0].file.as_str(), items[0].enabled, items[0].meta.id.as_str()), ("sodium.jar", false, "sodium"));
        let _ = std::fs::remove_dir_all(d);
    }

    #[test]
    fn a_failed_switch_changes_nothing() {
        let d = tmp("rollback");
        let t = farming_target(&d.join("mods"));
        for n in ["A", "B", "C"] {
            fs_mod(&t.dir, &format!("FS25_{n}.zip"), n, "1", &[]);
        }
        let db = Database::open_in_memory().unwrap();
        let mut moves = plan(&t, &list(&db, &t).unwrap(), &HashSet::new()).unwrap();
        moves[2].from = t.dir.join("weg.zip");
        assert!(apply(&db, &moves).unwrap_err().to_string().contains("nichts verändert"));
        assert_eq!(on(&list(&db, &t).unwrap()).len(), 3);
        // Doppelte Datei: verweigern statt überschreiben
        fs_mod(&d.join("mods.darkcore-aus"), "FS25_A.zip", "A alt", "0", &[]);
        assert!(set_enabled(&db, &t, &["FS25_A.zip".into()], false).unwrap_err().to_string().contains("doppelt"));
        let _ = std::fs::remove_dir_all(d);
    }

    #[test]
    fn power_loss_is_repaired_on_the_next_start() {
        let d = tmp("journal");
        let t = farming_target(&d.join("mods"));
        fs_mod(&t.dir, "FS25_A.zip", "A", "1", &[]);
        fs_mod(&t.dir, "FS25_B.zip", "B", "1", &[]);
        let db = Database::open_in_memory().unwrap();
        let moves = plan(&t, &list(&db, &t).unwrap(), &HashSet::new()).unwrap();
        db.with(|c| c.execute("INSERT INTO mod_journal (plan) VALUES (?1)", [serde_json::to_string(&moves).unwrap()])).unwrap();
        std::fs::create_dir_all(moves[0].to.parent().unwrap()).unwrap();
        std::fs::rename(&moves[0].from, &moves[0].to).unwrap();
        assert_eq!(recover(&db).unwrap(), 1);
        assert_eq!(on(&list(&db, &t).unwrap()).len(), 2);
        assert_eq!(recover(&db).unwrap(), 0);
        let _ = std::fs::remove_dir_all(d);
    }

    #[test]
    fn new_mods_are_reported_once() {
        let d = tmp("seen");
        let t = farming_target(&d.join("mods"));
        let db = Database::open_in_memory().unwrap();
        assert!(unseen(&db, &t, &list(&db, &t).unwrap()).unwrap().is_empty());
        fs_mod(&t.dir, "FS25_A.zip", "Alpha", "1", &[]);
        assert_eq!(unseen(&db, &t, &list(&db, &t).unwrap()).unwrap(), vec!["FS25_A.zip"]);
        assert!(unseen(&db, &t, &list(&db, &t).unwrap()).unwrap().is_empty());
        let _ = std::fs::remove_dir_all(d);
    }

    #[test]
    fn names_from_the_ui_cannot_leave_the_folder() {
        let t = farming_target(Path::new("C:\\x\\mods"));
        assert!(place(&t, "..\\y.zip", true).is_err() && place(&t, "a/b.zip", false).is_err());
    }
}
