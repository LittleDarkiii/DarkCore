-- 008 · Mitteilungsverlauf (alle Windows-Mitteilungen von DARKCORE, z. B. Systemwächter, Timer, COMMAND)
-- Nur eine neue Tabelle (Präfix ntf_). Es werden nur die letzten 500 Einträge behalten.

CREATE TABLE ntf_log (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    -- z. B. 'watchdog', 'timer', 'session', 'command'
    category   TEXT    NOT NULL,
    title      TEXT    NOT NULL,
    body       TEXT    NOT NULL DEFAULT '',
    -- 'normal' | 'important' | 'critical'
    priority   TEXT    NOT NULL DEFAULT 'normal',
    -- 1 = während eines Spiels gesammelt und erst danach gezeigt
    deferred   INTEGER NOT NULL DEFAULT 0,
    created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX idx_ntf_log_created ON ntf_log (created_at DESC);
