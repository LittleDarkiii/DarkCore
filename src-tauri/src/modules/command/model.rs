//! COMMAND: Aktionen, Schritte, Auslöser und Verlauf – Datenmodell, Prüfung und Datenbankzugriff.

use crate::db::shortcuts::is_allowed_url;
use crate::db::Database;
use crate::error::{AppError, AppResult};
use rusqlite::{params, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::path::Path;

/// Höchstens so viele Schritte pro Aktion.
pub const MAX_STEPS: usize = 25;
/// Höchstens so viele Ebenen: Aktion → ruft Aktion → ruft Aktion.
pub const MAX_DEPTH: usize = 3;
/// So viele Einträge behält der Verlauf.
pub const MAX_RUNS: i64 = 500;
/// Längste Wartezeit eines einzelnen Schritts.
pub const MAX_WAIT_SECS: i64 = 600;

/// Erlaubte Symbole (Namen der Icons in der Oberfläche).
pub const ICONS: [&str; 12] = [
    "zap", "gamepad", "rocket", "play", "timer", "bell", "music", "monitor", "moon", "coffee", "trophy", "headphones",
];

/// Skripte: dürfen nur nach ausdrücklicher Freigabe laufen.
const SCRIPT_EXT: [&str; 3] = ["ps1", "bat", "cmd"];
/// Dateitypen, die COMMAND grundsätzlich nicht startet (Skript-Hosts, Installer, Registry …).
const BLOCKED_EXT: [&str; 14] =
    ["vbs", "vbe", "js", "jse", "wsf", "wsh", "hta", "scr", "pif", "com", "reg", "msi", "msp", "cpl"];
/// Zeichen, mit denen sich an eine Kommandozeile weitere Befehle hängen ließen.
const ARG_FORBIDDEN: [char; 9] = ['&', '|', '<', '>', '^', '%', '"', '\n', '\r'];

// ── Schritte ─────────────────────────────────────────────────

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Step {
    #[serde(rename_all = "camelCase")]
    LaunchGame { game_id: i64 },
    #[serde(rename_all = "camelCase")]
    LaunchLauncher { launcher_id: String },
    #[serde(rename_all = "camelCase")]
    OpenShortcut { shortcut_id: i64 },
    #[serde(rename_all = "camelCase")]
    StartProgram {
        path: String,
        #[serde(default)]
        args: String,
        /// Bei Skripten: Fingerabdruck (SHA-256) des Skripts zum Zeitpunkt der Freigabe.
        #[serde(default)]
        approved_hash: Option<String>,
        /// Nur beim Speichern: Der Nutzer hat das Skript gerade freigegeben.
        #[serde(default, skip_serializing)]
        approve: bool,
    },
    #[serde(rename_all = "camelCase")]
    OpenUrl { url: String },
    #[serde(rename_all = "camelCase")]
    OpenFolder { path: String },
    #[serde(rename_all = "camelCase")]
    StartTimer { label: String, minutes: i64 },
    #[serde(rename_all = "camelCase")]
    Notify { title: String, message: String },
    #[serde(rename_all = "camelCase")]
    Wait { seconds: i64 },
    #[serde(rename_all = "camelCase")]
    RunAction { action_id: i64 },
    /// Öffnet alle Ordner und Links eines Projekts aus dem Project Manager
    #[serde(rename_all = "camelCase")]
    OpenProject { project_id: i64 },
}

fn extension(path: &str) -> String {
    Path::new(path).extension().map(|e| e.to_string_lossy().to_ascii_lowercase()).unwrap_or_default()
}

pub fn is_script(path: &str) -> bool {
    SCRIPT_EXT.contains(&extension(path).as_str())
}

/// Fingerabdruck einer Datei (SHA-256, hex).
pub fn file_hash(path: &str) -> AppResult<String> {
    let bytes = std::fs::read(path)?;
    Ok(Sha256::digest(&bytes).iter().map(|b| format!("{b:02x}")).collect())
}

/// Stand der Freigabe eines Skript-Schritts.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ScriptApproval {
    /// Kein Skript – keine Freigabe nötig
    NotNeeded,
    Approved,
    /// Noch nie freigegeben
    Missing,
    /// Skript wurde seit der Freigabe verändert (oder fehlt)
    Changed,
}

pub fn script_approval(step: &Step) -> ScriptApproval {
    match step {
        Step::StartProgram { path, approved_hash, .. } if is_script(path) => match approved_hash {
            None => ScriptApproval::Missing,
            Some(h) if file_hash(path).ok().as_deref() == Some(h.as_str()) => ScriptApproval::Approved,
            Some(_) => ScriptApproval::Changed,
        },
        _ => ScriptApproval::NotNeeded,
    }
}

