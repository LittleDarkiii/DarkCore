//! Project Manager 2: Meilensteine, Labels und Checklisten (Unteraufgaben).

use super::projects::{self, Task};
use super::Database;
use crate::error::{AppError, AppResult};
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

const MAX_MILESTONES: i64 = 30;
const MAX_LABELS: i64 = 20;
const MAX_CHECKS: usize = 30;

fn text(value: &str, field: &str, max: usize) -> AppResult<String> {
    let v = value.trim().to_string();
    let len = v.chars().count();
    if len == 0 || len > max {
        return Err(AppError::Invalid(trf!("{field}: 1–{max} Zeichen", "{field}: 1–{max} characters")));
    }
    Ok(v)
}

fn day(value: Option<&str>) -> AppResult<Option<String>> {
    match value.map(str::trim) {
        None | Some("") => Ok(None),
        Some(d) => chrono::NaiveDate::parse_from_str(d, "%Y-%m-%d")
            .map(|d| Some(d.format("%Y-%m-%d").to_string()))
            .map_err(|_| AppError::Invalid(tr!("Ungültiges Datum", "Invalid date").into())),
    }
}

fn color(value: &str) -> AppResult<String> {
    let v = value.trim();
    if v.len() == 7 && v.starts_with('#') && v[1..].chars().all(|c| c.is_ascii_hexdigit()) {
        Ok(v.to_ascii_uppercase())
    } else {
        Err(AppError::Invalid(tr!("Ungültige Farbe", "Invalid color").into()))
    }
}

fn touch(db: &Database, project_id: i64) -> AppResult<()> {
    db.with(|c| c.execute("UPDATE prj_projects SET updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE id = ?1", [project_id]))?;
    Ok(())
}

// ── Meilensteine ─────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Milestone {
    pub id: i64,
    pub project_id: i64,
    pub title: String,
    pub due_date: Option<String>,
    pub done: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MilestoneInput {
    pub title: String,
    #[serde(default)]
    pub due_date: Option<String>,
    #[serde(default)]
    pub done: bool,
}

pub fn milestones(db: &Database, project_id: i64) -> AppResult<Vec<Milestone>> {
    db.with(|c| {
        // Nach Datum (ohne Datum zuletzt), dann Reihenfolge
        let mut stmt = c.prepare(
            "SELECT id, project_id, title, due_date, done FROM prj_milestones WHERE project_id = ?1
             ORDER BY due_date IS NULL, due_date, position, id",
        )?;
        let rows = stmt.query_map([project_id], |r| {
            Ok(Milestone { id: r.get(0)?, project_id: r.get(1)?, title: r.get(2)?, due_date: r.get(3)?, done: r.get::<_, i64>(4)? != 0 })
        })?;
        rows.collect()
    })
}

fn get_milestone(db: &Database, id: i64) -> AppResult<Milestone> {
    db.with(|c| {
        c.query_row("SELECT id, project_id, title, due_date, done FROM prj_milestones WHERE id = ?1", [id], |r| {
            Ok(Milestone { id: r.get(0)?, project_id: r.get(1)?, title: r.get(2)?, due_date: r.get(3)?, done: r.get::<_, i64>(4)? != 0 })
        })
        .optional()
    })?
    .ok_or_else(|| AppError::NotFound(trf!("Meilenstein #{id}", "Milestone #{id}")))
}

pub fn create_milestone(db: &Database, project_id: i64, input: MilestoneInput) -> AppResult<Milestone> {
    projects::get(db, project_id)?;
    let title = text(&input.title, tr!("Meilenstein", "Milestone"), 120)?;
    let due = day(input.due_date.as_deref())?;
    let count: i64 = db.with(|c| c.query_row("SELECT COUNT(*) FROM prj_milestones WHERE project_id = ?1", [project_id], |r| r.get(0)))?;
    if count >= MAX_MILESTONES {
        return Err(AppError::Invalid(trf!("Höchstens {MAX_MILESTONES} Meilensteine pro Projekt", "No more than {MAX_MILESTONES} milestones per project")));
    }
    let id = db.with(|c| {
        c.execute(
            "INSERT INTO prj_milestones (project_id, title, due_date, done, position)
             VALUES (?1, ?2, ?3, ?4, (SELECT COALESCE(MAX(position), 0) + 1 FROM prj_milestones WHERE project_id = ?1))",
            params![project_id, title, due, input.done as i64],
        )?;
        Ok(c.last_insert_rowid())
    })?;
    touch(db, project_id)?;
    get_milestone(db, id)
}

