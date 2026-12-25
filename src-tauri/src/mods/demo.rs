//! Übungsordner der Demo: kleine, selbst erzeugte Mod-Dateien. Die Demo fasst nie echte Mods an.

use super::targets::Dirs;
use crate::error::{AppError, AppResult};
use crate::scanner::FoundGame;
use std::io::Write;
use std::path::{Path, PathBuf};
use zip::write::SimpleFileOptions;

pub fn folder(data_dir: &Path) -> PathBuf {
    data_dir.join("demo-mods")
}

pub fn dirs(base: &Path) -> Dirs {
    Dirs { documents: base.join("Documents"), roaming: base.join("AppData") }
}

fn instance(base: &Path) -> PathBuf {
    base.join("Instances").join("Demo-Abenteuer")
}

pub fn instances(base: &Path) -> Vec<FoundGame> {
    vec![FoundGame {
        source: "curseforge".into(),
        external_id: "Demo-Abenteuer".into(),
        name: "Demo-Abenteuer".into(),
        install_path: instance(base).display().to_string(),
        launch_target: String::new(),
        launch_args: String::new(),
        in_library: false,
        suggestion: false,
        likely: true,
    }]
}

fn pack(path: &Path, inner: &str, text: &str) -> AppResult<()> {
    if let Some(p) = path.parent() {
        std::fs::create_dir_all(p)?;
    }
    let fail = |e: zip::result::ZipError| AppError::Internal(e.to_string());
    let mut z = zip::ZipWriter::new(std::fs::File::create(path)?);
    z.start_file(inner, SimpleFileOptions::default()).map_err(fail)?;
    z.write_all(text.as_bytes())?;
    z.finish().map_err(fail)?;
    Ok(())
}

fn farming(file: &Path, title: &str, version: &str, author: &str, text: &str, extra: &str) -> AppResult<()> {
    let xml = format!(
        "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<modDesc descVersion=\"100\"><author>{author}</author><version>{version}</version><title><de>{title}</de><en>{title}</en></title><description><de>{text}</de><en>{text}</en></description>{extra}</modDesc>"
    );
    pack(file, "modDesc.xml", &xml)
}

/// Legt den Übungsordner einmalig an
pub fn seed(base: &Path) -> AppResult<()> {
    if base.exists() {
        return Ok(());
    }
    let fs = base.join("Documents").join("My Games").join("FarmingSimulator2025").join("mods");
    let store = "<storeItems><storeItem xmlFilename=\"x.xml\"/></storeItems>";
    farming(&fs.join("FS25_DemoHofsilo.zip"), "Hofsilo Beispiel", "1.2.0.0", "Demo", "Ein erfundenes Silo für den Übungsordner.", store)?;
    farming(&fs.join("FS25_DemoTraktor.zip"), "Traktor Beispiel", "1.0.0.1", "Demo", "Ein erfundener Traktor.", store)?;
    farming(&fs.join("FS25_DemoTraktor (1).zip"), "Traktor Beispiel", "1.0.0.0", "Demo", "Ein erfundener Traktor.", store)?;
    farming(&fs.join("FS25_DemoWetter.zip"), "Wetteranzeige Beispiel", "2.1.0.0", "Demo", "Zeigt ein erfundenes Wetter.", "<extraSourceFiles/>")?;
    farming(&fs.join("FS25_DemoKarte.zip"), "Karte Musterdorf", "1.0.0.0", "Demo", "Eine erfundene Karte.", "<maps><map id=\"x\"/></maps><dependencies><dependency>FS25_DemoHofsilo</dependency><dependency>FS25_DemoZaun</dependency></dependencies>")?;
    let mc = instance(base);
    let mods = mc.join("mods");
    let jar = |file: &str, json: &str| pack(&mods.join(file), "fabric.mod.json", json);
    jar("demo-minimap-1.4.0.jar", r#"{"id":"demominimap","name":"Minikarte Beispiel","version":"1.4.0","authors":["Demo"],"description":"Eine erfundene Minikarte.","depends":{"minecraft":">=1.21","demolib":"*"}}"#)?;
    jar("demo-lib-2.0.0.jar", r#"{"id":"demolib","name":"Beispiel-Bibliothek","version":"2.0.0","authors":["Demo"],"description":"Wird von anderen Mods gebraucht."}"#)?;
    jar("demo-kisten-1.0.0.jar.disabled", r#"{"id":"demokisten","name":"Mehr Kisten Beispiel","version":"1.0.0","authors":["Demo"],"description":"Erfundene Kisten."}"#)?;
    std::fs::write(mc.join("minecraftinstance.json"), r#"{"name":"Demo-Abenteuer","gameVersion":"1.21.11","baseModLoader":{"name":"fabric-0.19.3-1.21.11"},"installedAddons":[]}"#)?;
    // Zum Ausprobieren von „Mod installieren“
    farming(&base.join("Zum Installieren").join("FS25_DemoZaun.zip"), "Zaun Beispiel", "1.0.0.0", "Demo", "Fehlt der Karte Musterdorf noch.", store)?;
    farming(&base.join("Zum Installieren").join("FS25_DemoHofsilo.zip"), "Hofsilo Beispiel", "1.3.0.0", "Demo", "Neuere Version des Silos.", store)?;
    // Paket mit zwei Mods – hier muss DARKCORE wirklich entpacken
    let pack_dir = base.join("Zum Installieren");
    farming(&pack_dir.join("FS25_DemoScheune.zip"), "Scheune Beispiel", "1.0.0.0", "Demo", "Steckt im Mod-Paket.", store)?;
    farming(&pack_dir.join("FS25_DemoBrunnen.zip"), "Brunnen Beispiel", "1.0.0.0", "Demo", "Steckt im Mod-Paket.", store)?;
    let fail = |e: zip::result::ZipError| AppError::Internal(e.to_string());
    let mut z = zip::ZipWriter::new(std::fs::File::create(pack_dir.join("Mod-Paket.zip"))?);
    for name in ["FS25_DemoScheune.zip", "FS25_DemoBrunnen.zip"] {
        z.start_file(name, SimpleFileOptions::default()).map_err(fail)?;
        z.write_all(&std::fs::read(pack_dir.join(name))?)?;
        std::fs::remove_file(pack_dir.join(name))?;
    }
    z.finish().map_err(fail)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::super::extract::tests::tmp;
    use super::super::{conflicts, list, targets};
    use super::*;
    use crate::db::Database;

    #[test]
    fn the_demo_folder_shows_every_state() {
        let d = tmp("demo-seed");
        let base = folder(&d);
        seed(&base).unwrap();
        seed(&base).unwrap();
        let db = Database::open_in_memory().unwrap();
        let t = targets::all(&db, &dirs(&base), &instances(&base)).unwrap();
        assert_eq!(t.iter().map(|t| t.adapter).collect::<Vec<_>>(), vec!["farming", "minecraft"]);
        assert!(t.iter().all(|t| t.dir.starts_with(&base)), "nie außerhalb des Übungsordners");
        let fs = conflicts::find(&t[0], &list(&db, &t[0]).unwrap());
        assert_eq!(fs.iter().map(|i| i.code).collect::<Vec<_>>().len(), 2, "{fs:?}");
        assert!(conflicts::find(&t[1], &list(&db, &t[1]).unwrap()).is_empty());
        let stage = d.join("stage");
        let items = list(&db, &t[0]).unwrap();
        let found = super::super::install::inspect(&t[0], &base.join("Zum Installieren").join("Mod-Paket.zip"), &stage, &items, &Default::default()).unwrap();
        assert_eq!(found.len(), 2);
        let _ = std::fs::remove_dir_all(d);
    }
}
