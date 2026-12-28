//! Spielebibliothek: Spiele, Kategorien, Notizen und persönliche Einstellungen.

use super::Database;
use crate::error::{AppError, AppResult};
use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

const NOW: &str = "strftime('%Y-%m-%dT%H:%M:%SZ', 'now')";

// ── Datentypen ───────────────────────────────────────────────

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Game {
    pub id: i64,
    pub name: String,
    pub description: String,
    pub cover_file: Option<String>,
    pub exe_path: String,
    pub launch_args: String,
    pub install_path: String,
    pub process_name: String,
    pub source: String,
    pub favorite: bool,
    pub notes: String,
    pub created_at: String,
    pub updated_at: String,
    pub last_played_at: Option<String>,
    pub categories: Vec<String>,
    /// planned | playing | completed | dropped (None = nicht im Backlog)
    pub backlog_status: Option<String>,
    /// Fortschritt in Prozent (selbst eingetragen)
    pub progress: Option<i64>,
    pub backlog_updated_at: Option<String>,
    /// „100 % geschafft“, vom Nutzer markiert (gilt nur zusammen mit „Durchgespielt“)
    pub perfect: bool,
    /// Spielzeit automatisch erfassen? (false = z. B. Wallpaper Engine, das kein Spiel ist)
    pub track: bool,
    /// ID beim Launcher (z. B. Steam-App-ID), falls importiert
    pub external_id: Option<String>,
    /// Variante von diesem Spiel (z. B. ein Minecraft-Modpack), sonst None
    pub parent_id: Option<i64>,
    /// Erkennung über die Java-Befehlszeile (Spielordner), siehe tracker::matcher
    pub match_cmd: Option<String>,
}

