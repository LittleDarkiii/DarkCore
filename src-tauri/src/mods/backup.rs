//! Mod-Backups: ein Ordner je Backup mit den Mod-Dateien und einer kleinen Beschreibung (`backup.json`).
//! Bewusst kein großes Archiv – so ist ein einzelner Fehler nie das Ende des ganzen Backups.

use super::install::{self, Progress, Put};
use super::targets::Target;
use super::{extract, list, tree_size, ModItem};
use crate::db::{self, Database};
use crate::error::{AppError, AppResult};
use crate::paths::AppPaths;
use serde::{Deserialize, Serialize};
use std::io::Read;
use std::path::{Path, PathBuf};

pub const SETTING_DIR: &str = "mods.backupDir";
/// „0“ = kein automatisches Backup vor dem Ersetzen oder Entfernen
pub const SETTING_AUTO: &str = "mods.autoBackup";
const FILE: &str = "backup.json";
const KEEP_AUTO: usize = 10;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Saved {
    pub file: String,
    pub name: String,
    pub version: String,
    pub enabled: bool,
    pub size: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Backup {
    #[serde(default)]
    pub id: String,
    pub target: String,
    pub game: String,
    pub label: String,
    /// manual | auto | profile
    pub kind: String,
    pub created_at: String,
    pub size: u64,
    pub mods: Vec<Saved>,
}

pub fn root(db: &Database, paths: &AppPaths) -> PathBuf {
    db::settings::get(db, SETTING_DIR).ok().flatten().filter(|s| !s.trim().is_empty()).map(PathBuf::from).unwrap_or_else(|| paths.data_dir.join("mod-backups"))
}

pub fn auto_on(db: &Database) -> bool {
    db::settings::get(db, SETTING_AUTO).ok().flatten().as_deref() != Some("0")
}

/// Ordner eines Backups – die Kennung kommt aus der Oberfläche und darf nur ein einfacher Name sein
fn dir_of(root: &Path, id: &str) -> AppResult<PathBuf> {
    let dir = root.join(id);
    if !extract::safe_name(id) || !dir.join(FILE).is_file() {
        return Err(AppError::NotFound(tr!("Backup", "Backup").into()));
    }
    Ok(dir)
}

fn read(dir: &Path) -> Option<Backup> {
    let mut b: Backup = serde_json::from_slice(&std::fs::read(dir.join(FILE)).ok()?).ok()?;
    b.id = dir.file_name()?.to_string_lossy().to_string();
    Some(b)
}

fn write(dir: &Path, b: &Backup) -> AppResult<()> {
    let text = serde_json::to_string_pretty(b).map_err(|e| AppError::Internal(e.to_string()))?;
    let tmp = dir.join("backup.json.neu");
    std::fs::write(&tmp, text)?;
    std::fs::rename(tmp, dir.join(FILE))?;
    Ok(())
}

/// Alle Backups, neueste zuerst
pub fn all(root: &Path) -> Vec<Backup> {
    let mut out: Vec<Backup> = std::fs::read_dir(root).into_iter().flatten().flatten().filter_map(|e| read(&e.path())).collect();
    out.sort_by(|a, b| (&b.created_at, &b.id).cmp(&(&a.created_at, &a.id)));
    out
}

pub fn create(root: &Path, t: &Target, items: &[&ModItem], label: &str, kind: &str, progress: Progress) -> AppResult<Backup> {
    let b = save(root, t, items, label, kind, progress)?;
    if kind == "auto" {
        prune(root, t, None);
    }
    Ok(b)
}

fn save(root: &Path, t: &Target, items: &[&ModItem], label: &str, kind: &str, progress: Progress) -> AppResult<Backup> {
    if items.is_empty() {
        return Err(AppError::Invalid(tr!("Es gibt keine Mods zum Sichern", "There are no mods to back up").into()));
    }
    if root.starts_with(&t.dir) {
        return Err(AppError::Invalid(tr!("Der Backup-Ordner darf nicht im Mod-Ordner liegen", "The backup folder must not be inside the mod folder").into()));
    }
    let now = chrono::Local::now();
    let id = format!("{}-{}", now.format("%Y-%m-%d_%H-%M-%S"), &uuid::Uuid::new_v4().simple().to_string()[..6]);
    let tmp = root.join(format!("{id}.unvollstaendig"));
    let result = (|| {
        std::fs::create_dir_all(tmp.join("mods"))?;
        // Ein- und ausgeschaltete Fassung derselben Datei: die eingeschaltete zählt
        let mut mods: Vec<&ModItem> = Vec::new();
        for m in items {
            match mods.iter().position(|x| x.file == m.file) {
                Some(i) if m.enabled => mods[i] = m,
                Some(_) => {}
                None => mods.push(m),
            }
        }
        let pairs: Vec<_> = mods.iter().map(|m| (m.path.clone(), tmp.join("mods").join(&m.file))).collect();
        install::copy_all(&pairs, progress)?;
        let saved: Vec<Saved> = mods
            .iter()
            .map(|m| Saved { file: m.file.clone(), name: m.meta.name.clone(), version: m.meta.version.clone(), enabled: m.enabled, size: tree_size(&tmp.join("mods").join(&m.file)) })
            .collect();
        let b = Backup {
            id: id.clone(),
            target: t.key.clone(),
            game: t.name.clone(),
            label: label.trim().chars().take(80).collect(),
            kind: kind.into(),
            created_at: chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string(),
            size: saved.iter().map(|s| s.size).sum(),
            mods: saved,
        };
        write(&tmp, &b)?;
        std::fs::rename(&tmp, root.join(&id))?;
        Ok(b)
    })();
    if result.is_err() {
        let _ = std::fs::remove_dir_all(&tmp);
    }
    result
}

/// Nur die neuesten automatischen Backups behalten. `keep` wird gerade noch gebraucht.
fn prune(root: &Path, t: &Target, keep: Option<&str>) {
    for old in all(root).iter().filter(|b| b.kind == "auto" && b.target == t.key).skip(KEEP_AUTO) {
        if keep != Some(old.id.as_str()) {
            let _ = std::fs::remove_dir_all(root.join(&old.id));
        }
    }
}

pub fn rename(root: &Path, id: &str, label: &str) -> AppResult<()> {
    let label: String = label.trim().chars().take(80).collect();
    if label.is_empty() {
        return Err(AppError::Invalid(tr!("Bitte einen Namen eingeben", "Please enter a name").into()));
    }
    let dir = dir_of(root, id)?;
    let mut b = read(&dir).ok_or_else(|| AppError::Invalid(tr!("Das Backup ist nicht lesbar", "The backup is not readable").into()))?;
    b.label = label;
    write(&dir, &b)
}

pub fn delete(root: &Path, id: &str) -> AppResult<()> {
    std::fs::remove_dir_all(dir_of(root, id)?)?;
    Ok(())
}

/// Steht in beiden Dateien bzw. Ordnern genau dasselbe? Im Zweifel nein – dann wird lieber einmal zu viel gesichert.
fn same_content(a: &Path, b: &Path) -> bool {
    let (Ok(ma), Ok(mb)) = (std::fs::symlink_metadata(a), std::fs::symlink_metadata(b)) else { return false };
    if ma.is_dir() && mb.is_dir() {
        let names = |d: &Path| -> Option<std::collections::BTreeSet<_>> { Some(std::fs::read_dir(d).ok()?.flatten().map(|e| e.file_name()).collect()) };
        let (Some(na), Some(nb)) = (names(a), names(b)) else { return false };
        return na == nb && na.iter().all(|n| same_content(&a.join(n), &b.join(n)));
    }
    if !ma.is_file() || !mb.is_file() || ma.len() != mb.len() {
        return false;
    }
    let (Ok(mut fa), Ok(mut fb)) = (std::fs::File::open(a), std::fs::File::open(b)) else { return false };
    let (mut ba, mut bb) = (vec![0u8; 256 * 1024], vec![0u8; 256 * 1024]);
    loop {
        let Ok(n) = fa.read(&mut ba) else { return false };
        if n == 0 {
            return true;
        }
        if fb.read_exact(&mut bb[..n]).is_err() || ba[..n] != bb[..n] {
            return false;
        }
    }
}

/// Mods aus einem Backup zurückholen (`files` leer = alle). Andere Mods bleiben, wie sie sind.
/// Rückgabe: Zahl der zurückgeholten Mods.
pub fn restore(db: &Database, root: &Path, t: &Target, id: &str, files: &[String], progress: Progress) -> AppResult<usize> {
    let dir = dir_of(root, id)?;
    let b = read(&dir).ok_or_else(|| AppError::Invalid(tr!("Das Backup ist nicht lesbar", "The backup is not readable").into()))?;
    if b.target != t.key {
        return Err(AppError::Invalid(tr!("Dieses Backup gehört zu einem anderen Spiel", "This backup belongs to a different game").into()));
    }
    let wanted: Vec<&Saved> = b.mods.iter().filter(|m| files.is_empty() || files.contains(&m.file)).collect();
    for m in &wanted {
        // Unvollständige Backups nicht über gute Dateien schreiben
        if !extract::safe_name(&m.file) || tree_size(&dir.join("mods").join(&m.file)) != m.size {
            return Err(AppError::Invalid(trf!("Im Backup ist „{}“ unvollständig. Es wurde nichts verändert.", "“{}” is incomplete in the backup. Nothing was changed.", m.file)));
        }
    }
    let items = list(db, t)?;
    // Was überschrieben würde, vorher selbst sichern
    let over: Vec<&ModItem> = items.iter().filter(|m| wanted.iter().any(|w| w.file == m.file && !same_content(&dir.join("mods").join(&w.file), &m.path))).collect();
    if !over.is_empty() && auto_on(db) {
        // Beim Aufräumen darf das Backup nicht verschwinden, aus dem gleich gelesen wird
        save(root, t, &over, tr!("Vor dem Wiederherstellen", "Before restoring"), "auto", progress)?;
        prune(root, t, Some(id));
    }
    let puts: Vec<Put> = wanted
        .iter()
        .map(|w| Put {
            from: dir.join("mods").join(&w.file),
            file: w.file.clone(),
            enabled: w.enabled,
            replaces: items.iter().filter(|m| m.file == w.file).map(|m| m.path.clone()).collect(),
        })
        .collect();
    install::put(db, t, &puts, &[], progress)?;
    Ok(puts.len())
}

#[cfg(test)]
mod tests {
    use super::super::extract::tests::tmp;
    use super::super::set_enabled;
    use super::super::targets::tests::farming_target;
    use super::super::tests::fs_mod;
    use super::*;

    #[test]
    fn backup_and_restore() {
        let d = tmp("backup");
        let (t, root) = (farming_target(&d.join("mods")), d.join("backups"));
        let db = Database::open_in_memory().unwrap();
        fs_mod(&t.dir, "FS25_A.zip", "A", "1.0", &[]);
        fs_mod(&t.dir, "FS25_B.zip", "B", "1.0", &[]);
        set_enabled(&db, &t, &["FS25_B.zip".into()], false).unwrap();
        let old = std::fs::read(t.dir.join("FS25_A.zip")).unwrap();
        let items = list(&db, &t).unwrap();
        let b = create(&root, &t, &items.iter().collect::<Vec<_>>(), " Vor dem Umbau ", "manual", &|_, _| {}).unwrap();
        assert_eq!((b.mods.len(), b.label.as_str()), (2, "Vor dem Umbau"));
        rename(&root, &b.id, "Neu").unwrap();
        assert_eq!(all(&root)[0].label, "Neu");
        // A wird ersetzt, B gelöscht
        std::fs::remove_file(t.dir.join("FS25_A.zip")).unwrap();
        fs_mod(&t.dir, "FS25_A.zip", "A", "2.0", &[]);
        std::fs::remove_dir_all(t.off_dir().unwrap()).unwrap();
        assert_eq!(restore(&db, &root, &t, &b.id, &[], &|_, _| {}).unwrap(), 2);
        assert_eq!(std::fs::read(t.dir.join("FS25_A.zip")).unwrap(), old);
        assert_eq!(list(&db, &t).unwrap().iter().map(|m| m.enabled).collect::<Vec<_>>(), vec![true, false]);
        // Die überschriebene 2.0 wurde vorher gesichert
        let auto: Vec<Backup> = all(&root).into_iter().filter(|b| b.kind == "auto").collect();
        assert_eq!((auto.len(), auto[0].mods[0].version.as_str()), (1, "2.0"));
        let _ = std::fs::remove_dir_all(d);
    }

    #[test]
    fn restoring_the_oldest_automatic_backup_does_not_delete_it() {
        let d = tmp("backup-oldest");
        let (t, root) = (farming_target(&d.join("mods")), d.join("backups"));
        let db = Database::open_in_memory().unwrap();
        fs_mod(&t.dir, "FS25_A.zip", "A", "1.0", &[]);
        let old = std::fs::read(t.dir.join("FS25_A.zip")).unwrap();
        let items = list(&db, &t).unwrap();
        for i in 0..KEEP_AUTO {
            create(&root, &t, &items.iter().collect::<Vec<_>>(), &i.to_string(), "auto", &|_, _| {}).unwrap();
        }
        let oldest = all(&root).pop().unwrap().id;
        fs_mod(&t.dir, "FS25_A.zip", "A", "2.0", &[]);
        assert_eq!(restore(&db, &root, &t, &oldest, &[], &|_, _| {}).unwrap(), 1);
        assert_eq!(std::fs::read(t.dir.join("FS25_A.zip")).unwrap(), old);
        assert!(all(&root).iter().any(|b| b.id == oldest));
        let _ = std::fs::remove_dir_all(d);
    }

    #[test]
    fn incomplete_or_foreign_backups_are_refused() {
        let d = tmp("backup-bad");
        let (t, root) = (farming_target(&d.join("mods")), d.join("backups"));
        let db = Database::open_in_memory().unwrap();
        fs_mod(&t.dir, "FS25_A.zip", "A", "1.0", &[]);
        let items = list(&db, &t).unwrap();
        let b = create(&root, &t, &items.iter().collect::<Vec<_>>(), "x", "manual", &|_, _| {}).unwrap();
        std::fs::write(root.join(&b.id).join("mods").join("FS25_A.zip"), "halb").unwrap();
        assert!(restore(&db, &root, &t, &b.id, &[], &|_, _| {}).unwrap_err().to_string().contains("unvollständig"));
        assert!(restore(&db, &root, &t, "..\\mods", &[], &|_, _| {}).is_err());
        assert!(delete(&root, "..").is_err() && t.dir.is_dir());
        assert!(create(&t.dir.join("b"), &t, &items.iter().collect::<Vec<_>>(), "x", "manual", &|_, _| {}).is_err());
        delete(&root, &b.id).unwrap();
        assert!(all(&root).is_empty());
        // Automatische Backups werden begrenzt, eigene nicht
        for i in 0..KEEP_AUTO + 3 {
            create(&root, &t, &items.iter().collect::<Vec<_>>(), &i.to_string(), "auto", &|_, _| {}).unwrap();
        }
        assert_eq!(all(&root).len(), KEEP_AUTO);
        let _ = std::fs::remove_dir_all(d);
    }
}
