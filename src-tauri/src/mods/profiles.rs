//! Mod-Profile: benannte Listen eingeschalteter Mods. Wechseln schaltet Mods ein und aus, gelöscht wird dabei nie etwas.

use super::meta;
use super::targets::{Kind, Target};
use super::{apply, extract, list, plan, ModItem};
use crate::covers::normalize_name;
use crate::db::Database;
use crate::error::{AppError, AppResult};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::cmp::Ordering;
use std::collections::{HashMap, HashSet};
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
    /// Kennung aus der Mod selbst (Minecraft: „sodium“), leer = unbekannt
    #[serde(default)]
    pub mod_id: String,
    /// Projekt bei Modrinth, leer = unbekannt
    #[serde(default)]
    pub project_id: String,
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
    /// Aus einer Datei und noch nie aktiviert (vorher wird gesichert)
    pub imported: bool,
}

/// Zu jedem Eintrag die passende Mod auf diesem PC: gleicher Dateiname, sonst gleiche Kennung.
/// Minecraft-Dateien tragen ihre Version im Namen, dieselbe Mod heißt also oft anders. Jede Datei zählt nur einmal.
fn matches<'a>(items: &[Item], mods: &'a [ModItem]) -> Vec<Option<&'a ModItem>> {
    let mut used: HashSet<&str> = HashSet::new();
    let mut out: Vec<Option<&ModItem>> = vec![None; items.len()];
    type Same = fn(&Item, &ModItem) -> bool;
    // Dateiname zuerst und über eine Tabelle: Das trifft fast immer und bleibt auch bei Hunderten Mods schnell
    let names: HashMap<String, &ModItem> = mods.iter().map(|m| (m.file.to_lowercase(), m)).collect();
    for (i, slot) in items.iter().zip(&mut out) {
        *slot = names.get(&i.file.to_lowercase()).copied().filter(|m| used.insert(m.file.as_str()));
    }
    let rules: [Same; 2] = [
        |i, m| !i.project_id.is_empty() && m.project_id == i.project_id,
        |i, m| !i.mod_id.is_empty() && m.meta.id.eq_ignore_ascii_case(&i.mod_id),
    ];
    for same in rules {
        for (i, slot) in items.iter().zip(&mut out).filter(|(_, slot)| slot.is_none()) {
            let mut fits = mods.iter().filter(|m| !used.contains(m.file.as_str()) && same(i, m));
            // Liegen mehrere Fassungen da, gilt die eingeschaltete
            let first = fits.next();
            *slot = first.filter(|m| m.enabled).or_else(|| fits.find(|m| m.enabled)).or(first);
            used.extend(slot.map(|m| m.file.as_str()));
        }
    }
    out
}

/// Einträge mit den Angaben der vorhandenen Mods; fehlende bleiben, wie sie sind
fn linked(items: Vec<Item>, mods: &[ModItem]) -> Vec<Item> {
    let hits = matches(&items, mods);
    items.into_iter().zip(hits).map(|(i, hit)| hit.map_or(i, item)).collect()
}

/// Bisherige Reihenfolge behalten, Neues ans Ende
fn keep_order(mut items: Vec<Item>, before: &[Item]) -> Vec<Item> {
    items.sort_by_key(|i| before.iter().position(|b| b.file == i.file).unwrap_or(usize::MAX));
    items
}

pub fn all(db: &Database, t: &Target, mods: &[ModItem]) -> AppResult<Vec<Profile>> {
    let have: HashSet<&str> = mods.iter().map(|m| m.file.as_str()).collect();
    let on: HashSet<&str> = mods.iter().filter(|m| m.enabled).map(|m| m.file.as_str()).collect();
    db.with(|c| {
        let mut stmt = c.prepare("SELECT id, name, active, updated_at, imported FROM mod_profiles WHERE target = ?1 ORDER BY name COLLATE NOCASE")?;
        let heads: Vec<(i64, String, bool, String, bool)> = stmt.query_map([&t.key], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)))?.collect::<rusqlite::Result<_>>()?;
        let mut items = c.prepare("SELECT file, name, version, mod_id, project_id FROM mod_profile_items WHERE profile_id = ?1 ORDER BY position, name COLLATE NOCASE, file")?;
        heads
            .into_iter()
            .map(|(id, name, active, updated_at, imported)| {
                let list: Vec<Item> = items.query_map([id], |r| Ok(Item { file: r.get(0)?, name: r.get(1)?, version: r.get(2)?, mod_id: r.get(3)?, project_id: r.get(4)? }))?.collect::<rusqlite::Result<_>>()?;
                let list = linked(list, mods);
                let missing: Vec<Item> = list.iter().filter(|i| !have.contains(i.file.as_str())).cloned().collect();
                let want: HashSet<&str> = list.iter().map(|i| i.file.as_str()).filter(|f| have.contains(f)).collect();
                Ok(Profile { id, name, active, updated_at, changed: active && want != on, items: list, missing, imported })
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
            let end = format!(" ({n})");
            // Kürzen, sonst schnitte die Längengrenze die Nummer wieder ab
            try_name = base.chars().take(MAX_NAME - end.len()).collect::<String>().trim_end().to_string() + &end;
        }
        Ok(try_name)
    })
}

