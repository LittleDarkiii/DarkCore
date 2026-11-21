-- 006 · Einstellungen, Datensicherung, Benachrichtigungen (nur neue Standardwerte, keine Tabellen)
INSERT OR IGNORE INTO settings (key, value) VALUES
    ('backup.auto',       '1'),         -- tägliches automatisches Backup
    ('notify.timer',      '1'),         -- Benachrichtigung, wenn ein Timer abläuft
    ('notify.session',    '1'),         -- Benachrichtigung mit Spielzeit nach einer Sitzung
    ('startup.minimized', '1'),         -- beim Windows-Autostart minimiert starten
    ('ui.startPage',      'dashboard'); -- Seite beim Öffnen von DARKCORE
