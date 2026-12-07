//! Gaming Project Manager: Projekte, verknüpfte Spiele, Aufgaben und Ressourcen.

use super::project_extras::{self as extras, CheckInput, CheckItem};
use super::shortcuts::is_allowed_url;
use super::Database;
use crate::error::{AppError, AppResult};
use rusqlite::{params, OptionalExtension, Row};
use serde::{Deserialize, Serialize};

pub const KINDS: [&str; 4] = ["modding", "content", "dev", "other"];
pub const STATUSES: [&str; 4] = ["idea", "active", "paused", "done"];
pub const TASK_STATUSES: [&str; 3] = ["todo", "doing", "done"];
pub const PRIORITIES: [&str; 3] = ["low", "normal", "high"];
const MAX_TASKS: i64 = 500;
const MAX_RESOURCES: i64 = 50;
const MAX_NOTES: usize = 50_000;
const NOW: &str = "strftime('%Y-%m-%dT%H:%M:%SZ', 'now')";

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

fn one_of(value: &str, allowed: &[&str], field: &str) -> AppResult<String> {
    if allowed.contains(&value) {
        Ok(value.to_string())
    } else {
        Err(AppError::Invalid(trf!("Ungültige Angabe: {field}", "Invalid value: {field}")))
    }
}

/// #RRGGBB
fn color(value: &str) -> AppResult<String> {
    let v = value.trim();
    let ok = v.len() == 7 && v.starts_with('#') && v[1..].chars().all(|c| c.is_ascii_hexdigit());
    if ok {
        Ok(v.to_ascii_uppercase())
    } else {
        Err(AppError::Invalid(tr!("Ungültige Farbe", "Invalid color").into()))
    }
}

/// JJJJ-MM-TT mit gültigem Datum
fn day(value: &str) -> AppResult<String> {
    chrono::NaiveDate::parse_from_str(value.trim(), "%Y-%m-%d")
        .map(|d| d.format("%Y-%m-%d").to_string())
        .map_err(|_| AppError::Invalid(tr!("Ungültiges Datum", "Invalid date").into()))
}

// ── Projekte ─────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Project {
    pub id: i64,
    pub name: String,
    pub kind: String,
    pub status: String,
    pub color: String,
    pub description: String,
    pub notes: String,
    pub game_ids: Vec<i64>,
    pub created_at: String,
    pub updated_at: String,
    /// Projekt-Deadline (JJJJ-MM-TT)
    pub deadline: Option<String>,
    /// Im Archiv (fertige oder ruhende Projekte, aus der normalen Übersicht ausgeblendet)
    pub archived: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectInput {
    pub name: String,
    pub kind: String,
    pub status: String,
    pub color: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub game_ids: Vec<i64>,
    #[serde(default)]
    pub deadline: Option<String>,
}

/// Übersicht: Projekt + Zahlen für Karten und Widget.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectSummary {
    #[serde(flatten)]
    pub project: Project,
    pub tasks_todo: i64,
    pub tasks_doing: i64,
    pub tasks_done: i64,
    /// Offene Aufgaben mit überschrittenem Fälligkeitsdatum
    pub tasks_overdue: i64,
    /// Nächste fällige offene Aufgabe (Titel, Datum)
    pub next_due: Option<(String, String)>,
    pub resources: i64,
    pub milestones_total: i64,
    pub milestones_done: i64,
}

fn row_to_project(r: &Row) -> rusqlite::Result<Project> {
    Ok(Project {
        id: r.get(0)?,
        name: r.get(1)?,
        kind: r.get(2)?,
        status: r.get(3)?,
        color: r.get(4)?,
        description: r.get(5)?,
        notes: r.get(6)?,
        game_ids: Vec::new(),
        created_at: r.get(7)?,
        updated_at: r.get(8)?,
        deadline: r.get(9)?,
        archived: r.get::<_, i64>(10)? != 0,
    })
}

