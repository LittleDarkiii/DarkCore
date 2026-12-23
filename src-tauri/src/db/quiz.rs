//! Modul Quiz: Ergebnisse und zuletzt gestellte Fragen. Die Fragen selbst liegen in der Oberfläche.

use super::Database;
use crate::error::{AppError, AppResult};
use rusqlite::params;
use serde::Serialize;
use std::collections::HashMap;

/// Alle Quiz, die es gibt (Schutz vor Tippfehlern aus der Oberfläche)
pub const QUIZZES: [&str; 7] = ["minecraft", "valorant", "fortnite", "gaming", "christmas", "music", "personal"];
const MAX_QUESTIONS: usize = 50;

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QuizBest {
    pub quiz: String,
    pub runs: i64,
    pub best: i64,
    /// Fragen der besten Runde
    pub total: i64,
    pub last_at: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QuizState {
    pub best: Vec<QuizBest>,
    /// Frage → wann zuletzt gestellt
    pub seen: HashMap<String, String>,
}

pub fn state(db: &Database) -> AppResult<QuizState> {
    db.with(|c| {
        // SQLite nimmt bei MAX() die übrigen Spalten aus derselben Zeile (hier: total der besten Runde)
        let mut stmt = c.prepare(
            "SELECT r.quiz, x.runs, r.score, r.total, x.last_at
             FROM (SELECT quiz, score, total, MAX(score * 1000 / total) FROM quiz_runs GROUP BY quiz) r
             JOIN (SELECT quiz, COUNT(*) AS runs, MAX(played_at) AS last_at FROM quiz_runs GROUP BY quiz) x ON x.quiz = r.quiz
             ORDER BY r.quiz",
        )?;
        let best = stmt
            .query_map([], |r| Ok(QuizBest { quiz: r.get(0)?, runs: r.get(1)?, best: r.get(2)?, total: r.get(3)?, last_at: r.get(4)? }))?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        let mut stmt = c.prepare("SELECT question_id, seen_at FROM quiz_seen")?;
        let seen = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<HashMap<_, _>>>()?;
        Ok(QuizState { best, seen })
    })
}

/// Frage als gesehen merken, damit neue Fragen Vorrang haben.
pub fn mark_seen(db: &Database, id: &str, now: &str) -> AppResult<()> {
    if id.is_empty() || id.len() > 80 {
        return Err(AppError::Invalid(tr!("Ungültige Quizfrage", "Invalid quiz question").into()));
    }
    db.with(|c| {
        c.execute("INSERT INTO quiz_seen (question_id, seen_at) VALUES (?1, ?2) ON CONFLICT(question_id) DO UPDATE SET seen_at = ?2", params![id, now]).map(|_| ())
    })
}

/// Ergebnis einer Runde speichern.
pub fn finish(db: &Database, quiz: &str, score: i64, total: i64, now: &str) -> AppResult<()> {
    let valid = QUIZZES.contains(&quiz)
        && (1..=MAX_QUESTIONS as i64).contains(&total)
        && (0..=total).contains(&score);
    if !valid {
        return Err(AppError::Invalid(tr!("Ungültiges Quiz-Ergebnis", "Invalid quiz result").into()));
    }
    db.with(|c| {
        c.execute("INSERT INTO quiz_runs (quiz, score, total, played_at) VALUES (?1, ?2, ?3, ?4)", params![quiz, score, total, now]).map(|_| ())
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_the_best_run_and_seen_questions() {
        let db = Database::open_in_memory().unwrap();
        assert!(state(&db).unwrap().best.is_empty());
        finish(&db, "minecraft", 7, 10, "2026-12-22T10:00:00Z").unwrap();
        finish(&db, "minecraft", 9, 10, "2026-12-22T11:00:00Z").unwrap();
        finish(&db, "minecraft", 4, 10, "2026-12-22T12:00:00Z").unwrap();
        finish(&db, "music", 5, 10, "2026-12-22T09:00:00Z").unwrap();
        mark_seen(&db, "minecraft:a", "2026-12-22T10:00:00Z").unwrap();
        mark_seen(&db, "minecraft:b", "2026-12-22T11:00:00Z").unwrap();
        mark_seen(&db, "minecraft:a", "2026-12-22T12:00:00Z").unwrap();
        assert!(mark_seen(&db, "", "x").is_err() && mark_seen(&db, &"x".repeat(81), "x").is_err());
        let s = state(&db).unwrap();
        assert_eq!(s.best.len(), 2);
        assert_eq!(s.best[0], QuizBest { quiz: "minecraft".into(), runs: 3, best: 9, total: 10, last_at: "2026-12-22T12:00:00Z".into() });
        assert_eq!(s.seen["minecraft:a"], "2026-12-22T12:00:00Z");
        assert_eq!(s.seen.len(), 2);
    }

    #[test]
    fn rejects_nonsense() {
        let db = Database::open_in_memory().unwrap();
        for (quiz, score, total) in [("x", 1, 10), ("music", 11, 10), ("music", -1, 10), ("music", 0, 0), ("music", 1, 99)] {
            assert!(finish(&db, quiz, score, total, "2026-12-22T09:00:00Z").is_err());
        }
    }
}
