use crate::db::{self, Database};
use crate::error::{AppError, AppResult};
use std::collections::HashMap;
use tauri::State;

#[tauri::command]
pub fn get_settings(db: State<'_, Database>) -> AppResult<HashMap<String, String>> {
    db::settings::all(&db)
}

#[tauri::command]
pub fn set_setting(db: State<'_, Database>, key: String, value: String) -> AppResult<()> {
    // Module nur über `set_module_enabled` schalten – nur dort werden ihre Dienste gestartet/gestoppt.
    if key.trim().starts_with("module.") {
        return Err(AppError::Invalid("Module bitte über die Modulverwaltung schalten".into()));
    }
    db::settings::set(&db, &key, &value)
}
