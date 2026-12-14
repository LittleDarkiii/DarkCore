-- 014 · Backlog: Status und Fortschritt pro Spiel
-- backlog_status: NULL (nicht im Backlog) | planned (will ich spielen) | playing (angefangen)
--                 | completed (durchgespielt) | dropped (abgebrochen)
-- progress: 0–100 (%), NULL = nicht angegeben
ALTER TABLE games ADD COLUMN backlog_status TEXT;
ALTER TABLE games ADD COLUMN progress INTEGER;
ALTER TABLE games ADD COLUMN backlog_updated_at TEXT;
