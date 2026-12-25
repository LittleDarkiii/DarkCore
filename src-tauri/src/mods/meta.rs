//! Angaben aus Mod-Dateien lesen: Farming Simulator (modDesc.xml), Minecraft (Fabric, Quilt, Forge, NeoForge)
//! und einfache Beschreibungen anderer Spiele. Was eine Mod nicht verrät, bleibt leer – es wird nichts erraten.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::io::{Cursor, Read, Seek};
use std::path::Path;

/// So groß darf eine Beschreibungsdatei höchstens sein
const MAX_TEXT: u64 = 4 * 1024 * 1024;
const MAX_NESTED: u64 = 24 * 1024 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum DepKind {
    Required,
    Optional,
    /// Verträgt sich laut Mod-Autor nicht
    Breaks,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Dep {
    pub id: String,
    pub kind: DepKind,
    /// Verlangte Versionen (eine davon muss passen), leer = egal
    pub versions: Vec<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Meta {
    /// Kennung der Mod (Farming: Dateiname, Minecraft: „sodium“). Leer = unbekannt
    pub id: String,
    pub name: String,
    pub version: String,
    pub author: String,
    pub description: String,
    /// Art der Mod, soweit eindeutig: map | script | vehicle | library
    pub category: String,
    pub deps: Vec<Dep>,
    /// Weitere Kennungen, die diese Mod mitbringt (z. B. eingebaute Bibliotheken)
    pub provides: Vec<String>,
    /// Mod-Loader, für die sie gemacht ist (fabric, quilt, forge, neoforge)
    pub loaders: Vec<String>,
    /// Beschreibungs-Version (nur Farming Simulator)
    pub desc_version: Option<i64>,
    /// "none" = Datei enthält keine lesbare Beschreibung, "broken" = Datei ist beschädigt
    pub problem: Option<String>,
}

impl Meta {
    fn problem(name: &str, what: &str) -> Self {
        Self { name: name.into(), problem: Some(what.into()), ..Default::default() }
    }
}

fn text(mut bytes: Vec<u8>) -> String {
    if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        bytes.drain(..3);
    }
    if bytes.starts_with(&[0xFF, 0xFE]) || bytes.starts_with(&[0xFE, 0xFF]) {
        let big = bytes[0] == 0xFE;
        let units: Vec<u16> = bytes[2..].chunks_exact(2).map(|c| if big { u16::from_be_bytes([c[0], c[1]]) } else { u16::from_le_bytes([c[0], c[1]]) }).collect();
        return String::from_utf16_lossy(&units);
    }
    match String::from_utf8(bytes) {
        Ok(s) => s,
        // Ältere Dateien in Windows-Kodierung: Umlaute stimmen dort mit Latin-1 überein
        Err(e) => e.into_bytes().iter().map(|b| *b as char).collect(),
    }
}

fn clean(s: &str, max: usize) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(max).collect()
}

type Zip<R> = zip::ZipArchive<R>;

fn entry<R: Read + Seek>(z: &mut Zip<R>, name: &str, max: u64) -> Option<Vec<u8>> {
    let index = z.index_for_name(name).or_else(|| (0..z.len()).find(|i| z.name_for_index(*i).and_then(Result::ok).is_some_and(|n| n.eq_ignore_ascii_case(name))))?;
    let f = z.by_index(index).ok()?;
    let mut out = Vec::new();
    f.take(max + 1).read_to_end(&mut out).ok()?;
    (out.len() as u64 <= max).then_some(out)
}

// ── Farming Simulator ────────────────────────────────────────