/// „Hof“ → „Hof Kopie“, nie länger als erlaubt
fn copy_name(name: &str) -> String {
    let end = tr!(" Kopie", " copy");
    name.chars().take(MAX_NAME - end.len()).collect::<String>().trim_end().to_string() + end
}

fn insert(db: &Database, t: &Target, name: &str, items: &[Item], active: bool, imported: bool) -> AppResult<i64> {
    db.with(|c| {
        let tx = c.unchecked_transaction()?;
        if active {
            tx.execute("UPDATE mod_profiles SET active = 0 WHERE target = ?1", [&t.key])?;
        }
        tx.execute("INSERT INTO mod_profiles (target, name, active, imported) VALUES (?1, ?2, ?3, ?4)", params![t.key, name, active, imported])?;
        let id = tx.last_insert_rowid();
        write_items(&tx, id, items)?;
        tx.commit()?;
        Ok(id)
    })
}

fn write_items(c: &Connection, id: i64, items: &[Item]) -> rusqlite::Result<()> {
    c.execute("DELETE FROM mod_profile_items WHERE profile_id = ?1", [id])?;
    let mut stmt = c.prepare("INSERT OR IGNORE INTO mod_profile_items (profile_id, file, name, version, mod_id, project_id, position) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)")?;
    for (n, i) in items.iter().enumerate() {
        stmt.execute(params![id, i.file, i.name, i.version, i.mod_id, i.project_id, n as i64])?;
    }
    c.execute("UPDATE mod_profiles SET updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE id = ?1", [id])?;
    Ok(())
}

fn item(m: &ModItem) -> Item {
    Item { file: m.file.clone(), name: m.meta.name.clone(), version: m.meta.version.clone(), mod_id: m.meta.id.clone(), project_id: m.project_id.clone() }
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
    insert(db, t, &name, &enabled(&mods), first, false)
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
    let name = free_name(db, t, &copy_name(&p.name))?;
    insert(db, t, &name, &p.items, false, p.imported)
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
    let items = keep_order(items, &p.items);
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
    db.with(|c| write_items(c, p.id, &current(&p, &mods)))
}

/// Was im aktiven Profil gerade gilt: alles Eingeschaltete und die Einträge, die auf diesem PC fehlen
fn current(p: &Profile, mods: &[ModItem]) -> Vec<Item> {
    let mut items = enabled(mods);
    items.extend(p.missing.iter().cloned());
    keep_order(items, &p.items)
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

/// Sichert Mods unter einem Namen, bevor sie umgeschaltet werden
pub type Secure<'a> = &'a dyn Fn(&[&ModItem], &str) -> AppResult<()>;

/// Vor dem ersten Aktivieren eines importierten Profils wird gesichert, was sich gleich ändert – samt Zustand.
/// Das Backup zurückholen ergibt also genau den Stand von vorher. Schlägt das Sichern fehl, ändert sich nichts.
pub fn activate(db: &Database, t: &Target, id: i64, unsaved: Unsaved, secure: Secure) -> AppResult<()> {
    let mods = list(db, t)?;
    let target = find(db, t, &mods, id)?;
    let dirty = all(db, t, &mods)?.iter().any(|p| p.changed && p.id != id);
    if dirty && unsaved == Unsaved::Ask {
        return Err(AppError::Invalid(tr!("Das aktive Profil hat ungespeicherte Änderungen", "The active profile has unsaved changes").into()));
    }
    let want: HashSet<String> = target.items.iter().map(|i| i.file.clone()).collect();
    let moves = plan(t, &mods, &want)?;
    if target.imported && !moves.is_empty() {
        let changing: Vec<&ModItem> = mods.iter().filter(|m| m.enabled != want.contains(&m.file)).collect();
        secure(&changing, &trf!("Vor Profil „{}“", "Before profile “{}”", target.name))?;
    }
    if dirty && unsaved == Unsaved::Save {
        save_active(db, t)?;
    }
    apply(db, &moves)?;
    db.with(|c| {
        c.execute("UPDATE mod_profiles SET active = (id = ?1), imported = (imported AND id <> ?1) WHERE target = ?2", params![id, t.key])
    })?;
    Ok(())
}

// ── Weitergeben ──────────────────────────────────────────────

/// Profil-Datei. Neue Felder sind freiwillig, damit auch ältere DARKCORE-Versionen sie lesen und umgekehrt.
/// Bewusst eigene Struktur: Pfade, Schlüssel des Mod-Ordners und Links gehören nie hinein.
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
    /// In der Reihenfolge des Profils
    mods: Vec<Item>,
}

