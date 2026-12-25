-- 022 · Gemeinsame Spiele-Datenbank (Game Discovery, Mod Manager und spätere Module)
-- catalog_games: jedes Spiel genau einmal, egal ob installiert, gekauft oder nur gewünscht.
-- games bleibt die eigene Bibliothek (Installationen) und verweist über catalog_id auf den Grunddatensatz.
CREATE TABLE catalog_games (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    name          TEXT    NOT NULL,
    norm          TEXT    NOT NULL,                       -- vereinfachter Name für den Abgleich
    norm_alt       TEXT    NOT NULL DEFAULT '',            -- Name in der anderen Sprache („farmingsimulator25“)
    data          TEXT,                                   -- Angaben aus dem Shop (JSON), NULL = noch keine
    data_at       INTEGER,                                -- letzte Abfrage (Unix-Sekunden), auch ohne Treffer
    owned         INTEGER NOT NULL DEFAULT 0,             -- vom Nutzer als gekauft markiert
    rating        INTEGER CHECK (rating BETWEEN 1 AND 5), -- eigene Bewertung
    hidden        INTEGER NOT NULL DEFAULT 0,             -- „Kein Interesse“
    wish_at       TEXT,                                   -- NULL = nicht auf der Wunschliste
    wish_priority INTEGER NOT NULL DEFAULT 2,             -- 1 = hoch, 2 = mittel, 3 = niedrig
    wish_note     TEXT    NOT NULL DEFAULT '',
    created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX idx_catalog_norm ON catalog_games (norm);
CREATE INDEX idx_catalog_norm_alt ON catalog_games (norm_alt);

CREATE TABLE catalog_store_ids (
    store       TEXT    NOT NULL,                         -- steam | gog | epic | …
    external_id TEXT    NOT NULL,
    catalog_id  INTEGER NOT NULL REFERENCES catalog_games (id) ON DELETE CASCADE,
    PRIMARY KEY (store, external_id)
);
CREATE INDEX idx_catalog_ids_game ON catalog_store_ids (catalog_id);

ALTER TABLE games ADD COLUMN catalog_id INTEGER REFERENCES catalog_games (id) ON DELETE SET NULL;
ALTER TABLE games ADD COLUMN installed INTEGER;           -- NULL = noch nicht geprüft
CREATE INDEX idx_games_catalog ON games (catalog_id);

-- Automatische Spieleerkennung: Gefundenes, das (noch) nicht in der Bibliothek ist
CREATE TABLE scan_found (
    source      TEXT NOT NULL,
    external_id TEXT NOT NULL,
    data        TEXT NOT NULL,                            -- FoundGame als JSON
    status      TEXT NOT NULL DEFAULT 'new',              -- new | ignored
    found_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    PRIMARY KEY (source, external_id)
);

-- Zwischenspeicher für Antworten der Spiele-Shops (spart Abfragen, geht auch ohne Internet)
CREATE TABLE web_cache (
    key        TEXT PRIMARY KEY,
    body       TEXT    NOT NULL,
    fetched_at INTEGER NOT NULL
);

-- Mitteilungen: Seite, die beim Anklicken aufgeht
ALTER TABLE ntf_log ADD COLUMN route TEXT;