/// `modDesc.xml` lesen. `german` bestimmt, welcher Titel bevorzugt wird.
pub fn moddesc(xml: &str, german: bool) -> Option<Meta> {
    let doc = roxmltree::Document::parse(xml.trim_start()).ok()?;
    let root = doc.root_element();
    if !root.has_tag_name("modDesc") {
        return None;
    }
    let child = |name: &str| root.children().find(|n| n.has_tag_name(name));
    let local = |name: &str| -> String {
        let Some(node) = child(name) else { return String::new() };
        let lang = |l: &str| node.children().find(|n| n.has_tag_name(l)).and_then(|n| n.text()).map(str::trim).filter(|t| !t.is_empty());
        let (a, b) = if german { ("de", "en") } else { ("en", "de") };
        lang(a)
            .or_else(|| lang(b))
            .or_else(|| node.children().filter(|n| n.is_element()).find_map(|n| n.text().map(str::trim).filter(|t| !t.is_empty())))
            .or_else(|| node.text().map(str::trim))
            .unwrap_or("")
            .to_string()
    };
    let plain = |name: &str| child(name).and_then(|n| n.text()).map(|t| clean(t, 200)).unwrap_or_default();
    let category = if child("maps").is_some_and(|m| m.children().any(|c| c.has_tag_name("map"))) {
        "map"
    } else if child("storeItems").is_some_and(|m| m.children().any(|c| c.is_element())) {
        "vehicle"
    } else if child("extraSourceFiles").is_some() {
        "script"
    } else {
        ""
    };
    Some(Meta {
        name: clean(&local("title"), 200),
        version: plain("version"),
        author: plain("author"),
        description: clean(&local("description"), 1200),
        category: category.into(),
        deps: child("dependencies")
            .map(|d| {
                d.children()
                    .filter(|n| n.is_element())
                    .filter_map(|n| n.text().map(str::trim).filter(|t| !t.is_empty()))
                    .map(|id| Dep { id: id.into(), kind: DepKind::Required, versions: Vec::new() })
                    .collect()
            })
            .unwrap_or_default(),
        desc_version: root.attribute("descVersion").and_then(|v| v.trim().parse().ok()),
        ..Default::default()
    })
}

/// Farming-Mod: ZIP oder entpackter Ordner mit `modDesc.xml`. Die Kennung ist der Dateiname ohne Endung.
pub fn farming(path: &Path, german: bool) -> Meta {
    let id = path.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
    let xml = if path.is_dir() {
        std::fs::read(path.join("modDesc.xml")).ok()
    } else {
        let Some(mut z) = std::fs::File::open(path).ok().and_then(|f| Zip::new(std::io::BufReader::new(f)).ok()) else {
            return Meta { id: id.clone(), ..Meta::problem(&id, "broken") };
        };
        entry(&mut z, "modDesc.xml", MAX_TEXT)
    };
    let mut meta = match xml.and_then(|b| moddesc(&text(b), german)) {
        Some(m) => m,
        None => Meta::problem(&id, "none"),
    };
    if meta.name.is_empty() {
        meta.name = id.clone();
    }
    meta.id = id;
    meta
}

// ── Minecraft ────────────────────────────────────────────────

/// Manche Mods haben echte Zeilenumbrüche in ihren JSON-Texten. Das ist kein gültiges JSON, Minecraft liest es trotzdem.
fn lenient_json(s: &str) -> Option<Value> {
    serde_json::from_str(s).ok().or_else(|| {
        let fixed: String = s.chars().map(|c| if c.is_control() { ' ' } else { c }).collect();
        serde_json::from_str(&fixed).ok()
    })
}

fn people(v: &Value) -> String {
    let one = |p: &Value| p.as_str().or_else(|| p["name"].as_str()).map(str::to_string);
    match v {
        Value::Array(a) => a.iter().filter_map(one).take(5).collect::<Vec<_>>().join(", "),
        Value::Object(o) => o.keys().take(5).cloned().collect::<Vec<_>>().join(", "),
        other => one(other).unwrap_or_default(),
    }
}

fn ranges(v: &Value) -> Vec<String> {
    match v {
        Value::String(s) => vec![s.clone()],
        Value::Array(a) => a.iter().filter_map(|x| x.as_str().map(str::to_string)).collect(),
        _ => Vec::new(),
    }
}

fn fabric(v: &Value) -> Option<Meta> {
    let id = v["id"].as_str()?.to_string();
    let mut deps = Vec::new();
    for (key, kind) in [("depends", DepKind::Required), ("recommends", DepKind::Optional), ("breaks", DepKind::Breaks)] {
        if let Some(o) = v[key].as_object() {
            deps.extend(o.iter().map(|(id, r)| Dep { id: id.clone(), kind, versions: ranges(r) }));
        }
    }
    Some(Meta {
        name: clean(v["name"].as_str().unwrap_or(&id), 200),
        version: v["version"].as_str().unwrap_or("").to_string(),
        author: people(&v["authors"]),
        description: clean(v["description"].as_str().unwrap_or(""), 1200),
        deps,
        provides: ranges(&v["provides"]),
        loaders: vec!["fabric".into()],
        id,
        ..Default::default()
    })
}