const VERSION: u64 = 1;
const MAX_FILE: u64 = 5 * 1024 * 1024;
const MAX_MODS: usize = 5000;
/// Prüfsumme gegen Beschädigung und Änderungen von Hand. Sie ist kein Echtheitsnachweis, deshalb wird der Inhalt immer geprüft.
const CHECK: &str = "check";

fn sha(bytes: &[u8]) -> String {
    use sha2::{Digest, Sha512};
    Sha512::digest(bytes).iter().take(32).map(|b| format!("{b:02x}")).collect()
}

/// Name des Spiels ohne Eigenes des Nutzers (eine Minecraft-Instanz heißt oft wie eine private Welt)
fn game_name(t: &Target) -> String {
    match t.kind {
        Kind::Minecraft => "Minecraft".into(),
        _ => t.name.clone(),
    }
}

fn to_text(f: &File) -> AppResult<String> {
    let fail = |e: serde_json::Error| AppError::Internal(e.to_string());
    let mut v = serde_json::to_value(f).map_err(fail)?;
    v[CHECK] = sha(v.to_string().as_bytes()).into();
    serde_json::to_string_pretty(&v).map_err(fail)
}

/// Name und Version stammen aus fremden Mods und werden nur angezeigt: säubern statt deswegen ablehnen
fn text(s: &str, max: usize) -> String {
    let s: String = s.chars().map(|c| if c.is_control() { ' ' } else { c }).collect();
    s.trim().chars().take(max).collect::<String>().trim_end().to_string()
}

fn id_ok(s: &str) -> bool {
    s.len() <= 200 && !s.chars().any(|c| c.is_control() || "/\\:".contains(c))
}

/// Eintrag, wie er in der Datei stehen darf. Ohne brauchbare Kennung bleibt der Dateiname zum Erkennen.
fn clean_item(i: Item) -> Item {
    let id = |s: String| if id_ok(&s) { s } else { String::new() };
    Item { name: text(&i.name, 300), version: text(&i.version, 200), mod_id: id(i.mod_id), project_id: id(i.project_id), file: i.file }
}

/// Nur die Liste der Mods, keine Mod-Dateien (die dürfte man meist nicht weitergeben)
pub fn export(db: &Database, t: &Target, id: i64, to: &Path) -> AppResult<()> {
    let mods = list(db, t)?;
    let p = find(db, t, &mods, id)?;
    // Beim aktiven Profil gilt, was gerade eingeschaltet ist, auch wenn es noch nicht gespeichert wurde
    let items = if p.active { current(&p, &mods) } else { p.items };
    let f = File {
        format: FORMAT.into(),
        version: VERSION as u32,
        adapter: t.adapter.into(),
        game: text(&game_name(t), 200),
        game_version: t.game_version.clone(),
        loader: t.loader.clone(),
        name: text(&p.name, MAX_NAME),
        mods: items.into_iter().map(clean_item).collect(),
    };
    std::fs::write(to, to_text(&f)?)?;
    Ok(())
}

/// Übungsdatei für die Demo
pub fn sample(adapter: &str, game: &str, game_version: &str, loader: Option<&str>, name: &str, mods: Vec<Item>) -> AppResult<String> {
    to_text(&File {
        format: FORMAT.into(),
        version: VERSION as u32,
        adapter: adapter.into(),
        game: game.into(),
        game_version: Some(game_version.into()),
        loader: loader.map(Into::into),
        name: name.into(),
        mods,
    })
}

