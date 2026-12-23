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
    /// Demo-Version (eigene Kennung, Beispieldaten)
    demo: bool,
}

/// Empfehlungen des Entwicklers (z. B. RadTrack). Nur diese Adressen lassen sich öffnen – keine beliebigen URLs.
const PARTNER_URLS: &[(&str, &str)] = &[("radtrack", "https://radtrack.live/r/darkcore")];

/// Website einer Empfehlung im Browser öffnen.
#[tauri::command]
pub fn open_partner(id: String) -> AppResult<()> {
    let url = PARTNER_URLS
        .iter()
        .find(|(p, _)| *p == id)
        .map(|(_, url)| *url)
        .ok_or_else(|| crate::error::AppError::NotFound(id))?;
    crate::launcher::open_url(url)
}

/// Einladung zum DARKCORE-Discord (läuft nie ab). Fest eingetragen, die Oberfläche kann keine andere Adresse übergeben.
const DISCORD_URL: &str = "https://discord.gg/qD6BzHfPTU";

/// DARKCORE-Discord im Browser öffnen.
#[tauri::command]
pub fn open_discord() -> AppResult<()> {
    crate::launcher::open_url(DISCORD_URL)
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
        demo: app.config().identifier == crate::demo::DEMO_IDENTIFIER,
    })
}

// ── Fenster (Mini-Modus, Hauptfenster) ───────────────────────

/// Mini-Modus ein/aus. Gibt zurück, ob er jetzt offen ist.
/// Muss `async` sein: Ein synchroner Command liefe im Haupt-Thread, und das Erstellen eines Fensters würde
/// unter Windows dann die ganze App blockieren.
#[tauri::command]
pub async fn mini_toggle(app: tauri::AppHandle) -> AppResult<bool> {
    crate::app_window::toggle_mini(&app).map_err(|e| crate::error::AppError::Internal(e.to_string()))
}

#[tauri::command]
pub async fn mini_close(app: tauri::AppHandle) {
    crate::app_window::close_mini(&app);
}

/// Ist der Mini-Modus gerade offen?
#[tauri::command]
pub fn mini_is_open(app: tauri::AppHandle) -> bool {
    use tauri::Manager;
    app.get_webview_window(crate::app_window::MINI).is_some()
}

/// Hauptfenster nach vorn holen (z. B. aus dem Mini-Fenster)
#[tauri::command]
pub fn show_main_window(app: tauri::AppHandle) {
    crate::app_window::show_main(&app);
}