fn quilt(v: &Value) -> Option<Meta> {
    let q = &v["quilt_loader"];
    let id = q["id"].as_str()?.to_string();
    let dep = |list: &Value, kind: DepKind| -> Vec<Dep> {
        list.as_array()
            .map(|a| {
                a.iter()
                    .filter_map(|d| {
                        let id = d.as_str().or_else(|| d["id"].as_str())?;
                        let kind = if d["optional"].as_bool() == Some(true) { DepKind::Optional } else { kind };
                        Some(Dep { id: id.rsplit(':').next()?.to_string(), kind, versions: ranges(&d["versions"]) })
                    })
                    .collect()
            })
            .unwrap_or_default()
    };
    Some(Meta {
        name: clean(q["metadata"]["name"].as_str().unwrap_or(&id), 200),
        version: q["version"].as_str().unwrap_or("").to_string(),
        author: people(&q["metadata"]["contributors"]),
        description: clean(q["metadata"]["description"].as_str().unwrap_or(""), 1200),
        deps: [dep(&q["depends"], DepKind::Required), dep(&q["breaks"], DepKind::Breaks)].concat(),
        provides: q["provides"].as_array().map(|a| a.iter().filter_map(|p| p.as_str().or_else(|| p["id"].as_str()).map(str::to_string)).collect()).unwrap_or_default(),
        loaders: vec!["quilt".into()],
        id,
        ..Default::default()
    })
}

fn forge(s: &str, loader: &str, jar_version: &str) -> Option<Meta> {
    let t: toml::Table = s.parse().ok()?;
    let mods = t.get("mods")?.as_array()?;
    let first = mods.first()?.as_table()?;
    let get = |k: &str| first.get(k).or_else(|| t.get(k)).and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
    let id = get("modId");
    if id.is_empty() {
        return None;
    }
    let mut deps = Vec::new();
    if let Some(list) = t.get("dependencies").and_then(|d| d.get(&id)).and_then(|d| d.as_array()) {
        for d in list {
            let Some(dep) = d.get("modId").and_then(|v| v.as_str()) else { continue };
            // Forge: mandatory = true, NeoForge: type = "required" | "optional" | "incompatible"
            let kind = match d.get("type").and_then(|v| v.as_str()) {
                Some(k) if k.eq_ignore_ascii_case("incompatible") => DepKind::Breaks,
                Some(k) if !k.eq_ignore_ascii_case("required") => DepKind::Optional,
                Some(_) => DepKind::Required,
                None if d.get("mandatory").and_then(|v| v.as_bool()) == Some(false) => DepKind::Optional,
                None => DepKind::Required,
            };
            let range = d.get("versionRange").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
            deps.push(Dep { id: dep.into(), kind, versions: if range.is_empty() { vec![] } else { vec![range] } });
        }
    }
    let version = get("version");
    Some(Meta {
        name: clean(&Some(get("displayName")).filter(|n| !n.is_empty()).unwrap_or_else(|| id.clone()), 200),
        version: if version.contains("${") { jar_version.to_string() } else { version },
        author: clean(&get("authors"), 200),
        description: clean(&get("description"), 1200),
        deps,
        provides: mods.iter().skip(1).filter_map(|m| m.get("modId")?.as_str().map(str::to_string)).collect(),
        loaders: vec![loader.into()],
        id,
        ..Default::default()
    })
}

