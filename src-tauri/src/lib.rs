//! DARKCORE Backend – verbindet Datenbank, Commands und Fenster.

// Zuerst: tr!/trf! sind danach in allen Modulen verfügbar
#[macro_use]
mod i18n;
mod achievements;
mod app_window;
mod backup;
mod catalog;
mod commands;
mod cover_protocol;
mod covers;
mod db;
mod demo;
mod demo_achievements;
mod genres;
mod ranks;
mod error;
mod events;
mod launcher;
mod launchers;
mod mods;
mod modules;
mod monitor;
mod notify;
mod paths;
mod power;
mod recap;
mod remote;
mod scanner;
mod sound;
mod screenshots;
mod stats;
mod timer;
mod tracker;

use tauri::Manager;

const AUTOSTART_ARG: &str = "--autostart";

/// Eigener kurzlebiger Prozess zum Entpacken von Mod-Archiven (siehe mods/extract.rs)
pub fn extract_child() -> Option<i32> {
    mods::extract::child_main()
}

pub fn run() {
    tauri::Builder::default()
        // Muss als erstes Plugin registriert werden: Ein zweiter Start öffnet das vorhandene Fenster
        // oder führt einen Befehl aus (Mini-Modus, Screenshots – siehe remote.rs).
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            remote::second_instance(app, &args);
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        // Autostart mit Windows; „--autostart“ zeigt beim Start, dass Windows die App geöffnet hat.
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec![AUTOSTART_ARG]),
        ))
        // Updates: prüft die signierte latest.json im öffentlichen Release-Repository
        .plugin(tauri_plugin_updater::Builder::new().build())
        // Neustart nach dem Installieren eines Updates
        .plugin(tauri_plugin_process::init())
        // Cover-Bilder für die Oberfläche (nur Dateien aus dem Cover-Ordner, siehe cover_protocol.rs)
        .register_uri_scheme_protocol("dccover", |ctx, request| {
            let paths = ctx.app_handle().state::<paths::AppPaths>();
            cover_protocol::respond(&paths.covers_dir, request.uri().path())
        })
        // Bilder aus Spiele-Shops, mit eigenem Zwischenspeicher (nur erlaubte Server, siehe catalog/art.rs)
        .register_asynchronous_uri_scheme_protocol("dcart", |ctx, request, responder| {
            let dir = ctx.app_handle().state::<paths::AppPaths>().art_dir.clone();
            tauri::async_runtime::spawn_blocking(move || responder.respond(catalog::art::respond(&dir, request.uri().path())));
        })
        .setup(|app| {
            // Alle Daten liegen im Windows-App-Datenordner (%APPDATA%\com.darkcore.app\).
            let paths = paths::AppPaths::new(app.path().app_data_dir()?)?;
            // Vorbereitete Wiederherstellung übernehmen – BEVOR die Datenbank geöffnet wird.
            let restored = backup::apply_pending(&paths).unwrap_or(false);
            let database = db::Database::open(&paths.db_file())?;
            // Nur die Demo-Version (eigene Kennung, für Screenshots) bekommt beim ersten Start Beispieldaten
            let _ = demo::seed_if_demo(&app.config().identifier, &database);
            // Sprache für Mitteilungen und Fehlermeldungen (legt die Oberfläche fest)
            if let Ok(Some(lang)) = db::settings::get(&database, i18n::RESOLVED_SETTING) {
                i18n::set(&lang);
            }
            // Übrig gebliebene Cover (z. B. aus abgebrochenen Dialogen) aufräumen.
            let _ = commands::games::cleanup_orphan_covers(&database, &paths);

            if let Some(window) = app.get_webview_window("main") {
                // Minimiert → Oberfläche schläft (spart CPU/RAM beim Spielen)
                power::install(window.clone());
                // Von Windows automatisch gestartet? Dann (falls gewünscht) minimiert starten.
                let autostarted = std::env::args().any(|a| a == AUTOSTART_ARG);
                let minimized = db::settings::get(&database, "startup.minimized").ok().flatten().as_deref() != Some("0");
                if autostarted && minimized {
                    let _ = window.minimize();
                }
            }

            // Andere Programme erkennen daran, dass diese Version die Start-Befehle versteht
            remote::announce(&database);
            app.manage(remote::PendingRoute::default());
            app.manage(database);
            app.manage(paths);
            // Symbol im Infobereich; Schließen blendet DARKCORE nur aus (abschaltbar)
            app_window::install(app.handle())?;
            app.manage(commands::system::StartupInfo { restored });
            // Ereignis-Leitung und Mitteilungen zuerst – Tracker und Timer melden dorthin.
            app.manage(events::EventBus::default());
            app.manage(notify::Notifier::default());
            app.manage(modules::music::MusicNow::default());
            // Klick auf eine Mitteilung öffnet die passende Seite
            notify::install_click_handler(app.handle());
            // Automatische Spieleerkennung (alle drei Stunden, abschaltbar)
            app.manage(scanner::auto::AutoScan::default());
            scanner::auto::start(app.handle().clone());
            // Mod Manager: unterbrochene Verschiebungen zurücknehmen, Arbeitsordner leeren
            app.manage(mods::ModState::default());
            commands::mods::clean_up(app.handle());
            catalog::art::trim_in_background(app.state::<paths::AppPaths>().art_dir.clone());

            // Tägliches automatisches Backup – etwas verzögert, damit der Start schnell bleibt.
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_secs(30));
                let version = handle.package_info().version.to_string();
                let _ = backup::auto_backup_if_due(&handle.state::<db::Database>(), &handle.state::<paths::AppPaths>(), &version);
            });
            // Mess-Dienst starten – er schläft, bis die Oberfläche Werte anfragt.
            app.manage(monitor::MonitorService::start(app.handle().clone()));
            // Prozessübersicht: misst nur, wenn der Reiter „Prozesse“ offen ist
            app.manage(monitor::processes::ProcessService::default());
            // Spielzeit-Tracker starten (prüft alle 15 s; abschaltbar).
            app.manage(tracker::TrackerService::start(app.handle().clone()));
            app.manage(timer::TimerService::new(app.handle().clone()));
            // COMMAND: Ausführungen vom letzten Mal, die nicht fertig wurden, als abgebrochen markieren.
            let _ = modules::command::model::mark_interrupted(
                &app.state::<db::Database>(),
                &db::sessions::iso(chrono::Utc::now()),
            );
            app.manage(modules::command::CommandRuntime::new(app.handle().clone()));
            // Zuschaltbare Module: nur eingeschaltete starten einen Dienst.
            let modules = modules::ModuleManager::default();
            modules.start_enabled(app.handle());
            app.manage(modules);
            // Mit „--toggle-mini“ oder „--open-screenshots“ gestartet?
            remote::first_instance(app.handle());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::app::app_info,
            commands::app::open_partner,
            commands::app::open_discord,
            commands::app::mini_toggle,
            commands::app::mini_close,
            commands::app::mini_is_open,
            commands::app::show_main_window,
            remote::take_pending_route,
            commands::system::was_restored,
            commands::system::restart_app,
            commands::system::list_backups,
            commands::system::create_backup,
            commands::system::delete_backup,
            commands::system::export_backup,
            commands::system::inspect_backup,
            commands::system::restore_backup,
            commands::system::cancel_restore,
            commands::system::open_backup_folder,
            commands::system::db_info,
            commands::system::db_optimize,
            commands::system::db_integrity,
            commands::system::open_data_folder,
            commands::system::get_autostart,
            commands::system::set_autostart,
            commands::system::test_notification,
            commands::settings::get_settings,
            commands::settings::set_setting,
            commands::modules::list_modules,
            commands::command::command_list_actions,
            commands::command::command_create_action,
            commands::command::command_update_action,
            commands::command::command_set_action_enabled,
            commands::command::command_delete_action,
            commands::command::command_run_action,
            commands::command::command_cancel_run,
            commands::command::command_active_runs,
            commands::command::command_list_runs,
            commands::command::command_clear_runs,
            commands::projects::projects_list,
            commands::projects::projects_for_game,
            commands::projects::project_get,
            commands::projects::project_set_archived,
            commands::projects::milestone_create,
            commands::projects::milestone_update,
            commands::projects::milestone_delete,
            commands::projects::label_create,
            commands::projects::label_update,
            commands::projects::label_delete,
            commands::projects::project_create,
            commands::projects::project_update,
            commands::projects::project_set_notes,
            commands::projects::project_delete,
            commands::projects::project_open,
            commands::projects::task_create,
            commands::projects::task_update,
            commands::projects::task_arrange,
            commands::projects::task_delete,
            commands::projects::resource_add,
            commands::projects::resource_delete,
            commands::projects::resource_open,
            commands::projects::project_open_link,
            commands::watchdog::watchdog_get_rules,
            commands::feedback::send_feedback,
            commands::music::music_now,
            commands::music::music_stats,
            commands::music::music_artist_images,
            commands::music::music_control,
            commands::music::music_streak,
            commands::music::music_recent,
            commands::music::music_recap,
            commands::music::save_png,
            commands::watchdog::watchdog_set_rules,
            commands::watchdog::list_notifications,
            commands::watchdog::clear_notifications,
            commands::modules::set_module_enabled,
            commands::quiz::quiz_state,
            commands::quiz::quiz_seen,
            commands::quiz::quiz_finish,
            commands::games::list_games,
            commands::games::get_game,
            commands::games::list_categories,
            commands::games::create_game,
            commands::games::update_game,
            commands::games::delete_game,
            commands::games::set_game_favorite,
            commands::games::set_game_notes,
            commands::games::set_game_backlog,
            commands::games::set_game_tracking,
            commands::games::get_game_settings,
            commands::games::set_game_settings,
            commands::games::launch_game,
            commands::games::open_game_folder,
            commands::games::import_cover,
            commands::games::detect_cover,
            commands::games::find_covers,
            commands::games::fetch_cover,
            commands::games::auto_fill_covers,
            commands::games::auto_cover_game,
            commands::games::test_sgdb_key,
            commands::monitor::monitor_snapshot,
            commands::monitor::list_processes,
            commands::monitor::kill_processes,
            commands::system::preview_sound,
            commands::monitor::temperature_status,
            commands::monitor::open_lhm_download,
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
            commands::stats::stats_breakdown,
            commands::stats::games_recap,
            commands::stats::list_achievements,
            commands::stats::pinned_achievements,
            commands::stats::mark_achievements_seen,
            commands::stats::recompute_achievements,
            commands::stats::get_rank,
            commands::stats::mark_rank_seen,
            commands::stats::get_core,
            commands::stats::record_use,
            commands::games::set_game_perfect,
            demo_achievements::demo_check,
            demo_achievements::demo_run,
            demo_achievements::demo_game_ended,
            demo_achievements::demo_restore,
            commands::stats::add_manual_session,
            commands::stats::delete_session,
            commands::stats::tracker_status,
            commands::stats::set_tracking_enabled,
            commands::launchers::list_launchers,
            commands::launchers::launch_launcher,
            commands::launchers::open_launcher_folder,
            commands::launchers::set_launcher_path,
            commands::launchers::scan_games,
            commands::fonts::list_system_fonts,
            commands::fonts::list_custom_fonts,
            commands::fonts::import_font,
            commands::fonts::read_custom_font,
            commands::fonts::delete_custom_font,
            commands::launchers::get_scan_folders,
            commands::launchers::set_scan_folders,
            commands::launchers::import_games,
            commands::launchers::scan_status,
            commands::launchers::scan_now,
            commands::launchers::scan_found,
            commands::launchers::scan_accept,
            commands::launchers::scan_ignore,
            commands::discovery::catalog_list,
            commands::discovery::catalog_enrich,
            commands::discovery::catalog_change,
            commands::discovery::discover_section,
            commands::discovery::discover_tags,
            commands::discovery::discover_browse,
            commands::discovery::discover_game,
            commands::discovery::discover_extras,
            commands::discovery::discover_open,
            commands::mods::mods_targets,
            commands::mods::mods_view,
            commands::mods::mods_toggle,
            commands::mods::mods_remove,
            commands::mods::mods_inspect,
            commands::mods::mods_commit,
            commands::mods::mods_cancel,
            commands::mods::mods_set_custom,
            commands::mods::mods_open_folder,
            commands::mods::mods_open_url,
            commands::mods::mods_profile,
            commands::mods::mods_profile_inspect,
            commands::mods::mods_backups,
            commands::mods::mods_backup,
            commands::mods::mods_search,
            commands::mods::mods_fetch,
            commands::mods::mods_updates,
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
            commands::tools::screenshot_games,
            commands::tools::open_screenshot,
            commands::tools::reveal_screenshot,
            commands::tools::add_screenshot_folder,
            commands::tools::remove_screenshot_folder,
        ])
        .run(tauri::generate_context!())
        .expect("DARKCORE konnte nicht gestartet werden");
}
