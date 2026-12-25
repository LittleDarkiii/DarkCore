//! Automatische Spieleerkennung: alle drei Stunden ein vollständiger Abgleich von Launchern und eigenen Ordnern.
//!
//! - Der Zeitpunkt der letzten Suche steht in der Datenbank und überlebt Neustarts. Ist beim Start eine Suche
//!   fällig, läuft sie kurz danach; während eines Spiels wartet sie.
//! - Neues landet standardmäßig unter „Neue Entdeckungen“ und wird erst auf Klick übernommen. Auf Wunsch nimmt
//!   DARKCORE eindeutige Funde selbst auf. Einträge der Windows-Programmliste nie, das können auch Programme sein.
//! - Verschobene Spiele werden erkannt (neuer Pfad statt zweiter Eintrag). Fehlt ein ganzes Laufwerk (USB-Platte
//!   nicht angesteckt), gilt nichts darauf als deinstalliert.
//! - Gelesen wird nur lokal, nichts wird verändert oder gesendet.

use super::{library, same_path, FoundGame};
use crate::covers::normalize_name;
use crate::db::{self, Database};
use crate::error::{AppError, AppResult};
use crate::notify::{self, Priority};
use crate::paths::AppPaths;
use rusqlite::params;
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

/// Fester Abstand zwischen zwei Suchen
pub const INTERVAL_SECS: i64 = 3 * 3600;
/// „0“ = automatische Suche aus (Standard: an)
pub const SETTING_ENABLED: &str = "scan.auto";
/// „1“ = eindeutige Funde sofort in die Bibliothek (Standard: erst zeigen)
pub const SETTING_ADD: &str = "scan.autoAdd";
const SETTING_LAST: &str = "scan.last";
const SETTING_REPORT: &str = "scan.report";
pub const EVENT_CHANGED: &str = "scan://changed";

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Report {
    /// Gefundene Spiele insgesamt
    pub found: usize,
    /// Neu unter „Neue Entdeckungen“
    pub waiting: Vec<String>,
    /// Direkt in die Bibliothek übernommen
    pub added: Vec<String>,
    /// Verschobene Spiele, deren Pfad angepasst wurde
    pub moved: Vec<String>,
    pub duration_ms: u64,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    pub enabled: bool,
    pub auto_add: bool,
    pub interval_secs: i64,
    pub running: bool,
    /// Unix-Sekunden
    pub last: Option<i64>,
    pub next: Option<i64>,
    pub report: Option<Report>,
    /// Funde, die auf eine Entscheidung warten
    pub waiting: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Found {
    pub game: FoundGame,
    pub found_at: String,
    pub ignored: bool,
    /// Name des Bibliotheks-Spiels, falls dies eine weitere Installation davon ist
    pub also: Option<String>,
}

#[derive(Default)]
pub struct AutoScan {
    /// Nur eine Suche gleichzeitig, egal ob automatisch oder von Hand
    busy: Mutex<()>,
    running: AtomicBool,
}

fn setting(db: &Database, key: &str) -> Option<String> {
    db::settings::get(db, key).ok().flatten()
}

pub fn due(last: Option<i64>, now: i64) -> bool {
    // „last“ in der Zukunft: Die Uhr wurde verstellt
    last.is_none_or(|l| now - l >= INTERVAL_SECS || l > now + 60)
}

pub fn status(app: &AppHandle) -> AppResult<Status> {
    let db = app.state::<Database>();
    let enabled = setting(&db, SETTING_ENABLED).as_deref() != Some("0");
    let last = setting(&db, SETTING_LAST).and_then(|s| s.parse::<i64>().ok());
    Ok(Status {
        enabled,
        auto_add: setting(&db, SETTING_ADD).as_deref() == Some("1"),
        interval_secs: INTERVAL_SECS,
        running: app.state::<AutoScan>().running.load(Ordering::Relaxed),
        last,
        next: enabled.then(|| last.map(|l| l + INTERVAL_SECS)).flatten(),
        report: setting(&db, SETTING_REPORT).and_then(|s| serde_json::from_str(&s).ok()),
        waiting: list(&db)?.iter().filter(|f| !f.ignored).count(),
    })
}

/// Dienst starten: prüft jede Minute, ob eine Suche fällig ist (das kostet praktisch nichts).
pub fn start(app: AppHandle) {
    // Die Demo zeigt Beispielspiele und sucht nicht ungefragt nach denen auf diesem PC (von Hand geht es)
    if crate::demo::is_demo(&app.config().identifier) {
        return;
    }
    let _ = std::thread::Builder::new().name("darkcore-autoscan".into()).spawn(move || {
        std::thread::sleep(Duration::from_secs(25)); // Der Start soll schnell bleiben
        loop {
            let ready = {
                let db = app.state::<Database>();
                let gaming = app.try_state::<crate::tracker::TrackerService>().is_some_and(|t| !t.status().running.is_empty());
                let last = setting(&db, SETTING_LAST).and_then(|s| s.parse().ok());
                !gaming && setting(&db, SETTING_ENABLED).as_deref() != Some("0") && due(last, chrono::Utc::now().timestamp())
            };
            if ready {
                let _ = run(&app, false);
            }
            std::thread::sleep(Duration::from_secs(60));
        }
    });
}

/// Eine vollständige Suche. `manual` = der Nutzer hat geklickt (dann ohne Windows-Mitteilung, er schaut ja hin).
pub fn run(app: &AppHandle, manual: bool) -> AppResult<Report> {
    let state = app.state::<AutoScan>();
    let Ok(_guard) = state.busy.try_lock() else {
        return Err(AppError::Invalid(tr!("Es läuft bereits eine Suche", "A scan is already running").into()));
    };
    state.running.store(true, Ordering::Relaxed);
    let _ = app.emit(EVENT_CHANGED, ());
    let db = app.state::<Database>();
    let begin = Instant::now();
    let first = setting(&db, SETTING_LAST).is_none();
    let found = super::scan_all(&library::folders(&db));
    let auto_add = setting(&db, SETTING_ADD).as_deref() == Some("1") && !first;
    let result = process(&db, &app.state::<AppPaths>(), found, auto_add);

    let report = match &result {
        Ok((r, _)) => Report { duration_ms: begin.elapsed().as_millis() as u64, ..r.clone() },
        Err(e) => Report { error: Some(e.to_string()), ..Default::default() },
    };
    let _ = db::settings::set(&db, SETTING_LAST, &chrono::Utc::now().timestamp().to_string());
    let _ = db::settings::set(&db, SETTING_REPORT, &serde_json::to_string(&report).unwrap_or_default());
    state.running.store(false, Ordering::Relaxed);
    let _ = app.emit(EVENT_CHANGED, ());

    match result {
        Ok((_, ids)) => {
            if !ids.is_empty() {
                crate::commands::games::auto_covers_in_background(app, ids);
            }
            // Die allererste Suche findet alles, was schon lange da ist – darüber muss niemand benachrichtigt werden
            if !manual && !first {
                announce(app, &report);
            }
            Ok(report)
        }
        Err(e) => {
            if !manual {
                notify::show_to(app, Priority::Normal, "scan", tr!("Spielesuche fehlgeschlagen", "Game scan failed"), e.to_string(), "/settings?to=set-data");
            }
            Err(e)
        }
    }
}

fn announce(app: &AppHandle, r: &Report) {
    let names = |list: &[String]| {
        let more = if list.len() > 4 { trf!(" und {} weitere", " and {} more", list.len() - 4) } else { String::new() };
        format!("{}{more}", list.iter().take(4).map(String::as_str).collect::<Vec<_>>().join(", "))
    };
    if !r.added.is_empty() {
        let n = r.added.len();
        let title = if n == 1 { tr!("1 neues Spiel hinzugefügt", "1 new game added").to_string() } else { trf!("{n} neue Spiele hinzugefügt", "{n} new games added") };
        notify::show_to(app, Priority::Normal, "scan", title, names(&r.added), "/games");
    }
    if !r.waiting.is_empty() {
        let n = r.waiting.len();
        let title = if n == 1 { tr!("1 neues Spiel entdeckt!", "1 new game discovered!").to_string() } else { trf!("{n} neue Spiele entdeckt!", "{n} new games discovered!") };
        notify::show_to(app, Priority::Normal, "scan", title, names(&r.waiting), "/games?view=found");
    }
}

// ── Abgleich ─────────────────────────────────────────────────

struct Known {
    id: i64,
    name: String,
    source: String,
    ext: Option<String>,
    install: String,
    exe: String,
    installed: Option<bool>,
}

fn known(db: &Database) -> AppResult<Vec<Known>> {
    db.with(|c| {
        let mut stmt = c.prepare("SELECT id, name, source, external_id, install_path, exe_path, installed FROM games")?;
        let rows = stmt.query_map([], |r| {
            Ok(Known { id: r.get(0)?, name: r.get(1)?, source: r.get(2)?, ext: r.get(3)?, install: r.get(4)?, exe: r.get(5)?, installed: r.get(6)? })
        })?;
        rows.collect()
    })
}

/// Ist das Laufwerk (oder die Netzwerkfreigabe) da? Sonst lässt sich über das Spiel nichts sagen.
fn drive_present(path: &str) -> bool {
    Path::new(path).ancestors().last().is_some_and(|root| root.as_os_str().is_empty() || root.exists())
}

fn file_name(path: &str) -> String {
    Path::new(path).file_name().map(|n| n.to_string_lossy().to_lowercase()).unwrap_or_default()
}

/// Gehört der Fund zu einem Spiel, dessen alter Ort nicht mehr existiert? Dann ist es umgezogen.
fn moved_from<'a>(g: &FoundGame, known: &'a [Known]) -> Option<&'a Known> {
    known.iter().find(|k| {
        let old = if k.install.is_empty() { &k.exe } else { &k.install };
        if old.is_empty() || same_path(&k.install, &g.install_path) || Path::new(old).exists() || !drive_present(old) {
            return false;
        }
        let same_id = k.source == g.source && k.ext.as_deref() == Some(g.external_id.as_str());
        // Ohne Launcher gibt es keine ID: gleicher Name und gleiche Start-Datei
        let same_game = g.suggestion
            && normalize_name(&k.name) == normalize_name(&g.name)
            && !file_name(&g.launch_target).is_empty()
            && file_name(&k.exe) == file_name(&g.launch_target);
        same_id || same_game
    })
}

