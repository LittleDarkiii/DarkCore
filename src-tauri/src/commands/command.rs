//! Commands des Moduls COMMAND (Aktionen verwalten, ausführen, Verlauf).

use crate::db::Database;
use crate::error::AppResult;
use crate::modules::command::model::{self, Action, ActionInput, Run, ScriptApproval};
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
}

fn to_dto(action: Action, runtime: &CommandRuntime) -> ActionDto {
    ActionDto {
        script_approvals: action.steps.iter().map(model::script_approval).collect(),
        running: runtime.is_running(action.id),
        action,
    }
}

#[tauri::command]
pub fn command_list_actions(db: State<'_, Database>, runtime: State<'_, CommandRuntime>) -> AppResult<Vec<ActionDto>> {
    Ok(model::list_actions(&db)?.into_iter().map(|a| to_dto(a, &runtime)).collect())
}

#[tauri::command]
pub fn command_create_action(
    db: State<'_, Database>,
    runtime: State<'_, CommandRuntime>,
    input: ActionInput,
) -> AppResult<ActionDto> {
    Ok(to_dto(model::create_action(&db, input)?, &runtime))
}

#[tauri::command]
pub fn command_update_action(
    db: State<'_, Database>,
    runtime: State<'_, CommandRuntime>,
    id: i64,
    input: ActionInput,
) -> AppResult<ActionDto> {
    Ok(to_dto(model::update_action(&db, id, input)?, &runtime))
}

#[tauri::command]
pub fn command_set_action_enabled(
    db: State<'_, Database>,
    runtime: State<'_, CommandRuntime>,
    id: i64,
    enabled: bool,
) -> AppResult<ActionDto> {
    Ok(to_dto(model::set_action_enabled(&db, id, enabled)?, &runtime))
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