/// Datei lesen und vollständig prüfen. Bei einem einzigen unzulässigen Eintrag wird alles abgelehnt.
fn read(t: &Target, from: &Path) -> AppResult<(File, String)> {
    let foreign = || AppError::Invalid(tr!("Das ist keine Profil-Datei von DARKCORE", "This is not a DARKCORE profile file").into());
    let broken = || AppError::Invalid(tr!("Die Profil-Datei ist beschädigt und lässt sich nicht lesen. Lass sie dir noch einmal schicken.", "The profile file is damaged and can't be read. Ask for it to be sent again.").into());
    let altered = || AppError::Invalid(tr!("Die Profil-Datei ist beschädigt oder wurde nachträglich verändert. DARKCORE importiert sie nicht.", "The profile file is damaged or was changed afterwards. DARKCORE won't import it.").into());
    if std::fs::metadata(from)?.len() > MAX_FILE {
        return Err(foreign());
    }
    let bytes = std::fs::read(from)?;
    let text = bytes.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(&bytes);
    let mut v: serde_json::Value = serde_json::from_slice(text).map_err(|_| broken())?;
    if v["format"] != FORMAT {
        return Err(foreign());
    }
    match v["version"].as_u64() {
        Some(VERSION) => {}
        Some(n) if n > VERSION => {
            return Err(AppError::Invalid(tr!("Diese Profil-Datei stammt aus einer neueren DARKCORE-Version. Bitte aktualisiere DARKCORE zuerst.", "This profile file comes from a newer DARKCORE version. Please update DARKCORE first.").into()))
        }
        _ => return Err(broken()),
    }
    // Dateien aus 1.19 und 1.20 haben noch keine Prüfsumme
    if let Some(check) = v.as_object_mut().and_then(|o| o.remove(CHECK)) {
        if check.as_str() != Some(sha(v.to_string().as_bytes()).as_str()) {
            return Err(altered());
        }
    }
    let mut f: File = serde_json::from_value(v).map_err(|_| broken())?;
    let plain = |s: &str, max: usize| s.chars().count() <= max && !s.chars().any(char::is_control);
    let mut seen = HashSet::new();
    let ok = plain(&f.name, MAX_NAME)
        && !f.name.trim().is_empty()
        && plain(&f.game, 200)
        && f.game_version.iter().chain(&f.loader).all(|s| plain(s, 60))
        && f.mods.len() <= MAX_MODS
        && f.mods.iter().all(|i| extract::safe_name(&i.file) && id_ok(&i.mod_id) && id_ok(&i.project_id) && seen.insert(i.file.to_lowercase()));
    if !ok {
        return Err(altered());
    }
    f.mods = f.mods.into_iter().map(clean_item).collect();
    let year = matches!(t.kind, Kind::Farming(_)) && f.game_version != t.game_version;
    if f.adapter != t.adapter || year {
        return Err(AppError::Invalid(trf!("Dieses Profil ist für ein anderes Spiel ({})", "This profile is for a different game ({})", f.game)));
    }
    Ok((f, sha(&bytes)))
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Match {
    Same,
    /// Vorhanden, aber in anderer Version
    Other,
    /// Vorhanden, die Versionen lassen sich nicht vergleichen
    Unsure,
    Missing,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    #[serde(flatten)]
    pub item: Item,
    pub status: Match,
    /// Version auf diesem PC
    pub local_version: String,
}

/// Was beim Import passieren würde. Verändert nichts.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Import {
    pub name: String,
    /// Freier Name, falls es `name` schon gibt
    pub suggested: Option<String>,
    pub game: String,
    pub notes: Vec<String>,
    pub entries: Vec<Entry>,
    /// Kennung des Inhalts: Importiert wird nur genau das, was die Vorschau gezeigt hat
    pub digest: String,
}

