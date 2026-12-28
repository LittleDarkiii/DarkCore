-- 024 · Rangsystem, Nutzung der Bereiche und „100 % geschafft“

-- Punktebuch: jeder Erfolg bringt genau einmal Rangpunkte. Bleibt auch dann, wenn ein Erfolg
-- durch „Neu berechnen“ wegfällt – der Rang sinkt nie, und ein zweites Freischalten bringt nichts.
CREATE TABLE rank_awards (
    ach_id     TEXT    PRIMARY KEY,                        -- z. B. "streak-7"
    rp         INTEGER NOT NULL CHECK (rp > 0),
    awarded_at TEXT    NOT NULL                            -- UTC, ISO 8601
);

-- Erreichte Stufen (0 = IRON 1 … 24 = CORE). Übersprungene Stufen haben keine eigene Zeile.
CREATE TABLE rank_steps (
    step       INTEGER PRIMARY KEY,
    rp         INTEGER NOT NULL,                           -- Punkte in diesem Moment
    reached_at TEXT    NOT NULL,
    notified   INTEGER NOT NULL DEFAULT 0,                 -- Mitteilung schon gezeigt
    seen       INTEGER NOT NULL DEFAULT 0                  -- Animation schon gezeigt
);

-- An welchem Tag wurde welcher Bereich von DARKCORE geöffnet? Bleibt auf dem PC.
CREATE TABLE app_use (
    day      TEXT NOT NULL,                                -- JJJJ-MM-TT, Ortszeit
    area     TEXT NOT NULL,                                -- z. B. "statistics"
    first_at TEXT NOT NULL,
    PRIMARY KEY (day, area)
) WITHOUT ROWID;

-- Zeitpunkt, an dem der Nutzer das Spiel als „100 % geschafft“ markiert hat. `progress` taugt dafür nicht:
-- „Durchgespielt“ setzt ihn ohne Angabe von selbst auf 100.
ALTER TABLE games ADD COLUMN perfect_at TEXT;
