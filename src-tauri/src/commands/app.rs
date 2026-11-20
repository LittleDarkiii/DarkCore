use crate::db::Database;
use crate::error::AppResult;
use serde::Serialize;
use tauri::State;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    name: String,
    version: String,
    db_path: String,
    schema_version: i64,
    platform: String,
}

/// Basis-Informationen über die App – dient auch als „Lebenszeichen“ des Backends.
#[tauri::command]
pub fn app_info(app: tauri::AppHandle, db: State<'_, Database>) -> AppResult<AppInfo> {
    let pkg = app.package_info();
    Ok(AppInfo {
        name: pkg.name.clone(),
        version: pkg.version.to_string(),
        db_path: db.path().display().to_string(),
        schema_version: db.schema_version()?,
        platform: format!("{} {}", std::env::consts::OS, std::env::consts::ARCH),
    })
}
