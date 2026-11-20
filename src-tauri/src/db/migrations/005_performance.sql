-- 005 · Performance Center und Customization Studio

-- Verdichteter Hardware-Verlauf: 1 Zeile pro Minute (Durchschnitt/Maximum der Messungen dieser Minute).
-- game_id: welches Spiel lief in dieser Minute (für „Leistung pro Spiel“).
-- metrics: freies JSON für spätere Erweiterungen (z. B. FPS), ohne das Schema zu ändern.
CREATE TABLE perf_samples (
    ts        INTEGER PRIMARY KEY,   -- Minutenbeginn, Sekunden seit 1970 (UTC)
    game_id   INTEGER REFERENCES games (id) ON DELETE SET NULL,
    cpu_avg   REAL    NOT NULL,
    cpu_max   REAL    NOT NULL,
    gpu_avg   REAL,
    gpu_max   REAL,
    ram_pct   REAL    NOT NULL,
    vram_used INTEGER,
    cpu_temp  REAL,
    gpu_temp  REAL,
    net_rx    REAL    NOT NULL,      -- Bytes/s (Durchschnitt)
    net_tx    REAL    NOT NULL,
    samples   INTEGER NOT NULL,
    metrics   TEXT
);
CREATE INDEX idx_perf_game ON perf_samples (game_id, ts);

-- Gespeicherte Dashboard-Layouts (das aktive Layout liegt weiterhin in settings → dashboard.layout)
CREATE TABLE dashboard_layouts (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT    NOT NULL UNIQUE COLLATE NOCASE,
    layout     TEXT    NOT NULL,
    created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

INSERT OR IGNORE INTO settings (key, value) VALUES
    ('perf.recording', '1'),
    ('ui.theme', 'darkcore'),
    ('ui.motion', '1');