pub fn update_milestone(db: &Database, id: i64, input: MilestoneInput) -> AppResult<Milestone> {
    let old = get_milestone(db, id)?;
    let title = text(&input.title, tr!("Meilenstein", "Milestone"), 120)?;
    let due = day(input.due_date.as_deref())?;
    db.with(|c| c.execute("UPDATE prj_milestones SET title = ?2, due_date = ?3, done = ?4 WHERE id = ?1", params![id, title, due, input.done as i64]))?;
    touch(db, old.project_id)?;
    get_milestone(db, id)
}

pub fn delete_milestone(db: &Database, id: i64) -> AppResult<()> {
    let m = get_milestone(db, id)?;
    db.with(|c| c.execute("DELETE FROM prj_milestones WHERE id = ?1", [id]))?;
    touch(db, m.project_id)
}

// ── Labels ───────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Label {
    pub id: i64,
    pub project_id: i64,
    pub name: String,
    pub color: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LabelInput {
    pub name: String,
    pub color: String,
}

pub fn labels(db: &Database, project_id: i64) -> AppResult<Vec<Label>> {
    db.with(|c| {
        let mut stmt = c.prepare("SELECT id, project_id, name, color FROM prj_labels WHERE project_id = ?1 ORDER BY name COLLATE NOCASE")?;
        let rows = stmt.query_map([project_id], |r| Ok(Label { id: r.get(0)?, project_id: r.get(1)?, name: r.get(2)?, color: r.get(3)? }))?;
        rows.collect()
    })
}

fn get_label(db: &Database, id: i64) -> AppResult<Label> {
    db.with(|c| {
        c.query_row("SELECT id, project_id, name, color FROM prj_labels WHERE id = ?1", [id], |r| {
            Ok(Label { id: r.get(0)?, project_id: r.get(1)?, name: r.get(2)?, color: r.get(3)? })
        })
        .optional()
    })?
    .ok_or_else(|| AppError::NotFound(trf!("Label #{id}", "Label #{id}")))
}

fn name_taken(db: &Database, project_id: i64, name: &str, except: Option<i64>) -> AppResult<bool> {
    Ok(db.with(|c| {
        c.query_row(
            "SELECT COUNT(*) FROM prj_labels WHERE project_id = ?1 AND name = ?2 COLLATE NOCASE AND id != COALESCE(?3, -1)",
            params![project_id, name, except],
            |r| r.get::<_, i64>(0),
        )
    })? > 0)
}

pub fn create_label(db: &Database, project_id: i64, input: LabelInput) -> AppResult<Label> {
    projects::get(db, project_id)?;
    let name = text(&input.name, tr!("Label", "Label"), 30)?;
    let color = color(&input.color)?;
    let count: i64 = db.with(|c| c.query_row("SELECT COUNT(*) FROM prj_labels WHERE project_id = ?1", [project_id], |r| r.get(0)))?;
    if count >= MAX_LABELS {
        return Err(AppError::Invalid(trf!("Höchstens {MAX_LABELS} Labels pro Projekt", "No more than {MAX_LABELS} labels per project")));
    }
    if name_taken(db, project_id, &name, None)? {
        return Err(AppError::Invalid(trf!("Das Label „{name}“ gibt es schon", "The label “{name}” already exists")));
    }
    let id = db.with(|c| {
        c.execute("INSERT INTO prj_labels (project_id, name, color) VALUES (?1, ?2, ?3)", params![project_id, name, color])?;
        Ok(c.last_insert_rowid())
    })?;
    get_label(db, id)
}

pub fn update_label(db: &Database, id: i64, input: LabelInput) -> AppResult<Label> {
    let old = get_label(db, id)?;
    let name = text(&input.name, tr!("Label", "Label"), 30)?;
    let color = color(&input.color)?;
    if name_taken(db, old.project_id, &name, Some(id))? {
        return Err(AppError::Invalid(trf!("Das Label „{name}“ gibt es schon", "The label “{name}” already exists")));
    }
    db.with(|c| c.execute("UPDATE prj_labels SET name = ?2, color = ?3 WHERE id = ?1", params![id, name, color]))?;
    get_label(db, id)
}

/// Label löschen – es verschwindet dabei von allen Aufgaben.
pub fn delete_label(db: &Database, id: i64) -> AppResult<()> {
    get_label(db, id)?;
    db.with(|c| c.execute("DELETE FROM prj_labels WHERE id = ?1", [id]))?;
    Ok(())
}

