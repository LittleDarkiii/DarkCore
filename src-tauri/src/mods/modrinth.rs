//! Modrinth (Minecraft): Mods suchen, laden und nach Updates sehen. Offizielle, offene Schnittstelle ohne Schlüssel.
//! Übertragen werden nur Suchbegriff, Minecraft-Version, Mod-Loader und Prüfsummen der Mod-Dateien – und nur auf Klick
//! (bzw. einmal täglich, wenn der Nutzer die automatische Update-Suche einschaltet).

use super::install::{self, Incoming, Origin};
use super::targets::{Kind, Target};
use super::{set_info, ModItem};
use crate::covers::{agent, network_error};
use crate::db::Database;
use crate::error::{AppError, AppResult};
use serde::Serialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha512};
use std::collections::{HashMap, HashSet, VecDeque};
use std::io::{Read, Write};
use std::path::Path;

const API: &str = "https://api.modrinth.com/v2";
const FILES: &str = "https://cdn.modrinth.com/";
const MAX_FILE: u64 = 512 * 1024 * 1024;
pub const PAGE: u32 = 20;

fn answer(r: Result<ureq::Response, ureq::Error>) -> AppResult<Value> {
    match r {
        Ok(r) => r.into_json().map_err(|e| AppError::Network(trf!("Ungültige Antwort: {e}", "Invalid response: {e}"))),
        Err(ureq::Error::Status(429, _)) => Err(AppError::Network(tr!("Modrinth bittet um eine kurze Pause. Versuche es in einer Minute noch einmal.", "Modrinth asks for a short break. Please try again in a minute.").into())),
        Err(e) => Err(network_error(e)),
    }
}

fn s(v: &Value) -> String {
    v.as_str().unwrap_or("").to_string()
}

pub fn supported(t: &Target) -> AppResult<(&str, &str)> {
    match (t.kind, t.game_version.as_deref(), t.loader.as_deref()) {
        (Kind::Minecraft, Some(v), Some(l)) => Ok((v, l)),
        (Kind::Minecraft, ..) => Err(AppError::Invalid(tr!("Minecraft-Version und Mod-Loader dieses Ordners sind nicht bekannt", "The Minecraft version and mod loader of this folder are unknown").into())),
        _ => Err(AppError::Invalid(tr!("Modrinth gibt es nur für Minecraft", "Modrinth is only available for Minecraft").into())),
    }
}