/// Funde einsortieren: umgezogen, neu, bekannt. Rückgabe: Bericht und IDs direkt übernommener Spiele.
fn process(db: &Database, paths: &AppPaths, found: Vec<FoundGame>, auto_add: bool) -> AppResult<(Report, Vec<i64>)> {
    let mut report = Report { found: found.iter().filter(|g| !g.suggestion || g.source == "folder").count(), ..Default::default() };
    let library = known(db)?;

    for g in &found {
        let Some(k) = moved_from(g, &library) else { continue };
        db.with(|c| {
            c.execute(
                "UPDATE games SET install_path = ?1, exe_path = ?2, external_id = CASE WHEN source = 'folder' THEN ?3 ELSE external_id END, installed = 1 WHERE id = ?4",
                params![g.install_path, if k.exe.contains("://") { &k.exe } else { &g.launch_target }, g.external_id, k.id],
            )
        })?;
        report.moved.push(k.name.clone());
    }

    // Installiert oder nicht?
    for k in known(db)? {
        let place = if k.install.is_empty() { &k.exe } else { &k.install };
        if k.source == "group" || place.is_empty() || (place.contains("://") && k.source != "steam") || !drive_present(place) {
            continue;
        }
        let by_id = found.iter().any(|g| g.source == k.source && Some(g.external_id.as_str()) == k.ext.as_deref());
        // Steam lässt nach dem Deinstallieren oft Reste im Ordner → dort zählt nur Steams eigene Liste
        let now = if k.source == "steam" { by_id } else { by_id || Path::new(place).exists() };
        if k.installed != Some(now) {
            db.with(|c| c.execute("UPDATE games SET installed = ?1 WHERE id = ?2", params![now, k.id]))?;
        }
    }

    // Neues: Programme aus der Windows-Liste nur, wenn Spiel-Dateien im Ordner liegen
    let before = list(db)?;
    let fresh: Vec<FoundGame> = library::mark_in_library(db, found)?
        .into_iter()
        .filter(|g| !g.in_library && (g.source != "windows" || g.likely))
        .collect();
    // Nicht mehr Vorhandenes aus der Liste nehmen (außer das Laufwerk fehlt gerade)
    for old in before.iter().filter(|o| !o.ignored) {
        let still = fresh.iter().any(|g| g.source == old.game.source && g.external_id == old.game.external_id);
        if !still && drive_present(&old.game.install_path) {
            remove(db, &old.game.source, &old.game.external_id)?;
        }
    }
    let names: Vec<String> = known(db)?.iter().map(|k| normalize_name(&k.name)).collect();
    let mut add = Vec::new();
    for g in fresh {
        let seen = before.iter().find(|o| o.game.source == g.source && o.game.external_id == g.external_id);
        if seen.is_some_and(|o| o.ignored) {
            continue;
        }
        let sure = !g.suggestion || (g.source == "folder" && g.likely);
        if auto_add && sure && !names.contains(&normalize_name(&g.name)) {
            add.push(g);
            continue;
        }
        if seen.is_none() {
            report.waiting.push(g.name.clone());
        }
        store(db, &g, "new")?;
    }
    let mut ids = Vec::new();
    if !add.is_empty() {
        for g in &add {
            remove(db, &g.source, &g.external_id)?;
        }
        report.added = add.iter().map(|g| g.name.clone()).collect();
        ids = library::import(db, paths, add)?;
    }
    crate::catalog::link_library(db)?;
    Ok((report, ids))
}

