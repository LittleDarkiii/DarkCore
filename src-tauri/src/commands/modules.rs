//! Module ein- und ausschalten.

use crate::db::Database;
use crate::error::AppResult;
use crate::modules::{ModuleId, ModuleManager, ModuleState};
use tauri::{AppHandle, State};

#[tauri::command]
pub fn list_modules(db: State<'_, Database>, modules: State<'_, ModuleManager>) -> Vec<ModuleState> {
    modules.states(&db)
}

#[tauri::command]
pub fn set_module_enabled(
    app: AppHandle,
    db: State<'_, Database>,
    modules: State<'_, ModuleManager>,
    id: String,
    enabled: bool,
) -> AppResult<Vec<ModuleState>> {
    modules.set_enabled(&app, ModuleId::parse(&id)?, enabled)?;
    Ok(modules.states(&db))
}