/// Was das Formular „Spiel hinzufügen/bearbeiten“ schickt.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameInput {
    pub name: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub cover_file: Option<String>,
    #[serde(default)]
    pub exe_path: String,
    #[serde(default)]
    pub launch_args: String,
    #[serde(default)]
    pub install_path: String,
    #[serde(default)]
    pub process_name: String,
    #[serde(default)]
    pub favorite: bool,
    #[serde(default)]
    pub categories: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct GameSetting {
    pub key: String,
    pub value: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CategoryCount {
    pub name: String,
    pub game_count: i64,
}

// ── Prüfungen ────────────────────────────────────────────────

fn check_len(value: &str, max: usize, field: &str) -> AppResult<()> {
    if value.chars().count() > max {
        return Err(AppError::Invalid(trf!("{field} darf höchstens {max} Zeichen lang sein", "{field} may be at most {max} characters long")));
    }
    Ok(())
}

/// „VALORANT-Win64-Shipping“ / „C:\…\Game.EXE“ → „valorant-win64-shipping.exe“ / „game.exe“
pub fn normalize_process_name(raw: &str) -> AppResult<String> {
    let name = raw.trim().trim_matches('"');
    let name = name.rsplit(['\\', '/']).next().unwrap_or("").trim().to_lowercase();
    if name.is_empty() {
        return Ok(String::new());
    }
    if name.len() > 120 || name.contains(['<', '>', ':', '"', '|', '?', '*']) {
        return Err(AppError::Invalid(tr!("Ungültiger Prozessname", "Invalid process name").into()));
    }
    Ok(if name.ends_with(".exe") { name } else { format!("{name}.exe") })
}

/// Bereinigt die Eingabe (Leerzeichen, doppelte Kategorien) und prüft Längen.
fn normalize(mut input: GameInput) -> AppResult<GameInput> {
    input.name = input.name.trim().to_string();
    if input.name.is_empty() {
        return Err(AppError::Invalid(tr!("Bitte einen Spielnamen eingeben", "Please enter a game name").into()));
    }
    input.description = input.description.trim().to_string();
    input.exe_path = input.exe_path.trim().trim_matches('"').to_string();
    input.install_path = input.install_path.trim().trim_matches('"').to_string();
    input.launch_args = input.launch_args.trim().to_string();
    input.cover_file = input.cover_file.filter(|c| !c.trim().is_empty());
    input.process_name = normalize_process_name(&input.process_name)?;

    check_len(&input.name, 120, tr!("Der Name", "The name"))?;
    check_len(&input.description, 5000, tr!("Die Beschreibung", "The description"))?;
    check_len(&input.exe_path, 1000, tr!("Der EXE-Pfad", "The EXE path"))?;
    check_len(&input.install_path, 1000, tr!("Der Installationspfad", "The install path"))?;
    check_len(&input.launch_args, 500, tr!("Die Startparameter", "The launch options"))?;

    let mut seen = std::collections::HashSet::new();
    let mut categories = Vec::new();
    for raw in input.categories {
        let cat = raw.trim().to_string();
        if cat.is_empty() || !seen.insert(cat.to_lowercase()) {
            continue;
        }
        check_len(&cat, 40, tr!("Eine Kategorie", "A category"))?;
        categories.push(cat);
    }
    if categories.len() > 10 {
        return Err(AppError::Invalid(tr!("Höchstens 10 Kategorien pro Spiel", "No more than 10 categories per game").into()));
    }
    input.categories = categories;
    Ok(input)
}

// ── Lesen ────────────────────────────────────────────────────

const SELECT_GAME: &str = "SELECT id, name, description, cover_file, exe_path, launch_args, install_path,
    source, favorite, notes, created_at, updated_at, last_played_at, process_name,
    backlog_status, progress, backlog_updated_at, track, external_id, parent_id, match_cmd, perfect_at IS NOT NULL FROM games";

fn row_to_game(r: &Row) -> rusqlite::Result<Game> {
    Ok(Game {
        id: r.get(0)?,
        name: r.get(1)?,
        description: r.get(2)?,
        cover_file: r.get(3)?,
        exe_path: r.get(4)?,
        launch_args: r.get(5)?,
        install_path: r.get(6)?,
        source: r.get(7)?,
        favorite: r.get(8)?,
        notes: r.get(9)?,
        created_at: r.get(10)?,
        updated_at: r.get(11)?,
        last_played_at: r.get(12)?,
        process_name: r.get(13)?,
        categories: Vec::new(),
        backlog_status: r.get(14)?,
        progress: r.get(15)?,
        backlog_updated_at: r.get(16)?,
        track: r.get(17)?,
        external_id: r.get(18)?,
        parent_id: r.get(19)?,
        match_cmd: r.get(20)?,
        perfect: r.get(21)?,
    })
}

fn categories_by_game(c: &Connection) -> rusqlite::Result<HashMap<i64, Vec<String>>> {
    let mut stmt = c.prepare(
        "SELECT gc.game_id, ct.name FROM game_categories gc
         JOIN categories ct ON ct.id = gc.category_id
         ORDER BY ct.name COLLATE NOCASE",
    )?;
    let mut map: HashMap<i64, Vec<String>> = HashMap::new();
    for row in stmt.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))? {
        let (id, name) = row?;
        map.entry(id).or_default().push(name);
    }
    Ok(map)
}

pub fn list(db: &Database) -> AppResult<Vec<Game>> {
    db.with(|c| {
        let mut stmt = c.prepare(&format!("{SELECT_GAME} ORDER BY name COLLATE NOCASE"))?;
        let mut games = stmt.query_map([], row_to_game)?.collect::<rusqlite::Result<Vec<_>>>()?;
        let mut cats = categories_by_game(c)?;
        for g in &mut games {
            g.categories = cats.remove(&g.id).unwrap_or_default();
        }
        Ok(games)
    })
}

