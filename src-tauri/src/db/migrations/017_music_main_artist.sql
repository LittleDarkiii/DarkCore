-- 017 · Musik: nur Hauptkünstler speichern
-- Spotifast & Co. meldeten alle Beteiligten („K/DA, League of Legends, i-dle“), Spotify nur den ersten.
-- Bereits gespeicherte Einträge anderer Player auf den ersten Künstler kürzen, damit sie mit Spotify zusammen zählen.
-- Bandnamen mit Komma bleiben unverändert.
UPDATE music_plays
SET artist = substr(artist, 1, instr(artist, ', ') - 1)
WHERE source <> 'Spotify'
  AND instr(artist, ', ') > 0
  AND lower(artist) NOT LIKE 'tyler, the creator%'
  AND lower(artist) NOT LIKE 'earth, wind & fire%'
  AND lower(artist) NOT LIKE 'crosby, stills%'
  AND lower(artist) NOT LIKE 'emerson, lake & palmer%'
  AND lower(artist) NOT LIKE 'blood, sweat & tears%'
  AND lower(artist) NOT LIKE 'peter, paul and mary%'
  AND lower(artist) NOT LIKE 'now, now%';
