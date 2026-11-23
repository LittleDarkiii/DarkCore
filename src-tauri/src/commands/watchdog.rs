//! Commands des Systemwächters und des Mitteilungsverlaufs.

use crate::db::Database;
use crate::error::AppResult;
use crate::modules::watchdog::{self, Rules};
use crate::notify::{self, LogEntry};
use tauri::State;

#[tauri::command]
pub fn watchdog_get_rules(db: State<'_, Database>) -> Rules {
    watchdog::load_rules(&db)
}

#[tauri::command]
pub fn watchdog_set_rules(db: State<'_, Database>, rules: Rules) -> AppResult<Rules> {
    watchdog::save_rules(&db, rules)
}

#[tauri::command]
pub fn list_notifications(db: State<'_, Database>, category: Option<String>, limit: Option<i64>) -> AppResult<Vec<LogEntry>> {
    notify::list_log(&db, category.as_deref(), limit.unwrap_or(100))
}

#[tauri::command]
pub fn clear_notifications(db: State<'_, Database>) -> AppResult<usize> {
    notify::clear_log(&db)
}