/// Quilt lädt auch Fabric-Mods
fn loaders(l: &str) -> Vec<&str> {
    if l == "quilt" { vec!["quilt", "fabric"] } else { vec![l] }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Hit {
    pub project_id: String,
    pub name: String,
    pub author: String,
    pub description: String,
    pub downloads: u64,
    pub icon: String,
    pub url: String,
    pub installed: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Hits {
    pub total: u64,
    pub items: Vec<Hit>,
}

fn read_hits(v: &Value, installed: &HashSet<&str>) -> Hits {
    let items = v["hits"].as_array().into_iter().flatten().filter_map(|h| {
        let id = h["project_id"].as_str()?;
        Some(Hit {
            project_id: id.into(),
            name: s(&h["title"]),
            author: s(&h["author"]),
            description: s(&h["description"]),
            downloads: h["downloads"].as_u64().unwrap_or(0),
            icon: s(&h["icon_url"]),
            url: format!("https://modrinth.com/mod/{}", s(&h["slug"])),
            installed: installed.contains(id),
        })
    });
    Hits { total: v["total_hits"].as_u64().unwrap_or(0), items: items.collect() }
}

pub fn search(t: &Target, term: &str, page: u32, mods: &[ModItem]) -> AppResult<Hits> {
    let (version, loader) = supported(t)?;
    let cats: Vec<String> = loaders(loader).iter().map(|l| format!("categories:{l}")).collect();
    let facets = json!([["project_type:mod"], cats, [format!("versions:{version}")]]).to_string();
    let v = answer(
        agent()
            .get(&format!("{API}/search"))
            .query("query", term.trim())
            .query("facets", &facets)
            .query("index", if term.trim().is_empty() { "downloads" } else { "relevance" })
            .query("limit", &PAGE.to_string())
            .query("offset", &(page.min(500) * PAGE).to_string())
            .call(),
    )?;
    Ok(read_hits(&v, &mods.iter().map(|m| m.project_id.as_str()).filter(|p| !p.is_empty()).collect()))
}

/// Eine herunterladbare Fassung einer Mod
#[derive(Debug, Clone)]
struct Version {
    id: String,
    project: String,
    number: String,
    kind: String,
    published: String,
    changelog: String,
    url: String,
    file: String,
    sha512: String,
    size: u64,
    requires: Vec<(Option<String>, Option<String>)>,
}

fn read_version(v: &Value) -> Option<Version> {
    let files = v["files"].as_array()?;
    let f = files.iter().find(|f| f["primary"].as_bool() == Some(true)).or_else(|| files.first())?;
    let url = s(&f["url"]);
    // Nur vom Dateiserver von Modrinth
    if !url.starts_with(FILES) {
        return None;
    }
    let opt = |x: &Value| x.as_str().map(str::to_string);
    Some(Version {
        id: v["id"].as_str()?.into(),
        project: v["project_id"].as_str()?.into(),
        number: s(&v["version_number"]),
        kind: s(&v["version_type"]),
        published: s(&v["date_published"]),
        changelog: s(&v["changelog"]).chars().take(6000).collect(),
        url,
        file: s(&f["filename"]),
        sha512: s(&f["hashes"]["sha512"]).to_lowercase(),
        size: f["size"].as_u64().unwrap_or(0),
        requires: v["dependencies"]
            .as_array()
            .into_iter()
            .flatten()
            .filter(|d| d["dependency_type"] == "required")
            .map(|d| (opt(&d["project_id"]), opt(&d["version_id"])))
            .collect(),
    })
}

fn id_ok(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

/// Neueste passende Fassung: fertige Versionen vor Vorabversionen
fn best(t: &Target, project: &str) -> AppResult<Version> {
    let (version, loader) = supported(t)?;
    if !id_ok(project) {
        return Err(AppError::Invalid(tr!("Unbekannte Mod", "Unknown mod").into()));
    }
    let v = answer(
        agent()
            .get(&format!("{API}/project/{project}/version"))
            .query("loaders", &json!(loaders(loader)).to_string())
            .query("game_versions", &json!([version]).to_string())
            .call(),
    )?;
    let mut all: Vec<Version> = v.as_array().into_iter().flatten().filter_map(read_version).collect();
    all.sort_by(|a, b| (b.kind == "release", &b.published).cmp(&(a.kind == "release", &a.published)));
    all.into_iter().next().ok_or_else(|| AppError::NotFound(trf!("Keine Fassung für Minecraft {version} mit {loader}", "No release for Minecraft {version} with {loader}")))
}

fn by_id(id: &str) -> AppResult<Version> {
    if !id_ok(id) {
        return Err(AppError::Invalid(tr!("Unbekannte Mod", "Unknown mod").into()));
    }
    read_version(&answer(agent().get(&format!("{API}/version/{id}")).call())?).ok_or_else(|| AppError::NotFound(id.into()))
}

/// Datei laden und gegen die Prüfsumme von Modrinth prüfen
fn download(v: &Version, dir: &Path, step: &mut dyn FnMut(u64)) -> AppResult<std::path::PathBuf> {
    if !super::extract::safe_name(&v.file) || !v.file.to_lowercase().ends_with(".jar") {
        return Err(AppError::Invalid(trf!("Unerwartete Datei: {}", "Unexpected file: {}", v.file)));
    }
    let agent = ureq::AgentBuilder::new().timeout_connect(std::time::Duration::from_secs(15)).timeout_read(std::time::Duration::from_secs(30)).redirects(0).build();
    let mut from = agent.get(&v.url).call().map_err(network_error)?.into_reader().take(MAX_FILE + 1);
    let to = dir.join(uuid::Uuid::new_v4().simple().to_string()).join(&v.file);
    std::fs::create_dir_all(dir)?;
    std::fs::create_dir_all(to.parent().unwrap_or(dir))?;
    let mut out = std::fs::File::create(&to)?;
    let mut hash = Sha512::new();
    let mut buf = vec![0u8; 128 * 1024];
    let mut total = 0;
    loop {
        let n = from.read(&mut buf).map_err(|e| AppError::Network(e.to_string()))?;
        if n == 0 {
            break;
        }
        total += n as u64;
        hash.update(&buf[..n]);
        out.write_all(&buf[..n])?;
        step(n as u64);
    }
    if total > MAX_FILE || hex(&hash.finalize()) != v.sha512 {
        drop(out);
        let _ = std::fs::remove_file(&to);
        return Err(AppError::Network(trf!("{} wurde nicht richtig übertragen. Versuche es noch einmal.", "{} was not transferred correctly. Please try again.", v.file)));
    }
    Ok(to)
}

fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

fn file_hash(p: &Path) -> Option<String> {
    let mut f = std::fs::File::open(p).ok()?;
    let mut h = Sha512::new();
    std::io::copy(&mut f, &mut h).ok()?;
    Some(hex(&h.finalize()))
}

/// Eine Mod zum Installieren vorbereiten
#[derive(Debug, Clone, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Wanted {
    pub project_id: String,
    /// Bestimmte Fassung (bei Updates), sonst die neueste passende
    pub version_id: Option<String>,
}

/// Mods samt fehlenden Abhängigkeiten laden und ansehen. Am Spiel ändert sich noch nichts.
pub fn prepare(t: &Target, wanted: &[Wanted], stage: &Path, mods: &[ModItem], progress: install::Progress) -> AppResult<Vec<Incoming>> {
    supported(t)?;
    let have: HashSet<&str> = mods.iter().filter(|m| m.enabled).map(|m| m.project_id.as_str()).collect();
    let mut queue: VecDeque<(Option<String>, Option<String>, bool)> = wanted.iter().map(|w| (Some(w.project_id.clone()), w.version_id.clone(), false)).collect();
    let mut versions: Vec<Version> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();
    while let Some((project, version, dep)) = queue.pop_front() {
        if project.as_deref().is_some_and(|p| seen.contains(p) || (dep && have.contains(p))) {
            continue;
        }
        let found = match (&version, &project) {
            // Eine feste Fassung in einer Abhängigkeit kann für eine andere Minecraft-Version sein → lieber neu suchen
            (_, Some(p)) if dep => best(t, p),
            (Some(v), _) => by_id(v),
            (None, Some(p)) => best(t, p),
            (None, None) => continue,
        };
        let v = match found {
            Ok(v) => v,
            // Fehlt nur eine Abhängigkeit, sagt das später der Hinweis in der Vorschau
            Err(_) if dep => continue,
            Err(e) => return Err(e),
        };
        if !seen.insert(v.project.clone()) {
            continue;
        }
        queue.extend(v.requires.iter().map(|(p, v)| (p.clone(), v.clone(), true)));
        versions.push(v);
        if versions.len() > 100 {
            break;
        }
    }
    let total = versions.iter().map(|v| v.size).sum();
    let mut done = 0;
    let mut out: Vec<Incoming> = Vec::new();
    for v in &versions {
        let file = download(v, stage, &mut |n| {
            done += n;
            progress(done, total);
        })?;
        let origin = Origin { source: "modrinth".into(), project_id: v.project.clone(), version_id: v.id.clone(), url: format!("https://modrinth.com/mod/{}/version/{}", v.project, v.id) };
        out.extend(install::inspect(t, &file, stage, mods, &origin)?);
    }
    // Hinweise neu bewerten: Mitgeladene Abhängigkeiten sind keine fehlenden mehr
    let mut after: Vec<ModItem> = mods.iter().filter(|m| !out.iter().any(|i| i.replaces.contains(&m.file))).cloned().collect();
    after.extend(out.iter().map(install::as_item));
    let issues = super::conflicts::find(t, &after);
    for i in &mut out {
        i.notes = issues.iter().filter(|x| x.files.contains(&i.file)).map(|x| format!("{}. {}", x.title, x.text)).collect();
    }
    Ok(out)
}

/// Mods am Inhalt erkennen und ihre Herkunft merken. Rückgabe: Datei → (Prüfsumme, erkannte Fassung)
fn identify(db: &Database, t: &Target, mods: &[ModItem]) -> AppResult<HashMap<String, (String, Version)>> {
    let hashes: HashMap<String, &ModItem> = mods.iter().filter_map(|m| Some((file_hash(&m.path)?, m))).collect();
    if hashes.is_empty() {
        return Ok(HashMap::new());
    }
    let keys: Vec<&String> = hashes.keys().collect();
    let v = answer(agent().post(&format!("{API}/version_files")).send_json(json!({ "hashes": keys, "algorithm": "sha512" })))?;
    let mut out = HashMap::new();
    for (hash, m) in &hashes {
        let Some(version) = read_version(&v[hash]) else { continue };
        if m.project_id.is_empty() || (m.source == "modrinth" && m.version_id != version.id) {
            let url = if m.url.is_empty() { format!("https://modrinth.com/mod/{}", version.project) } else { m.url.clone() };
            let source = if m.source.is_empty() || m.source == "file" { "modrinth" } else { &m.source };
            if m.source != "curseforge" {
                set_info(db, t, &m.file, source, &version.project, &version.id, &url, false)?;
            }
        }
        out.insert(m.file.clone(), (hash.clone(), version));
    }
    Ok(out)
}

#[derive(Debug, Clone, Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Update {
    pub file: String,
    pub name: String,
    pub current: String,
    pub available: String,
    pub published: String,
    /// release | beta | alpha
    pub kind: String,
    pub changelog: String,
    pub url: String,
    pub project_id: String,
    pub version_id: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Updates {
    pub updates: Vec<Update>,
    /// Mods, die Modrinth kennt
    pub checked: usize,
    /// Mods ohne verlässliche Quelle – dazu sagt DARKCORE nichts
    pub unknown: Vec<String>,
}

fn newer(current: &Version, next: &Version) -> bool {
    next.id != current.id && next.published > current.published
}

pub fn updates(db: &Database, t: &Target, mods: &[ModItem]) -> AppResult<Updates> {
    let (version, loader) = supported(t)?;
    let known = identify(db, t, mods)?;
    let mut out = Updates { updates: Vec::new(), checked: known.len(), unknown: mods.iter().filter(|m| !known.contains_key(&m.file)).map(|m| m.meta.name.clone()).collect() };
    // Wer eine fertige Version hat, bekommt keine Vorabversion angeboten
    for release in [true, false] {
        let hashes: Vec<&String> = known.values().filter(|(_, v)| (v.kind == "release") == release).map(|(h, _)| h).collect();
        if hashes.is_empty() {
            continue;
        }
        let mut body = json!({ "hashes": hashes, "algorithm": "sha512", "loaders": loaders(loader), "game_versions": [version] });
        if release {
            body["version_types"] = json!(["release"]);
        }
        let v = answer(agent().post(&format!("{API}/version_files/update")).send_json(body))?;
        for m in mods {
            let Some((hash, current)) = known.get(&m.file) else { continue };
            let Some(next) = read_version(&v[hash]).filter(|n| newer(current, n)) else { continue };
            out.updates.push(Update {
                file: m.file.clone(),
                name: m.meta.name.clone(),
                current: current.number.clone(),
                available: next.number,
                published: next.published,
                kind: next.kind,
                changelog: next.changelog,
                url: format!("https://modrinth.com/mod/{}/version/{}", next.project, next.id),
                project_id: next.project,
                version_id: next.id,
            });
        }
    }
    out.updates.sort_by_key(|u| u.name.to_lowercase());
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::super::targets::tests::minecraft_target;
    use super::*;

    #[test]
    fn reads_versions_and_refuses_other_hosts() {
        let v = json!({"id":"a","project_id":"p","version_number":"1.0","version_type":"release","date_published":"2026-01-01T00:00:00Z",
            "dependencies":[{"project_id":"x","dependency_type":"required"},{"project_id":"y","dependency_type":"optional"}],
            "files":[{"url":"https://cdn.modrinth.com/a.jar","filename":"a.jar","primary":false,"hashes":{"sha512":"AB"}},{"url":"https://cdn.modrinth.com/b.jar","filename":"b.jar","primary":true,"hashes":{"sha512":"CD"},"size":5}]});
        let r = read_version(&v).unwrap();
        assert_eq!((r.file.as_str(), r.sha512.as_str(), r.requires.len()), ("b.jar", "cd", 1));
        let evil: Value = serde_json::from_str(&v.to_string().replace("cdn.modrinth.com", "cdn.modrinth.com.evil.example")).unwrap();
        assert!(read_version(&evil).is_none());
        let mut later = r.clone();
        later.id = "b".into();
        assert!(!newer(&r, &later), "gleich alt ist kein Update");
        later.published = "2026-02-01T00:00:00Z".into();
        assert!(newer(&r, &later) && !newer(&later, &r));
        assert!(id_ok("AANobbMI") && !id_ok("../user") && !id_ok(""));
    }

    /// Echt: suchen, mit Abhängigkeit laden, in einen Testordner installieren, Update finden.
    #[test]
    #[ignore]
    fn live_modrinth() {
        let d = super::super::extract::tests::tmp("live-mr");
        let t = minecraft_target(&d.join("mods"), "1.21.11", "fabric");
        let db = Database::open_in_memory().unwrap();
        let hits = search(&t, "continuity", 0, &[]).unwrap();
        println!("{} Treffer, erster: {}", hits.total, hits.items[0].name);
        let w = [Wanted { project_id: hits.items.iter().find(|h| h.name == "Continuity").unwrap().project_id.clone(), version_id: None }];
        let i = prepare(&t, &w, &d.join("stage"), &[], &|_, _| {}).unwrap();
        for x in &i {
            println!("{} {} {:?} {:?}", x.file, x.meta.version, x.status, x.notes);
        }
        assert!(i.len() >= 2, "Fabric API kommt mit");
        install::commit(&db, &t, &i, &[], &|_, _| {}).unwrap();
        let mods = super::super::list(&db, &t).unwrap();
        assert!(mods.iter().all(|m| m.source == "modrinth"));
        println!("Konflikte: {:?}", super::super::conflicts::find(&t, &mods));
        // Eine ältere Sodium-Fassung bekommt ein Update angeboten
        let old = prepare(&t, &[Wanted { project_id: "AANobbMI".into(), version_id: Some(oldest(&t)) }], &d.join("stage"), &mods, &|_, _| {}).unwrap();
        install::commit(&db, &t, &old, &mods, &|_, _| {}).unwrap();
        let u = updates(&db, &t, &super::super::list(&db, &t).unwrap()).unwrap();
        println!("{} geprüft, Updates: {:?}", u.checked, u.updates.iter().map(|u| (&u.name, &u.current, &u.available)).collect::<Vec<_>>());
        assert!(u.updates.iter().any(|u| u.name == "Sodium"));
        let _ = std::fs::remove_dir_all(d);
    }
    fn oldest(t: &Target) -> String {
        let (v, l) = supported(t).unwrap();
        let all = answer(agent().get(&format!("{API}/project/AANobbMI/version")).query("loaders", &json!([l]).to_string()).query("game_versions", &json!([v]).to_string()).call()).unwrap();
        let mut all: Vec<Version> = all.as_array().unwrap().iter().filter_map(read_version).filter(|v| v.kind == "release").collect();
        all.sort_by(|a, b| a.published.cmp(&b.published));
        all[0].id.clone()
    }
}