fn jar<R: Read + Seek>(z: &mut Zip<R>, depth: u8) -> Option<Meta> {
    let jar_version = entry(z, "META-INF/MANIFEST.MF", MAX_TEXT)
        .map(text)
        .and_then(|m| m.lines().find_map(|l| l.strip_prefix("Implementation-Version:").map(|v| v.trim().to_string())))
        .unwrap_or_default();
    let mut found: Vec<Meta> = Vec::new();
    if let Some(m) = entry(z, "fabric.mod.json", MAX_TEXT).and_then(|b| fabric(&lenient_json(&text(b))?)) {
        found.push(m);
    }
    if let Some(m) = entry(z, "quilt.mod.json", MAX_TEXT).and_then(|b| quilt(&lenient_json(&text(b))?)) {
        found.push(m);
    }
    for (file, loader) in [("META-INF/neoforge.mods.toml", "neoforge"), ("META-INF/mods.toml", "forge")] {
        if let Some(m) = entry(z, file, MAX_TEXT).and_then(|b| forge(&text(b), loader, &jar_version)) {
            found.push(m);
        }
    }
    if found.is_empty() {
        // Sehr alte Forge-Mods
        let v = lenient_json(&text(entry(z, "mcmod.info", MAX_TEXT)?))?;
        let m = if v.is_array() { &v[0] } else { &v["modList"][0] };
        let id = m["modid"].as_str()?.to_string();
        found.push(Meta {
            name: clean(m["name"].as_str().unwrap_or(&id), 200),
            version: m["version"].as_str().filter(|v| !v.contains("${")).unwrap_or("").into(),
            author: people(&m["authorList"]),
            description: clean(m["description"].as_str().unwrap_or(""), 1200),
            loaders: vec!["forge".into()],
            id,
            ..Default::default()
        });
    }
    // Eine Datei kann mehrere Loader bedienen: Angaben des ersten, Loader von allen
    let mut meta = found.remove(0);
    for other in found {
        meta.loaders.extend(other.loaders);
        if other.id != meta.id {
            meta.provides.push(other.id);
        }
    }
    // Eingebaute Bibliotheken („Jar in Jar“) zählen als vorhanden
    if depth < 2 {
        let inner: Vec<String> = z.file_names().flatten().filter(|n| n.starts_with("META-INF/") && n.ends_with(".jar")).take(200).map(|n| n.to_string()).collect();
        for name in inner {
            let Some(bytes) = entry(z, &name, MAX_NESTED) else { continue };
            if let Some(m) = Zip::new(Cursor::new(bytes)).ok().and_then(|mut n| jar(&mut n, depth + 1)) {
                meta.provides.push(m.id);
                meta.provides.extend(m.provides);
            }
        }
    }
    meta.provides.sort();
    meta.provides.dedup();
    Some(meta)
}

pub fn minecraft(path: &Path) -> Meta {
    let name = path.file_name().map(|s| s.to_string_lossy().trim_end_matches(".disabled").trim_end_matches(".jar").to_string()).unwrap_or_default();
    let Some(mut z) = std::fs::File::open(path).ok().and_then(|f| Zip::new(std::io::BufReader::new(f)).ok()) else {
        return Meta::problem(&name, "broken");
    };
    jar(&mut z, 0).unwrap_or_else(|| Meta::problem(&name, "none"))
}

// ── Andere Spiele ────────────────────────────────────────────

/// Beschreibungsdatei, die ein Spiel für seine Mods vorschreibt
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Manifest {
    None,
    /// Stardew Valley (SMAPI): manifest.json
    Smapi,
    /// RimWorld: About/About.xml
    RimWorld,
    /// 7 Days to Die: ModInfo.xml
    SevenDays,
    /// Factorio: info.json in der ZIP-Datei
    Factorio,
    /// BepInEx-Pakete von Thunderstore: manifest.json
    Thunderstore,
}

impl Manifest {
    /// Datei, an der ein Mod-Ordner zu erkennen ist
    pub fn file(self) -> Option<&'static str> {
        match self {
            Manifest::None | Manifest::Factorio | Manifest::Thunderstore => None,
            Manifest::Smapi => Some("manifest.json"),
            Manifest::RimWorld => Some("About/About.xml"),
            Manifest::SevenDays => Some("ModInfo.xml"),
        }
    }
}