fn text(value: &str, field: &str, min: usize, max: usize) -> AppResult<String> {
    let v = value.trim().to_string();
    let len = v.chars().count();
    if len < min || len > max {
        return Err(AppError::Invalid(if min > 0 {
            trf!("{field}: {min}–{max} Zeichen", "{field}: {min}–{max} characters")
        } else {
            trf!("{field}: höchstens {max} Zeichen", "{field}: no more than {max} characters")
        }));
    }
    Ok(v)
}

fn clean_path(path: &str, field: &str) -> AppResult<String> {
    let p = text(path.trim_matches('"'), field, 1, 1000)?;
    if p.contains(['"', '\n', '\r', '<', '>', '|', '?', '*']) {
        return Err(AppError::Invalid(trf!("{field} enthält ungültige Zeichen", "{field} contains invalid characters")));
    }
    Ok(p)
}

/// Prüft und bereinigt einen Schritt. `index` beginnt bei 1 (für verständliche Meldungen).
/// `stored` = derselbe Schritt in der gespeicherten Fassung (für eine bestehende Freigabe).
fn validate_step(step: Step, index: usize, stored: Option<&Step>) -> AppResult<Step> {
    let at = |msg: String| AppError::Invalid(trf!("Schritt {index}: {msg}", "Step {index}: {msg}"));
    let step = match step {
        Step::LaunchGame { game_id } if game_id > 0 => Step::LaunchGame { game_id },
        Step::LaunchLauncher { launcher_id } => {
            if crate::launchers::find(&launcher_id).is_none() {
                return Err(at(tr!("Bitte einen Launcher wählen", "Please choose a launcher").into()));
            }
            Step::LaunchLauncher { launcher_id }
        }
        Step::OpenShortcut { shortcut_id } if shortcut_id > 0 => Step::OpenShortcut { shortcut_id },
        Step::StartProgram { path, args, approved_hash, approve } => {
            let path = clean_path(&path, "Programm").map_err(|e| at(e.to_string()))?;
            let ext = extension(&path);
            if BLOCKED_EXT.contains(&ext.as_str()) {
                return Err(at(trf!("Dateien vom Typ .{ext} startet COMMAND aus Sicherheitsgründen nicht", "For your safety, COMMAND doesn't start files of type .{ext}")));
            }
            let args = text(&args, tr!("Startparameter", "Launch options"), 0, 500).map_err(|e| at(e.to_string()))?;
            if args.contains(ARG_FORBIDDEN) {
                return Err(at(tr!("Startparameter dürfen diese Zeichen nicht enthalten: & | < > ^ % \"", "Launch options may not contain these characters: & | < > ^ % \"").into()));
            }
            let approved_hash = if !is_script(&path) {
                None
            } else if approve {
                // Frische Freigabe durch den Nutzer → Fingerabdruck des aktuellen Skripts merken.
                Some(file_hash(&path).map_err(|_| at(tr!("Skript nicht gefunden", "Script not found").into()))?)
            } else {
                // Keine neue Freigabe: nur eine bereits GESPEICHERTE Freigabe für genau dieses Skript übernehmen.
                // (Ein vom Browser mitgeschickter Fingerabdruck allein zählt nicht.)
                match stored {
                    Some(Step::StartProgram { path: p, approved_hash: h, .. }) if *p == path && *h == approved_hash => {
                        approved_hash
                    }
                    _ => None,
                }
            };
            Step::StartProgram { path, args, approved_hash, approve: false }
        }
        Step::OpenUrl { url } => {
            let url = text(&url, tr!("Link", "Link"), 1, 1000).map_err(|e| at(e.to_string()))?;
            if !is_allowed_url(&url) {
                return Err(at(tr!("Erlaubt sind https://, http:// und Launcher-Links wie steam:// oder discord://", "Allowed are https://, http:// and launcher links like steam:// or discord://").into()));
            }
            Step::OpenUrl { url }
        }
        Step::OpenFolder { path } => {
            Step::OpenFolder { path: clean_path(&path, tr!("Ordner", "Folder")).map_err(|e| at(e.to_string()))? }
        }
        Step::StartTimer { label, minutes } => {
            if !(1..=1440).contains(&minutes) {
                return Err(at(tr!("Der Timer muss zwischen 1 Minute und 24 Stunden liegen", "The timer must be between 1 minute and 24 hours").into()));
            }
            Step::StartTimer { label: text(&label, tr!("Timer-Name", "Timer name"), 0, 60).map_err(|e| at(e.to_string()))?, minutes }
        }
        Step::Notify { title, message } => Step::Notify {
            title: text(&title, tr!("Titel", "Title"), 1, 80).map_err(|e| at(e.to_string()))?,
            message: text(&message, tr!("Text", "Text"), 0, 300).map_err(|e| at(e.to_string()))?,
        },
        Step::Wait { seconds } => {
            if !(1..=MAX_WAIT_SECS).contains(&seconds) {
                return Err(at(trf!("Wartezeit: 1–{MAX_WAIT_SECS} Sekunden", "Wait time: 1–{MAX_WAIT_SECS} seconds")));
            }
            Step::Wait { seconds }
        }
        Step::RunAction { action_id } if action_id > 0 => Step::RunAction { action_id },
        Step::OpenProject { project_id } if project_id > 0 => Step::OpenProject { project_id },
        _ => return Err(at(tr!("Bitte eine Auswahl treffen", "Please make a selection").into())),
    };
    Ok(step)
}

