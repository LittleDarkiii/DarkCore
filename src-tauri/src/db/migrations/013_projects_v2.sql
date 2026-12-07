-- 013 · Project Manager 2: Projekt-Deadline, Archiv, Meilensteine, Labels und Checklisten in Aufgaben.
-- Nur neue Spalten (mit Standardwert) und neue Tabellen – bestehende Projekte bleiben unverändert.

ALTER TABLE prj_projects ADD COLUMN deadline TEXT;                       -- JJJJ-MM-TT, optional
ALTER TABLE prj_projects ADD COLUMN archived INTEGER NOT NULL DEFAULT 0;  -- 1 = im Archiv

CREATE TABLE prj_milestones (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL REFERENCES prj_projects (id) ON DELETE CASCADE,
    title      TEXT    NOT NULL,
    due_date   TEXT,
    done       INTEGER NOT NULL DEFAULT 0,
    position   INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_prj_milestones_project ON prj_milestones (project_id, position);

-- Labels gehören zu einem Projekt (z. B. „Bug“, „Grafik“, „Sound“)
CREATE TABLE prj_labels (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL REFERENCES prj_projects (id) ON DELETE CASCADE,
    name       TEXT    NOT NULL,
    color      TEXT    NOT NULL DEFAULT '#4A90DA'
);
CREATE UNIQUE INDEX idx_prj_labels_name ON prj_labels (project_id, name COLLATE NOCASE);

CREATE TABLE prj_task_labels (
    task_id  INTEGER NOT NULL REFERENCES prj_tasks (id) ON DELETE CASCADE,
    label_id INTEGER NOT NULL REFERENCES prj_labels (id) ON DELETE CASCADE,
    PRIMARY KEY (task_id, label_id)
);
CREATE INDEX idx_prj_task_labels_label ON prj_task_labels (label_id);

-- Checkliste (Unteraufgaben) einer Aufgabe
CREATE TABLE prj_checklist (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id  INTEGER NOT NULL REFERENCES prj_tasks (id) ON DELETE CASCADE,
    text     TEXT    NOT NULL,
    done     INTEGER NOT NULL DEFAULT 0,
    position INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_prj_checklist_task ON prj_checklist (task_id, position);