pub fn inspect(db: &Database, t: &Target, from: &Path) -> AppResult<Import> {
    let (f, digest) = read(t, from)?;
    let mods = list(db, t)?;
    let entries = f
        .mods
        .iter()
        .zip(matches(&f.mods, &mods))
        .map(|(i, hit)| {
            let local_version = hit.map(|m| text(&m.meta.version, 200)).unwrap_or_default();
            let status = match hit {
                None => Match::Missing,
                Some(_) if i.version.is_empty() || local_version.is_empty() => Match::Unsure,
                Some(_) if i.version == local_version || meta::compare(&i.version, &local_version) == Some(Ordering::Equal) => Match::Same,
                Some(_) => Match::Other,
            };
            Entry { item: i.clone(), status, local_version }
        })
        .collect();
    let mut notes = Vec::new();
    if matches!(t.kind, Kind::Folder(..)) && normalize_name(&f.game) != normalize_name(&t.name) {
        notes.push(trf!("Das Profil wurde für „{}“ erstellt, nicht für „{}“.", "The profile was made for “{}”, not for “{}”.", f.game, t.name));
    }
    if t.kind == Kind::Minecraft && (f.game_version != t.game_version || f.loader != t.loader) {
        let show = |v: &Option<String>, l: &Option<String>| format!("{} {}", v.as_deref().unwrap_or("?"), l.as_deref().unwrap_or("?"));
        notes.push(trf!(
            "Das Profil stammt aus Minecraft {}, hier ist es {}. Manche Mods passen dann nicht.",
            "The profile comes from Minecraft {}, this folder is {}. Some mods may not fit.",
            show(&f.game_version, &f.loader),
            show(&t.game_version, &t.loader)
        ));
    }
    let name = clean_name(&f.name)?;
    let suggested = if db.with(|c| taken(c, t, &name, 0))? { Some(free_name(db, t, &copy_name(&name))?) } else { None };
    Ok(Import { name, suggested, game: f.game, notes, entries, digest })
}

/// Nach der Bestätigung anlegen. Aktiviert wird dabei nichts.
pub fn import(db: &Database, t: &Target, from: &Path, name: &str, digest: &str) -> AppResult<i64> {
    let (f, now) = read(t, from)?;
    if now != digest {
        return Err(AppError::Invalid(tr!("Die Datei hat sich seit der Vorschau geändert. Bitte wähle sie noch einmal.", "The file has changed since the preview. Please choose it again.").into()));
    }
    let name = clean_name(name)?;
    if db.with(|c| taken(c, t, &name, 0))? {
        return Err(AppError::Invalid(tr!("Ein Profil mit diesem Namen gibt es schon", "A profile with this name already exists").into()));
    }
    insert(db, t, &name, &linked(f.mods, &list(db, t)?), false, true)
}

#[cfg(test)]
mod tests {
    use super::super::extract::tests::tmp;
    use super::super::set_enabled;
    use super::super::targets::tests::{farming_target, folder_target, minecraft_target};
    use super::super::meta::Manifest;
    use super::super::tests::{fs_mod, mc_mod};
    use super::*;