pub fn get(db: &Database, id: i64) -> AppResult<Game> {
    let game = db.with(|c| {
        let game = c
            .query_row(&format!("{SELECT_GAME} WHERE id = ?1"), [id], row_to_game)
            .optional()?;
        let Some(mut game) = game else { return Ok(None) };
        let mut stmt = c.prepare(
            "SELECT ct.name FROM game_categories gc JOIN categories ct ON ct.id = gc.category_id
             WHERE gc.game_id = ?1 ORDER BY ct.name COLLATE NOCASE",
        )?;
        game.categories = stmt.query_map([id], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
        Ok(Some(game))
    })?;
    game.ok_or_else(|| AppError::NotFound(trf!("Spiel #{id}", "Game #{id}")))
}

pub fn categories(db: &Database) -> AppResult<Vec<CategoryCount>> {
    db.with(|c| {
        let mut stmt = c.prepare(
            "SELECT ct.name, COUNT(gc.game_id) FROM categories ct
             LEFT JOIN game_categories gc ON gc.category_id = ct.id
             GROUP BY ct.id ORDER BY ct.name COLLATE NOCASE",
        )?;
        let rows = stmt.query_map([], |r| Ok(CategoryCount { name: r.get(0)?, game_count: r.get(1)? }))?;
        rows.collect()
    })
}

/// Alle Cover-Dateinamen, die noch von einem Spiel benutzt werden.
pub fn used_cover_files(db: &Database) -> AppResult<Vec<String>> {
    db.with(|c| {
        let mut stmt = c.prepare("SELECT cover_file FROM games WHERE cover_file IS NOT NULL")?;
        let rows = stmt.query_map([], |r| r.get(0))?;
        rows.collect()
    })
}

// ── Schreiben ────────────────────────────────────────────────

/// Entfernt Verweise auf Cover-Dateien, die es nicht mehr gibt (Spiel zeigt dann den Platzhalter
/// und kann wieder ein Cover bekommen). Gibt die Anzahl der bereinigten Spiele zurück.
pub fn clear_missing_covers(db: &Database, exists: impl Fn(&str) -> bool) -> AppResult<usize> {
    let missing: Vec<String> = used_cover_files(db)?.into_iter().filter(|f| !exists(f)).collect();
    db.with(|c| {
        let mut n = 0;
        for file in &missing {
            n += c.execute("UPDATE games SET cover_file = NULL WHERE cover_file = ?1", [file])?;
        }
        Ok(n)
    })
}

fn set_categories(c: &Connection, game_id: i64, categories: &[String]) -> rusqlite::Result<()> {
    c.execute("DELETE FROM game_categories WHERE game_id = ?1", [game_id])?;
    for name in categories {
        c.execute("INSERT INTO categories (name) VALUES (?1) ON CONFLICT(name) DO NOTHING", [name])?;
        let cat_id: i64 = c.query_row("SELECT id FROM categories WHERE name = ?1", [name], |r| r.get(0))?;
        c.execute(
            "INSERT OR IGNORE INTO game_categories (game_id, category_id) VALUES (?1, ?2)",
            params![game_id, cat_id],
        )?;
    }
    remove_unused_categories(c)
}

fn remove_unused_categories(c: &Connection) -> rusqlite::Result<()> {
    c.execute(
        "DELETE FROM categories WHERE id NOT IN (SELECT category_id FROM game_categories)",
        [],
    )?;
    Ok(())
}

pub fn create(db: &Database, input: GameInput) -> AppResult<i64> {
    let input = normalize(input)?;
    db.with(|c| {
        let tx = c.unchecked_transaction()?;
        tx.execute(
            "INSERT INTO games (name, description, cover_file, exe_path, launch_args, install_path, favorite, process_name)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                input.name,
                input.description,
                input.cover_file,
                input.exe_path,
                input.launch_args,
                input.install_path,
                input.favorite,
                input.process_name
            ],
        )?;
        let id = tx.last_insert_rowid();
        set_categories(&tx, id, &input.categories)?;
        tx.commit()?;
        Ok(id)
    })
}

/// Aktualisiert ein Spiel. Gibt den bisherigen Cover-Dateinamen zurück (zum Aufräumen).
pub fn update(db: &Database, id: i64, input: GameInput) -> AppResult<Option<String>> {
    let input = normalize(input)?;
    let old_cover = db.with(|c| {
        let tx = c.unchecked_transaction()?;
        let old: Option<Option<String>> = tx
            .query_row("SELECT cover_file FROM games WHERE id = ?1", [id], |r| r.get(0))
            .optional()?;
        let Some(old) = old else { return Ok(None) };
        tx.execute(
            &format!(
                "UPDATE games SET name = ?1, description = ?2, cover_file = ?3, exe_path = ?4,
                 launch_args = ?5, install_path = ?6, favorite = ?7, process_name = ?8, updated_at = {NOW}
                 WHERE id = ?9"
            ),
            params![
                input.name,
                input.description,
                input.cover_file,
                input.exe_path,
                input.launch_args,
                input.install_path,
                input.favorite,
                input.process_name,
                id
            ],
        )?;
        set_categories(&tx, id, &input.categories)?;
        tx.commit()?;
        Ok(Some(old))
    })?;
    old_cover.ok_or_else(|| AppError::NotFound(trf!("Spiel #{id}", "Game #{id}")))
}