/// JSON mit Kommentaren und überzähligen Kommas (SMAPI erlaubt beides)
fn relaxed_json(s: &str) -> Option<Value> {
    if let Some(v) = lenient_json(s) {
        return Some(v);
    }
    let mut out = String::with_capacity(s.len());
    let mut chars = s.chars().peekable();
    let mut in_text = false;
    while let Some(c) = chars.next() {
        if in_text {
            out.push(c);
            if c == '\\' {
                out.extend(chars.next());
            } else if c == '"' {
                in_text = false;
            }
        } else if c == '"' {
            in_text = true;
            out.push(c);
        } else if c == '/' && chars.peek() == Some(&'/') {
            for n in chars.by_ref() {
                if n == '\n' {
                    break;
                }
            }
        } else if c == '/' && chars.peek() == Some(&'*') {
            chars.next();
            let mut last = ' ';
            for n in chars.by_ref() {
                if last == '*' && n == '/' {
                    break;
                }
                last = n;
            }
        } else if matches!(c, '}' | ']') {
            let kept = out.trim_end().trim_end_matches(',').len();
            out.truncate(kept);
            out.push(c);
        } else {
            out.push(c);
        }
    }
    lenient_json(&out)
}

pub fn other(path: &Path, manifest: Manifest) -> Meta {
    let file_name = path.file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
    let shown = if path.is_dir() { file_name } else { path.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default() };
    let read = |rel: &str| std::fs::read(path.join(rel)).ok().filter(|b| b.len() as u64 <= MAX_TEXT).map(text);
    let found = match manifest {
        Manifest::Smapi => read("manifest.json").and_then(|s| relaxed_json(&s)).and_then(|v| {
            let mut deps: Vec<Dep> = v["Dependencies"]
                .as_array()
                .map(|a| {
                    a.iter()
                        .filter_map(|d| {
                            let kind = if d["IsRequired"].as_bool() == Some(false) { DepKind::Optional } else { DepKind::Required };
                            Some(Dep { id: d["UniqueID"].as_str()?.into(), kind, versions: vec![] })
                        })
                        .collect()
                })
                .unwrap_or_default();
            if let Some(id) = v["ContentPackFor"]["UniqueID"].as_str() {
                deps.push(Dep { id: id.into(), kind: DepKind::Required, versions: vec![] });
            }
            Some(Meta {
                id: v["UniqueID"].as_str()?.into(),
                name: v["Name"].as_str().unwrap_or(&shown).into(),
                version: v["Version"].as_str().unwrap_or("").into(),
                author: v["Author"].as_str().unwrap_or("").into(),
                description: clean(v["Description"].as_str().unwrap_or(""), 1200),
                deps,
                ..Default::default()
            })
        }),
        Manifest::Thunderstore => read("manifest.json").and_then(|s| lenient_json(&s)).and_then(|v| {
            Some(Meta {
                name: v["name"].as_str()?.replace('_', " "),
                version: v["version_number"].as_str().unwrap_or("").into(),
                description: clean(v["description"].as_str().unwrap_or(""), 1200),
                ..Default::default()
            })
        }),
        Manifest::RimWorld => read("About/About.xml").and_then(|s| {
            let doc = roxmltree::Document::parse(s.trim_start()).ok()?;
            let get = |n: &str| doc.root_element().children().find(|c| c.has_tag_name(n)).and_then(|c| c.text()).unwrap_or("").trim().to_string();
            Some(Meta {
                id: get("packageId"),
                name: Some(get("name")).filter(|n| !n.is_empty()).unwrap_or_else(|| shown.clone()),
                version: get("modVersion"),
                author: get("author"),
                description: clean(&get("description"), 1200),
                ..Default::default()
            })
        }),
        Manifest::SevenDays => read("ModInfo.xml").and_then(|s| {
            let doc = roxmltree::Document::parse(s.trim_start()).ok()?;
            let get = |n: &str| {
                let node = doc.descendants().find(|c| c.tag_name().name().eq_ignore_ascii_case(n))?;
                node.attribute("value").map(str::to_string)
            };
            let name = get("DisplayName").or_else(|| get("Name"))?;
            Some(Meta { id: get("Name").unwrap_or_default(), name, version: get("Version").unwrap_or_default(), author: get("Author").unwrap_or_default(), description: get("Description").unwrap_or_default(), ..Default::default() })
        }),
        Manifest::Factorio => std::fs::File::open(path).ok().and_then(|f| Zip::new(std::io::BufReader::new(f)).ok()).and_then(|mut z| {
            let info = z.file_names().flatten().find(|n| n.ends_with("/info.json") && n.matches('/').count() == 1)?.to_string();
            let v = lenient_json(&text(entry(&mut z, &info, MAX_TEXT)?))?;
            let deps = ranges(&v["dependencies"]).iter().filter_map(|d| factorio_dep(d)).collect();
            Some(Meta {
                id: v["name"].as_str()?.into(),
                name: v["title"].as_str().unwrap_or(&shown).into(),
                version: v["version"].as_str().unwrap_or("").into(),
                author: v["author"].as_str().unwrap_or("").into(),
                description: clean(v["description"].as_str().unwrap_or(""), 1200),
                deps,
                ..Default::default()
            })
        }),
        // Ohne vorgeschriebene Beschreibung ist ihr Fehlen kein Problem
        Manifest::None => return Meta { name: shown, ..Default::default() },
    };
    match (found, manifest) {
        (Some(m), _) => m,
        (None, Manifest::Thunderstore) => Meta { name: shown, ..Default::default() },
        (None, _) => Meta::problem(&shown, "none"),
    }
}

