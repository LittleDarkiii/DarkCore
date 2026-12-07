//! Commands des Gaming Project Managers.

use crate::db::project_extras::{self as extras, Label, LabelInput, Milestone, MilestoneInput};
use crate::db::projects::{self, Project, ProjectInput, ProjectSummary, Resource, ResourceInput, Task, TaskInput};
use crate::db::Database;
use crate::error::{AppError, AppResult};
use crate::launcher;
use crate::modules::command::model::{list_actions, Step};
use serde::Serialize;
use std::path::Path;
use tauri::State;

/// Ressourcen dieser Typen werden nicht gestartet, sondern nur im Explorer gezeigt (Sicherheit).
const REVEAL_ONLY: [&str; 18] = [
    "exe", "bat", "cmd", "ps1", "vbs", "vbe", "js", "jse", "wsf", "wsh", "hta", "scr", "pif", "com", "reg", "msi",
    "lnk", "cpl",
];
/// So viele Ordner/Links öffnet „Projekt öffnen“ höchstens auf einmal.
const MAX_OPEN: usize = 10;

fn today() -> String {
    chrono::Local::now().date_naive().format("%Y-%m-%d").to_string()
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectDetail {
    pub project: Project,
    pub tasks: Vec<Task>,
    pub resources: Vec<Resource>,
    pub milestones: Vec<Milestone>,
    pub labels: Vec<Label>,
}

fn detail(db: &Database, id: i64) -> AppResult<ProjectDetail> {
    Ok(ProjectDetail {
        project: projects::get(db, id)?,
        tasks: projects::tasks(db, id)?,
        resources: projects::resources(db, id)?,
        milestones: extras::milestones(db, id)?,
        labels: extras::labels(db, id)?,
    })
}

#[tauri::command]
pub fn project_set_archived(db: State<'_, Database>, id: i64, archived: bool) -> AppResult<Project> {
    projects::set_archived(&db, id, archived)
}

#[tauri::command]
pub fn milestone_create(db: State<'_, Database>, project_id: i64, input: MilestoneInput) -> AppResult<Milestone> {
    extras::create_milestone(&db, project_id, input)
}

#[tauri::command]
pub fn milestone_update(db: State<'_, Database>, id: i64, input: MilestoneInput) -> AppResult<Milestone> {
    extras::update_milestone(&db, id, input)
}

#[tauri::command]
pub fn milestone_delete(db: State<'_, Database>, id: i64) -> AppResult<()> {
    extras::delete_milestone(&db, id)
}

#[tauri::command]
pub fn label_create(db: State<'_, Database>, project_id: i64, input: LabelInput) -> AppResult<Label> {
    extras::create_label(&db, project_id, input)
}

#[tauri::command]
pub fn label_update(db: State<'_, Database>, id: i64, input: LabelInput) -> AppResult<Label> {
    extras::update_label(&db, id, input)
}

#[tauri::command]
pub fn label_delete(db: State<'_, Database>, id: i64) -> AppResult<()> {
    extras::delete_label(&db, id)
}

#[tauri::command]
pub fn projects_list(db: State<'_, Database>) -> AppResult<Vec<ProjectSummary>> {
    projects::list(&db, &today())
}

#[tauri::command]
pub fn projects_for_game(db: State<'_, Database>, game_id: i64) -> AppResult<Vec<ProjectSummary>> {
    projects::for_game(&db, game_id, &today())
}

#[tauri::command]
pub fn project_get(db: State<'_, Database>, id: i64) -> AppResult<ProjectDetail> {
    detail(&db, id)
}

#[tauri::command]
pub fn project_create(db: State<'_, Database>, input: ProjectInput) -> AppResult<Project> {
    projects::create(&db, input)
}

#[tauri::command]
pub fn project_update(db: State<'_, Database>, id: i64, input: ProjectInput) -> AppResult<Project> {
    projects::update(&db, id, input)
}

#[tauri::command]
pub fn project_set_notes(db: State<'_, Database>, id: i64, notes: String) -> AppResult<()> {
    projects::set_notes(&db, id, &notes)
}

/// Löschen ist gesperrt, solange eine COMMAND-Aktion das Projekt öffnet.
#[tauri::command]
pub fn project_delete(db: State<'_, Database>, id: i64) -> AppResult<()> {
    let users: Vec<String> = list_actions(&db)?
        .into_iter()
        .filter(|a| a.steps.contains(&Step::OpenProject { project_id: id }))
        .map(|a| a.name)
        .collect();
    if !users.is_empty() {
        return Err(AppError::Invalid(trf!("Dieses Projekt wird noch von COMMAND-Aktionen geöffnet: {}. Bitte dort zuerst entfernen.", "This project is still opened by COMMAND actions: {}. Please remove it there first.",
            users.join(", ")
        )));
    }
    projects::delete(&db, id)
}

#[tauri::command]
pub fn task_create(db: State<'_, Database>, project_id: i64, input: TaskInput) -> AppResult<Task> {
    projects::create_task(&db, project_id, input)
}

#[tauri::command]
pub fn task_update(db: State<'_, Database>, id: i64, input: TaskInput) -> AppResult<Task> {
    projects::update_task(&db, id, input)
}

#[tauri::command]
pub fn task_arrange(db: State<'_, Database>, project_id: i64, status: String, ids: Vec<i64>) -> AppResult<Vec<Task>> {
    projects::arrange_tasks(&db, project_id, &status, &ids)
}

#[tauri::command]
pub fn task_delete(db: State<'_, Database>, id: i64) -> AppResult<()> {
    projects::delete_task(&db, id)
}

#[tauri::command]
pub fn resource_add(db: State<'_, Database>, project_id: i64, input: ResourceInput) -> AppResult<Resource> {
    projects::add_resource(&db, project_id, input)
}

#[tauri::command]
pub fn resource_delete(db: State<'_, Database>, id: i64) -> AppResult<()> {
    projects::delete_resource(&db, id)
}

/// Öffnet einen Eintrag. Programme und Skripte werden nie gestartet, nur im Explorer markiert.
pub fn open_resource(r: &Resource) -> AppResult<()> {
    match r.kind.as_str() {
        "folder" => launcher::open_folder(Path::new(&r.target)),
        "url" => launcher::open_url(&r.target),
        _ => {
            let path = Path::new(&r.target);
            let ext = path.extension().map(|e| e.to_string_lossy().to_ascii_lowercase()).unwrap_or_default();
            if REVEAL_ONLY.contains(&ext.as_str()) {
                launcher::reveal_file(path)
            } else {
                launcher::open_file(path)
            }
        }
    }
}

/// Link aus den Projektnotizen öffnen (nur http/https).
#[tauri::command]
pub fn project_open_link(url: String) -> AppResult<()> {
    let u = url.trim();
    if !(u.starts_with("https://") || u.starts_with("http://")) {
        return Err(AppError::Invalid(tr!("In Notizen lassen sich nur Web-Links öffnen", "Only web links can be opened from notes").into()));
    }
    launcher::open_url(u)
}

#[tauri::command]
pub fn resource_open(db: State<'_, Database>, id: i64) -> AppResult<()> {
    open_resource(&projects::get_resource(&db, id)?)
}

/// „Projekt öffnen“: alle Ordner und Links eines Projekts öffnen (auch für COMMAND).
/// Gibt die Anzahl geöffneter Einträge zurück.
pub fn open_project(db: &Database, id: i64) -> AppResult<usize> {
    let project = projects::get(db, id)?;
    let list: Vec<Resource> =
        projects::resources(db, id)?.into_iter().filter(|r| r.kind != "file").take(MAX_OPEN).collect();
    if list.is_empty() {
        return Err(AppError::Invalid(trf!("„{}“ hat noch keine Ordner oder Links", "“{}” has no folders or links yet", project.name)));
    }
    let mut opened = 0;
    let mut last_error = None;
    for r in &list {
        match open_resource(r) {
            Ok(()) => opened += 1,
            Err(e) => last_error = Some(e),
        }
    }
    match (opened, last_error) {
        (0, Some(e)) => Err(e),
        _ => Ok(opened),
    }
}

#[tauri::command]
pub fn project_open(db: State<'_, Database>, id: i64) -> AppResult<usize> {
    open_project(&db, id)
}