/// Löscht ein Spiel samt Kategorien-Zuordnung und Einstellungen. Gibt den Cover-Dateinamen zurück.
pub fn delete(db: &Database, id: i64) -> AppResult<Option<String>> {
    let cover = db.with(|c| {
        let tx = c.unchecked_transaction()?;
        let cover: Option<Option<String>> = tx
            .query_row("SELECT cover_file FROM games WHERE id = ?1", [id], |r| r.get(0))
            .optional()?;
        tx.execute("DELETE FROM games WHERE id = ?1", [id])?;
        remove_unused_categories(&tx)?;
        tx.commit()?;
        Ok(cover)
    })?;
    cover.ok_or_else(|| AppError::NotFound(trf!("Spiel #{id}", "Game #{id}")))
}

fn expect_changed(changed: usize, id: i64) -> AppResult<()> {
    if changed == 0 {
        return Err(AppError::NotFound(trf!("Spiel #{id}", "Game #{id}")));
    }
    Ok(())
}

pub fn set_favorite(db: &Database, id: i64, favorite: bool) -> AppResult<()> {
    let n = db.with(|c| c.execute("UPDATE games SET favorite = ?1 WHERE id = ?2", params![favorite, id]))?;
    expect_changed(n, id)
}

pub const BACKLOG_STATUSES: [&str; 4] = ["planned", "playing", "completed", "dropped"];

/// Backlog-Status und Fortschritt setzen. `status = None` nimmt das Spiel aus dem Backlog.
/// „Durchgespielt“ ohne Angabe setzt den Fortschritt auf 100 %.
pub fn set_backlog(db: &Database, id: i64, status: Option<&str>, progress: Option<i64>) -> AppResult<()> {
    let status = status.map(str::trim).filter(|s| !s.is_empty());
    if let Some(s) = status {
        if !BACKLOG_STATUSES.contains(&s) {
            return Err(AppError::Invalid(tr!("Unbekannter Backlog-Status", "Unknown backlog status").into()));
        }
    }
    if progress.is_some_and(|p| !(0..=100).contains(&p)) {
        return Err(AppError::Invalid(tr!("Der Fortschritt muss zwischen 0 und 100 % liegen", "Progress must be between 0 and 100 %").into()));
    }
    let progress = match (status, progress) {
        (None, _) => None,
        (Some("completed"), None) => Some(100),
        (_, p) => p,
    };
    let n = db.with(|c| {
        c.execute(
            &format!(
                "UPDATE games SET backlog_status = ?1, progress = ?2, backlog_updated_at = {NOW},
                   perfect_at = CASE WHEN ?1 = 'completed' THEN perfect_at END WHERE id = ?3"
            ),
            params![status, progress, id],
        )
    })?;
    expect_changed(n, id)
}

/// „100 % geschafft“ setzen oder zurücknehmen. Geht nur bei durchgespielten Spielen.
pub fn set_perfect(db: &Database, id: i64, on: bool) -> AppResult<()> {
    if on && get(db, id)?.backlog_status.as_deref() != Some("completed") {
        return Err(AppError::Invalid(tr!("Markiere das Spiel zuerst als durchgespielt", "Mark the game as completed first").into()));
    }
    let n = db.with(|c| c.execute(&format!("UPDATE games SET perfect_at = CASE WHEN ?2 THEN COALESCE(perfect_at, {NOW}) END WHERE id = ?1"), params![id, on]))?;
    expect_changed(n, id)
}

/// Spiel als Variante eines anderen markieren (z. B. Modpack → Minecraft) und die Java-Erkennung setzen.
pub fn set_variant(db: &Database, id: i64, parent_id: Option<i64>, match_cmd: Option<&str>) -> AppResult<()> {
    if parent_id == Some(id) {
        return Err(AppError::Invalid(tr!("Ein Spiel kann keine Variante von sich selbst sein", "A game can't be a variant of itself").into()));
    }
    let n = db.with(|c| c.execute("UPDATE games SET parent_id = ?1, match_cmd = ?2 WHERE id = ?3", params![parent_id, match_cmd, id]))?;
    expect_changed(n, id)
}

/// Spiel mit dieser Herkunft (z. B. „group“ + „minecraft“), falls vorhanden.
pub fn find_origin(db: &Database, source: &str, external_id: &str) -> AppResult<Option<i64>> {
    db.with(|c| {
        c.query_row("SELECT id FROM games WHERE source = ?1 AND external_id = ?2", params![source, external_id], |r| r.get(0))
            .optional()
    })
}

