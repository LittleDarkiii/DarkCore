-- 010 · Gaming Project Manager: Projekte, verknüpfte Spiele, Aufgaben und Ressourcen
-- Nur neue Tabellen (Präfix prj_). Bestehende Tabellen bleiben unverändert.

CREATE TABLE prj_projects (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT    NOT NULL,
    -- 'modding' | 'content' | 'dev' | 'other'
    kind        TEXT    NOT NULL DEFAULT 'other' CHECK (kind IN ('modding', 'content', 'dev', 'other')),
    -- 'idea' | 'active' | 'paused' | 'done'
    status      TEXT    NOT NULL DEFAULT 'active' CHECK (status IN ('idea', 'active', 'paused', 'done')),
    color       TEXT    NOT NULL DEFAULT '#E04444',
    description TEXT    NOT NULL DEFAULT '',
    notes       TEXT    NOT NULL DEFAULT '',
    created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE prj_project_games (
    project_id INTEGER NOT NULL REFERENCES prj_projects (id) ON DELETE CASCADE,
    game_id    INTEGER NOT NULL REFERENCES games (id) ON DELETE CASCADE,
    PRIMARY KEY (project_id, game_id)
);
CREATE INDEX idx_prj_project_games_game ON prj_project_games (game_id);

CREATE TABLE prj_tasks (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id   INTEGER NOT NULL REFERENCES prj_projects (id) ON DELETE CASCADE,
    title        TEXT    NOT NULL,
    details      TEXT    NOT NULL DEFAULT '',
    -- 'todo' | 'doing' | 'done'
    status       TEXT    NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'doing', 'done')),
    -- 'low' | 'normal' | 'high'
    priority     TEXT    NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high')),
    -- Fälligkeit als Kalendertag (JJJJ-MM-TT), optional
    due_date     TEXT,
    position     INTEGER NOT NULL DEFAULT 0,
    created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    completed_at TEXT
);
CREATE INDEX idx_prj_tasks_project ON prj_tasks (project_id, status, position);

-- Ordner, Dateien und Links eines Projekts
CREATE TABLE prj_resources (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL REFERENCES prj_projects (id) ON DELETE CASCADE,
    -- 'folder' | 'file' | 'url'
    kind       TEXT    NOT NULL CHECK (kind IN ('folder', 'file', 'url')),
    label      TEXT    NOT NULL,
    target     TEXT    NOT NULL,
    position   INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_prj_resources_project ON prj_resources (project_id, position);
