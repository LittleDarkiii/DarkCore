//! Commands: Mod Manager. Alles, was Dateien anfasst, läuft außerhalb des Oberflächen-Threads, nacheinander
//! (`ModState::busy`) und nie, während das betroffene Spiel läuft.

use crate::commands::games::blocking;
use crate::db::{self, Database};
use crate::error::{AppError, AppResult};
use crate::modules::{self, ModuleId};
use crate::mods::conflicts::{self, Issue, Level};
use crate::mods::install::{self, Incoming, Origin};
use crate::mods::profiles::{self, Profile, Unsaved};
use crate::mods::targets::{self, Custom, Dirs, Target};
use crate::mods::{self, backup, modrinth, ModItem, ModState, Staged};
use crate::notify::{self, Priority};
use crate::paths::AppPaths;
use serde::{Deserialize, Serialize};
use std::cell::Cell;
use std::path::{Path, PathBuf};
use std::time::Instant;
use tauri::{AppHandle, Emitter, Manager};

pub const EVENT_PROGRESS: &str = "mods://progress";
pub const EVENT_CHANGED: &str = "mods://changed";

/// Alle Mod-Ordner. Die Demo arbeitet nur in ihrem eigenen Übungsordner, nie an echten Mods.
pub fn all_targets(app: &AppHandle) -> AppResult<Vec<Target>> {
    let db = app.state::<Database>();
    if crate::demo::is_demo(&app.config().identifier) {
        let base = mods::demo::folder(&app.state::<AppPaths>().data_dir);
        return targets::all(&db, &mods::demo::dirs(&base), &mods::demo::instances(&base));
    }
    let path = |r: tauri::Result<PathBuf>| r.map_err(|e| AppError::Internal(e.to_string()));
    let dirs = Dirs { documents: path(app.path().document_dir())?, roaming: path(app.path().config_dir())? };
    targets::all(&db, &dirs, &crate::scanner::minecraft::scan())
}

fn target(app: &AppHandle, key: &str) -> AppResult<Target> {
    if !modules::is_enabled(&app.state::<Database>(), ModuleId::Mods) {
        return Err(AppError::Invalid(tr!("Der Mod Manager ist ausgeschaltet", "The Mod Manager is switched off").into()));
    }
    all_targets(app)?.into_iter().find(|t| t.key == key).ok_or_else(|| AppError::NotFound(tr!("Mod-Ordner", "Mod folder").into()))
}

fn stage_root(app: &AppHandle) -> PathBuf {
    app.state::<AppPaths>().data_dir.join("mod-staging")
}

/// Beim Start: unterbrochene Verschiebungen zurücknehmen und alte Vorschauen löschen
pub fn clean_up(app: &AppHandle) {
    let _ = mods::recover(&app.state::<Database>());
    if crate::demo::is_demo(&app.config().identifier) {
        let _ = mods::demo::seed(&mods::demo::folder(&app.state::<AppPaths>().data_dir));
    }
    let dir = stage_root(app);
    std::thread::spawn(move || {
        let _ = std::fs::remove_dir_all(dir);
    });
}

#[derive(Clone, Serialize)]
struct ProgressEvent {
    done: u64,
    total: u64,
}

/// Meldet den Fortschritt höchstens zehnmal pro Sekunde
fn progress(app: &AppHandle) -> impl Fn(u64, u64) + '_ {
    let last = Cell::new(None::<Instant>);
    move |done, total| {
        if done >= total || last.get().is_none_or(|l| l.elapsed().as_millis() >= 100) {
            last.set(Some(Instant::now()));
            let _ = app.emit(EVENT_PROGRESS, ProgressEvent { done, total });
        }
    }
}

/// Mitteilung nur, wenn DARKCORE gerade nicht im Vordergrund ist – sonst sieht man das Ergebnis ja
fn tell(app: &AppHandle, title: &str, body: String, key: &str) {
    let focused = app.get_webview_window("main").is_some_and(|w| w.is_focused().unwrap_or(false));
    if !focused {
        notify::show_to(app, Priority::Normal, "mods", title, body, route(key));
    }
}