// ── „Neue Entdeckungen“ ──────────────────────────────────────

fn store(db: &Database, g: &FoundGame, status: &str) -> AppResult<()> {
    let data = serde_json::to_string(g).map_err(|e| AppError::Internal(e.to_string()))?;
    db.with(|c| {
        c.execute(
            "INSERT INTO scan_found (source, external_id, data, status) VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT (source, external_id) DO UPDATE SET data = excluded.data, status = excluded.status",
            params![g.source, g.external_id, data, status],
        )
    })?;
    Ok(())
}

fn remove(db: &Database, source: &str, external_id: &str) -> AppResult<()> {
    db.with(|c| c.execute("DELETE FROM scan_found WHERE source = ?1 AND external_id = ?2", params![source, external_id]))?;
    Ok(())
}

pub fn list(db: &Database) -> AppResult<Vec<Found>> {
    let rows: Vec<(String, String, bool)> = db.with(|c| {
        let mut stmt = c.prepare("SELECT data, found_at, status = 'ignored' FROM scan_found ORDER BY found_at DESC, external_id")?;
        let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
        rows.collect()
    })?;
    let library: Vec<(String, String)> = known(db)?.into_iter().map(|k| (normalize_name(&k.name), k.name)).collect();
    Ok(rows
        .into_iter()
        .filter_map(|(data, found_at, ignored)| {
            let game: FoundGame = serde_json::from_str(&data).ok()?;
            let norm = normalize_name(&game.name);
            let also = library.iter().find(|(n, _)| *n == norm).map(|(_, name)| name.clone());
            Some(Found { game, found_at, ignored, also })
        })
        .collect())
}