const PROJECT_COLS: &str = "id, name, kind, status, color, description, notes, created_at, updated_at, deadline, archived";

fn attach_games(db: &Database, mut p: Project) -> AppResult<Project> {
    p.game_ids = db.with(|c| {
        let mut stmt = c.prepare("SELECT game_id FROM prj_project_games WHERE project_id = ?1 ORDER BY game_id")?;
        let rows = stmt.query_map([p.id], |r| r.get(0))?;
        rows.collect()
    })?;
    Ok(p)
}

pub fn get(db: &Database, id: i64) -> AppResult<Project> {
    let p = db
        .with(|c| {
            c.query_row(&format!("SELECT {PROJECT_COLS} FROM prj_projects WHERE id = ?1"), [id], row_to_project)
                .optional()
        })?
        .ok_or_else(|| AppError::NotFound(trf!("Projekt #{id}", "Project #{id}")))?;
    attach_games(db, p)
}

/// Alle Projekte mit Kennzahlen (aktive zuerst, dann zuletzt bearbeitete).
pub fn list(db: &Database, today: &str) -> AppResult<Vec<ProjectSummary>> {
    let projects: Vec<Project> = db.with(|c| {
        let mut stmt = c.prepare(&format!(
            "SELECT {PROJECT_COLS} FROM prj_projects
             ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'idea' THEN 1 WHEN 'paused' THEN 2 ELSE 3 END, updated_at DESC, id DESC"
        ))?;
        let rows = stmt.query_map([], row_to_project)?;
        rows.collect()
    })?;
    projects
        .into_iter()
        .map(|p| {
            let p = attach_games(db, p)?;
            let (todo, doing, done, overdue, resources) = db.with(|c| {
                c.query_row(
                    "SELECT
                       (SELECT COUNT(*) FROM prj_tasks WHERE project_id = ?1 AND status = 'todo'),
                       (SELECT COUNT(*) FROM prj_tasks WHERE project_id = ?1 AND status = 'doing'),
                       (SELECT COUNT(*) FROM prj_tasks WHERE project_id = ?1 AND status = 'done'),
                       (SELECT COUNT(*) FROM prj_tasks WHERE project_id = ?1 AND status != 'done' AND due_date < ?2),
                       (SELECT COUNT(*) FROM prj_resources WHERE project_id = ?1)",
                    params![p.id, today],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
                )
            })?;
            let next_due = db.with(|c| {
                c.query_row(
                    "SELECT title, due_date FROM prj_tasks WHERE project_id = ?1 AND status != 'done' AND due_date IS NOT NULL
                     ORDER BY due_date, position LIMIT 1",
                    [p.id],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .optional()
            })?;
            let (milestones_total, milestones_done) = extras::milestone_counts(db, p.id)?;
            Ok(ProjectSummary {
                project: p,
                tasks_todo: todo,
                tasks_doing: doing,
                tasks_done: done,
                tasks_overdue: overdue,
                next_due,
                resources,
                milestones_total,
                milestones_done,
            })
        })
        .collect()
}

fn validate_project(db: &Database, input: ProjectInput) -> AppResult<ProjectInput> {
    let mut game_ids = input.game_ids;
    game_ids.sort_unstable();
    game_ids.dedup();
    if game_ids.len() > 50 {
        return Err(AppError::Invalid(tr!("Höchstens 50 Spiele pro Projekt", "No more than 50 games per project").into()));
    }
    for id in &game_ids {
        crate::db::games::get(db, *id).map_err(|_| AppError::Invalid(tr!("Ein gewähltes Spiel gibt es nicht mehr", "A selected game no longer exists").into()))?;
    }
    Ok(ProjectInput {
        name: text(&input.name, "Name", 1, 80)?,
        kind: one_of(&input.kind, &KINDS, tr!("Art", "Type"))?,
        status: one_of(&input.status, &STATUSES, tr!("Status", "Status"))?,
        color: color(&input.color)?,
        description: text(&input.description, tr!("Beschreibung", "Description"), 0, 500)?,
        game_ids,
        deadline: match input.deadline.as_deref().map(str::trim) {
            None | Some("") => None,
            Some(d) => Some(day(d)?),
        },
    })
}

fn set_games(c: &rusqlite::Connection, id: i64, game_ids: &[i64]) -> rusqlite::Result<()> {
    c.execute("DELETE FROM prj_project_games WHERE project_id = ?1", [id])?;
    for g in game_ids {
        c.execute("INSERT INTO prj_project_games (project_id, game_id) VALUES (?1, ?2)", [id, *g])?;
    }
    Ok(())
}

pub fn create(db: &Database, input: ProjectInput) -> AppResult<Project> {
    let p = validate_project(db, input)?;
    let id = db.with(|c| {
        let tx = c.unchecked_transaction()?;
        tx.execute(
            "INSERT INTO prj_projects (name, kind, status, color, description, deadline) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![p.name, p.kind, p.status, p.color, p.description, p.deadline],
        )?;
        let id = tx.last_insert_rowid();
        set_games(&tx, id, &p.game_ids)?;
        tx.commit()?;
        Ok(id)
    })?;
    get(db, id)
}

pub fn update(db: &Database, id: i64, input: ProjectInput) -> AppResult<Project> {
    get(db, id)?;
    let p = validate_project(db, input)?;
    db.with(|c| {
        let tx = c.unchecked_transaction()?;
        tx.execute(
            &format!(
                "UPDATE prj_projects SET name = ?2, kind = ?3, status = ?4, color = ?5, description = ?6, deadline = ?7,
                   updated_at = {NOW}
                 WHERE id = ?1"
            ),
            params![id, p.name, p.kind, p.status, p.color, p.description, p.deadline],
        )?;
        set_games(&tx, id, &p.game_ids)?;
        tx.commit()
    })?;
    get(db, id)
}

pub fn set_notes(db: &Database, id: i64, notes: &str) -> AppResult<()> {
    if notes.chars().count() > MAX_NOTES {
        return Err(AppError::Invalid(tr!("Die Notizen sind zu lang", "The notes are too long").into()));
    }
    let n = db.with(|c| {
        c.execute(&format!("UPDATE prj_projects SET notes = ?2, updated_at = {NOW} WHERE id = ?1"), params![id, notes])
    })?;
    if n == 0 {
        return Err(AppError::NotFound(trf!("Projekt #{id}", "Project #{id}")));
    }
    Ok(())
}

/// Ins Archiv verschieben bzw. zurückholen.
pub fn set_archived(db: &Database, id: i64, archived: bool) -> AppResult<Project> {
    let n = db.with(|c| {
        c.execute(&format!("UPDATE prj_projects SET archived = ?2, updated_at = {NOW} WHERE id = ?1"), params![id, archived as i64])
    })?;
    if n == 0 {
        return Err(AppError::NotFound(trf!("Projekt #{id}", "Project #{id}")));
    }
    get(db, id)
}

pub fn delete(db: &Database, id: i64) -> AppResult<()> {
    let n = db.with(|c| c.execute("DELETE FROM prj_projects WHERE id = ?1", [id]))?;
    if n == 0 {
        return Err(AppError::NotFound(trf!("Projekt #{id}", "Project #{id}")));
    }
    Ok(())
}

fn touch(db: &Database, project_id: i64) -> AppResult<()> {
    db.with(|c| c.execute(&format!("UPDATE prj_projects SET updated_at = {NOW} WHERE id = ?1"), [project_id]))?;
    Ok(())
}

// ── Aufgaben ─────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Task {
    pub id: i64,
    pub project_id: i64,
    pub title: String,
    pub details: String,
    pub status: String,
    pub priority: String,
    pub due_date: Option<String>,
    pub position: i64,
    pub created_at: String,
    pub completed_at: Option<String>,
    /// IDs der Labels
    pub labels: Vec<i64>,
    /// Checkliste (Unteraufgaben)
    pub checklist: Vec<CheckItem>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskInput {
    pub title: String,
    #[serde(default)]
    pub details: String,
    pub status: String,
    pub priority: String,
    #[serde(default)]
    pub due_date: Option<String>,
    /// `None` = unverändert lassen
    #[serde(default)]
    pub labels: Option<Vec<i64>>,
    /// `None` = unverändert lassen
    #[serde(default)]
    pub checklist: Option<Vec<CheckInput>>,
}

fn row_to_task(r: &Row) -> rusqlite::Result<Task> {
    Ok(Task {
        id: r.get(0)?,
        project_id: r.get(1)?,
        title: r.get(2)?,
        details: r.get(3)?,
        status: r.get(4)?,
        priority: r.get(5)?,
        due_date: r.get(6)?,
        position: r.get(7)?,
        created_at: r.get(8)?,
        completed_at: r.get(9)?,
        labels: Vec::new(),
        checklist: Vec::new(),
    })
}

const TASK_COLS: &str = "id, project_id, title, details, status, priority, due_date, position, created_at, completed_at";

pub fn tasks(db: &Database, project_id: i64) -> AppResult<Vec<Task>> {
    let mut list: Vec<Task> = db.with(|c| {
        let mut stmt =
            c.prepare(&format!("SELECT {TASK_COLS} FROM prj_tasks WHERE project_id = ?1 ORDER BY status, position, id"))?;
        let rows = stmt.query_map([project_id], row_to_task)?;
        rows.collect()
    })?;
    extras::attach(db, project_id, &mut list)?;
    Ok(list)
}

fn get_task(db: &Database, id: i64) -> AppResult<Task> {
    let t = db
        .with(|c| c.query_row(&format!("SELECT {TASK_COLS} FROM prj_tasks WHERE id = ?1"), [id], row_to_task).optional())?
        .ok_or_else(|| AppError::NotFound(trf!("Aufgabe #{id}", "Task #{id}")))?;
    let mut one = [t];
    extras::attach(db, one[0].project_id, &mut one)?;
    let [t] = one;
    Ok(t)
}

fn validate_task(db: &Database, project_id: i64, input: TaskInput) -> AppResult<TaskInput> {
    Ok(TaskInput {
        labels: match &input.labels {
            Some(ids) => Some(extras::validate_labels(db, project_id, ids)?),
            None => None,
        },
        checklist: match &input.checklist {
            Some(items) => Some(extras::validate_checklist(items)?),
            None => None,
        },
        title: text(&input.title, tr!("Aufgabe", "Task"), 1, 200)?,
        details: text(&input.details, tr!("Details", "Details"), 0, 2000)?,
        status: one_of(&input.status, &TASK_STATUSES, tr!("Spalte", "Column"))?,
        priority: one_of(&input.priority, &PRIORITIES, tr!("Priorität", "Priority"))?,
        due_date: match input.due_date.as_deref().map(str::trim) {
            None | Some("") => None,
            Some(d) => Some(day(d)?),
        },
    })
}

pub fn create_task(db: &Database, project_id: i64, input: TaskInput) -> AppResult<Task> {
    get(db, project_id)?;
    let t = validate_task(db, project_id, input)?;
    let count: i64 = db.with(|c| c.query_row("SELECT COUNT(*) FROM prj_tasks WHERE project_id = ?1", [project_id], |r| r.get(0)))?;
    if count >= MAX_TASKS {
        return Err(AppError::Invalid(trf!("Höchstens {MAX_TASKS} Aufgaben pro Projekt", "No more than {MAX_TASKS} tasks per project")));
    }
    let id = db.with(|c| {
        c.execute(
            &format!(
                "INSERT INTO prj_tasks (project_id, title, details, status, priority, due_date, position, completed_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6,
                   (SELECT COALESCE(MAX(position), 0) + 1 FROM prj_tasks WHERE project_id = ?1 AND status = ?4),
                   CASE WHEN ?4 = 'done' THEN {NOW} END)"
            ),
            params![project_id, t.title, t.details, t.status, t.priority, t.due_date],
        )?;
        Ok(c.last_insert_rowid())
    })?;
    extras::set_task_extras(db, id, t.labels.as_deref(), t.checklist.as_deref())?;
    touch(db, project_id)?;
    get_task(db, id)
}

