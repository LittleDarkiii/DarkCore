//! Commands für das Modul Quiz.

use crate::db::quiz::{self, QuizState};
use crate::db::{sessions::iso, Database};
use crate::error::AppResult;
use tauri::State;

#[tauri::command]
pub fn quiz_state(db: State<'_, Database>) -> AppResult<QuizState> {
    quiz::state(&db)
}

/// Runde beendet: Ergebnis und gestellte Fragen speichern.
#[tauri::command]
pub fn quiz_finish(db: State<'_, Database>, quiz: String, score: i64, total: i64, question_ids: Vec<String>) -> AppResult<()> {
    quiz::finish(&db, &quiz, score, total, &question_ids, &iso(chrono::Utc::now()))
}