/// Ausgewählte Funde (Quelle, ID) in die Bibliothek übernehmen
pub fn accept(db: &Database, paths: &AppPaths, keys: &[(String, String)]) -> AppResult<Vec<i64>> {
    let games: Vec<FoundGame> =
        list(db)?.into_iter().map(|f| f.game).filter(|g| keys.iter().any(|(s, e)| *s == g.source && *e == g.external_id)).collect();
    let ids = library::import(db, paths, games)?;
    for (source, ext) in keys {
        remove(db, source, ext)?;
    }
    Ok(ids)
}

pub fn set_ignored(db: &Database, keys: &[(String, String)], ignored: bool) -> AppResult<()> {
    let status = if ignored { "ignored" } else { "new" };
    db.with(|c| {
        for (source, ext) in keys {
            c.execute("UPDATE scan_found SET status = ?1 WHERE source = ?2 AND external_id = ?3", params![status, source, ext])?;
        }
        Ok(())
    })
}

/// Vom Nutzer gelöschte Spiele nicht nach drei Stunden wieder vorschlagen (rückgängig über „Ignoriert“).
pub fn ignore_deleted(db: &Database, game: &crate::db::games::Game) -> AppResult<()> {
    let Some(ext) = game.external_id.as_deref().filter(|_| super::SOURCES.contains(&game.source.as_str())) else { return Ok(()) };
    let g = FoundGame {
        source: game.source.clone(),
        external_id: ext.to_string(),
        name: game.name.clone(),
        install_path: game.install_path.clone(),
        launch_target: game.exe_path.clone(),
        launch_args: game.launch_args.clone(),
        in_library: false,
        suggestion: matches!(game.source.as_str(), "folder" | "windows"),
        likely: true,
    };
    store(db, &g, "ignored")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::games;

    /// Umstellung und erste Suche an einer KOPIE einer echten Datenbank:
    /// `DARKCORE_DB_COPY=<Datei> cargo test --lib live_real_database -- --ignored --nocapture`
    #[test]
    #[ignore = "braucht die Kopie einer echten Datenbank"]
    fn live_real_database() {
        let path = PathBuf::from(std::env::var_os("DARKCORE_DB_COPY").expect("DARKCORE_DB_COPY"));
        let count = |c: &rusqlite::Connection, t: &str| c.query_row(&format!("SELECT COUNT(*) FROM {t}"), [], |r| r.get::<_, i64>(0)).unwrap();
        let tables = ["games", "play_sessions", "settings", "notes", "game_categories"];
        let before = {
            let c = rusqlite::Connection::open(&path).unwrap();
            tables.map(|t| count(&c, t))
        };
        let db = Database::open(&path).unwrap();
        db.with(|c| Ok(assert_eq!(tables.map(|t| count(c, t)), before))).unwrap();
        db.with(|c| Ok(assert_eq!(c.query_row("PRAGMA integrity_check", [], |r| r.get::<_, String>(0))?, "ok"))).unwrap();
        crate::catalog::link_library(&db).unwrap();
        println!("{} Spiele, {} Einträge in der gemeinsamen Datenbank", before[0], crate::catalog::list(&db).unwrap().len());
        let e = env("echt");
        let found = crate::scanner::scan_all(&library::folders(&db));
        let (report, _) = process(&db, &e.paths, found.clone(), false).unwrap();
        println!("gefunden {}, verschoben {:?}", report.found, report.moved);
        for f in list(&db).unwrap() {
            println!("NEU [{}] {} {:?}", f.game.source, f.game.name, f.also);
        }
        // Zweite Suche: nichts ist noch einmal neu
        let (again, _) = process(&db, &e.paths, found, false).unwrap();
        assert!(again.waiting.is_empty() && again.moved.is_empty(), "{again:?}");
    }
    use std::path::PathBuf;

    struct Env {
        db: Database,
        paths: AppPaths,
        dir: PathBuf,
    }
    impl Drop for Env {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.dir);
        }
    }
    fn env(name: &str) -> Env {
        let dir = std::env::temp_dir().join(format!("dc-auto-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        Env { db: Database::open_in_memory().unwrap(), paths: AppPaths::new(dir.join("data")).unwrap(), dir }
    }
    impl Env {
        /// Legt einen Spielordner mit EXE an
        fn game(&self, source: &str, ext: &str, folder: &str, suggestion: bool) -> FoundGame {
            let dir = self.dir.join(folder);
            std::fs::create_dir_all(&dir).unwrap();
            let exe = dir.join("game.exe");
            std::fs::write(&exe, b"x").unwrap();
            let name = folder.rsplit('/').next().unwrap().to_string();
            FoundGame {
                source: source.into(),
                external_id: if source == "folder" { exe.display().to_string() } else { ext.into() },
                name,
                install_path: dir.display().to_string(),
                launch_target: if source == "steam" { format!("steam://rungameid/{ext}") } else { exe.display().to_string() },
                launch_args: String::new(),
                in_library: false,
                suggestion,
                likely: true,
            }
        }
        fn scan(&self, found: &[FoundGame], auto: bool) -> Report {
            process(&self.db, &self.paths, found.to_vec(), auto).unwrap().0
        }
    }
    fn key(g: &FoundGame) -> (String, String) {
        (g.source.clone(), g.external_id.clone())
    }

    #[test]
    fn runs_every_three_hours_even_after_a_restart() {
        assert!(due(None, 1000));
        assert!(!due(Some(1000), 1000 + INTERVAL_SECS - 1));
        assert!(due(Some(1000), 1000 + INTERVAL_SECS));
        assert!(due(Some(999_999), 1000), "verstellte Uhr blockiert nicht");
    }

    #[test]
    fn new_games_wait_once_and_never_twice() {
        let e = env("wait");
        let a = e.game("steam", "1", "A", false);
        assert_eq!(e.scan(&[a.clone()], false).waiting, vec!["A"]);
        assert!(e.scan(&[a.clone()], false).waiting.is_empty(), "zweite Suche meldet nichts Neues");
        assert!(games::list(&e.db).unwrap().is_empty());
        accept(&e.db, &e.paths, &[key(&a)]).unwrap();
        assert_eq!(games::list(&e.db).unwrap().len(), 1);
        assert!(e.scan(&[a], false).waiting.is_empty());
        assert!(list(&e.db).unwrap().is_empty());
    }

    #[test]
    fn auto_add_takes_only_sure_finds() {
        let e = env("add");
        let steam = e.game("steam", "1", "A", false);
        let mut unsure = e.game("folder", "", "B", true);
        unsure.likely = false;
        let windows = e.game("windows", "w", "C", true);
        let second = FoundGame { external_id: "Epic1".into(), ..e.game("epic", "Epic1", "D/A", false) };
        let r = e.scan(&[steam, unsure, windows], true);
        assert_eq!((r.added.clone(), r.waiting.clone()), (vec!["A".to_string()], vec!["B".to_string(), "C".to_string()]));
        // Gleiches Spiel in einem anderen Launcher: erst fragen, und sagen, dass es das schon gibt
        assert_eq!(e.scan(&[second], true).waiting, vec!["A"]);
        assert_eq!(list(&e.db).unwrap().iter().find(|f| f.game.source == "epic").unwrap().also.as_deref(), Some("A"));
    }

    #[test]
    fn deleted_and_ignored_games_stay_away() {
        let e = env("ignore");
        let a = e.game("steam", "1", "A", false);
        e.scan(&[a.clone()], true);
        let game = games::list(&e.db).unwrap().remove(0);
        ignore_deleted(&e.db, &game).unwrap();
        games::delete(&e.db, game.id).unwrap();
        let r = e.scan(&[a.clone()], true);
        assert!(r.added.is_empty() && r.waiting.is_empty());
        set_ignored(&e.db, &[key(&a)], false).unwrap();
        assert!(!list(&e.db).unwrap()[0].ignored);
    }

    #[test]
    fn moved_games_keep_their_entry() {
        let e = env("move");
        let old = e.game("steam", "1", "alt/A", false);
        let own = e.game("folder", "", "alt/Gothic", true);
        e.scan(&[old.clone(), own.clone()], true);
        std::fs::remove_dir_all(e.dir.join("alt")).unwrap();
        let (new, own2) = (e.game("steam", "1", "neu/A", false), e.game("folder", "", "neu/Gothic", true));
        let r = e.scan(&[new.clone(), own2.clone()], true);
        assert_eq!(r.moved, vec!["A", "Gothic"]);
        assert!(r.added.is_empty() && r.waiting.is_empty());
        let all = games::list(&e.db).unwrap();
        assert_eq!(all.len(), 2);
        assert_eq!((all[0].install_path.as_str(), all[0].exe_path.as_str()), (new.install_path.as_str(), "steam://rungameid/1"));
        assert_eq!(all[1].exe_path, own2.launch_target);
    }

    #[test]
    fn uninstalled_is_noticed_but_a_missing_drive_is_not() {
        let e = env("inst");
        let a = e.game("steam", "1", "A", false);
        e.scan(&[a.clone()], true);
        let flag = |e: &Env| e.db.with(|c| c.query_row("SELECT installed FROM games", [], |r| r.get::<_, Option<bool>>(0))).unwrap();
        assert_eq!(flag(&e), Some(true));
        e.scan(&[], true);
        assert_eq!(flag(&e), Some(false));
        e.scan(&[a], true);
        assert_eq!(flag(&e), Some(true));
        let free = ('D'..='Z').rev().map(|d| format!("{d}:\\")).find(|d| !Path::new(d).exists()).unwrap();
        e.db.with(|c| c.execute("UPDATE games SET install_path = ?1", [format!("{free}A")])).unwrap();
        e.scan(&[], true);
        assert_eq!(flag(&e), Some(true), "Laufwerk fehlt → nichts behaupten");
    }

    #[test]
    fn vanished_finds_leave_the_list() {
        let e = env("gone");
        let a = e.game("steam", "1", "A", false);
        e.scan(&[a], false);
        assert_eq!(list(&e.db).unwrap().len(), 1);
        e.scan(&[], false);
        assert!(list(&e.db).unwrap().is_empty());
    }

    #[test]
    fn a_linked_folder_is_the_same_game() {
        let e = env("junction");
        let real = e.game("folder", "", "Echt Spiel", true);
        library::import(&e.db, &e.paths, vec![real.clone()]).unwrap();
        // Alter Platz: nur noch eine Verknüpfung auf den neuen Ordner
        let link = e.dir.join("Alt");
        let ok = std::process::Command::new("cmd").args(["/C", "mklink", "/J"]).arg(&link).arg(&real.install_path).output().unwrap();
        assert!(ok.status.success(), "{ok:?}");
        let g = FoundGame {
            source: "windows".into(),
            external_id: "farm_is1".into(),
            install_path: format!("{}\\", link.display()),
            launch_target: link.join("game.exe").display().to_string(),
            ..real
        };
        let (r, _) = process(&e.db, &e.paths, vec![g], false).unwrap();
        std::fs::remove_dir(&link).unwrap(); // nur die Verknüpfung
        assert!(r.waiting.is_empty(), "{r:?}");
    }
}
