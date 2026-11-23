//! Commands des Moduls COMMAND (Aktionen verwalten, ausführen, Verlauf).

use crate::db::Database;
use crate::error::AppResult;
use crate::modules::command::model::{self, Action, ActionInput, Run, ScriptApproval, Trigger, TriggerInput};
use crate::modules::command::{ActiveRun, CommandRuntime};
use serde::Serialize;
use tauri::State;

/// Aktion für die Oberfläche: mit Freigabe-Stand jedes Schritts (nur bei Skripten relevant).
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActionDto {
    #[serde(flatten)]
    pub action: Action,
    pub script_approvals: Vec<ScriptApproval>,
    pub running: bool,
    pub triggers: Vec<Trigger>,
}

fn to_dto(action: Action, runtime: &CommandRuntime, triggers: &[Trigger]) -> ActionDto {
    ActionDto {
        script_approvals: action.steps.iter().map(model::script_approval).collect(),
        running: runtime.is_running(action.id),
        triggers: triggers.iter().filter(|t| t.action_id == action.id).cloned().collect(),
        action,
    }
}

fn dto(db: &Database, runtime: &CommandRuntime, action: Action) -> AppResult<ActionDto> {
    let triggers = model::list_triggers(db, Some(action.id))?;
    Ok(to_dto(action, runtime, &triggers))
}

#[tauri::command]
pub fn command_list_actions(db: State<'_, Database>, runtime: State<'_, CommandRuntime>) -> AppResult<Vec<ActionDto>> {
    let triggers = model::list_triggers(&db, None)?;
    Ok(model::list_actions(&db)?.into_iter().map(|a| to_dto(a, &runtime, &triggers)).collect())
}

#[tauri::command]
pub fn command_create_action(
    db: State<'_, Database>,
    runtime: State<'_, CommandRuntime>,
    input: ActionInput,
    triggers: Option<Vec<TriggerInput>>,
) -> AppResult<ActionDto> {
    // Auslöser zuerst prüfen, damit nicht nur die halbe Aktion gespeichert wird
    let triggers = triggers.map(|t| model::validate_triggers(&db, t)).transpose()?;
    let action = model::create_action(&db, input)?;
    if let Some(t) = triggers {
        model::set_triggers(&db, action.id, t)?;
    }
    dto(&db, &runtime, action)
}

#[tauri::command]
pub fn command_update_action(
    db: State<'_, Database>,
    runtime: State<'_, CommandRuntime>,
    id: i64,
    input: ActionInput,
    triggers: Option<Vec<TriggerInput>>,
) -> AppResult<ActionDto> {
    let triggers = triggers.map(|t| model::validate_triggers(&db, t)).transpose()?;
    let action = model::update_action(&db, id, input)?;
    if let Some(t) = triggers {
        model::set_triggers(&db, id, t)?;
    }
    dto(&db, &runtime, action)
}

#[tauri::command]
pub fn command_set_action_enabled(
    db: State<'_, Database>,
    runtime: State<'_, CommandRuntime>,
    id: i64,
    enabled: bool,
) -> AppResult<ActionDto> {
    let action = model::set_action_enabled(&db, id, enabled)?;
    dto(&db, &runtime, action)
}

#[tauri::command]
pub fn command_delete_action(db: State<'_, Database>, id: i64) -> AppResult<()> {
    model::delete_action(&db, id)
}

#[tauri::command]
pub fn command_run_action(runtime: State<'_, CommandRuntime>, id: i64) -> AppResult<i64> {
    runtime.start(id, "manual", "")
}

#[tauri::command]
pub fn command_cancel_run(runtime: State<'_, CommandRuntime>, run_id: i64) -> AppResult<()> {
    runtime.cancel(run_id)
}

#[tauri::command]
pub fn command_active_runs(runtime: State<'_, CommandRuntime>) -> Vec<ActiveRun> {
    runtime.active()
}

#[tauri::command]
pub fn command_list_runs(db: State<'_, Database>, action_id: Option<i64>, limit: Option<i64>) -> AppResult<Vec<Run>> {
    model::list_runs(&db, action_id, limit.unwrap_or(100))
}

#[tauri::command]
pub fn command_clear_runs(db: State<'_, Database>) -> AppResult<usize> {
    model::clear_runs(&db)
}
