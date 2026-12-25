-- 023 · Mod Manager
-- Was auf der Festplatte liegt, ist die Wahrheit. Hier steht nur, was sich dort nicht ablesen lässt.

-- Gelesene Mod-Angaben (Name, Version …), damit große Mod-Ordner schnell bleiben
CREATE TABLE mod_cache (
    key  TEXT PRIMARY KEY,                -- Art, Dateiname, Größe und Änderungszeit
    meta TEXT NOT NULL
);

-- Herkunft und Installationszeit (nur für Mods, die DARKCORE installiert oder zugeordnet hat)
CREATE TABLE mod_info (
    target       TEXT NOT NULL,           -- Mod-Ordner eines Spiels, z. B. „fs:2025“
    file         TEXT NOT NULL,
    source       TEXT NOT NULL DEFAULT '',-- modrinth | curseforge | file
    project_id   TEXT NOT NULL DEFAULT '',
    version_id   TEXT NOT NULL DEFAULT '',
    url          TEXT NOT NULL DEFAULT '',
    installed_at TEXT,
    PRIMARY KEY (target, file)
);

CREATE TABLE mod_profiles (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    target     TEXT    NOT NULL,
    name       TEXT    NOT NULL,
    active     INTEGER NOT NULL DEFAULT 0,
    created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    UNIQUE (target, name)
);

-- Eingeschaltete Mods eines Profils
CREATE TABLE mod_profile_items (
    profile_id INTEGER NOT NULL REFERENCES mod_profiles (id) ON DELETE CASCADE,
    file       TEXT    NOT NULL,
    name       TEXT    NOT NULL DEFAULT '',
    version    TEXT    NOT NULL DEFAULT '',
    PRIMARY KEY (profile_id, file)
);

-- Begonnene Datei-Verschiebungen. Bleibt ein Eintrag stehen (Stromausfall), macht der nächste Start sie rückgängig.
CREATE TABLE mod_journal (
    id   INTEGER PRIMARY KEY AUTOINCREMENT,
    plan TEXT NOT NULL
);

-- Schon bekannte Mod-Dateien, damit „neue Mod gefunden“ nur einmal gemeldet wird
CREATE TABLE mod_seen (
    target TEXT NOT NULL,
    file   TEXT NOT NULL,
    PRIMARY KEY (target, file)
);