/// „? optional“, „! verträgt sich nicht“, „~ name >= 1.0“
fn factorio_dep(s: &str) -> Option<Dep> {
    let s = s.trim();
    let (kind, rest) = if let Some(r) = s.strip_prefix('!') {
        (DepKind::Breaks, r)
    } else if let Some(r) = s.strip_prefix("(?)").or_else(|| s.strip_prefix('?')).or_else(|| s.strip_prefix('+')) {
        (DepKind::Optional, r)
    } else {
        (DepKind::Required, s.strip_prefix('~').unwrap_or(s))
    };
    let name = rest.split(['<', '>', '=']).next()?.trim();
    // Das Spiel selbst und seine Erweiterungen sind keine Mod-Dateien
    (!name.is_empty() && !["base", "space-age", "quality", "elevated-rails", "recycler"].contains(&name)).then(|| Dep { id: name.into(), kind, versions: vec![] })
}

// ── Versionen vergleichen ────────────────────────────────────

/// Zahlen einer Version („1.21.1-beta“ → [1, 21, 1]) und ob es eine Vorabversion ist
fn numbers(v: &str) -> Option<(Vec<u64>, bool)> {
    let v = v.trim().trim_start_matches(['v', 'V']);
    let core = v.split(['-', '+']).next()?;
    let nums: Option<Vec<u64>> = core.split('.').map(|p| p.parse().ok()).collect();
    Some((nums.filter(|n| !n.is_empty())?, v.split('+').next().unwrap_or("").contains('-')))
}

pub fn compare(a: &str, b: &str) -> Option<std::cmp::Ordering> {
    let ((mut x, px), (mut y, py)) = (numbers(a)?, numbers(b)?);
    let n = x.len().max(y.len());
    x.resize(n, 0);
    y.resize(n, 0);
    Some(x.cmp(&y).then(py.cmp(&px)))
}

