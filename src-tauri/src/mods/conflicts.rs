//! Konflikte erkennen. Gemeldet wird nur, was sich aus den Dateien belegen lässt – mit einer Stufe, wie sicher es ist.

use super::meta::{self, Dep, DepKind};
use super::targets::{Kind, Target};
use super::ModItem;
use serde::Serialize;
use std::collections::{BTreeMap, HashMap, HashSet};

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Level {
    /// Steht so in den Dateien
    Sure,
    Possible,
    Warning,
    /// Angaben fehlen, deshalb kann DARKCORE nichts prüfen
    Missing,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Issue {
    pub level: Level,
    /// duplicateId | copy | sameName | missingDep | disabledDep | depVersion | gameVersion | loader | breaks | broken | noInfo | badName | stray | both
    pub code: &'static str,
    pub title: String,
    pub text: String,
    /// Betroffene Dateien
    pub files: Vec<String>,
}

fn issue(level: Level, code: &'static str, title: impl Into<String>, text: impl Into<String>, files: Vec<String>) -> Issue {
    Issue { level, code, title: title.into(), text: text.into(), files }
}

/// Teile des Spiels oder des Mod-Loaders – keine Mods, die fehlen könnten
const PLATFORM: [&str; 12] = ["minecraft", "java", "fabricloader", "fabric-loader", "quilt_loader", "quilt_base", "forge", "neoforge", "fml", "javafml", "lowcodefml", "mixinextras"];

/// Name, den der Landwirtschafts-Simulator akzeptiert: Buchstaben, Ziffern und _, nicht mit einer Ziffer am Anfang
pub fn farming_name_ok(file: &str) -> bool {
    let stem = file.strip_suffix(".zip").or_else(|| file.strip_suffix(".ZIP")).unwrap_or(file);
    !stem.is_empty() && !stem.starts_with(|c: char| c.is_ascii_digit()) && stem.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
}

/// „FS25_X (1).zip“ → „FS25_X.zip“ (Browser hängen beim zweiten Herunterladen eine Zahl an)
pub fn without_copy_suffix(file: &str) -> Option<String> {
    let dot = file.rfind('.').unwrap_or(file.len());
    let (stem, ext) = file.split_at(dot);
    let open = stem.rfind('(')?;
    let number = stem[open + 1..].strip_suffix(')')?;
    let base = stem[..open].trim_end();
    (!base.is_empty() && !number.is_empty() && number.chars().all(|c| c.is_ascii_digit())).then(|| format!("{base}{ext}"))
}

fn fits(dep: &Dep, version: &str) -> Option<bool> {
    if dep.versions.is_empty() {
        return Some(true);
    }
    let results: Vec<Option<bool>> = dep.versions.iter().map(|r| meta::satisfies(r, version)).collect();
    if results.contains(&Some(true)) {
        Some(true)
    } else if results.contains(&None) {
        None
    } else {
        Some(false)
    }
}

/// Gelten die gelesenen Abhängigkeiten für den Loader dieses Ordners?
fn deps_apply(t: &Target, m: &ModItem) -> bool {
    match (&t.loader, m.meta.loaders.first()) {
        (Some(l), Some(first)) if t.kind == Kind::Minecraft => l == first || (l == "quilt" && first == "fabric"),
        _ => true,
    }
}

pub fn find(t: &Target, items: &[ModItem]) -> Vec<Issue> {
    let mut out = Vec::new();
    let on: Vec<&ModItem> = items.iter().filter(|m| m.enabled).collect();
    let low = |s: &str| s.to_lowercase();
    // Kennung → eingeschaltete Mods bzw. (ausgeschaltet) nur vorhanden
    let mut active: HashMap<String, Vec<&ModItem>> = HashMap::new();
    let mut provided: HashSet<String> = HashSet::new();
    let mut off: HashMap<String, &ModItem> = HashMap::new();
    for m in items {
        if m.enabled {
            if !m.meta.id.is_empty() {
                active.entry(low(&m.meta.id)).or_default().push(m);
            }
            provided.extend(m.meta.provides.iter().map(|p| low(p)));
        } else {
            for id in std::iter::once(&m.meta.id).chain(&m.meta.provides).filter(|i| !i.is_empty()) {
                off.insert(low(id), m);
            }
        }
    }

    for (_, same) in active.iter().filter(|(_, l)| l.len() > 1).collect::<BTreeMap<_, _>>() {
        let versions: Vec<String> = same.iter().map(|m| format!("{} ({})", m.file, if m.meta.version.is_empty() { "?" } else { &m.meta.version })).collect();
        out.push(issue(
            Level::Sure,
            "duplicateId",
            trf!("{} ist mehrfach eingeschaltet", "{} is enabled more than once", same[0].meta.name),
            trf!("Diese Dateien sind dieselbe Mod: {}. Schalte alle bis auf eine aus.", "These files are the same mod: {}. Disable all but one.", versions.join(", ")),
            same.iter().map(|m| m.file.clone()).collect(),
        ));
    }

    let files: HashSet<String> = items.iter().map(|m| low(&m.file)).collect();
    let mut by_file: HashMap<&str, usize> = HashMap::new();
    for m in items {
        *by_file.entry(m.file.as_str()).or_default() += 1;
    }
    for (file, _) in by_file.into_iter().filter(|(_, n)| *n > 1).collect::<BTreeMap<_, _>>() {
        out.push(issue(
            Level::Warning,
            "both",
            trf!("{file} gibt es doppelt", "{file} exists twice"),
            tr!("Die Datei liegt einmal bei den eingeschalteten und einmal bei den ausgeschalteten Mods. Entferne eine davon.", "The file is both among the enabled and the disabled mods. Remove one of them."),
            vec![file.to_string()],
        ));
    }

    for m in items {
        match m.meta.problem.as_deref() {
            Some("broken") => out.push(issue(
                Level::Sure,
                "broken",
                trf!("{} ist beschädigt", "{} is damaged", m.file),
                tr!("Die Datei lässt sich nicht öffnen. Lade die Mod am besten neu herunter.", "The file can't be opened. It's best to download the mod again."),
                vec![m.file.clone()],
            )),
            Some(_) => out.push(issue(
                Level::Missing,
                "noInfo",
                trf!("{} hat keine Beschreibung", "{} has no description", m.file),
                tr!("Die übliche Beschreibungsdatei fehlt oder ist nicht lesbar. DARKCORE kann diese Mod nicht prüfen, vielleicht ist sie falsch verpackt.", "The usual description file is missing or unreadable. DARKCORE can't check this mod, it may be packed incorrectly."),
                vec![m.file.clone()],
            )),
            None => {}
        }
    }

    if let Kind::Farming(_) = t.kind {
        for m in on.iter().filter(|m| !farming_name_ok(&m.file)) {
            let original = without_copy_suffix(&m.file).filter(|o| files.contains(&low(o)));
            out.push(match original {
                Some(o) => issue(
                    Level::Sure,
                    "copy",
                    trf!("{} ist eine doppelt geladene Datei", "{} is a duplicate download", m.file),
                    trf!("Das Original {o} ist schon da. Das Spiel lädt Dateien mit Klammern oder Leerzeichen im Namen nicht, du kannst sie entfernen.", "The original {o} is already there. The game doesn't load files with brackets or spaces in their name, so you can remove it."),
                    vec![m.file.clone(), o],
                ),
                None => issue(
                    Level::Sure,
                    "badName",
                    trf!("{} hat einen ungültigen Dateinamen", "{} has an invalid file name", m.file),
                    tr!("Der Landwirtschafts-Simulator lädt nur Mods, deren Dateiname aus Buchstaben, Ziffern und _ besteht und nicht mit einer Ziffer beginnt.", "Farming Simulator only loads mods whose file name consists of letters, digits and _ and doesn't start with a digit."),
                    vec![m.file.clone()],
                ),
            });
        }
    }

    // Gleicher Anzeigename bei verschiedenen Kennungen
    let mut names: BTreeMap<String, Vec<&ModItem>> = BTreeMap::new();
    for m in on.iter().filter(|m| m.meta.problem.is_none()) {
        names.entry(low(&m.meta.name)).or_default().push(m);
    }
    for same in names.values().filter(|l| l.len() > 1) {
        let ids: HashSet<String> = same.iter().map(|m| low(&m.meta.id)).collect();
        let copies = same.iter().any(|m| without_copy_suffix(&m.file).is_some());
        if ids.len() < 2 || copies {
            continue;
        }
        out.push(issue(
            Level::Warning,
            "sameName",
            trf!("„{}“ gibt es {} Mal", "“{}” exists {} times", same[0].meta.name, same.len()),
            tr!("Verschiedene Dateien tragen denselben Namen. Das kann Absicht sein, oder eine davon ist veraltet.", "Different files share the same name. That may be intentional, or one of them is outdated."),
            same.iter().map(|m| m.file.clone()).collect(),
        ));
    }

    let connector = active.keys().any(|k| k == "connector" || k == "connectormod");
    for m in &on {
        // Falscher Mod-Loader
        if let (Kind::Minecraft, Some(l), false) = (t.kind, &t.loader, m.meta.loaders.is_empty()) {
            let has = |x: &str| m.meta.loaders.iter().any(|a| a == x);
            let near = (l == "neoforge" && has("forge")) || (l == "forge" && has("neoforge"));
            if !has(l) && !(l == "quilt" && has("fabric")) && !(connector && has("fabric")) {
                out.push(issue(
                    if near { Level::Possible } else { Level::Sure },
                    "loader",
                    trf!("{} ist für einen anderen Mod-Loader", "{} is for a different mod loader", m.meta.name),
                    trf!("Die Mod braucht {}, hier läuft {l}.", "The mod needs {}, this one runs {l}.", m.meta.loaders.join(" / ")),
                    vec![m.file.clone()],
                ));
                continue;
            }
        }
        if !deps_apply(t, m) {
            continue;
        }
        for d in &m.meta.deps {
            let id = low(&d.id);
            // Erweiterungen des Landwirtschafts-Simulators (DLC) liegen woanders
            if id.starts_with("pdlc_") {
                continue;
            }
            let shown = d.versions.join(" / ");
            if id == "minecraft" {
                if d.kind == DepKind::Required && t.game_version.as_deref().and_then(|v| fits(d, v)) == Some(false) {
                    out.push(issue(
                        Level::Possible,
                        "gameVersion",
                        trf!("{} ist für eine andere Minecraft-Version", "{} is for a different Minecraft version", m.meta.name),
                        trf!("Verlangt wird {shown}, hier läuft {}.", "It requires {shown}, this one runs {}.", t.game_version.as_deref().unwrap_or("?")),
                        vec![m.file.clone()],
                    ));
                }
                continue;
            }
            if PLATFORM.contains(&id.as_str()) {
                continue;
            }
            let here = active.get(&id).map(|l| l[0]);
            match d.kind {
                DepKind::Optional => {}
                DepKind::Required => match here {
                    Some(other) if !other.meta.version.is_empty() && fits(d, &other.meta.version) == Some(false) => out.push(issue(
                        Level::Possible,
                        "depVersion",
                        trf!("{} braucht eine andere Version von {}", "{} needs a different version of {}", m.meta.name, other.meta.name),
                        trf!("Verlangt wird {shown}, installiert ist {}.", "It requires {shown}, installed is {}.", other.meta.version),
                        vec![m.file.clone(), other.file.clone()],
                    )),
                    Some(_) => {}
                    None if provided.contains(&id) => {}
                    None => out.push(match off.get(&id) {
                        Some(other) => issue(
                            Level::Sure,
                            "disabledDep",
                            trf!("{} braucht {}", "{} needs {}", m.meta.name, other.meta.name),
                            tr!("Diese Mod ist da, aber ausgeschaltet.", "That mod is there but disabled."),
                            vec![m.file.clone(), other.file.clone()],
                        ),
                        None => issue(
                            Level::Sure,
                            "missingDep",
                            trf!("{} braucht {}", "{} needs {}", m.meta.name, d.id),
                            tr!("Diese Mod ist nicht installiert.", "That mod is not installed."),
                            vec![m.file.clone()],
                        ),
                    }),
                },
                DepKind::Breaks => {
                    let Some(other) = here.filter(|o| o.file != m.file) else { continue };
                    let level = match fits(d, &other.meta.version) {
                        Some(true) => Level::Sure,
                        None => Level::Possible,
                        Some(false) => continue,
                    };
                    out.push(issue(
                        level,
                        "breaks",
                        trf!("{} verträgt sich nicht mit {}", "{} is incompatible with {}", m.meta.name, other.meta.name),
                        trf!("Das hat der Autor von {} so angegeben.", "The author of {} states this.", m.meta.name),
                        vec![m.file.clone(), other.file.clone()],
                    ));
                }
            }
        }
    }

    // Archive im Mod-Ordner, die das Spiel nicht lesen kann
    if t.kind != Kind::Minecraft || t.managed_by.is_none() {
        for e in std::fs::read_dir(&t.dir).into_iter().flatten().flatten() {
            let (path, name) = (e.path(), e.file_name().to_string_lossy().to_string());
            let archive = [".zip", ".rar", ".7z"].iter().any(|x| low(&name).ends_with(x));
            if archive && path.is_file() && !t.is_mod(&path, false) {
                out.push(issue(
                    Level::Warning,
                    "stray",
                    trf!("{name} liegt unentpackt im Mod-Ordner", "{name} is in the mod folder but not unpacked"),
                    tr!("Das Spiel liest diese Datei nicht. Installiere sie über „Mod installieren“.", "The game doesn't read this file. Install it via “Install mod”."),
                    vec![name],
                ));
            }
        }
    }
    out.sort_by(|a, b| (a.level, &a.title).cmp(&(b.level, &b.title)));
    out
}

#[cfg(test)]
mod tests {
    use super::super::extract::tests::{make_zip, tmp};
    use super::super::targets::tests::{farming_target, minecraft_target};
    use super::super::tests::{fs_mod, mc_mod};
    use super::super::{list, set_enabled};
    use super::*;
    use crate::db::Database;

    fn codes(i: &[Issue]) -> Vec<(&'static str, Level)> {
        i.iter().map(|i| (i.code, i.level)).collect()
    }

    #[test]
    fn farming_conflicts() {
        let d = tmp("cfs");
        let t = farming_target(&d.join("mods"));
        let db = Database::open_in_memory().unwrap();
        fs_mod(&t.dir, "FS25_Water.zip", "Wasser", "1.1", &[]);
        fs_mod(&t.dir, "FS25_Water (1).zip", "Wasser", "1.0", &[]);
        fs_mod(&t.dir, "FS25_Karte.zip", "Karte", "1.0", &["FS25_Fehlt", "FS25_Water", "FS25_Karte", "pdlc_x"]);
        fs_mod(&t.dir, "25_Zahl.zip", "Zahl", "1.0", &[]);
        make_zip(&t.dir.join("FS25_Leer.zip"), &[("x", b"")]);
        std::fs::write(t.dir.join("FS25_Kaputt.zip"), b"x").unwrap();
        std::fs::write(t.dir.join("Paket.rar"), b"x").unwrap();
        let found = find(&t, &list(&db, &t).unwrap());
        let mut c: Vec<&str> = found.iter().map(|i| i.code).collect();
        c.sort();
        assert_eq!(c, vec!["badName", "broken", "copy", "missingDep", "noInfo", "stray"]);
        assert_eq!(found.iter().find(|i| i.code == "copy").unwrap().files, vec!["FS25_Water (1).zip", "FS25_Water.zip"]);
        set_enabled(&db, &t, &["FS25_Water.zip".into()], false).unwrap();
        assert!(find(&t, &list(&db, &t).unwrap()).iter().any(|i| i.code == "disabledDep"));
        let _ = std::fs::remove_dir_all(d);
    }

    #[test]
    fn minecraft_conflicts() {
        let d = tmp("cmc");
        let t = minecraft_target(&d.join("mods"), "1.21.4", "fabric");
        let db = Database::open_in_memory().unwrap();
        mc_mod(&t.dir, "sodium-1.jar", r#"{"id":"sodium","version":"0.5.0","depends":{"minecraft":"1.21.x","fabricloader":"*"}}"#);
        mc_mod(&t.dir, "sodium-2.jar", r#"{"id":"sodium","version":"0.6.0","breaks":{"optifabric":"*"}}"#);
        mc_mod(&t.dir, "optifabric.jar", r#"{"id":"optifabric","version":"1.0"}"#);
        mc_mod(&t.dir, "alt.jar", r#"{"id":"alt","version":"1","depends":{"minecraft":"~1.20.1","optifabric":">=2.0"}}"#);
        make_zip(&t.dir.join("forge.jar"), &[("META-INF/mods.toml", b"[[mods]]\nmodId=\"forgemod\"\nversion=\"1\"\n")]);
        let c = codes(&find(&t, &list(&db, &t).unwrap()));
        for x in [("duplicateId", Level::Sure), ("breaks", Level::Sure), ("loader", Level::Sure), ("gameVersion", Level::Possible), ("depVersion", Level::Possible)] {
            assert!(c.contains(&x), "{x:?} in {c:?}");
        }
        assert_eq!(c.len(), 5, "{c:?}");
        let _ = std::fs::remove_dir_all(d);
    }

    #[test]
    fn copy_suffixes() {
        assert_eq!(without_copy_suffix("FS25_X (1).zip").as_deref(), Some("FS25_X.zip"));
        assert_eq!(without_copy_suffix("Mod (Beta).zip"), None);
        assert_eq!(without_copy_suffix("(1).zip"), None);
    }
}
