-- 025 · Mod-Profile teilen
-- Kennungen, damit dieselbe Mod auch unter anderem Dateinamen erkannt wird (Minecraft: Version steckt im Namen)
ALTER TABLE mod_profile_items ADD COLUMN mod_id TEXT NOT NULL DEFAULT '';
ALTER TABLE mod_profile_items ADD COLUMN project_id TEXT NOT NULL DEFAULT '';
-- Reihenfolge im Profil (bisherige Profile: alle 0, also weiter nach Name)
ALTER TABLE mod_profile_items ADD COLUMN position INTEGER NOT NULL DEFAULT 0;
-- 1 = aus einer Datei und noch nie aktiviert: Vor dem ersten Aktivieren wird gesichert
ALTER TABLE mod_profiles ADD COLUMN imported INTEGER NOT NULL DEFAULT 0;
