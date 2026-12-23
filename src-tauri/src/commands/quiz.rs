//! Commands für das Modul Quiz.

use crate::db::quiz::{self, QuizState};
use crate::db::{sessions::iso, Database};
use crate::error::AppResult;
use tauri::State;

#[tauri::command]
pub fn quiz_state(db: State<'_, Database>) -> AppResult<QuizState> {
    quiz::state(&db)
}

/// Frage beantwortet: gilt sofort als gesehen, auch wenn die Runde abgebrochen wird.
#[tauri::command]
pub fn quiz_seen(db: State<'_, Database>, question_id: String) -> AppResult<()> {
    quiz::mark_seen(&db, &question_id, &iso(chrono::Utc::now()))
}

/// Runde beendet: Ergebnis speichern.
#[tauri::command]
pub fn quiz_finish(db: State<'_, Database>, quiz: String, score: i64, total: i64) -> AppResult<()> {
    quiz::finish(&db, &quiz, score, total, &iso(chrono::Utc::now()))
}