pub fn route(key: &str) -> String {
    let mut out = String::from("/mods?spiel=");
    for b in key.bytes() {
        if b.is_ascii_alphanumeric() || b"-_.".contains(&b) {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TargetInfo {
    #[serde(flatten)]
    target: Target,
    exists: bool,
    count: usize,
    enabled: usize,
    size: u64,
    /// Sichere Konflikte
    sure: usize,
    profile: Option<String>,
}

#[tauri::command]
pub async fn mods_targets(app: AppHandle) -> AppResult<Vec<TargetInfo>> {
    blocking(move || {
        let db = app.state::<Database>();
        all_targets(&app)?
            .into_iter()
            .map(|t| {
                // Ein unlesbarer Ordner darf nicht die ganze Übersicht verhindern
                let items = mods::list(&db, &t).unwrap_or_default();
                Ok(TargetInfo {
                    exists: t.dir.is_dir(),
                    count: items.len(),
                    enabled: items.iter().filter(|m| m.enabled).count(),
                    size: items.iter().map(|m| m.size).sum(),
                    sure: conflicts::find(&t, &items).iter().filter(|i| i.level == Level::Sure).count(),
                    profile: profiles::all(&db, &t, &items)?.into_iter().find(|p| p.active).map(|p| p.name),
                    target: t,
                })
            })
            .collect()
    })
    .await
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct View {
    target: Target,
    exists: bool,
    running: bool,
    mods: Vec<ModItem>,
    issues: Vec<Issue>,
    profiles: Vec<Profile>,
}

fn view(app: &AppHandle, t: Target) -> AppResult<View> {
    let db = app.state::<Database>();
    let mods = mods::list(&db, &t)?;
    Ok(View { exists: t.dir.is_dir(), running: targets::running(&t), issues: conflicts::find(&t, &mods), profiles: profiles::all(&db, &t, &mods)?, mods, target: t })
}

#[tauri::command]
pub async fn mods_view(app: AppHandle, key: String) -> AppResult<View> {
    blocking(move || view(&app, target(&app, &key)?)).await
}

/// Änderung ausführen: allein, bei beendetem Spiel, danach der neue Stand
async fn change(app: AppHandle, key: String, f: impl FnOnce(&AppHandle, &Database, &Target) -> AppResult<()> + Send + 'static) -> AppResult<View> {
    blocking(move || {
        let t = target(&app, &key)?;
        {
            let state = app.state::<ModState>();
            let _busy = state.busy.lock().unwrap_or_else(|e| e.into_inner());
            mods::ensure_idle(&t)?;
            f(&app, &app.state::<Database>(), &t)?;
        }
        let _ = app.emit(EVENT_CHANGED, ());
        view(&app, t)
    })
    .await
}

#[tauri::command]
pub async fn mods_toggle(app: AppHandle, key: String, files: Vec<String>, on: bool) -> AppResult<View> {
    change(app, key, move |_, db, t| mods::set_enabled(db, t, &files, on)).await
}

fn auto_backup(app: &AppHandle, db: &Database, t: &Target, items: &[&ModItem], label: &str) -> AppResult<()> {
    if items.is_empty() || !backup::auto_on(db) {
        return Ok(());
    }
    backup::create(&backup::root(db, &app.state::<AppPaths>()), t, items, label, "auto", &progress(app)).map(|_| ())
}

#[tauri::command]
pub async fn mods_remove(app: AppHandle, key: String, files: Vec<String>) -> AppResult<View> {
    change(app, key, move |app, db, t| {
        let items = mods::list(db, t)?;
        let gone: Vec<&ModItem> = items.iter().filter(|m| files.contains(&m.file)).collect();
        auto_backup(app, db, t, &gone, tr!("Vor dem Entfernen", "Before removing"))?;
        install::remove(db, t, &gone)
    })
    .await
}

// ── Installieren ─────────────────────────────────────────────

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Preview {
    id: String,
    items: Vec<Incoming>,
    /// Dateien, mit denen nichts anzufangen war: (Name, Grund)
    failed: Vec<(String, String)>,
}

fn keep(app: &AppHandle, t: &Target, id: String, dir: PathBuf, items: Vec<Incoming>, failed: Vec<(String, String)>) -> Preview {
    let state = app.state::<ModState>();
    let mut staged = state.staged.lock().unwrap_or_else(|e| e.into_inner());
    // Es gibt immer nur eine offene Vorschau
    for (_, old) in staged.drain() {
        let _ = std::fs::remove_dir_all(old.dir);
    }
    staged.insert(id.clone(), Staged { target: t.key.clone(), dir, items: items.clone() });
    Preview { id, items, failed }
}

#[tauri::command]
pub async fn mods_inspect(app: AppHandle, key: String, paths: Vec<String>) -> AppResult<Preview> {
    blocking(move || {
        let t = target(&app, &key)?;
        let db = app.state::<Database>();
        let installed = mods::list(&db, &t)?;
        let id = uuid::Uuid::new_v4().simple().to_string();
        let dir = stage_root(&app).join(&id);
        let (mut items, mut failed) = (Vec::<Incoming>::new(), Vec::new());
        for p in paths.iter().take(200) {
            let path = Path::new(p);
            match install::inspect(&t, path, &dir, &installed, &Origin::default()) {
                Ok(found) => {
                    for i in found {
                        if !items.iter().any(|x| x.file.eq_ignore_ascii_case(&i.file)) {
                            items.push(i);
                        }
                    }
                }
                Err(e) => {
                    let reason = match e {
                        AppError::Invalid(m) => m,
                        other => other.to_string(),
                    };
                    failed.push((path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default(), reason));
                }
            }
        }
        Ok(keep(&app, &t, id, dir, items, failed))
    })
    .await
}

#[tauri::command]
pub async fn mods_fetch(app: AppHandle, key: String, wanted: Vec<modrinth::Wanted>) -> AppResult<Preview> {
    blocking(move || {
        let t = target(&app, &key)?;
        let installed = mods::list(&app.state::<Database>(), &t)?;
        let id = uuid::Uuid::new_v4().simple().to_string();
        let dir = stage_root(&app).join(&id);
        match modrinth::prepare(&t, &wanted, &dir, &installed, &progress(&app)) {
            Ok(items) => Ok(keep(&app, &t, id, dir, items, vec![])),
            Err(e) => {
                let _ = std::fs::remove_dir_all(dir);
                Err(e)
            }
        }
    })
    .await
}

#[tauri::command]
pub async fn mods_commit(app: AppHandle, key: String, id: String, files: Vec<String>) -> AppResult<View> {
    let app2 = app.clone();
    let result = change(app, key, move |app, db, t| {
        let state = app.state::<ModState>();
        let staged = state.staged.lock().unwrap_or_else(|e| e.into_inner()).remove(&id).filter(|s| s.target == t.key);
        let Some(staged) = staged else {
            return Err(AppError::Invalid(tr!("Die Vorschau ist nicht mehr aktuell. Bitte wähle die Datei noch einmal.", "The preview is out of date. Please choose the file again.").into()));
        };
        let result = (|| {
            let installed = mods::list(db, t)?;
            let chosen: Vec<Incoming> = staged.items.iter().filter(|i| files.contains(&i.file)).cloned().collect();
            let old: Vec<&ModItem> = installed.iter().filter(|m| chosen.iter().any(|c| c.replaces.contains(&m.file))).collect();
            auto_backup(app, db, t, &old, tr!("Vor dem Aktualisieren", "Before updating"))?;
            install::commit(db, t, &chosen, &installed, &progress(app))?;
            tell(app, tr!("Installation abgeschlossen", "Installation complete"), trf!("{}: {} Mod(s) installiert", "{}: {} mod(s) installed", t.name, chosen.len()), &t.key);
            Ok(())
        })();
        if result.is_ok() {
            let _ = std::fs::remove_dir_all(&staged.dir);
        } else {
            // Nach einem Fehler (z. B. Datei gerade geöffnet) kann man es ohne neues Herunterladen noch einmal versuchen
            state.staged.lock().unwrap_or_else(|e| e.into_inner()).insert(id, staged);
        }
        result
    })
    .await;
    if let Err(e) = &result {
        eprintln!("Mod-Installation: {e}");
        let _ = app2.emit(EVENT_CHANGED, ());
    }
    result
}

#[tauri::command]
pub async fn mods_cancel(app: AppHandle, id: String) -> AppResult<()> {
    blocking(move || {
        let staged = app.state::<ModState>().staged.lock().unwrap_or_else(|e| e.into_inner()).remove(&id);
        if let Some(s) = staged {
            let _ = std::fs::remove_dir_all(s.dir);
        }
        Ok(())
    })
    .await
}

// ── Eigene Mod-Ordner, Links ─────────────────────────────────

/// Mod-Ordner für ein Spiel selbst festlegen (`None` = wieder entfernen, die Dateien bleiben)
#[tauri::command]
pub async fn mods_set_custom(app: AppHandle, game_id: i64, dir: Option<String>) -> AppResult<()> {
    blocking(move || {
        let db = app.state::<Database>();
        let mut list = targets::custom(&db);
        list.retain(|c| c.game_id != game_id);
        if let Some(dir) = dir {
            let p = Path::new(&dir);
            if !p.is_absolute() || !p.is_dir() {
                return Err(AppError::Invalid(tr!("Bitte einen vorhandenen Ordner wählen", "Please choose an existing folder").into()));
            }
            let system = ["SystemRoot", "ProgramData"].iter().filter_map(|v| std::env::var(v).ok()).any(|s| p.starts_with(&s));
            if p.file_name().is_none() || system {
                return Err(AppError::Invalid(tr!("Bitte nur den Mod-Ordner des Spiels wählen, kein ganzes Laufwerk und keinen Windows-Ordner", "Please choose only the game's mod folder, not a whole drive or a Windows folder").into()));
            }
            list.push(Custom { game_id, dir });
        }
        db::settings::set(&db, targets::SETTING_CUSTOM, &serde_json::to_string(&list).map_err(|e| AppError::Internal(e.to_string()))?)?;
        let _ = app.emit(EVENT_CHANGED, ());
        Ok(())
    })
    .await
}

#[tauri::command]
pub async fn mods_open_folder(app: AppHandle, key: String) -> AppResult<()> {
    blocking(move || {
        if key == "backups" {
            let dir = backup::root(&app.state::<Database>(), &app.state::<AppPaths>());
            std::fs::create_dir_all(&dir)?;
            return crate::launcher::open_folder(&dir);
        }
        crate::launcher::open_folder(&target(&app, &key)?.dir)
    })
    .await
}

/// Nur Seiten bekannter Mod-Anbieter
fn page_ok(url: &str) -> bool {
    const HOSTS: [&str; 6] = ["modrinth.com", "www.curseforge.com", "www.farming-simulator.com", "www.nexusmods.com", "mods.factorio.com", "thunderstore.io"];
    let Some(rest) = url.strip_prefix("https://") else { return false };
    let host = rest.split(['/', '?', '#']).next().unwrap_or("");
    HOSTS.contains(&host) && url.len() < 300 && url.chars().all(|c| c.is_ascii_alphanumeric() || "-_./:?=&%+~".contains(c))
}

#[tauri::command]
pub fn mods_open_url(url: String) -> AppResult<()> {
    if !page_ok(&url) {
        return Err(AppError::Invalid(tr!("Diese Art von Link ist nicht erlaubt", "This type of link isn't allowed").into()));
    }
    crate::launcher::open_url(&url)
}

// ── Profile ──────────────────────────────────────────────────

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", tag = "type")]
pub enum ProfileAction {
    Create { name: String },
    Rename { id: i64, name: String },
    Duplicate { id: i64 },
    Delete { id: i64 },
    SetFiles { id: i64, files: Vec<String> },
    SaveActive,
    Activate { id: i64, unsaved: Unsaved },
    Export { id: i64, path: String },
    /// `digest` aus der Vorschau (`mods_profile_inspect`)
    Import { path: String, name: String, digest: String },
}

#[tauri::command]
pub async fn mods_profile(app: AppHandle, key: String, action: ProfileAction) -> AppResult<View> {
    use ProfileAction as A;
    let act = move |app: &AppHandle, db: &Database, t: &Target| -> AppResult<()> {
        match action {
            A::Create { name } => profiles::create(db, t, &name).map(|_| ()),
            A::Rename { id, name } => profiles::rename(db, t, id, &name),
            A::Duplicate { id } => profiles::duplicate(db, t, id).map(|_| ()),
            A::Delete { id } => profiles::delete(db, t, id),
            A::SetFiles { id, files } => profiles::set_files(db, t, id, &files),
            A::SaveActive => profiles::save_active(db, t),
            A::Activate { id, unsaved } => {
                mods::ensure_idle(t)?;
                let root = backup::root(db, &app.state::<AppPaths>());
                profiles::activate(db, t, id, unsaved, &|items, label| backup::create(&root, t, items, label, "auto", &progress(app)).map(|_| ()))
            }
            A::Export { id, path } => profiles::export(db, t, id, Path::new(&path)),
            A::Import { path, name, digest } => profiles::import(db, t, Path::new(&path), &name, &digest).map(|_| ()),
        }
    };
    blocking(move || {
        let t = target(&app, &key)?;
        {
            let state = app.state::<ModState>();
            let _busy = state.busy.lock().unwrap_or_else(|e| e.into_inner());
            act(&app, &app.state::<Database>(), &t)?;
        }
        let _ = app.emit(EVENT_CHANGED, ());
        view(&app, t)
    })
    .await
}

/// Profil-Datei ansehen: Was ist da, was fehlt? Verändert nichts.
#[tauri::command]
pub async fn mods_profile_inspect(app: AppHandle, key: String, path: String) -> AppResult<profiles::Import> {
    blocking(move || profiles::inspect(&app.state::<Database>(), &target(&app, &key)?, Path::new(&path))).await
}

// ── Backups ──────────────────────────────────────────────────

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Backups {
    dir: String,
    items: Vec<backup::Backup>,
}

fn backups(app: &AppHandle) -> Backups {
    let root = backup::root(&app.state::<Database>(), &app.state::<AppPaths>());
    Backups { items: backup::all(&root), dir: root.display().to_string() }
}

#[tauri::command]
pub async fn mods_backups(app: AppHandle) -> AppResult<Backups> {
    blocking(move || Ok(backups(&app))).await
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", tag = "type")]
pub enum BackupAction {
    /// `files` leer = alle Mods, `profile` = nur die Mods eines Profils
    Create { key: String, label: String, files: Vec<String>, profile: Option<i64> },
    Restore { key: String, id: String, files: Vec<String> },
    Rename { id: String, label: String },
    Delete { id: String },
}

#[tauri::command]
pub async fn mods_backup(app: AppHandle, action: BackupAction) -> AppResult<Backups> {
    use BackupAction as B;
    blocking(move || {
        let db = app.state::<Database>();
        let root = backup::root(&db, &app.state::<AppPaths>());
        let state = app.state::<ModState>();
        let _busy = state.busy.lock().unwrap_or_else(|e| e.into_inner());
        match action {
            B::Create { key, label, files, profile } => {
                let t = target(&app, &key)?;
                let all = mods::list(&db, &t)?;
                let of_profile = match profile {
                    Some(id) => Some(profiles::all(&db, &t, &all)?.into_iter().find(|p| p.id == id).ok_or_else(|| AppError::NotFound(tr!("Profil", "Profile").into()))?),
                    None => None,
                };
                let chosen: Vec<&ModItem> = all
                    .iter()
                    .filter(|m| match &of_profile {
                        Some(p) => p.items.iter().any(|i| i.file == m.file),
                        None => files.is_empty() || files.contains(&m.file),
                    })
                    .collect();
                let kind = if of_profile.is_some() { "profile" } else { "manual" };
                match backup::create(&root, &t, &chosen, &label, kind, &progress(&app)) {
                    Ok(b) => tell(&app, tr!("Mod-Backup fertig", "Mod backup finished"), trf!("{}: {} Mods gesichert", "{}: {} mods backed up", t.name, b.mods.len()), &t.key),
                    Err(e) => {
                        tell(&app, tr!("Mod-Backup fehlgeschlagen", "Mod backup failed"), e.to_string(), &t.key);
                        return Err(e);
                    }
                }
            }
            B::Restore { key, id, files } => {
                let t = target(&app, &key)?;
                mods::ensure_idle(&t)?;
                backup::restore(&db, &root, &t, &id, &files, &progress(&app))?;
                let _ = app.emit(EVENT_CHANGED, ());
            }
            B::Rename { id, label } => backup::rename(&root, &id, &label)?,
            B::Delete { id } => backup::delete(&root, &id)?,
        }
        Ok(backups(&app))
    })
    .await
}

// ── Modrinth ─────────────────────────────────────────────────

#[tauri::command]
pub async fn mods_search(app: AppHandle, key: String, term: String, page: u32) -> AppResult<modrinth::Hits> {
    blocking(move || {
        let t = target(&app, &key)?;
        let mods = mods::list(&app.state::<Database>(), &t)?;
        modrinth::search(&t, &term, page, &mods)
    })
    .await
}

#[tauri::command]
pub async fn mods_updates(app: AppHandle, key: String) -> AppResult<modrinth::Updates> {
    blocking(move || {
        let t = target(&app, &key)?;
        let db = app.state::<Database>();
        modrinth::updates(&db, &t, &mods::list(&db, &t)?)
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_known_mod_sites_open() {
        assert!(page_ok("https://modrinth.com/mod/sodium/version/abc"));
        assert!(page_ok("https://www.farming-simulator.com/mods.php?title=fs2025"));
        for bad in ["http://modrinth.com/", "https://modrinth.com.evil.de/", "https://evil.de/?modrinth.com", "https://modrinth.com@evil.de/", "https://modrinth.com/\" & calc", "file:///c:/"] {
            assert!(!page_ok(bad), "{bad}");
        }
    }

    #[test]
    fn routes_are_encoded() {
        assert_eq!(route("fs:2025"), "/mods?spiel=fs%3A2025");
        assert_eq!(route("mc:c:\\a b"), "/mods?spiel=mc%3Ac%3A%5Ca%20b");
    }
}