pub fn update_task(db: &Database, id: i64, input: TaskInput) -> AppResult<Task> {
    let old = get_task(db, id)?;
    let t = validate_task(db, old.project_id, input)?;
    db.with(|c| {
        c.execute(
            &format!(
                "UPDATE prj_tasks SET title = ?2, details = ?3, priority = ?4, due_date = ?5, status = ?6,
                   position = CASE WHEN status = ?6 THEN position
                              ELSE (SELECT COALESCE(MAX(position), 0) + 1 FROM prj_tasks WHERE project_id = ?7 AND status = ?6) END,
                   completed_at = CASE WHEN ?6 = 'done' THEN COALESCE(completed_at, {NOW}) END
                 WHERE id = ?1"
            ),
            params![id, t.title, t.details, t.priority, t.due_date, t.status, old.project_id],
        )
    })?;
    extras::set_task_extras(db, id, t.labels.as_deref(), t.checklist.as_deref())?;
    touch(db, old.project_id)?;
    get_task(db, id)
}

/// Spalte einer Aufgabe neu ordnen: `ids` = alle Aufgaben dieser Spalte in neuer Reihenfolge.
/// Aufgaben aus anderen Spalten wechseln dabei in diese Spalte (Ziehen & Ablegen).
pub fn arrange_tasks(db: &Database, project_id: i64, status: &str, ids: &[i64]) -> AppResult<Vec<Task>> {
    get(db, project_id)?;
    let status = one_of(status, &TASK_STATUSES, tr!("Spalte", "Column"))?;
    db.with(|c| {
        let tx = c.unchecked_transaction()?;
        for (pos, id) in ids.iter().enumerate() {
            tx.execute(
                &format!(
                    "UPDATE prj_tasks SET status = ?3, position = ?4,
                       completed_at = CASE WHEN ?3 = 'done' THEN COALESCE(completed_at, {NOW}) END
                     WHERE id = ?1 AND project_id = ?2"
                ),
                params![id, project_id, status, pos as i64 + 1],
            )?;
        }
        tx.commit()
    })?;
    touch(db, project_id)?;
    tasks(db, project_id)
}

