-- 007 · Modul COMMAND: Aktionen, Auslöser und Ausführungsverlauf
-- Nur neue Tabellen (Präfix cmd_). Bestehende Tabellen bleiben unverändert.

CREATE TABLE cmd_actions (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT    NOT NULL,
    icon        TEXT    NOT NULL DEFAULT 'zap',
    description TEXT    NOT NULL DEFAULT '',
    -- Schritte als JSON-Liste. Wird beim Speichern UND vor jeder Ausführung im Backend geprüft.
    steps       TEXT    NOT NULL DEFAULT '[]',
    -- Verhalten bei einem fehlgeschlagenen Schritt: 'stop' = abbrechen, 'continue' = weitermachen
    on_error    TEXT    NOT NULL DEFAULT 'stop' CHECK (on_error IN ('stop', 'continue')),
    enabled     INTEGER NOT NULL DEFAULT 1,
    position    INTEGER NOT NULL DEFAULT 0,
    created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

-- Automatische Auslöser: Spielstart oder Spielende – für ein Spiel, eine Kategorie oder jedes Spiel.
CREATE TABLE cmd_triggers (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    action_id   INTEGER NOT NULL REFERENCES cmd_actions (id) ON DELETE CASCADE,
    event       TEXT    NOT NULL CHECK (event IN ('gameStart', 'gameEnd')),
    scope       TEXT    NOT NULL CHECK (scope IN ('game', 'category', 'any')),
    game_id     INTEGER REFERENCES games (id) ON DELETE CASCADE,
    category    TEXT,
    -- Nur bei Spielende: Mindestspielzeit in Minuten (0 = immer)
    min_minutes INTEGER NOT NULL DEFAULT 0,
    enabled     INTEGER NOT NULL DEFAULT 1,
    created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX idx_cmd_triggers_action ON cmd_triggers (action_id);
CREATE INDEX idx_cmd_triggers_event ON cmd_triggers (event);

-- Ausführungsverlauf (es werden nur die letzten 500 Einträge behalten)
CREATE TABLE cmd_runs (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    action_id      INTEGER REFERENCES cmd_actions (id) ON DELETE SET NULL,
    action_name    TEXT    NOT NULL,
    -- 'manual' | 'gameStart' | 'gameEnd'
    trigger        TEXT    NOT NULL,
    -- z. B. Name des Spiels, das den Auslöser ausgelöst hat
    trigger_detail TEXT    NOT NULL DEFAULT '',
    started_at     TEXT    NOT NULL,
    finished_at    TEXT,
    -- 'running' | 'ok' | 'partial' (mit Fehlern fortgesetzt) | 'failed'
    status         TEXT    NOT NULL DEFAULT 'running',
    steps_total    INTEGER NOT NULL DEFAULT 0,
    steps_ok       INTEGER NOT NULL DEFAULT 0,
    -- JSON-Liste der fehlgeschlagenen Schritte: [{ "step": 2, "label": "…", "message": "…" }]
    errors         TEXT    NOT NULL DEFAULT '[]'
);
CREATE INDEX idx_cmd_runs_started ON cmd_runs (started_at DESC);