/// IDs aller Spiele, die Varianten haben (werden selbst nicht erfasst, ihre Varianten schon).
pub fn parent_ids(db: &Database) -> AppResult<std::collections::HashSet<i64>> {
    db.with(|c| {
        let mut stmt = c.prepare("SELECT DISTINCT parent_id FROM games WHERE parent_id IS NOT NULL")?;
        let rows = stmt.query_map([], |r| r.get(0))?;
        rows.collect()
    })
}

/// Spielzeit-Erfassung für ein Spiel ein-/ausschalten.
pub fn set_track(db: &Database, id: i64, track: bool) -> AppResult<()> {
    let n = db.with(|c| c.execute("UPDATE games SET track = ?1 WHERE id = ?2", params![track, id]))?;
    expect_changed(n, id)
}

pub fn set_notes(db: &Database, id: i64, notes: &str) -> AppResult<()> {
    check_len(notes, 20_000, tr!("Die Notiz", "The note"))?;
    let n = db.with(|c| {
        c.execute(
            &format!("UPDATE games SET notes = ?1, updated_at = {NOW} WHERE id = ?2"),
            params![notes, id],
        )
    })?;
    expect_changed(n, id)
}

/// Herkunft eines importierten Spiels merken (z. B. „steam“ + App-ID) – verhindert doppelten Import.
pub fn set_origin(db: &Database, id: i64, source: &str, external_id: &str) -> AppResult<()> {
    let n = db.with(|c| {
        c.execute(
            "UPDATE games SET source = ?1, external_id = ?2 WHERE id = ?3",
            params![source, external_id, id],
        )
    })?;
    expect_changed(n, id)
}

/// Steam-App-ID eines importierten Steam-Spiels (sonst None)
pub fn steam_id(db: &Database, id: i64) -> AppResult<Option<String>> {
    db.with(|c| {
        c.query_row("SELECT external_id FROM games WHERE id = ?1 AND source = 'steam'", [id], |r| r.get(0))
            .optional()
            .map(Option::flatten)
    })
}

/// Alle bekannten Herkünfte (source, external_id) und Installationspfade – für den Abgleich beim Scannen.
pub fn known_origins(db: &Database) -> AppResult<Vec<(String, Option<String>, String)>> {
    db.with(|c| {
        let mut stmt = c.prepare("SELECT source, external_id, install_path FROM games")?;
        let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
        rows.collect()
    })
}

/// Setzt nur das Cover (für die automatische Cover-Suche).
pub fn set_cover(db: &Database, id: i64, cover_file: &str) -> AppResult<()> {
    let n = db.with(|c| {
        c.execute(
            &format!("UPDATE games SET cover_file = ?1, updated_at = {NOW} WHERE id = ?2"),
            params![cover_file, id],
        )
    })?;
    expect_changed(n, id)
}

pub fn mark_played(db: &Database, id: i64) -> AppResult<()> {
    let n = db.with(|c| c.execute(&format!("UPDATE games SET last_played_at = {NOW} WHERE id = ?1"), [id]))?;
    expect_changed(n, id)
}

pub fn get_settings(db: &Database, id: i64) -> AppResult<Vec<GameSetting>> {
    db.with(|c| {
        let mut stmt = c.prepare("SELECT key, value FROM game_settings WHERE game_id = ?1 ORDER BY position")?;
        let rows = stmt.query_map([id], |r| Ok(GameSetting { key: r.get(0)?, value: r.get(1)? }))?;
        rows.collect()
    })
}

/// Ersetzt alle persönlichen Einstellungen eines Spiels (Reihenfolge bleibt erhalten).
pub fn set_settings(db: &Database, id: i64, settings: Vec<GameSetting>) -> AppResult<()> {
    if settings.len() > 50 {
        return Err(AppError::Invalid(tr!("Höchstens 50 Einstellungen pro Spiel", "No more than 50 settings per game").into()));
    }
    let mut clean = Vec::new();
    for s in settings {
        let key = s.key.trim().to_string();
        if key.is_empty() {
            continue;
        }
        check_len(&key, 60, tr!("Ein Einstellungsname", "A setting name"))?;
        check_len(&s.value, 500, tr!("Ein Einstellungswert", "A setting value"))?;
        clean.push(GameSetting { key, value: s.value.trim().to_string() });
    }
    get(db, id)?; // existiert das Spiel?
    db.with(|c| {
        let tx = c.unchecked_transaction()?;
        tx.execute("DELETE FROM game_settings WHERE game_id = ?1", [id])?;
        for (pos, s) in clean.iter().enumerate() {
            tx.execute(
                "INSERT INTO game_settings (game_id, position, key, value) VALUES (?1, ?2, ?3, ?4)",
                params![id, pos as i64, s.key, s.value],
            )?;
        }
        tx.commit()
    })
}