/// Erfüllt `version` die Bedingung? `None` = Schreibweise unbekannt (dann behauptet DARKCORE nichts).
pub fn satisfies(range: &str, version: &str) -> Option<bool> {
    use std::cmp::Ordering::*;
    let r = range.trim();
    if r.is_empty() || r == "*" {
        return Some(true);
    }
    // Forge: [1.20.1,1.21)  [47,)  (,1.21]  [1.20.1]  auch mehrere hintereinander
    if r.starts_with(['[', '(']) {
        let mut any = false;
        let mut rest = r;
        while let Some(start) = rest.find(['[', '(']) {
            let end = rest[start..].find([']', ')'])? + start;
            let (open, close, body) = (rest.as_bytes()[start], rest.as_bytes()[end], &rest[start + 1..end]);
            let ok = match body.split_once(',') {
                None => compare(version, body)? == Equal,
                Some((lo, hi)) => {
                    let above = lo.trim().is_empty() || match compare(version, lo)? { Greater => true, Equal => open == b'[', Less => false };
                    let below = hi.trim().is_empty() || match compare(version, hi)? { Less => true, Equal => close == b']', Greater => false };
                    above && below
                }
            };
            any |= ok;
            rest = &rest[end + 1..];
        }
        return Some(any);
    }
    // Forge ohne Klammern bedeutet „mindestens“, Fabric „genau“ – hier kommt nur Fabric an (siehe conflicts)
    for part in r.split_whitespace() {
        let (op, v) = ["<=", ">=", "<", ">", "=", "~", "^"].iter().find_map(|op| part.strip_prefix(op).map(|v| (*op, v))).unwrap_or(("", part));
        let ok = if op.is_empty() || op == "=" {
            if v == "*" {
                true
            } else if let Some(prefix) = v.strip_suffix(".x").or_else(|| v.strip_suffix(".X")).or_else(|| v.strip_suffix(".*")) {
                let (p, _) = numbers(prefix)?;
                numbers(version)?.0.starts_with(&p)
            } else {
                compare(version, v)? == Equal
            }
        } else {
            let v = v.trim_end_matches('-');
            let c = compare(version, v)?;
            match op {
                "<=" => c != Greater,
                ">=" => c != Less,
                // „<1.22-“ schließt auch Vorabversionen von 1.22 aus
                "<" => c == Less && !(part.ends_with('-') && numbers(version)?.0 == numbers(v)?.0),
                ">" => c == Greater,
                "~" | "^" => {
                    let (base, _) = numbers(v)?;
                    let keep = if op == "^" || base.len() < 2 { 1 } else { 2 };
                    c != Less && numbers(version)?.0.iter().take(keep).eq(base.iter().take(keep))
                }
                _ => return None,
            }
        };
        if !ok {
            return Some(false);
        }
    }
    Some(true)
}

#[cfg(test)]
mod tests {
    use super::super::extract::tests::{make_zip, tmp};
    use super::*;