    const NO: Secure = &|_, _| Ok(());
    fn load(db: &Database, t: &Target, from: &Path) -> AppResult<i64> {
        let p = inspect(db, t, from)?;
        import(db, t, from, p.suggested.as_deref().unwrap_or(&p.name), &p.digest)
    }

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
        activate(&db, &t, small, Unsaved::Ask, NO).unwrap();
        assert_eq!(on(&db, &t), vec!["FS25_A.zip"]);
        // Änderung am Ordner → Nachfrage, dann speichern
        set_enabled(&db, &t, &["FS25_B.zip".into()], true).unwrap();
        assert!(get(&db, &t, small).changed);
        assert!(activate(&db, &t, all_on, Unsaved::Ask, NO).is_err());
        assert_eq!(on(&db, &t).len(), 2, "nichts gewechselt");
        activate(&db, &t, all_on, Unsaved::Save, NO).unwrap();
        assert_eq!((on(&db, &t).len(), get(&db, &t, small).items.len()), (3, 2));
        // Verwerfen lässt das Profil, wie es war
        set_enabled(&db, &t, &["FS25_C.zip".into()], false).unwrap();
        activate(&db, &t, small, Unsaved::Discard, NO).unwrap();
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
        let file = d.join("p.json");
        let seen = inspect(&db, &t, &file).unwrap();
        assert_eq!(seen.entries.iter().map(|e| e.status).collect::<Vec<_>>(), vec![Match::Same, Match::Missing]);
        assert_eq!(seen.suggested.as_deref(), Some("Hof Kopie"));
        assert!(import(&db, &t, &file, "hof", &seen.digest).unwrap_err().to_string().contains("gibt es schon"));
        assert!(import(&db, &t, &file, "Neu", "x").is_err(), "nur, was die Vorschau gezeigt hat");
        assert_eq!(all(&db, &t, &list(&db, &t).unwrap()).unwrap().len(), 1, "die Vorschau legt nichts an");
        let copy = load(&db, &t, &file).unwrap();
        let p = get(&db, &t, copy);
        assert_eq!((p.name.as_str(), p.active, p.imported, p.missing.len()), ("Hof Kopie", false, true, 1));
        activate(&db, &t, copy, Unsaved::Ask, NO).unwrap();
        assert_eq!(on(&db, &t), vec!["FS25_A.zip"]);
        save_active(&db, &t).unwrap();
        assert_eq!(get(&db, &t, copy).items.len(), 2, "fehlende Mod bleibt vermerkt");
        let _ = std::fs::remove_dir_all(d);
    }

    fn fails(t: &Target, db: &Database, file: &Path, text: &str) -> String {
        std::fs::write(file, text).unwrap();
        let before = all(db, t, &list(db, t).unwrap()).unwrap().len();
        let e = inspect(db, t, file).unwrap_err().to_string();
        assert!(import(db, t, file, "X", "").is_err());
        assert_eq!(all(db, t, &list(db, t).unwrap()).unwrap().len(), before);
        e
    }

    #[test]
    fn broken_and_altered_files_are_refused_as_a_whole() {
        let d = tmp("profile-bad");
        let t = farming_target(&d.join("mods"));
        let db = Database::open_in_memory().unwrap();
        fs_mod(&t.dir, "FS25_A.zip", "A", "1", &[]);
        fs_mod(&t.dir, "FS25_B.zip", "B", "1", &[]);
        let id = create(&db, &t, "Hof").unwrap();
        let file = d.join("p.json");
        export(&db, &t, id, &file).unwrap();
        let good = std::fs::read_to_string(&file).unwrap();
        // Mit einem Editor gespeichert (andere Leerzeichen, BOM) ist sie noch dieselbe
        std::fs::write(&file, format!("\u{feff}{}", good.replace("  ", "\t").replace('\n', "\r\n"))).unwrap();
        assert_eq!(inspect(&db, &t, &file).unwrap().entries.len(), 2);
        assert!(fails(&t, &db, &file, &good[..good.len() / 2]).contains("beschädigt"));
        assert!(fails(&t, &db, &file, "").contains("beschädigt"));
        assert!(fails(&t, &db, &file, "{}").contains("keine Profil-Datei"));
        assert!(fails(&t, &db, &file, "[1]").contains("keine Profil-Datei"));
        assert!(fails(&t, &db, &file, &good.replace("FS25_A.zip", "FS25_C.zip")).contains("verändert"));
        assert!(fails(&t, &db, &file, &good.replace("\"version\": 1", "\"version\": 2")).contains("neueren"));
        // Ohne Prüfsumme (wie aus 1.20) wird trotzdem jeder Eintrag geprüft
        let mut v: serde_json::Value = serde_json::from_str(&good).unwrap();
        v.as_object_mut().unwrap().remove(CHECK);
        std::fs::write(&file, v.to_string()).unwrap();
        assert!(inspect(&db, &t, &file).is_ok());
        for bad in ["..\\..\\x.zip", "C:\\x.zip", "a/b.zip", "", "con.zip", "FS25_B.zip"] {
            let mut v = v.clone();
            v["mods"][0]["file"] = bad.into();
            assert!(fails(&t, &db, &file, &v.to_string()).contains("verändert"), "{bad}");
        }
        for (key, bad) in [("projectId", "../../x"), ("modId", "C:\\x")] {
            let mut v = v.clone();
            v["mods"][0][key] = bad.into();
            assert!(fails(&t, &db, &file, &v.to_string()).contains("verändert"), "{key}");
        }
        let mut other = v.clone();
        other["gameVersion"] = "22".into();
        assert!(fails(&t, &db, &file, &other.to_string()).contains("anderes Spiel"));
        let mut long = v.clone();
        long["name"] = "x".repeat(61).into();
        assert!(fails(&t, &db, &file, &long.to_string()).contains("verändert"));
        let _ = std::fs::remove_dir_all(d);
    }

    #[test]
    fn the_file_holds_no_paths_and_keeps_the_order() {
        let d = tmp("profile-private");
        let mut t = minecraft_target(&d.join("GeheimerOrdner"), "1.21", "fabric");
        t.name = "Yannis Privatwelt".into();
        let db = Database::open_in_memory().unwrap();
        for n in ["a", "b", "c"] {
            mc_mod(&t.dir, &format!("{n}.jar"), &format!(r#"{{"id":"{n}","name":"{n}","version":"1"}}"#));
        }
        super::super::set_info(&db, &t, "b.jar", "modrinth", "PROJ1234", "VERS", "https://modrinth.com/mod/geheim", true).unwrap();
        let id = create(&db, &t, "Server").unwrap();
        // Eigene Reihenfolge, wie sie aus einer Datei kommen kann
        let order = ["c.jar", "a.jar", "b.jar"];
        let mut items = get(&db, &t, id).items;
        items.sort_by_key(|i| order.iter().position(|o| *o == i.file));
        db.with(|c| write_items(c, id, &items)).unwrap();
        save_active(&db, &t).unwrap();
        let file = d.join("p.json");
        export(&db, &t, id, &file).unwrap();
        let text = std::fs::read_to_string(&file).unwrap();
        for private in ["GeheimerOrdner", "Privatwelt", ":\\", "https:", "VERS"] {
            assert!(!text.contains(private), "{private}: {text}");
        }
        assert!(text.contains("PROJ1234") && text.contains("\"modId\": \"a\""));
        let copy = load(&db, &t, &file).unwrap();
        assert_eq!(get(&db, &t, copy).items.iter().map(|i| i.file.as_str()).collect::<Vec<_>>(), order);
        let _ = std::fs::remove_dir_all(d);
    }

    #[test]
    fn odd_titles_from_mods_never_make_a_file_unreadable() {
        let d = tmp("profile-odd");
        let t = minecraft_target(&d.join("mods"), "1.21", "fabric");
        let db = Database::open_in_memory().unwrap();
        mc_mod(&t.dir, "a.jar", r#"{"id":"a/b","name":"Zeile 1\nZeile 2","version":"1\t0"}"#);
        mc_mod(&t.dir, "b.jar", &format!(r#"{{"id":"b","name":"{}","version":"1"}}"#, "ä".repeat(400)));
        let id = create(&db, &t, "Hof").unwrap();
        let file = d.join("p.json");
        export(&db, &t, id, &file).unwrap();
        let p = inspect(&db, &t, &file).unwrap();
        assert_eq!(p.entries.len(), 2);
        assert!(p.entries.iter().all(|e| e.status == Match::Same && e.item.name.chars().count() <= 300), "{:?}", p.entries);
        load(&db, &t, &file).unwrap();
        let _ = std::fs::remove_dir_all(d);
    }

    #[test]
    fn the_active_profile_is_exported_as_it_is_right_now() {
        let d = tmp("profile-now");
        let t = farming_target(&d.join("mods"));
        let db = Database::open_in_memory().unwrap();
        fs_mod(&t.dir, "FS25_A.zip", "A", "1", &[]);
        fs_mod(&t.dir, "FS25_B.zip", "B", "1", &[]);
        let id = create(&db, &t, "Hof").unwrap();
        set_enabled(&db, &t, &["FS25_A.zip".into()], false).unwrap();
        let file = d.join("p.json");
        export(&db, &t, id, &file).unwrap();
        let p = inspect(&db, &t, &file).unwrap();
        assert_eq!(p.entries.iter().map(|e| e.item.file.as_str()).collect::<Vec<_>>(), ["FS25_B.zip"]);
        assert!(get(&db, &t, id).changed, "Exportieren speichert das Profil nicht nebenbei");
        let _ = std::fs::remove_dir_all(d);
    }

    #[test]
    fn the_same_mod_is_found_under_another_file_name() {
        let d = tmp("profile-match");
        let (a, mut b) = (minecraft_target(&d.join("a"), "1.21", "fabric"), minecraft_target(&d.join("b"), "1.20", "fabric"));
        b.key = "mc:b".into();
        let db = Database::open_in_memory().unwrap();
        mc_mod(&a.dir, "sodium-0.6.0.jar", r#"{"id":"sodium","version":"0.6.0"}"#);
        mc_mod(&a.dir, "lithium-1.jar", r#"{"id":"lithium","version":"1"}"#);
        mc_mod(&a.dir, "ohne.jar", r#"{"id":"ohne"}"#);
        mc_mod(&b.dir, "sodium-0.7.0.jar", r#"{"id":"sodium","version":"0.7.0"}"#);
        mc_mod(&b.dir, "ohne.jar", r#"{"id":"ohne"}"#);
        mc_mod(&b.dir, "extra.jar", r#"{"id":"extra","version":"1"}"#);
        let id = create(&db, &a, "Server").unwrap();
        let file = d.join("p.json");
        export(&db, &a, id, &file).unwrap();
        let p = inspect(&db, &b, &file).unwrap();
        let of = |f: &str| p.entries.iter().find(|e| e.item.file == f).unwrap();
        assert_eq!((of("sodium-0.6.0.jar").status, of("sodium-0.6.0.jar").local_version.as_str()), (Match::Other, "0.7.0"));
        assert_eq!((of("lithium-1.jar").status, of("ohne.jar").status), (Match::Missing, Match::Unsure));
        assert!(p.notes[0].contains("1.21"), "{:?}", p.notes);
        let copy = load(&db, &b, &file).unwrap();
        activate(&db, &b, copy, Unsaved::Ask, NO).unwrap();
        assert_eq!(on(&db, &b), vec!["ohne.jar", "sodium-0.7.0.jar"], "die vorhandene Version bleibt an");
        // Später unter anderem Namen installiert: Das Profil ist von selbst vollständig
        mc_mod(&b.dir, "lithium-2.jar", r#"{"id":"lithium","version":"2"}"#);
        let p = get(&db, &b, copy);
        assert_eq!((p.missing.len(), p.changed), (0, false));
        let _ = std::fs::remove_dir_all(d);
    }

    #[test]
    fn the_first_activation_can_be_undone_exactly() {
        use super::super::backup;
        let d = tmp("profile-secure");
        let t = farming_target(&d.join("mods"));
        let db = Database::open_in_memory().unwrap();
        for n in ["A", "B", "C"] {
            fs_mod(&t.dir, &format!("FS25_{n}.zip"), n, "1", &[]);
        }
        let id = create(&db, &t, "Alles").unwrap();
        set_files(&db, &t, id, &["FS25_A.zip".into(), "FS25_B.zip".into()]).unwrap();
        let file = d.join("p.json");
        export(&db, &t, id, &file).unwrap();
        let copy = load(&db, &t, &file).unwrap();
        set_files(&db, &t, id, &["FS25_A.zip".into(), "FS25_C.zip".into()]).unwrap();
        let before = on(&db, &t);
        // Ohne Sicherung kein Wechsel
        assert!(activate(&db, &t, copy, Unsaved::Ask, &|_, _| Err(AppError::Invalid("voll".into()))).is_err());
        assert_eq!((on(&db, &t), get(&db, &t, id).active), (before.clone(), true));
        let root = d.join("backups");
        let secure = |mods: &[&ModItem], label: &str| backup::create(&root, &t, mods, label, "auto", &|_, _| {}).map(|_| ());
        activate(&db, &t, copy, Unsaved::Ask, &secure).unwrap();
        assert_eq!(on(&db, &t), vec!["FS25_A.zip", "FS25_B.zip"]);
        let saved = backup::all(&root);
        assert_eq!((saved.len(), saved[0].mods.len()), (1, 2), "nur, was umgeschaltet wurde");
        backup::restore(&db, &root, &t, &saved[0].id, &[], &|_, _| {}).unwrap();
        assert_eq!(on(&db, &t), before);
        // Danach ist es ein gewöhnliches Profil
        activate(&db, &t, copy, Unsaved::Discard, &|_, _| panic!("nur beim ersten Mal")).unwrap();
        assert!(!get(&db, &t, copy).imported);
        let _ = std::fs::remove_dir_all(d);
    }

    #[test]
    fn mod_folders_of_other_games_are_pointed_out() {
        let d = tmp("profile-folder");
        let t = folder_target(&d.join("Mods"), Manifest::None);
        let db = Database::open_in_memory().unwrap();
        std::fs::create_dir_all(t.dir.join("MehrKisten")).unwrap();
        std::fs::write(t.dir.join("MehrKisten").join("x.txt"), "x").unwrap();
        let id = create(&db, &t, "Eigene").unwrap();
        let file = d.join("p.json");
        export(&db, &t, id, &file).unwrap();
        let p = inspect(&db, &t, &file).unwrap();
        assert_eq!((p.entries.len(), p.entries[0].status, p.notes.len()), (1, Match::Unsure, 0));
        let mut other = folder_target(&d.join("Anderes"), Manifest::None);
        other.name = "Anderes Spiel".into();
        let p = inspect(&db, &other, &file).unwrap();
        assert_eq!((p.entries[0].status, p.notes.len()), (Match::Missing, 1));
        let _ = std::fs::remove_dir_all(d);
    }

    #[test]
    fn long_names_get_a_free_copy_name() {
        let d = tmp("profile-name");
        let t = farming_target(&d.join("mods"));
        let db = Database::open_in_memory().unwrap();
        let id = create(&db, &t, &"x".repeat(60)).unwrap();
        for _ in 0..3 {
            duplicate(&db, &t, id).unwrap();
        }
        let _ = std::fs::remove_dir_all(d);
    }
}