// ── Tests ────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    fn input(name: &str, cats: &[&str]) -> GameInput {
        GameInput {
            name: name.into(),
            categories: cats.iter().map(|s| s.to_string()).collect(),
            ..Default::default()
        }
    }

    #[test]
    fn create_and_get_with_categories() {
        let db = Database::open_in_memory().unwrap();
        let id = create(&db, input("  Valorant ", &["Shooter", "shooter", " Competitive", ""])).unwrap();
        let g = get(&db, id).unwrap();
        assert_eq!(g.name, "Valorant");
        assert_eq!(g.categories, vec!["Competitive", "Shooter"]);
        assert!(!g.favorite);
        assert!(g.last_played_at.is_none());

        // Fehlende Cover-Datei → Verweis wird entfernt, vorhandene bleibt
        set_cover(&db, id, "weg.png").unwrap();
        assert_eq!(clear_missing_covers(&db, |f| f != "weg.png").unwrap(), 1);
        assert!(get(&db, id).unwrap().cover_file.is_none());
        set_cover(&db, id, "da.png").unwrap();
        assert_eq!(clear_missing_covers(&db, |_| true).unwrap(), 0);
    }

    #[test]
    fn normalizes_process_names() {
        assert_eq!(normalize_process_name("  VALORANT-Win64-Shipping ").unwrap(), "valorant-win64-shipping.exe");
        assert_eq!(normalize_process_name("C:\\Games\\Game.EXE").unwrap(), "game.exe");
        assert_eq!(normalize_process_name("").unwrap(), "");
        assert!(normalize_process_name("bad|name").is_err());
    }

    #[test]
    fn rejects_empty_name() {
        let db = Database::open_in_memory().unwrap();
        assert!(matches!(create(&db, input("   ", &[])), Err(AppError::Invalid(_))));
    }

    #[test]
    fn list_is_sorted_by_name() {
        let db = Database::open_in_memory().unwrap();
        create(&db, input("zelda", &[])).unwrap();
        create(&db, input("Apex", &["Shooter"])).unwrap();
        let names: Vec<_> = list(&db).unwrap().into_iter().map(|g| g.name).collect();
        assert_eq!(names, vec!["Apex", "zelda"]);
    }

    #[test]
    fn update_replaces_fields_and_returns_old_cover() {
        let db = Database::open_in_memory().unwrap();
        let mut i = input("Old", &["A"]);
        i.cover_file = Some("old.png".into());
        let id = create(&db, i).unwrap();

        let mut new = input("New", &["B"]);
        new.cover_file = Some("new.png".into());
        new.favorite = true;
        let old = update(&db, id, new).unwrap();
        assert_eq!(old.as_deref(), Some("old.png"));

        let g = get(&db, id).unwrap();
        assert_eq!(g.name, "New");
        assert!(g.favorite);
        assert_eq!(g.categories, vec!["B"]);
        // Kategorie "A" wird nicht mehr benutzt und ist verschwunden.
        let cats: Vec<_> = categories(&db).unwrap().into_iter().map(|c| c.name).collect();
        assert_eq!(cats, vec!["B"]);
    }

    #[test]
    fn delete_cascades_and_reports_missing() {
        let db = Database::open_in_memory().unwrap();
        let id = create(&db, input("Game", &["X"])).unwrap();
        set_settings(&db, id, vec![GameSetting { key: "DPI".into(), value: "800".into() }]).unwrap();
        delete(&db, id).unwrap();
        assert!(matches!(get(&db, id), Err(AppError::NotFound(_))));
        assert!(categories(&db).unwrap().is_empty());
        let left: i64 = db.with(|c| c.query_row("SELECT COUNT(*) FROM game_settings", [], |r| r.get(0))).unwrap();
        assert_eq!(left, 0);
        assert!(matches!(delete(&db, id), Err(AppError::NotFound(_))));
    }

    #[test]
    fn favorite_notes_played_and_settings() {
        let db = Database::open_in_memory().unwrap();
        let id = create(&db, input("Game", &[])).unwrap();
        set_favorite(&db, id, true).unwrap();
        set_notes(&db, id, "Crosshair: 0;P;c;5").unwrap();
        mark_played(&db, id).unwrap();
        set_settings(
            &db,
            id,
            vec![
                GameSetting { key: "Sens".into(), value: "0.35".into() },
                GameSetting { key: "  ".into(), value: "ignoriert".into() },
                GameSetting { key: "DPI".into(), value: "800".into() },
            ],
        )
        .unwrap();

        let g = get(&db, id).unwrap();
        assert!(g.favorite);
        assert_eq!(g.notes, "Crosshair: 0;P;c;5");
        assert!(g.last_played_at.is_some());
        let keys: Vec<_> = get_settings(&db, id).unwrap().into_iter().map(|s| s.key).collect();
        assert_eq!(keys, vec!["Sens", "DPI"]);

        assert!(matches!(set_favorite(&db, 999, true), Err(AppError::NotFound(_))));
    }

    #[test]
    fn backlog_status_and_progress() {
        let db = Database::open_in_memory().unwrap();
        let id = create(&db, input("Elden Ring", &[])).unwrap();
        assert!(get(&db, id).unwrap().backlog_status.is_none());

        set_backlog(&db, id, Some("playing"), Some(40)).unwrap();
        let g = get(&db, id).unwrap();
        assert_eq!((g.backlog_status.as_deref(), g.progress), (Some("playing"), Some(40)));

        // Durchgespielt ohne Angabe = 100 %
        set_backlog(&db, id, Some("completed"), None).unwrap();
        assert_eq!(get(&db, id).unwrap().progress, Some(100));

        // 100 % ist eine eigene Angabe und fällt weg, wenn das Spiel nicht mehr durchgespielt ist
        assert!(!get(&db, id).unwrap().perfect);
        set_perfect(&db, id, true).unwrap();
        assert!(get(&db, id).unwrap().perfect);
        set_backlog(&db, id, Some("playing"), Some(90)).unwrap();
        assert!(!get(&db, id).unwrap().perfect);
        assert!(set_perfect(&db, id, true).is_err());

        assert!(set_backlog(&db, id, Some("wishlist"), None).is_err());
        assert!(set_backlog(&db, id, Some("playing"), Some(101)).is_err());
        assert!(matches!(set_backlog(&db, 999, Some("planned"), None), Err(AppError::NotFound(_))));

        // Entfernen setzt auch den Fortschritt zurück
        set_backlog(&db, id, None, Some(50)).unwrap();
        let g = get(&db, id).unwrap();
        assert_eq!((g.backlog_status, g.progress), (None, None));
    }

    #[test]
    fn tracking_is_on_by_default_and_can_be_switched_off() {
        let db = Database::open_in_memory().unwrap();
        let id = create(&db, input("Wallpaper Engine", &[])).unwrap();
        assert!(get(&db, id).unwrap().track);
        set_track(&db, id, false).unwrap();
        assert!(!get(&db, id).unwrap().track);
        assert!(!list(&db).unwrap()[0].track);
        assert!(matches!(set_track(&db, 999, true), Err(AppError::NotFound(_))));
    }

    #[test]
    fn variants_belong_to_a_parent() {
        let db = Database::open_in_memory().unwrap();
        let parent = create(&db, input("Minecraft", &[])).unwrap();
        set_origin(&db, parent, "group", "minecraft").unwrap();
        let pack = create(&db, input("Pingucraft", &[])).unwrap();
        set_variant(&db, pack, Some(parent), Some("c:\\mc\\instances\\pingucraft")).unwrap();
        let g = get(&db, pack).unwrap();
        assert_eq!(g.parent_id, Some(parent));
        assert_eq!(g.match_cmd.as_deref(), Some("c:\\mc\\instances\\pingucraft"));
        assert_eq!(find_origin(&db, "group", "minecraft").unwrap(), Some(parent));
        assert_eq!(parent_ids(&db).unwrap(), std::collections::HashSet::from([parent]));
        assert!(set_variant(&db, pack, Some(pack), None).is_err());
        // Wird das übergeordnete Spiel gelöscht, bleibt die Variante als eigenständiges Spiel
        delete(&db, parent).unwrap();
        assert_eq!(get(&db, pack).unwrap().parent_id, None);
    }
}
