//! Speicherorte der App im Windows-Datenordner (%APPDATA%\com.darkcore.app\).

use std::path::PathBuf;

pub struct AppPaths {
    pub data_dir: PathBuf,
    pub covers_dir: PathBuf,
}

impl AppPaths {
    pub fn new(data_dir: PathBuf) -> std::io::Result<Self> {
        let covers_dir = data_dir.join("covers");
        std::fs::create_dir_all(&covers_dir)?;
        Ok(Self { data_dir, covers_dir })
    }

    pub fn db_file(&self) -> PathBuf {
        self.data_dir.join("darkcore.db")
    }
}