// ── Aktionen ─────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Action {
    pub id: i64,
    pub name: String,
    pub icon: String,
    pub description: String,
    pub steps: Vec<Step>,
    /// "stop" | "continue"
    pub on_error: String,
    pub enabled: bool,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActionInput {
    pub name: String,
    pub icon: String,
    #[serde(default)]
    pub description: String,
    pub steps: Vec<Step>,
    pub on_error: String,
    #[serde(default = "yes")]
    pub enabled: bool,
}

fn yes() -> bool {
    true
}

fn row_to_action(r: &Row) -> rusqlite::Result<Action> {
    let steps_json: String = r.get(4)?;
    Ok(Action {
        id: r.get(0)?,
        name: r.get(1)?,
        icon: r.get(2)?,
        description: r.get(3)?,
        // Unlesbare Schritte (sollte nie vorkommen) → leere Liste statt Absturz
        steps: serde_json::from_str(&steps_json).unwrap_or_default(),
        on_error: r.get(5)?,
        enabled: r.get::<_, i64>(6)? != 0,
        created_at: r.get(7)?,
        updated_at: r.get(8)?,
    })
}

const ACTION_COLS: &str = "id, name, icon, description, steps, on_error, enabled, created_at, updated_at";

pub fn list_actions(db: &Database) -> AppResult<Vec<Action>> {
    db.with(|c| {
        let mut stmt = c.prepare(&format!("SELECT {ACTION_COLS} FROM cmd_actions ORDER BY position, id"))?;
        let rows = stmt.query_map([], row_to_action)?;
        rows.collect()
    })
}

pub fn get_action(db: &Database, id: i64) -> AppResult<Action> {
    db.with(|c| {
        c.query_row(&format!("SELECT {ACTION_COLS} FROM cmd_actions WHERE id = ?1"), [id], row_to_action)
            .optional()
    })?
    .ok_or_else(|| AppError::NotFound(trf!("Aktion #{id}", "Action #{id}")))
}

/// Wie tief verschachtelt sich `steps` (über „Aktion ausführen“)? Erkennt Kreise.
/// `self_id` = die Aktion, die gerade gespeichert wird (None bei neuen Aktionen).
pub fn nesting_depth(
    steps: &[Step],
    self_id: Option<i64>,
    load: &dyn Fn(i64) -> Option<Vec<Step>>,
) -> Result<usize, String> {
    fn walk(
        steps: &[Step],
        stack: &mut Vec<i64>,
        load: &dyn Fn(i64) -> Option<Vec<Step>>,
    ) -> Result<usize, String> {
        let mut deepest = 1;
        for step in steps {
            if let Step::RunAction { action_id } = step {
                if stack.contains(action_id) {
                    return Err(tr!("Diese Aktion würde sich selbst wieder aufrufen (Endlosschleife)", "This action would call itself again (endless loop)").into());
                }
                let Some(inner) = load(*action_id) else { continue };
                stack.push(*action_id);
                let depth = 1 + walk(&inner, stack, load)?;
                stack.pop();
                deepest = deepest.max(depth);
            }
        }
        Ok(deepest)
    }
    let mut stack: Vec<i64> = self_id.into_iter().collect();
    walk(steps, &mut stack, load)
}

