-- 011 · Modul Musik: gehörte Songs aus der Spotify-App (über die Windows-Medienanzeige erfasst)
-- Eine Zeile = ein Song, der mindestens 30 Sekunden lief. Nur neue Tabelle, bestehende bleiben unverändert.

CREATE TABLE music_plays (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    title         TEXT    NOT NULL,
    artist        TEXT    NOT NULL DEFAULT '',
    album         TEXT    NOT NULL DEFAULT '',
    -- Beginn (UTC, ISO 8601)
    started_at    TEXT    NOT NULL,
    -- tatsächlich gehörte Sekunden (Pausen zählen nicht)
    listened_secs INTEGER NOT NULL CHECK (listened_secs >= 0),
    -- Länge des Songs, falls bekannt
    duration_secs INTEGER,
    -- lief gerade ein Spiel? (für „Musik beim Zocken“)
    game_id       INTEGER REFERENCES games (id) ON DELETE SET NULL
);
CREATE INDEX idx_music_plays_started ON music_plays (started_at);
CREATE INDEX idx_music_plays_game ON music_plays (game_id);