// ── Checklisten und Labels an Aufgaben ──────────────────────

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CheckItem {
    pub id: i64,
    pub text: String,
    pub done: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CheckInput {
    pub text: String,
    #[serde(default)]
    pub done: bool,
}

/// Checkliste prüfen (leere Punkte werden weggelassen).
pub fn validate_checklist(items: &[CheckInput]) -> AppResult<Vec<CheckInput>> {
    let list: Vec<CheckInput> = items
        .iter()
        .filter(|i| !i.text.trim().is_empty())
        .map(|i| Ok(CheckInput { text: text(&i.text, tr!("Checklisten-Punkt", "Checklist item"), 200)?, done: i.done }))
        .collect::<AppResult<_>>()?;
    if list.len() > MAX_CHECKS {
        return Err(AppError::Invalid(trf!("Höchstens {MAX_CHECKS} Punkte pro Checkliste", "No more than {MAX_CHECKS} items per checklist")));
    }
    Ok(list)
}

/// Labels prüfen: nur Labels desselben Projekts, ohne Doppelte.
pub fn validate_labels(db: &Database, project_id: i64, ids: &[i64]) -> AppResult<Vec<i64>> {
    let allowed: Vec<i64> = labels(db, project_id)?.into_iter().map(|l| l.id).collect();
    let mut out: Vec<i64> = ids.iter().copied().filter(|id| allowed.contains(id)).collect();
    out.sort_unstable();
    out.dedup();
    if out.len() != {
        let mut d = ids.to_vec();
        d.sort_unstable();
        d.dedup();
        d.len()
    } {
        return Err(AppError::Invalid(tr!("Ein gewähltes Label gehört nicht zu diesem Projekt", "A selected label doesn't belong to this project").into()));
    }
    Ok(out)
}

pub fn set_task_extras(db: &Database, task_id: i64, labels: Option<&[i64]>, checklist: Option<&[CheckInput]>) -> AppResult<()> {
    db.with(|c| {
        let tx = c.unchecked_transaction()?;
        if let Some(ids) = labels {
            tx.execute("DELETE FROM prj_task_labels WHERE task_id = ?1", [task_id])?;
            for id in ids {
                tx.execute("INSERT INTO prj_task_labels (task_id, label_id) VALUES (?1, ?2)", [task_id, *id])?;
            }
        }
        if let Some(items) = checklist {
            tx.execute("DELETE FROM prj_checklist WHERE task_id = ?1", [task_id])?;
            for (pos, item) in items.iter().enumerate() {
                tx.execute(
                    "INSERT INTO prj_checklist (task_id, text, done, position) VALUES (?1, ?2, ?3, ?4)",
                    params![task_id, item.text, item.done as i64, pos as i64],
                )?;
            }
        }
        tx.commit()
    })?;
    Ok(())
}

/// Labels und Checklisten an geladene Aufgaben hängen (eine Abfrage je Art für alle Aufgaben eines Projekts).
pub fn attach(db: &Database, project_id: i64, tasks: &mut [Task]) -> AppResult<()> {
    let label_rows: Vec<(i64, i64)> = db.with(|c| {
        let mut stmt = c.prepare(
            "SELECT tl.task_id, tl.label_id FROM prj_task_labels tl JOIN prj_tasks t ON t.id = tl.task_id
             WHERE t.project_id = ?1 ORDER BY tl.label_id",
        )?;
        let rows = stmt.query_map([project_id], |r| Ok((r.get(0)?, r.get(1)?)))?;
        rows.collect()
    })?;
    let check_rows: Vec<(i64, CheckItem)> = db.with(|c| {
        let mut stmt = c.prepare(
            "SELECT k.task_id, k.id, k.text, k.done FROM prj_checklist k JOIN prj_tasks t ON t.id = k.task_id
             WHERE t.project_id = ?1 ORDER BY k.task_id, k.position, k.id",
        )?;
        let rows = stmt.query_map([project_id], |r| {
            Ok((r.get(0)?, CheckItem { id: r.get(1)?, text: r.get(2)?, done: r.get::<_, i64>(3)? != 0 }))
        })?;
        rows.collect()
    })?;
    let mut by_task_labels: HashMap<i64, Vec<i64>> = HashMap::new();
    for (task, label) in label_rows {
        by_task_labels.entry(task).or_default().push(label);
    }
    let mut by_task_checks: HashMap<i64, Vec<CheckItem>> = HashMap::new();
    for (task, item) in check_rows {
        by_task_checks.entry(task).or_default().push(item);
    }
    for t in tasks.iter_mut() {
        t.labels = by_task_labels.remove(&t.id).unwrap_or_default();
        t.checklist = by_task_checks.remove(&t.id).unwrap_or_default();
    }
    Ok(())
}

/// Meilensteine (gesamt, erledigt) für die Projektübersicht.
pub fn milestone_counts(db: &Database, project_id: i64) -> AppResult<(i64, i64)> {
    db.with(|c| {
        c.query_row(
            "SELECT COUNT(*), COALESCE(SUM(done), 0) FROM prj_milestones WHERE project_id = ?1",
            [project_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
    })
}
