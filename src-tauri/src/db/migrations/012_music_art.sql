-- 012 · Modul Musik: Album-Cover je gehörtem Song und zwischengespeicherte Künstlerbilder.
-- Die Bilder selbst liegen im Cover-Ordner (music-…/artist-…); hier steht nur der Dateiname.

ALTER TABLE music_plays ADD COLUMN art TEXT;

CREATE TABLE music_artists (
    -- Künstlername klein geschrieben (Schlüssel)
    name_key   TEXT PRIMARY KEY,
    -- Dateiname im Cover-Ordner; NULL = kein Bild gefunden
    image      TEXT,
    -- wann zuletzt gesucht (kein Bild → nach 7 Tagen erneut versuchen)
    checked_at TEXT NOT NULL
);
