use crate::db::{self, Database};
use crate::error::{AppError, AppResult};
use std::collections::HashMap;
use tauri::{Emitter, State};

#[tauri::command]
pub fn get_settings(db: State<'_, Database>) -> AppResult<HashMap<String, String>> {
    db::settings::all(&db)
}

#[tauri::command]
pub fn set_setting(app: tauri::AppHandle, db: State<'_, Database>, key: String, value: String) -> AppResult<()> {
    // Module nur über `set_module_enabled` schalten – nur dort werden ihre Dienste gestartet/gestoppt.
    if key.trim().starts_with("module.") {
        return Err(AppError::Invalid(tr!("Module bitte über die Modulverwaltung schalten", "Please switch modules in the module settings").into()));
    }
    db::settings::set(&db, &key, &value)?;
    if key == crate::i18n::RESOLVED_SETTING {
        crate::i18n::set(&value);
    }
    // Andere Fenster (Mini-Modus) übernehmen die Änderung sofort
    let _ = app.emit("settings://changed", (key, value));
    Ok(())
}
