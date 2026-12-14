-- 015 · Spielzeit-Erfassung pro Spiel abschaltbar
-- track: 1 (Standard) = DARKCORE erfasst die Spielzeit, 0 = nie erfassen
-- (z. B. Wallpaper Engine oder andere Programme, die über Steam laufen, aber keine Spiele sind)
ALTER TABLE games ADD COLUMN track INTEGER NOT NULL DEFAULT 1;
