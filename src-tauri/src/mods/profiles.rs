//! Mod-Profile: benannte Listen eingeschalteter Mods. Wechseln schaltet Mods ein und aus, gelöscht wird dabei nie etwas.

use super::targets::Target;
use super::{apply, extract, list, plan, ModItem};
use crate::db::Database;
use crate::error::{AppError, AppResult};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::path::Path;

const FORMAT: &str = "darkcore-mod-profile";
const MAX_NAME: usize = 60;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Item {
    pub file: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub version: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Profile {
    pub id: i64,
    pub name: String,
    pub active: bool,
    pub updated_at: String,
    pub items: Vec<Item>,
    /// Mods des Profils, die nicht (mehr) im Mod-Ordner liegen
    pub missing: Vec<Item>,
    /// Nur beim aktiven Profil: Der Mod-Ordner weicht davon ab
    pub changed: bool,
}

pub fn all(db: &Database, t: &Target, mods: &[ModItem]) -> AppResult<Vec<Profile>> {
    let have: HashSet<&str> = mods.iter().map(|m| m.file.as_str()).collect();
    let on: HashSet<&str> = mods.iter().filter(|m| m.enabled).map(|m| m.file.as_str()).collect();
    db.with(|c| {
        let mut stmt = c.prepare("SELECT id, name, active, updated_at FROM mod_profiles WHERE target = ?1 ORDER BY name COLLATE NOCASE")?;
        let heads: Vec<(i64, String, bool, String)> = stmt.query_map([&t.key], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?.collect::<rusqlite::Result<_>>()?;
        let mut items = c.prepare("SELECT file, name, version FROM mod_profile_items WHERE profile_id = ?1 ORDER BY name COLLATE NOCASE, file")?;
        heads
            .into_iter()
            .map(|(id, name, active, updated_at)| {
                let list: Vec<Item> = items.query_map([id], |r| Ok(Item { file: r.get(0)?, name: r.get(1)?, version: r.get(2)? }))?.collect::<rusqlite::Result<_>>()?;
                let missing: Vec<Item> = list.iter().filter(|i| !have.contains(i.file.as_str())).cloned().collect();
                let want: HashSet<&str> = list.iter().map(|i| i.file.as_str()).filter(|f| have.contains(f)).collect();
                Ok(Profile { id, name, active, updated_at, changed: active && want != on, items: list, missing })
            })
            .collect()
    })
}

fn clean_name(name: &str) -> AppResult<String> {
    let name: String = name.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(MAX_NAME).collect();
    if name.is_empty() {
        return Err(AppError::Invalid(tr!("Bitte einen Namen eingeben", "Please enter a name").into()));
    }
    Ok(name)
}

fn taken(c: &Connection, t: &Target, name: &str, except: i64) -> rusqlite::Result<bool> {
    c.query_row("SELECT 1 FROM mod_profiles WHERE target = ?1 AND name = ?2 COLLATE NOCASE AND id <> ?3", params![t.key, name, except], |_| Ok(())).optional().map(|o| o.is_some())
}

/// „Name“, „Name (2)“, „Name (3)“ …
fn free_name(db: &Database, t: &Target, name: &str) -> AppResult<String> {
    let base = clean_name(name)?;
    db.with(|c| {
        let mut n = 1;
        let mut try_name = base.clone();
        while taken(c, t, &try_name, 0)? {
            n += 1;
            try_name = format!("{base} ({n})");
        }
        Ok(try_name)
    })
}

fn insert(db: &Database, t: &Target, name: &str, items: &[Item], active: bool) -> AppResult<i64> {
    db.with(|c| {
        let tx = c.unchecked_transaction()?;
        if active {
            tx.execute("UPDATE mod_profiles SET active = 0 WHERE target = ?1", [&t.key])?;
        }
        tx.execute("INSERT INTO mod_profiles (target, name, active) VALUES (?1, ?2, ?3)", params![t.key, name, active])?;
        let id = tx.last_insert_rowid();
        write_items(&tx, id, items)?;
        tx.commit()?;
        Ok(id)
    })
}

fn write_items(c: &Connection, id: i64, items: &[Item]) -> rusqlite::Result<()> {
    c.execute("DELETE FROM mod_profile_items WHERE profile_id = ?1", [id])?;
    let mut stmt = c.prepare("INSERT OR IGNORE INTO mod_profile_items (profile_id, file, name, version) VALUES (?1, ?2, ?3, ?4)")?;
    for i in items {
        stmt.execute(params![id, i.file, i.name, i.version])?;
    }
    c.execute("UPDATE mod_profiles SET updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE id = ?1", [id])?;
    Ok(())
}

fn item(m: &ModItem) -> Item {
    Item { file: m.file.clone(), name: m.meta.name.clone(), version: m.meta.version.clone() }
}

fn enabled(mods: &[ModItem]) -> Vec<Item> {
    mods.iter().filter(|m| m.enabled).map(item).collect()
}

fn find(db: &Database, t: &Target, mods: &[ModItem], id: i64) -> AppResult<Profile> {
    all(db, t, mods)?.into_iter().find(|p| p.id == id).ok_or_else(|| AppError::NotFound(tr!("Profil", "Profile").into()))
}

/// Neues Profil aus dem jetzigen Stand. Es ist sofort aktiv, denn es entspricht dem Mod-Ordner –
/// außer ein anderes aktives Profil hat ungespeicherte Änderungen oder ist noch in Gebrauch.
pub fn create(db: &Database, t: &Target, name: &str) -> AppResult<i64> {
    let name = clean_name(name)?;
    let mods = list(db, t)?;
    if db.with(|c| taken(c, t, &name, 0))? {
        return Err(AppError::Invalid(tr!("Ein Profil mit diesem Namen gibt es schon", "A profile with this name already exists").into()));
    }
    let first = !all(db, t, &mods)?.iter().any(|p| p.active);
    insert(db, t, &name, &enabled(&mods), first)
}

pub fn rename(db: &Database, t: &Target, id: i64, name: &str) -> AppResult<()> {
    let name = clean_name(name)?;
    if db.with(|c| taken(c, t, &name, id))? {
        return Err(AppError::Invalid(tr!("Ein Profil mit diesem Namen gibt es schon", "A profile with this name already exists").into()));
    }
    db.with(|c| c.execute("UPDATE mod_profiles SET name = ?1 WHERE id = ?2 AND target = ?3", params![name, id, t.key]))?;
    Ok(())
}

pub fn duplicate(db: &Database, t: &Target, id: i64) -> AppResult<i64> {
    let p = find(db, t, &list(db, t)?, id)?;
    let name = free_name(db, t, &trf!("{} Kopie", "{} copy", p.name))?;
    insert(db, t, &name, &p.items, false)
}

/// Nur das Profil verschwindet, die Mods bleiben, wie sie sind.
pub fn delete(db: &Database, t: &Target, id: i64) -> AppResult<()> {
    db.with(|c| c.execute("DELETE FROM mod_profiles WHERE id = ?1 AND target = ?2", params![id, t.key]))?;
    Ok(())
}

/// Mods eines Profils festlegen. Ist es aktiv, wird der Mod-Ordner gleich angepasst.
pub fn set_files(db: &Database, t: &Target, id: i64, files: &[String]) -> AppResult<()> {
    let mods = list(db, t)?;
    let p = find(db, t, &mods, id)?;
    let want: HashSet<&str> = files.iter().map(String::as_str).collect();
    let mut items: Vec<Item> = Vec::new();
    for m in mods.iter().filter(|m| want.contains(m.file.as_str())) {
        if !items.iter().any(|i| i.file == m.file) {
            items.push(item(m));
        }
    }
    // Fehlende Mods bleiben im Profil, solange sie nicht abgewählt werden
    items.extend(p.missing.iter().filter(|m| want.contains(m.file.as_str())).cloned());
    if p.active {
        super::ensure_idle(t)?;
        apply(db, &plan(t, &mods, &items.iter().map(|i| i.file.clone()).collect())?)?;
    }
    db.with(|c| write_items(c, id, &items))
}

/// Jetzigen Stand des Mod-Ordners in das aktive Profil übernehmen
pub fn save_active(db: &Database, t: &Target) -> AppResult<()> {
    let mods = list(db, t)?;
    let Some(p) = all(db, t, &mods)?.into_iter().find(|p| p.active) else {
        return Err(AppError::Invalid(tr!("Es ist kein Profil aktiv", "No profile is active").into()));
    };
    let mut items = enabled(&mods);
    items.extend(p.missing);
    db.with(|c| write_items(c, p.id, &items))
}

/// Was mit ungespeicherten Änderungen am bisherigen Profil passieren soll
#[derive(Debug, Clone, Copy, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Unsaved {
    /// Gibt es welche, wird nicht gewechselt
    Ask,
    Save,
    Discard,
}

pub fn activate(db: &Database, t: &Target, id: i64, unsaved: Unsaved) -> AppResult<()> {
    let mods = list(db, t)?;
    let target = find(db, t, &mods, id)?;
    let dirty = all(db, t, &mods)?.iter().any(|p| p.changed && p.id != id);
    if dirty && unsaved == Unsaved::Ask {
        return Err(AppError::Invalid(tr!("Das aktive Profil hat ungespeicherte Änderungen", "The active profile has unsaved changes").into()));
    }
    let want: HashSet<String> = target.items.iter().map(|i| i.file.clone()).collect();
    let moves = plan(t, &mods, &want)?;
    if dirty && unsaved == Unsaved::Save {
        save_active(db, t)?;
    }
    apply(db, &moves)?;
    db.with(|c| {
        c.execute("UPDATE mod_profiles SET active = (id = ?1) WHERE target = ?2", params![id, t.key])
    })?;
    Ok(())
}

// ── Weitergeben ──────────────────────────────────────────────

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct File {
    format: String,
    version: u32,
    adapter: String,
    game: String,
    game_version: Option<String>,
    loader: Option<String>,
    name: String,
    mods: Vec<Item>,
}

/// Nur die Liste der Mods, keine Mod-Dateien (die dürfte man meist nicht weitergeben)
pub fn export(db: &Database, t: &Target, id: i64, to: &Path) -> AppResult<()> {
    let p = find(db, t, &list(db, t)?, id)?;
    let f = File { format: FORMAT.into(), version: 1, adapter: t.adapter.into(), game: t.name.clone(), game_version: t.game_version.clone(), loader: t.loader.clone(), name: p.name, mods: p.items };
    std::fs::write(to, serde_json::to_string_pretty(&f).map_err(|e| AppError::Internal(e.to_string()))?)?;
    Ok(())
}

pub fn import(db: &Database, t: &Target, from: &Path) -> AppResult<i64> {
    let bad = || AppError::Invalid(tr!("Das ist keine Profil-Datei von DARKCORE", "This is not a DARKCORE profile file").into());
    if std::fs::metadata(from)?.len() > 5 * 1024 * 1024 {
        return Err(bad());
    }
    let f: File = serde_json::from_slice(&std::fs::read(from)?).map_err(|_| bad())?;
    if f.format != FORMAT || f.version != 1 {
        return Err(bad());
    }
    let year = matches!(t.kind, super::targets::Kind::Farming(_)) && f.game_version != t.game_version;
    if f.adapter != t.adapter || year {
        return Err(AppError::Invalid(trf!("Dieses Profil ist für ein anderes Spiel ({})", "This profile is for a different game ({})", f.game)));
    }
    let items: Vec<Item> = f.mods.into_iter().filter(|i| extract::safe_name(&i.file)).take(5000).collect();
    insert(db, t, &free_name(db, t, &f.name)?, &items, false)
}

#[cfg(test)]
mod tests {
    use super::super::extract::tests::tmp;
    use super::super::set_enabled;
    use super::super::targets::tests::farming_target;
    use super::super::tests::fs_mod;
    use super::*;

    fn on(db: &Database, t: &Target) -> Vec<String> {
        list(db, t).unwrap().into_iter().filter(|m| m.enabled).map(|m| m.file).collect()
    }
    fn get(db: &Database, t: &Target, id: i64) -> Profile {
        find(db, t, &list(db, t).unwrap(), id).unwrap()
    }

    #[test]
    fn switching_profiles_never_loses_changes() {
        let d = tmp("profiles");
        let t = farming_target(&d.join("mods"));
        let db = Database::open_in_memory().unwrap();
        for n in ["A", "B", "C"] {
            fs_mod(&t.dir, &format!("FS25_{n}.zip"), n, "1", &[]);
        }
        let all_on = create(&db, &t, "Alles").unwrap();
        assert!(get(&db, &t, all_on).active);
        assert!(create(&db, &t, "alles").is_err(), "Name schon vergeben");
        let small = duplicate(&db, &t, all_on).unwrap();
        rename(&db, &t, small, "Klein").unwrap();
        set_files(&db, &t, small, &["FS25_A.zip".into()]).unwrap();
        assert_eq!(on(&db, &t).len(), 3, "inaktives Profil ändert den Ordner nicht");
        activate(&db, &t, small, Unsaved::Ask).unwrap();
        assert_eq!(on(&db, &t), vec!["FS25_A.zip"]);
        // Änderung am Ordner → Nachfrage, dann speichern
        set_enabled(&db, &t, &["FS25_B.zip".into()], true).unwrap();
        assert!(get(&db, &t, small).changed);
        assert!(activate(&db, &t, all_on, Unsaved::Ask).is_err());
        assert_eq!(on(&db, &t).len(), 2, "nichts gewechselt");
        activate(&db, &t, all_on, Unsaved::Save).unwrap();
        assert_eq!((on(&db, &t).len(), get(&db, &t, small).items.len()), (3, 2));
        // Verwerfen lässt das Profil, wie es war
        set_enabled(&db, &t, &["FS25_C.zip".into()], false).unwrap();
        activate(&db, &t, small, Unsaved::Discard).unwrap();
        assert_eq!(get(&db, &t, all_on).items.len(), 3);
        // Aktives Profil bearbeiten wirkt sofort
        set_files(&db, &t, small, &["FS25_C.zip".into()]).unwrap();
        assert_eq!(on(&db, &t), vec!["FS25_C.zip"]);
        delete(&db, &t, small).unwrap();
        assert_eq!(on(&db, &t), vec!["FS25_C.zip"]);
        let _ = std::fs::remove_dir_all(d);
    }

    #[test]
    fn export_import_and_missing_mods() {
        let d = tmp("profile-file");
        let t = farming_target(&d.join("mods"));
        let db = Database::open_in_memory().unwrap();
        fs_mod(&t.dir, "FS25_A.zip", "A", "1", &[]);
        fs_mod(&t.dir, "FS25_B.zip", "B", "1", &[]);
        let id = create(&db, &t, "Hof").unwrap();
        export(&db, &t, id, &d.join("p.json")).unwrap();
        std::fs::remove_file(t.dir.join("FS25_B.zip")).unwrap();
        let copy = import(&db, &t, &d.join("p.json")).unwrap();
        let p = get(&db, &t, copy);
        assert_eq!((p.name.as_str(), p.active, p.missing.len()), ("Hof (2)", false, 1));
        activate(&db, &t, copy, Unsaved::Ask).unwrap();
        assert_eq!(on(&db, &t), vec!["FS25_A.zip"]);
        save_active(&db, &t).unwrap();
        assert_eq!(get(&db, &t, copy).items.len(), 2, "fehlende Mod bleibt vermerkt");
        std::fs::write(d.join("x.json"), "{}").unwrap();
        assert!(import(&db, &t, &d.join("x.json")).is_err());
        let evil = std::fs::read_to_string(d.join("p.json")).unwrap().replace("FS25_A.zip", "..\\\\..\\\\x.zip");
        std::fs::write(d.join("evil.json"), evil).unwrap();
        let e = import(&db, &t, &d.join("evil.json")).unwrap();
        assert_eq!(get(&db, &t, e).items.len(), 1);
        let _ = std::fs::remove_dir_all(d);
    }
}