    #[test]
    fn reads_moddesc_in_the_right_language() {
        let xml = "\u{feff}<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<modDesc descVersion=\"99\"><author>Maggz</author><version> 1.0.0.0 </version>
            <title><en>Auto Horse Care</en><de>Pferdepflege</de></title><description><en><![CDATA[Don't <like> riding?]]></en></description>
            <dependencies><dependency>FS25_X</dependency></dependencies><extraSourceFiles/></modDesc>";
        let m = moddesc(&text(xml.as_bytes().to_vec()), true).unwrap();
        assert_eq!((m.name.as_str(), m.version.as_str(), m.author.as_str(), m.category.as_str()), ("Pferdepflege", "1.0.0.0", "Maggz", "script"));
        assert_eq!(m.description, "Don't <like> riding?");
        assert_eq!((m.deps[0].id.as_str(), m.desc_version), ("FS25_X", Some(99)));
        assert_eq!(moddesc(xml.trim_start_matches('\u{feff}'), false).unwrap().name, "Auto Horse Care");
        assert!(moddesc("<x/>", true).is_none());
        assert!(moddesc("<modDesc>", true).is_none());
    }

    #[test]
    fn reads_minecraft_jars() {
        let d = tmp("jar");
        let inner = d.join("inner.jar");
        make_zip(&inner, &[("fabric.mod.json", br#"{"id":"fabric-events-v1","version":"1"}"#)]);
        let nested = std::fs::read(&inner).unwrap();
        // Echter Zeilenumbruch im Text, zwei Loader in einer Datei
        make_zip(&d.join("a.jar"), &[
            ("fabric.mod.json", b"{\"id\":\"demo\",\"version\":\"2.0\",\"name\":\"Demo\",\"description\":\"eins\nzwei\",\"authors\":[\"A\",{\"name\":\"B\"}],\"depends\":{\"minecraft\":\">=1.21\",\"other\":[\"1.x\",\"2.x\"]},\"breaks\":{\"optifine\":\"*\"}}"),
            ("META-INF/neoforge.mods.toml", b"[[mods]]\nmodId=\"demo\"\nversion=\"2.0\"\n"),
            ("META-INF/jars/inner.jar", &nested),
        ]);
        let m = minecraft(&d.join("a.jar"));
        assert_eq!((m.id.as_str(), m.author.as_str(), m.description.as_str()), ("demo", "A, B", "eins zwei"));
        assert_eq!(m.loaders, vec!["fabric", "neoforge"]);
        assert_eq!(m.provides, vec!["fabric-events-v1"]);
        assert!(m.deps.iter().any(|d| d.id == "optifine" && d.kind == DepKind::Breaks));

        make_zip(&d.join("f.jar"), &[
            ("META-INF/MANIFEST.MF", b"Manifest-Version: 1.0\r\nImplementation-Version: 4.5\r\n"),
            ("META-INF/mods.toml", b"modLoader=\"javafml\"\nauthors=\"Oben\"\n[[mods]]\nmodId=\"tools\"\nversion=\"${file.jarVersion}\"\ndisplayName=\"Tools\"\n[[dependencies.tools]]\nmodId=\"minecraft\"\nmandatory=true\nversionRange=\"[1.20.1,1.21)\"\n[[dependencies.tools]]\nmodId=\"jei\"\nmandatory=false\n"),
        ]);
        let m = minecraft(&d.join("f.jar"));
        assert_eq!((m.name.as_str(), m.version.as_str(), m.author.as_str()), ("Tools", "4.5", "Oben"));
        assert_eq!(m.deps.iter().map(|d| d.kind).collect::<Vec<_>>(), vec![DepKind::Required, DepKind::Optional]);
        make_zip(&d.join("leer.jar"), &[("x.txt", b"")]);
        std::fs::write(d.join("kaputt.jar"), b"PK").unwrap();
        assert_eq!(minecraft(&d.join("leer.jar")).problem.as_deref(), Some("none"));
        assert_eq!(minecraft(&d.join("kaputt.jar")).problem.as_deref(), Some("broken"));
        let _ = std::fs::remove_dir_all(d);
    }

    #[test]
    fn reads_other_games() {
        let d = tmp("other");
        std::fs::write(d.join("manifest.json"), "{ // Kommentar\n \"Name\": \"UI Info // Suite\", \"Version\": \"2.3\", \"UniqueID\": \"Annosz.UiInfoSuite\",\n \"Dependencies\": [{ \"UniqueID\": \"spacechase0.X\", \"IsRequired\": false },], }").unwrap();
        let m = other(&d, Manifest::Smapi);
        assert_eq!((m.name.as_str(), m.id.as_str(), m.deps[0].kind), ("UI Info // Suite", "Annosz.UiInfoSuite", DepKind::Optional));
        assert_eq!(other(&d, Manifest::RimWorld).problem.as_deref(), Some("none"));
        assert_eq!(other(&d, Manifest::None).problem, None);
        assert_eq!(factorio_dep("! rso-mod").unwrap().kind, DepKind::Breaks);
        assert_eq!(factorio_dep("~ flib >= 0.12").unwrap().id, "flib");
        assert!(factorio_dep("base >= 2.0").is_none());
        let _ = std::fs::remove_dir_all(d);
    }

    #[test]
    fn version_ranges() {
        for (r, v, ok) in [
            (">=1.21", "1.21.11", true), (">=1.21.2 <1.22", "1.21.1", false), ("~1.20.1", "1.20.4", true), ("~1.20.1", "1.21", false), ("^1.20", "1.21.1", true),
            ("1.21.x", "1.21.4", true), ("1.21.x", "1.2.1", false), ("*", "26.2", true), ("26.2", "26.2", true), ("<1.22-", "1.22-pre1", false), (">=26.1", "26.2", true),
            ("[1.20.1,1.21)", "1.20.1", true), ("[1.20.1,1.21)", "1.21", false), ("[47,)", "47.4.10", true), ("[1.20.1]", "1.20.1", true), ("(,1.19]", "1.20", false),
        ] {
            assert_eq!(satisfies(r, v), Some(ok), "{r} mit {v}");
        }
        assert_eq!(satisfies(">=23w13a", "1.20"), None);
        assert_eq!(satisfies("beta", "1.20"), None);
        assert_eq!(compare("1.0.0.0", "1.0"), Some(std::cmp::Ordering::Equal));
        assert_eq!(compare("1.0-beta", "1.0"), Some(std::cmp::Ordering::Less));
    }
}
