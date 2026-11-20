-- 003 · Spielzeit-Erfassung

-- Optional: Name des Spielprozesses (z. B. "VALORANT-Win64-Shipping.exe"), falls die automatische
-- Erkennung über den Installationsordner nicht reicht.
ALTER TABLE games ADD COLUMN process_name TEXT NOT NULL DEFAULT '';

-- Eine Zeile = eine Spielsitzung. Spielzeit wird IMMER aus dieser Tabelle berechnet.
CREATE TABLE play_sessions (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    game_id       INTEGER NOT NULL REFERENCES games (id) ON DELETE CASCADE,
    started_at    TEXT    NOT NULL,                       -- UTC, ISO 8601
    ended_at      TEXT    NOT NULL,                       -- UTC, ISO 8601
    duration_secs INTEGER NOT NULL CHECK (duration_secs >= 0),
    source        TEXT    NOT NULL CHECK (source IN ('tracked', 'manual')),
    note          TEXT    NOT NULL DEFAULT ''
);
CREATE INDEX idx_sessions_game  ON play_sessions (game_id, started_at);
CREATE INDEX idx_sessions_start ON play_sessions (started_at);

-- Automatische Erfassung ist standardmäßig an (abschaltbar in Statistiken/Einstellungen).
INSERT OR IGNORE INTO settings (key, value) VALUES ('tracking.enabled', '1');