pub fn delete_task(db: &Database, id: i64) -> AppResult<()> {
    let t = get_task(db, id)?;
    db.with(|c| c.execute("DELETE FROM prj_tasks WHERE id = ?1", [id]))?;
    touch(db, t.project_id)
}

// ── Ressourcen ───────────────────────────────────────────────

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Resource {
    pub id: i64,
    pub project_id: i64,
    /// "folder" | "file" | "url"
    pub kind: String,
    pub label: String,
    pub target: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResourceInput {
    pub kind: String,
    #[serde(default)]
    pub label: String,
    pub target: String,
}

pub fn resources(db: &Database, project_id: i64) -> AppResult<Vec<Resource>> {
    db.with(|c| {
        let mut stmt = c.prepare(
            "SELECT id, project_id, kind, label, target FROM prj_resources WHERE project_id = ?1 ORDER BY position, id",
        )?;
        let rows = stmt.query_map([project_id], |r| {
            Ok(Resource { id: r.get(0)?, project_id: r.get(1)?, kind: r.get(2)?, label: r.get(3)?, target: r.get(4)? })
        })?;
        rows.collect()
    })
}

pub fn get_resource(db: &Database, id: i64) -> AppResult<Resource> {
    db.with(|c| {
        c.query_row("SELECT id, project_id, kind, label, target FROM prj_resources WHERE id = ?1", [id], |r| {
            Ok(Resource { id: r.get(0)?, project_id: r.get(1)?, kind: r.get(2)?, label: r.get(3)?, target: r.get(4)? })
        })
        .optional()
    })?
    .ok_or_else(|| AppError::NotFound(trf!("Eintrag #{id}", "Item #{id}")))
}

pub fn add_resource(db: &Database, project_id: i64, input: ResourceInput) -> AppResult<Resource> {
    get(db, project_id)?;
    let kind = one_of(&input.kind, &["folder", "file", "url"], tr!("Art", "Type"))?;
    let target = text(input.target.trim_matches('"'), "Ziel", 1, 1000)?;
    if target.contains(['"', '\n', '\r']) {
        return Err(AppError::Invalid(tr!("Das Ziel enthält ungültige Zeichen", "The target contains invalid characters").into()));
    }
    if kind == "url" && !is_allowed_url(&target) {
        return Err(AppError::Invalid(tr!("Erlaubt sind https://, http:// und Launcher-Links wie steam://", "Allowed are https://, http:// and launcher links like steam://").into()));
    }
    let fallback = if kind == "url" {
        target.clone()
    } else {
        std::path::Path::new(&target).file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or(target.clone())
    };
    let label = text(&input.label, "Name", 0, 80)?;
    let label = if label.is_empty() { fallback.chars().take(80).collect() } else { label };
    let count: i64 =
        db.with(|c| c.query_row("SELECT COUNT(*) FROM prj_resources WHERE project_id = ?1", [project_id], |r| r.get(0)))?;
    if count >= MAX_RESOURCES {
        return Err(AppError::Invalid(trf!("Höchstens {MAX_RESOURCES} Einträge pro Projekt", "No more than {MAX_RESOURCES} items per project")));
    }
    let id = db.with(|c| {
        c.execute(
            "INSERT INTO prj_resources (project_id, kind, label, target, position)
             VALUES (?1, ?2, ?3, ?4, (SELECT COALESCE(MAX(position), 0) + 1 FROM prj_resources WHERE project_id = ?1))",
            params![project_id, kind, label, target],
        )?;
        Ok(c.last_insert_rowid())
    })?;
    touch(db, project_id)?;
    get_resource(db, id)
}

pub fn delete_resource(db: &Database, id: i64) -> AppResult<()> {
    let r = get_resource(db, id)?;
    db.with(|c| c.execute("DELETE FROM prj_resources WHERE id = ?1", [id]))?;
    touch(db, r.project_id)
}

/// Projekte, die mit einem Spiel verknüpft sind (für das Spielprofil).
pub fn for_game(db: &Database, game_id: i64, today: &str) -> AppResult<Vec<ProjectSummary>> {
    Ok(list(db, today)?.into_iter().filter(|s| s.project.game_ids.contains(&game_id)).collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::games::{self, GameInput};

    fn input(name: &str, game_ids: Vec<i64>) -> ProjectInput {
        ProjectInput {
            name: name.into(),
            kind: "modding".into(),
            status: "active".into(),
            color: "#e04444".into(),
            description: String::new(),
            game_ids,
            deadline: None,
        }
    }

    fn task(title: &str, status: &str, due: Option<&str>) -> TaskInput {
        TaskInput {
            title: title.into(),
            details: String::new(),
            status: status.into(),
            priority: "normal".into(),
            due_date: due.map(String::from),
            labels: None,
            checklist: None,
        }
    }

    #[test]
    fn projects_with_games_tasks_and_resources() {
        let db = Database::open_in_memory().unwrap();
        let g = games::create(&db, GameInput { name: "Skyrim".into(), ..Default::default() }).unwrap();
        let p = create(&db, input("Texturen-Mod", vec![g, g])).unwrap();
        assert_eq!(p.game_ids, vec![g]);
        assert_eq!(p.color, "#E04444");

        create_task(&db, p.id, task("Texturen sammeln", "todo", Some("2026-11-20"))).unwrap();
        create_task(&db, p.id, task("Testen", "doing", Some("2026-12-01"))).unwrap();
        create_task(&db, p.id, task("Idee", "done", None)).unwrap();
        add_resource(&db, p.id, ResourceInput { kind: "url".into(), label: String::new(), target: "https://www.nexusmods.com".into() })
            .unwrap();

        let s = &list(&db, "2026-11-23").unwrap()[0];
        assert_eq!((s.tasks_todo, s.tasks_doing, s.tasks_done, s.tasks_overdue, s.resources), (1, 1, 1, 1, 1));
        assert_eq!(s.next_due, Some(("Texturen sammeln".into(), "2026-11-20".into())));
        assert_eq!(for_game(&db, g, "2026-11-23").unwrap().len(), 1);

        // Spiel löschen → Verknüpfung weg, Projekt bleibt
        games::delete(&db, g).unwrap();
        assert!(get(&db, p.id).unwrap().game_ids.is_empty());
        // Projekt löschen → Aufgaben und Ressourcen weg
        delete(&db, p.id).unwrap();
        assert!(tasks(&db, p.id).unwrap().is_empty());
        assert!(resources(&db, p.id).unwrap().is_empty());
    }

    #[test]
    fn board_moves_and_orders_tasks() {
        let db = Database::open_in_memory().unwrap();
        let p = create(&db, input("P", vec![])).unwrap();
        let a = create_task(&db, p.id, task("A", "todo", None)).unwrap();
        let b = create_task(&db, p.id, task("B", "todo", None)).unwrap();
        let c = create_task(&db, p.id, task("C", "doing", None)).unwrap();
        assert_eq!((a.position, b.position), (1, 2));
        // C nach „Erledigt“ ziehen, A davor
        let all = arrange_tasks(&db, p.id, "done", &[a.id, c.id]).unwrap();
        let done: Vec<_> = all.iter().filter(|t| t.status == "done").map(|t| t.title.as_str()).collect();
        assert_eq!(done, vec!["A", "C"]);
        assert!(all.iter().filter(|t| t.status == "done").all(|t| t.completed_at.is_some()));
        // Zurück nach „Offen“ → kein Erledigt-Zeitpunkt mehr
        let back = update_task(&db, c.id, task("C", "todo", None)).unwrap();
        assert!(back.completed_at.is_none());
        assert!(back.position > get_task(&db, b.id).unwrap().position); // hinter B
        // Fremde Aufgaben-IDs werden ignoriert
        let other = create(&db, input("Q", vec![])).unwrap();
        arrange_tasks(&db, other.id, "doing", &[b.id]).unwrap();
        assert_eq!(get_task(&db, b.id).unwrap().status, "todo");
    }

    #[test]
    fn invalid_input_is_rejected() {
        let db = Database::open_in_memory().unwrap();
        assert!(create(&db, input(" ", vec![])).is_err());
        assert!(create(&db, ProjectInput { color: "rot".into(), ..input("P", vec![]) }).is_err());
        assert!(create(&db, ProjectInput { kind: "server".into(), ..input("P", vec![]) }).is_err());
        assert!(create(&db, input("P", vec![999])).is_err());
        let p = create(&db, input("P", vec![])).unwrap();
        assert!(create_task(&db, p.id, task("", "todo", None)).is_err());
        assert!(create_task(&db, p.id, task("X", "later", None)).is_err());
        assert!(create_task(&db, p.id, task("X", "todo", Some("31.12.2026"))).is_err());
        assert!(create_task(&db, p.id, task("X", "todo", Some("2026-02-30"))).is_err());
        let url = |t: &str| ResourceInput { kind: "url".into(), label: String::new(), target: t.into() };
        assert!(add_resource(&db, p.id, url("file:///C:/Windows")).is_err());
        assert!(add_resource(&db, p.id, ResourceInput { kind: "app".into(), label: String::new(), target: "x".into() }).is_err());
        let f = add_resource(&db, p.id, ResourceInput { kind: "folder".into(), label: String::new(), target: "C:\\Mods\\Skyrim".into() })
            .unwrap();
        assert_eq!(f.label, "Skyrim");
        assert!(set_notes(&db, p.id, &"x".repeat(MAX_NOTES + 1)).is_err());
    }

    #[test]
    fn deadline_archive_milestones_labels_and_checklists() {
        use crate::db::project_extras::{
            create_label, create_milestone, delete_label, milestones, update_milestone, LabelInput, MilestoneInput,
        };
        let db = Database::open_in_memory().unwrap();
        let p = create(&db, ProjectInput { deadline: Some("2027-03-01".into()), ..input("Mod", vec![]) }).unwrap();
        assert_eq!(p.deadline.as_deref(), Some("2027-03-01"));
        assert!(!p.archived);
        assert!(set_archived(&db, p.id, true).unwrap().archived);
        assert!(create(&db, ProjectInput { deadline: Some("morgen".into()), ..input("X", vec![]) }).is_err());

        // Meilensteine: sortiert nach Datum, Zähler in der Übersicht
        create_milestone(&db, p.id, MilestoneInput { title: "Beta".into(), due_date: Some("2027-02-01".into()), done: false }).unwrap();
        let alpha = create_milestone(&db, p.id, MilestoneInput { title: "Alpha".into(), due_date: Some("2027-01-01".into()), done: false }).unwrap();
        update_milestone(&db, alpha.id, MilestoneInput { title: "Alpha".into(), due_date: Some("2027-01-01".into()), done: true }).unwrap();
        assert_eq!(milestones(&db, p.id).unwrap().iter().map(|m| m.title.as_str()).collect::<Vec<_>>(), vec!["Alpha", "Beta"]);
        let s = &list(&db, "2026-12-07").unwrap()[0];
        assert_eq!((s.milestones_total, s.milestones_done), (2, 1));

        // Labels: pro Projekt eindeutig
        let bug = create_label(&db, p.id, LabelInput { name: "Bug".into(), color: "#e04444".into() }).unwrap();
        assert!(create_label(&db, p.id, LabelInput { name: "bug".into(), color: "#000000".into() }).is_err());
        let other = create(&db, input("Anderes", vec![])).unwrap();
        let foreign = create_label(&db, other.id, LabelInput { name: "Fremd".into(), color: "#000000".into() }).unwrap();

        // Aufgabe mit Labels und Checkliste
        let mut t = task("Texturen", "todo", None);
        t.labels = Some(vec![bug.id, bug.id]);
        t.checklist = Some(vec![
            CheckInput { text: "Holz".into(), done: true },
            CheckInput { text: "  ".into(), done: false },
            CheckInput { text: "Stein".into(), done: false },
        ]);
        let created = create_task(&db, p.id, t).unwrap();
        assert_eq!(created.labels, vec![bug.id]);
        assert_eq!(created.checklist.iter().map(|c| (c.text.as_str(), c.done)).collect::<Vec<_>>(), vec![("Holz", true), ("Stein", false)]);
        // Fremdes Label → abgelehnt
        let mut bad = task("X", "todo", None);
        bad.labels = Some(vec![foreign.id]);
        assert!(create_task(&db, p.id, bad).is_err());
        // Ohne Angaben bleiben Labels und Checkliste beim Bearbeiten erhalten
        let kept = update_task(&db, created.id, task("Texturen 2", "doing", None)).unwrap();
        assert_eq!((kept.labels.len(), kept.checklist.len()), (1, 2));
        assert_eq!(tasks(&db, p.id).unwrap()[0].checklist.len(), 2);
        // Label löschen → verschwindet von der Aufgabe
        delete_label(&db, bug.id).unwrap();
        assert!(tasks(&db, p.id).unwrap()[0].labels.is_empty());
        // Projekt löschen → alles weg
        delete(&db, p.id).unwrap();
        assert!(milestones(&db, p.id).unwrap().is_empty());
    }
}
