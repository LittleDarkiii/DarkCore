-- 018 · Varianten eines Spiels (z. B. Minecraft: Vanilla, CurseForge-Modpacks, Modrinth-Profile, Lunar Client)
-- parent_id: gehört zu diesem Spiel (NULL = eigenständig). Bibliothek zeigt nur das übergeordnete Spiel.
-- match_cmd: Erkennung über die Befehlszeile von java(w).exe (Spielordner), weil alle Launcher Java starten.
ALTER TABLE games ADD COLUMN parent_id INTEGER REFERENCES games (id) ON DELETE SET NULL;
ALTER TABLE games ADD COLUMN match_cmd TEXT;
CREATE INDEX idx_games_parent ON games (parent_id);
