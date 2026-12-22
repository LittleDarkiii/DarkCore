-- 021 · Modul Quiz: Ergebnisse und zuletzt gestellte Fragen (die Fragen selbst liegen in der App)
CREATE TABLE quiz_runs (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    quiz      TEXT    NOT NULL,                        -- minecraft | valorant | fortnite | gaming | music | personal
    score     INTEGER NOT NULL CHECK (score >= 0),
    total     INTEGER NOT NULL CHECK (total > 0),
    played_at TEXT    NOT NULL                         -- UTC, ISO 8601
);
CREATE INDEX idx_quiz_runs_quiz ON quiz_runs (quiz);

CREATE TABLE quiz_seen (
    question_id TEXT PRIMARY KEY,                      -- z. B. "minecraft:portal"
    seen_at     TEXT NOT NULL
);
