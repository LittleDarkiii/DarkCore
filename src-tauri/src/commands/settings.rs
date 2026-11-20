use crate::db::{self, Database};
use crate::error::AppResult;
use std::collections::HashMap;
use tauri::State;

#[tauri::command]
pub fn get_settings(db: State<'_, Database>) -> AppResult<HashMap<String, String>> {
    db::settings::all(&db)
}

#[tauri::command]
pub fn set_setting(db: State<'_, Database>, key: String, value: String) -> AppResult<()> {
    db::settings::set(&db, &key, &value)
}
