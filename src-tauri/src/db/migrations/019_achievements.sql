-- 019 · Gaming Achievements und aktive Spielzeit

-- Aktive Zeit einer Sitzung (Spiel im Vordergrund und Eingaben vorhanden). NULL = nicht gemessen (alte Sitzungen).
ALTER TABLE play_sessions ADD COLUMN active_secs INTEGER;

-- Bis 1.13.0 entstand eine zweite Sitzung mit demselben Beginn, wenn DARKCORE während eines Spiels neu gestartet
-- wurde. Nur die jeweils längste bleibt – die kürzere steckt vollständig in ihr.
DELETE FROM play_sessions WHERE source = 'tracked' AND EXISTS (
    SELECT 1 FROM play_sessions o
    WHERE o.source = 'tracked' AND o.game_id = play_sessions.game_id AND o.started_at = play_sessions.started_at
      AND (o.duration_secs > play_sessions.duration_secs
           OR (o.duration_secs = play_sessions.duration_secs AND o.id > play_sessions.id))
);

-- Freigeschaltete Erfolge (bleiben erhalten, auch wenn Spiele oder Sitzungen gelöscht werden)
CREATE TABLE ach_unlocks (
    id          TEXT    PRIMARY KEY,                       -- z. B. "streak-7"
    unlocked_at TEXT    NOT NULL,                          -- UTC, ISO 8601 (aus den Spieldaten, auch rückwirkend)
    game_id     INTEGER REFERENCES games (id) ON DELETE SET NULL,
    game_name   TEXT,
    notified    INTEGER NOT NULL DEFAULT 0,                -- Mitteilung schon gezeigt
    seen        INTEGER NOT NULL DEFAULT 0                 -- Animation schon gezeigt
);
