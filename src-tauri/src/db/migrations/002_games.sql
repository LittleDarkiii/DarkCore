-- 002 · Spielebibliothek und Game Profiles

CREATE TABLE games (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    name           TEXT    NOT NULL,
    description    TEXT    NOT NULL DEFAULT '',
    cover_file     TEXT,                                  -- Dateiname im covers-Ordner
    exe_path       TEXT    NOT NULL DEFAULT '',           -- EXE, .lnk, .url oder .bat
    launch_args    TEXT    NOT NULL DEFAULT '',           -- Startparameter
    install_path   TEXT    NOT NULL DEFAULT '',
    source         TEXT    NOT NULL DEFAULT 'manual',     -- manual | steam | epic | … (Scanner, Phase 6)
    external_id    TEXT,                                  -- ID beim Launcher (Scanner, Phase 6)
    favorite       INTEGER NOT NULL DEFAULT 0,
    notes          TEXT    NOT NULL DEFAULT '',
    created_at     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    last_played_at TEXT
);
CREATE INDEX idx_games_name ON games (name COLLATE NOCASE);

CREATE TABLE categories (
    id   INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE
);

CREATE TABLE game_categories (
    game_id     INTEGER NOT NULL REFERENCES games (id) ON DELETE CASCADE,
    category_id INTEGER NOT NULL REFERENCES categories (id) ON DELETE CASCADE,
    PRIMARY KEY (game_id, category_id)
);

-- Persönliche Einstellungen pro Spiel (z. B. Sensitivität, Auflösung, Crosshair-Code)
CREATE TABLE game_settings (
    game_id  INTEGER NOT NULL REFERENCES games (id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    key      TEXT    NOT NULL,
    value    TEXT    NOT NULL DEFAULT '',
    PRIMARY KEY (game_id, position)
);