fn validate_action(db: &Database, input: ActionInput, id: Option<i64>) -> AppResult<ActionInput> {
    let name = text(&input.name, "Name", 1, 60)?;
    let description = text(&input.description, tr!("Beschreibung", "Description"), 0, 300)?;
    let icon = if ICONS.contains(&input.icon.as_str()) { input.icon } else { "zap".into() };
    if !matches!(input.on_error.as_str(), "stop" | "continue") {
        return Err(AppError::Invalid(tr!("Ungültiges Verhalten bei Fehlern", "Invalid error behavior").into()));
    }
    if input.steps.is_empty() {
        return Err(AppError::Invalid(tr!("Eine Aktion braucht mindestens einen Schritt", "An action needs at least one step").into()));
    }
    if input.steps.len() > MAX_STEPS {
        return Err(AppError::Invalid(trf!("Höchstens {MAX_STEPS} Schritte pro Aktion", "No more than {MAX_STEPS} steps per action")));
    }
    let stored: Vec<Step> = match id {
        Some(id) => get_action(db, id)?.steps,
        None => Vec::new(),
    };
    let mut steps = Vec::with_capacity(input.steps.len());
    for (i, step) in input.steps.into_iter().enumerate() {
        // Freigaben nur von einem gespeicherten Schritt mit genau demselben Skript übernehmen
        let previous = stored.iter().find(|s| match (&step, s) {
            (Step::StartProgram { path: a, .. }, Step::StartProgram { path: b, .. }) => a.trim() == b,
            _ => false,
        });
        steps.push(validate_step(step, i + 1, previous)?);
    }
    let depth = nesting_depth(&steps, id, &|other| get_action(db, other).ok().map(|a| a.steps))
        .map_err(AppError::Invalid)?;
    if depth > MAX_DEPTH {
        return Err(AppError::Invalid(trf!("Aktionen dürfen höchstens {MAX_DEPTH} Ebenen tief ineinander verschachtelt sein", "Actions may be nested no more than {MAX_DEPTH} levels deep"
        )));
    }
    Ok(ActionInput { name, icon, description, steps, on_error: input.on_error, enabled: input.enabled })
}

fn steps_json(steps: &[Step]) -> AppResult<String> {
    serde_json::to_string(steps).map_err(|e| AppError::Internal(e.to_string()))
}

pub fn create_action(db: &Database, input: ActionInput) -> AppResult<Action> {
    let a = validate_action(db, input, None)?;
    let json = steps_json(&a.steps)?;
    let id = db.with(|c| {
        c.execute(
            "INSERT INTO cmd_actions (name, icon, description, steps, on_error, enabled, position)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, (SELECT COALESCE(MAX(position), 0) + 1 FROM cmd_actions))",
            params![a.name, a.icon, a.description, json, a.on_error, a.enabled as i64],
        )?;
        Ok(c.last_insert_rowid())
    })?;
    get_action(db, id)
}

pub fn update_action(db: &Database, id: i64, input: ActionInput) -> AppResult<Action> {
    get_action(db, id)?;
    let a = validate_action(db, input, Some(id))?;
    let json = steps_json(&a.steps)?;
    db.with(|c| {
        c.execute(
            "UPDATE cmd_actions SET name = ?2, icon = ?3, description = ?4, steps = ?5, on_error = ?6, enabled = ?7,
               updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE id = ?1",
            params![id, a.name, a.icon, a.description, json, a.on_error, a.enabled as i64],
        )
    })?;
    get_action(db, id)
}

pub fn set_action_enabled(db: &Database, id: i64, enabled: bool) -> AppResult<Action> {
    get_action(db, id)?;
    db.with(|c| c.execute("UPDATE cmd_actions SET enabled = ?2 WHERE id = ?1", params![id, enabled as i64]))?;
    get_action(db, id)
}

/// Aktion löschen. Wird sie von einer anderen Aktion aufgerufen, wird das verhindert.
pub fn delete_action(db: &Database, id: i64) -> AppResult<()> {
    let users: Vec<String> = list_actions(db)?
        .into_iter()
        .filter(|a| a.id != id && a.steps.contains(&Step::RunAction { action_id: id }))
        .map(|a| a.name)
        .collect();
    if !users.is_empty() {
        return Err(AppError::Invalid(trf!("Diese Aktion wird noch verwendet von: {}. Bitte dort zuerst entfernen.", "This action is still used by: {}. Please remove it there first.",
            users.join(", ")
        )));
    }
    let n = db.with(|c| c.execute("DELETE FROM cmd_actions WHERE id = ?1", [id]))?;
    if n == 0 {
        return Err(AppError::NotFound(trf!("Aktion #{id}", "Action #{id}")));
    }
    Ok(())
}

