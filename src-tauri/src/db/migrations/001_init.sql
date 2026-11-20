-- 001 · Grundlage: Einstellungen (Schlüssel/Wert)
CREATE TABLE settings (
    key        TEXT PRIMARY KEY NOT NULL,
    value      TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

INSERT INTO settings (key, value) VALUES
    ('user.name',   ''),
    ('ui.language', 'de'),
    ('ui.accent',   '#E04444');
