//! DARKCORE Backend – verbindet Datenbank, Commands und Fenster.

mod commands;
mod covers;
mod db;
mod error;
mod launcher;
mod launchers;
mod monitor;
mod paths;
mod scanner;
mod screenshots;
mod stats;
mod timer;
mod tracker;

use tauri::Manager;

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            // Alle Daten liegen im Windows-App-Datenordner (%APPDATA%\com.darkcore.app\).
            let paths = paths::AppPaths::new(app.path().app_data_dir()?)?;
            let database = db::Database::open(&paths.db_file())?;
            // Übrig gebliebene Cover (z. B. aus abgebrochenen Dialogen) aufräumen.
            let _ = commands::games::cleanup_orphan_covers(&database, &paths);
            app.manage(database);
            app.manage(paths);
            // Mess-Dienst starten – er schläft, bis die Oberfläche Werte anfragt.
            app.manage(monitor::MonitorService::start(app.handle().clone()));
            // Spielzeit-Tracker starten (prüft alle 15 s; abschaltbar).
            app.manage(tracker::TrackerService::start(app.handle().clone()));
            app.manage(timer::TimerService::new(app.handle().clone()));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::app::app_info,
            commands::settings::get_settings,
            commands::settings::set_setting,
            commands::games::list_games,
            commands::games::get_game,
            commands::games::list_categories,
            commands::games::create_game,
            commands::games::update_game,
            commands::games::delete_game,
            commands::games::set_game_favorite,
            commands::games::set_game_notes,
            commands::games::get_game_settings,
            commands::games::set_game_settings,
            commands::games::launch_game,
            commands::games::open_game_folder,
            commands::games::import_cover,
            commands::games::detect_cover,
            commands::games::find_covers,
            commands::games::fetch_cover,
            commands::games::auto_fill_covers,
            commands::games::test_sgdb_key,
            commands::monitor::monitor_snapshot,
            commands::performance::get_perf_history,
            commands::performance::get_perf_games,
            commands::performance::get_perf_info,
            commands::performance::set_perf_recording,
            commands::performance::clear_perf_history,
            commands::performance::list_layouts,
            commands::performance::save_layout,
            commands::performance::delete_layout,
            commands::stats::get_stats,
            commands::stats::list_sessions,
            commands::stats::add_manual_session,
            commands::stats::delete_session,
            commands::stats::tracker_status,
            commands::stats::set_tracking_enabled,
            commands::launchers::list_launchers,
            commands::launchers::launch_launcher,
            commands::launchers::open_launcher_folder,
            commands::launchers::set_launcher_path,
            commands::launchers::scan_games,
            commands::launchers::import_games,
            commands::tools::list_notes,
            commands::tools::create_note,
            commands::tools::update_note,
            commands::tools::set_note_pinned,
            commands::tools::delete_note,
            commands::tools::list_shortcuts,
            commands::tools::create_shortcut,
            commands::tools::update_shortcut,
            commands::tools::delete_shortcut,
            commands::tools::reorder_shortcuts,
            commands::tools::open_shortcut,
            commands::tools::discord_installed,
            commands::tools::list_timers,
            commands::tools::start_timer,
            commands::tools::cancel_timer,
            commands::tools::screenshot_sources,
            commands::tools::list_screenshots,
            commands::tools::open_screenshot,
            commands::tools::reveal_screenshot,
            commands::tools::add_screenshot_folder,
            commands::tools::remove_screenshot_folder,
        ])
        .run(tauri::generate_context!())
        .expect("DARKCORE konnte nicht gestartet werden");
}
