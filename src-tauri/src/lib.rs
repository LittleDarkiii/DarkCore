//! DARKCORE Backend – verbindet Datenbank, Commands und Fenster.

mod commands;
mod db;
mod error;

use tauri::Manager;

pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            // Datenbank im Windows-App-Datenordner öffnen (%APPDATA%\com.darkcore.app\).
            let data_dir = app.path().app_data_dir()?;
            let database = db::Database::open(&data_dir.join("darkcore.db"))?;
            app.manage(database);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::app::app_info,
            commands::settings::get_settings,
            commands::settings::set_setting,
        ])
        .run(tauri::generate_context!())
        .expect("DARKCORE konnte nicht gestartet werden");
}
