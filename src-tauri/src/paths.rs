//! Speicherorte der App im Windows-Datenordner (%APPDATA%\com.darkcore.app\).

use std::path::PathBuf;

pub struct AppPaths {
    pub data_dir: PathBuf,
    pub covers_dir: PathBuf,
    pub backups_dir: PathBuf,
    /// Hier liegt eine vorbereitete Wiederherstellung, die beim nächsten Start übernommen wird.
    pub restore_dir: PathBuf,
    /// Zwischenspeicher für Bilder aus Shops (jederzeit löschbar, nicht im Backup)
    pub art_dir: PathBuf,
}

impl AppPaths {
    pub fn new(data_dir: PathBuf) -> std::io::Result<Self> {
        let covers_dir = data_dir.join("covers");
        let backups_dir = data_dir.join("backups");
        std::fs::create_dir_all(&covers_dir)?;
        std::fs::create_dir_all(&backups_dir)?;
        Ok(Self { restore_dir: data_dir.join("restore-pending"), art_dir: data_dir.join("art-cache"), data_dir, covers_dir, backups_dir })
    }

    pub fn db_file(&self) -> PathBuf {
        self.data_dir.join("darkcore.db")
    }
}