// ── Auslöser ─────────────────────────────────────────────────

/// Höchstens so viele Auslöser pro Aktion.
pub const MAX_TRIGGERS: usize = 20;

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Trigger {
    pub id: i64,
    pub action_id: i64,
    /// "gameStart" | "gameEnd"
    pub event: String,
    /// "game" | "category" | "any"
    pub scope: String,
    pub game_id: Option<i64>,
    pub category: Option<String>,
    /// Nur bei Spielende: Mindestspielzeit in Minuten (0 = immer)
    pub min_minutes: i64,
    pub enabled: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TriggerInput {
    pub event: String,
    pub scope: String,
    #[serde(default)]
    pub game_id: Option<i64>,
    #[serde(default)]
    pub category: Option<String>,
    #[serde(default)]
    pub min_minutes: i64,
    #[serde(default = "yes")]
    pub enabled: bool,
}

pub fn validate_triggers(db: &Database, triggers: Vec<TriggerInput>) -> AppResult<Vec<TriggerInput>> {
    if triggers.len() > MAX_TRIGGERS {
        return Err(AppError::Invalid(trf!("Höchstens {MAX_TRIGGERS} Auslöser pro Aktion", "No more than {MAX_TRIGGERS} triggers per action")));
    }
    let mut out = Vec::with_capacity(triggers.len());
    for (i, t) in triggers.into_iter().enumerate() {
        let at = |m: &str| AppError::Invalid(trf!("Auslöser {}: {m}", "Trigger {}: {m}", i + 1));
        if !matches!(t.event.as_str(), "gameStart" | "gameEnd") {
            return Err(at(tr!("Bitte Spielstart oder Spielende wählen", "Please choose game start or game end")));
        }
        let (game_id, category) = match t.scope.as_str() {
            "game" => {
                let id = t.game_id.filter(|id| *id > 0).ok_or_else(|| at(tr!("Bitte ein Spiel wählen", "Please choose a game")))?;
                crate::db::games::get(db, id).map_err(|_| at(tr!("Dieses Spiel gibt es nicht mehr", "This game no longer exists")))?;
                (Some(id), None)
            }
            "category" => {
                let c = t.category.as_deref().unwrap_or("").trim().to_string();
                if c.is_empty() || c.chars().count() > 40 {
                    return Err(at(tr!("Bitte eine Kategorie wählen", "Please choose a category")));
                }
                (None, Some(c))
            }
            "any" => (None, None),
            _ => return Err(at(tr!("Bitte Spiel, Kategorie oder „jedes Spiel“ wählen", "Please choose a game, a category or “any game”"))),
        };
        // Mindestspielzeit ergibt nur beim Spielende Sinn
        let min_minutes = if t.event == "gameEnd" { t.min_minutes } else { 0 };
        if !(0..=1440).contains(&min_minutes) {
            return Err(at(tr!("Mindestspielzeit: 0 bis 1440 Minuten", "Minimum playtime: 0 to 1440 minutes")));
        }
        out.push(TriggerInput { event: t.event, scope: t.scope, game_id, category, min_minutes, enabled: t.enabled });
    }
    Ok(out)
}

fn row_to_trigger(r: &Row) -> rusqlite::Result<Trigger> {
    Ok(Trigger {
        id: r.get(0)?,
        action_id: r.get(1)?,
        event: r.get(2)?,
        scope: r.get(3)?,
        game_id: r.get(4)?,
        category: r.get(5)?,
        min_minutes: r.get(6)?,
        enabled: r.get::<_, i64>(7)? != 0,
    })
}

/// Alle Auslöser (optional nur die einer Aktion).
pub fn list_triggers(db: &Database, action_id: Option<i64>) -> AppResult<Vec<Trigger>> {
    db.with(|c| {
        let mut stmt = c.prepare(
            "SELECT id, action_id, event, scope, game_id, category, min_minutes, enabled FROM cmd_triggers
             WHERE (?1 IS NULL OR action_id = ?1) ORDER BY action_id, id",
        )?;
        let rows = stmt.query_map([action_id], row_to_trigger)?;
        rows.collect()
    })
}

/// Ersetzt alle Auslöser einer Aktion (in einer Transaktion: ganz oder gar nicht).
pub fn set_triggers(db: &Database, action_id: i64, triggers: Vec<TriggerInput>) -> AppResult<Vec<Trigger>> {
    get_action(db, action_id)?;
    let triggers = validate_triggers(db, triggers)?;
    db.with(|c| {
        let tx = c.unchecked_transaction()?;
        tx.execute("DELETE FROM cmd_triggers WHERE action_id = ?1", [action_id])?;
        for t in &triggers {
            tx.execute(
                "INSERT INTO cmd_triggers (action_id, event, scope, game_id, category, min_minutes, enabled)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                params![action_id, t.event, t.scope, t.game_id, t.category, t.min_minutes, t.enabled as i64],
            )?;
        }
        tx.commit()
    })?;
    list_triggers(db, Some(action_id))
}

// ── Verlauf ──────────────────────────────────────────────────

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StepError {
    /// Nummer des Schritts (ab 1); bei verschachtelten Aktionen der Schritt in der jeweiligen Aktion
    pub step: usize,
    pub label: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Run {
    pub id: i64,
    pub action_id: Option<i64>,
    pub action_name: String,
    pub trigger: String,
    pub trigger_detail: String,
    pub started_at: String,
    pub finished_at: Option<String>,
    pub status: String,
    pub steps_total: i64,
    pub steps_ok: i64,
    pub errors: Vec<StepError>,
}

fn row_to_run(r: &Row) -> rusqlite::Result<Run> {
    let errors: String = r.get(10)?;
    Ok(Run {
        id: r.get(0)?,
        action_id: r.get(1)?,
        action_name: r.get(2)?,
        trigger: r.get(3)?,
        trigger_detail: r.get(4)?,
        started_at: r.get(5)?,
        finished_at: r.get(6)?,
        status: r.get(7)?,
        steps_total: r.get(8)?,
        steps_ok: r.get(9)?,
        errors: serde_json::from_str(&errors).unwrap_or_default(),
    })
}

const RUN_COLS: &str =
    "id, action_id, action_name, trigger, trigger_detail, started_at, finished_at, status, steps_total, steps_ok, errors";

pub fn start_run(db: &Database, action: &Action, trigger: &str, detail: &str, now: &str) -> AppResult<i64> {
    db.with(|c| {
        c.execute(
            "INSERT INTO cmd_runs (action_id, action_name, trigger, trigger_detail, started_at, status, steps_total)
             VALUES (?1, ?2, ?3, ?4, ?5, 'running', ?6)",
            params![action.id, action.name, trigger, detail, now, action.steps.len() as i64],
        )?;
        Ok(c.last_insert_rowid())
    })
}

pub fn finish_run(
    db: &Database,
    run_id: i64,
    status: &str,
    steps_total: usize,
    steps_ok: usize,
    errors: &[StepError],
    now: &str,
) -> AppResult<()> {
    let errors = serde_json::to_string(errors).unwrap_or_else(|_| "[]".into());
    db.with(|c| {
        c.execute(
            "UPDATE cmd_runs SET status = ?2, steps_total = ?3, steps_ok = ?4, errors = ?5, finished_at = ?6 WHERE id = ?1",
            params![run_id, status, steps_total as i64, steps_ok as i64, errors, now],
        )?;
        // Nur die letzten MAX_RUNS Einträge behalten
        c.execute(
            "DELETE FROM cmd_runs WHERE id NOT IN (SELECT id FROM cmd_runs ORDER BY id DESC LIMIT ?1)",
            [MAX_RUNS],
        )
    })?;
    Ok(())
}

#[cfg(test)]
pub fn get_run(db: &Database, id: i64) -> AppResult<Run> {
    db.with(|c| c.query_row(&format!("SELECT {RUN_COLS} FROM cmd_runs WHERE id = ?1"), [id], row_to_run).optional())?
        .ok_or_else(|| AppError::NotFound(format!("Ausführung #{id}")))
}

pub fn list_runs(db: &Database, action_id: Option<i64>, limit: i64) -> AppResult<Vec<Run>> {
    db.with(|c| {
        let mut stmt = c.prepare(&format!(
            "SELECT {RUN_COLS} FROM cmd_runs WHERE (?1 IS NULL OR action_id = ?1) ORDER BY id DESC LIMIT ?2"
        ))?;
        let rows = stmt.query_map(params![action_id, limit.clamp(1, MAX_RUNS)], row_to_run)?;
        rows.collect()
    })
}

pub fn clear_runs(db: &Database) -> AppResult<usize> {
    db.with(|c| c.execute("DELETE FROM cmd_runs WHERE status != 'running'", []))
}

/// Beim Start: Ausführungen, die beim letzten Beenden von DARKCORE noch liefen, als abgebrochen markieren.
pub fn mark_interrupted(db: &Database, now: &str) -> AppResult<usize> {
    let msg = serde_json::to_string(&[StepError {
        step: 0,
        label: "DARKCORE".into(),
        message: "Abgebrochen, weil DARKCORE beendet wurde".into(),
    }])
    .unwrap_or_else(|_| "[]".into());
    db.with(|c| {
        c.execute(
            "UPDATE cmd_runs SET status = 'failed', finished_at = ?1, errors = ?2 WHERE status = 'running'",
            params![now, msg],
        )
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn notify(t: &str) -> Step {
        Step::Notify { title: t.into(), message: String::new() }
    }

    fn input(name: &str, steps: Vec<Step>) -> ActionInput {
        ActionInput {
            name: name.into(),
            icon: "zap".into(),
            description: String::new(),
            steps,
            on_error: "stop".into(),
            enabled: true,
        }
    }

    #[test]
    fn create_update_and_delete() {
        let db = Database::open_in_memory().unwrap();
        let a = create_action(&db, input("Gaming starten", vec![notify("Los"), Step::Wait { seconds: 10 }])).unwrap();
        assert_eq!(a.steps.len(), 2);
        assert!(a.enabled);
        let a = update_action(&db, a.id, input("Gaming", vec![notify("Los")])).unwrap();
        assert_eq!(a.name, "Gaming");
        assert!(!set_action_enabled(&db, a.id, false).unwrap().enabled);
        delete_action(&db, a.id).unwrap();
        assert!(list_actions(&db).unwrap().is_empty());
    }

    #[test]
    fn rejects_invalid_actions() {
        let db = Database::open_in_memory().unwrap();
        assert!(create_action(&db, input("", vec![notify("x")])).is_err());
        assert!(create_action(&db, input("Leer", vec![])).is_err());
        assert!(create_action(&db, input("Zu viele", vec![notify("x"); MAX_STEPS + 1])).is_err());
        assert!(create_action(&db, input("Warten", vec![Step::Wait { seconds: MAX_WAIT_SECS + 1 }])).is_err());
        assert!(create_action(&db, input("Link", vec![Step::OpenUrl { url: "file:///C:/Windows".into() }])).is_err());
        assert!(create_action(&db, input("Timer", vec![Step::StartTimer { label: "x".into(), minutes: 0 }])).is_err());
        let vbs = Step::StartProgram { path: "C:\\x.vbs".into(), args: String::new(), approved_hash: None, approve: false };
        assert!(create_action(&db, input("VBS", vec![vbs])).is_err());
        let inject =
            Step::StartProgram { path: "C:\\x.exe".into(), args: "-a & calc".into(), approved_hash: None, approve: false };
        assert!(create_action(&db, input("Inject", vec![inject])).is_err());
    }

    #[test]
    fn blocks_loops_and_too_deep_nesting() {
        let db = Database::open_in_memory().unwrap();
        let a = create_action(&db, input("A", vec![notify("a")])).unwrap();
        let b = create_action(&db, input("B", vec![Step::RunAction { action_id: a.id }])).unwrap();
        let c = create_action(&db, input("C", vec![Step::RunAction { action_id: b.id }])).unwrap();
        // A → C würde einen Kreis bilden (C → B → A → C)
        assert!(update_action(&db, a.id, input("A", vec![Step::RunAction { action_id: c.id }])).is_err());
        // Selbstaufruf
        assert!(update_action(&db, a.id, input("A", vec![Step::RunAction { action_id: a.id }])).is_err());
        // D → C → B → A = 4 Ebenen → zu tief
        assert!(create_action(&db, input("D", vec![Step::RunAction { action_id: c.id }])).is_err());
        // B kann nicht gelöscht werden, solange C es benutzt
        assert!(delete_action(&db, b.id).is_err());
    }

    #[test]
    fn scripts_need_a_fresh_approval_bound_to_their_content() {
        let db = Database::open_in_memory().unwrap();
        let dir = std::env::temp_dir().join(format!("dc-cmd-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let script = dir.join("start.ps1");
        std::fs::write(&script, "Write-Host hallo").unwrap();
        let path = script.display().to_string();
        let step = |approve: bool, hash: Option<String>| Step::StartProgram {
            path: path.clone(),
            args: String::new(),
            approved_hash: hash,
            approve,
        };

        // Ohne Freigabe gespeichert → nicht freigegeben
        let a = create_action(&db, input("Skript", vec![step(false, None)])).unwrap();
        assert_eq!(script_approval(&a.steps[0]), ScriptApproval::Missing);
        // Ein mitgeschickter, erfundener Fingerabdruck zählt nicht
        let a = update_action(&db, a.id, input("Skript", vec![step(false, Some("abc".into()))])).unwrap();
        assert_eq!(script_approval(&a.steps[0]), ScriptApproval::Missing);
        // Ausdrückliche Freigabe
        let a = update_action(&db, a.id, input("Skript", vec![step(true, None)])).unwrap();
        assert_eq!(script_approval(&a.steps[0]), ScriptApproval::Approved);
        // Erneut speichern ohne Änderung → Freigabe bleibt
        let hash = match &a.steps[0] {
            Step::StartProgram { approved_hash, .. } => approved_hash.clone(),
            _ => None,
        };
        let a = update_action(&db, a.id, input("Skript 2", vec![step(false, hash)])).unwrap();
        assert_eq!(script_approval(&a.steps[0]), ScriptApproval::Approved);
        // Skript wird verändert → Freigabe ungültig
        std::fs::write(&script, "Remove-Item C:\\wichtig").unwrap();
        assert_eq!(script_approval(&a.steps[0]), ScriptApproval::Changed);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn triggers_are_validated_and_replaced() {
        let db = Database::open_in_memory().unwrap();
        let a = create_action(&db, input("A", vec![notify("a")])).unwrap();
        let game_id = crate::db::games::create(
            &db,
            crate::db::games::GameInput { name: "VALORANT".into(), ..Default::default() },
        )
        .unwrap();
        let t = |event: &str, scope: &str, game_id: Option<i64>, category: Option<&str>, min: i64| TriggerInput {
            event: event.into(),
            scope: scope.into(),
            game_id,
            category: category.map(String::from),
            min_minutes: min,
            enabled: true,
        };
        let saved = set_triggers(
            &db,
            a.id,
            vec![t("gameStart", "game", Some(game_id), None, 30), t("gameEnd", "any", None, None, 30)],
        )
        .unwrap();
        assert_eq!(saved.len(), 2);
        // Mindestspielzeit gilt nur für Spielende
        assert_eq!(saved[0].min_minutes, 0);
        assert_eq!(saved[1].min_minutes, 30);
        // Ersetzen statt anhängen
        assert_eq!(set_triggers(&db, a.id, vec![t("gameEnd", "category", None, Some("Shooter"), 0)]).unwrap().len(), 1);
        // Ungültige Eingaben
        assert!(set_triggers(&db, a.id, vec![t("gameStart", "game", None, None, 0)]).is_err());
        assert!(set_triggers(&db, a.id, vec![t("gameStart", "game", Some(999), None, 0)]).is_err());
        assert!(set_triggers(&db, a.id, vec![t("gameStart", "category", None, Some(" "), 0)]).is_err());
        assert!(set_triggers(&db, a.id, vec![t("sometimes", "any", None, None, 0)]).is_err());
        // Beim Löschen der Aktion verschwinden auch ihre Auslöser
        delete_action(&db, a.id).unwrap();
        assert!(list_triggers(&db, None).unwrap().is_empty());
    }

    #[test]
    fn history_keeps_only_the_latest_runs() {
        let db = Database::open_in_memory().unwrap();
        let a = create_action(&db, input("A", vec![notify("a")])).unwrap();
        for i in 0..(MAX_RUNS + 3) {
            let id = start_run(&db, &a, "manual", "", &format!("2026-11-23T10:00:{:02}Z", i % 60)).unwrap();
            finish_run(&db, id, "ok", 1, 1, &[], "2026-11-23T10:01:00Z").unwrap();
        }
        assert_eq!(list_runs(&db, None, 1000).unwrap().len() as i64, MAX_RUNS);
    }

    #[test]
    fn unfinished_runs_are_marked_after_restart() {
        let db = Database::open_in_memory().unwrap();
        let a = create_action(&db, input("A", vec![notify("a")])).unwrap();
        let id = start_run(&db, &a, "manual", "", "2026-11-23T10:00:00Z").unwrap();
        assert_eq!(mark_interrupted(&db, "2026-11-23T11:00:00Z").unwrap(), 1);
        let run = get_run(&db, id).unwrap();
        assert_eq!(run.status, "failed");
        assert_eq!(run.errors.len(), 1);
    }
}
