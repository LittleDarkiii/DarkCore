-- 016 · Musik: aus welchem Player ein Song kam (z. B. Spotify, YouTube Music, Apple Music)
-- Bisherige Einträge stammen alle aus Spotify (bis 1.11 wurde nur Spotify erfasst).
ALTER TABLE music_plays ADD COLUMN source TEXT NOT NULL DEFAULT 'Spotify';
