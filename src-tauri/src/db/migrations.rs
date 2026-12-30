//! Schema-Migrationen. Neue Migration = neue SQL-Datei + neuer Eintrag in `MIGRATIONS`.
//! Bereits ausgelieferte Migrationen werden NIE verändert, sonst gehen Nutzerdaten kaputt.

use crate::error::AppResult;
use rusqlite::Connection;

const MIGRATIONS: &[&str] = &[
    include_str!("migrations/001_init.sql"),
    include_str!("migrations/002_games.sql"),
    include_str!("migrations/003_play_sessions.sql"),
    include_str!("migrations/004_tools.sql"),
    include_str!("migrations/005_performance.sql"),
    include_str!("migrations/006_settings.sql"),
    include_str!("migrations/007_command.sql"),
    include_str!("migrations/008_notifications.sql"),
    include_str!("migrations/009_perf_hourly.sql"),
    include_str!("migrations/010_projects.sql"),
    include_str!("migrations/011_music.sql"),
    include_str!("migrations/012_music_art.sql"),
    include_str!("migrations/013_projects_v2.sql"),
    include_str!("migrations/014_backlog.sql"),
    include_str!("migrations/015_game_tracking.sql"),
    include_str!("migrations/016_music_source.sql"),
    include_str!("migrations/017_music_main_artist.sql"),
    include_str!("migrations/018_variants.sql"),
    include_str!("migrations/019_achievements.sql"),
    include_str!("migrations/020_music_achievements.sql"),
    include_str!("migrations/021_quiz.sql"),
    include_str!("migrations/022_catalog.sql"),
    include_str!("migrations/023_mods.sql"),
    include_str!("migrations/024_ranks.sql"),
    include_str!("migrations/025_profile_share.sql"),
];

/// Neueste Schema-Version, die diese App-Version kennt.
pub fn latest() -> i64 {
    MIGRATIONS.len() as i64
}

pub fn run(conn: &mut Connection) -> AppResult<()> {
    let current: i64 = conn.pragma_query_value(None, "user_version", |r| r.get(0))?;
    for (index, sql) in MIGRATIONS.iter().enumerate() {
        let version = index as i64 + 1;
        if version <= current {
            continue;
        }
        // Jede Migration läuft komplett oder gar nicht (Transaktion).
        let tx = conn.transaction()?;
        tx.execute_batch(sql)?;
        tx.pragma_update(None, "user_version", version)?;
        tx.commit()?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn running_twice_is_safe() {
        let mut conn = Connection::open_in_memory().unwrap();
        run(&mut conn).unwrap();
        run(&mut conn).unwrap();
        let v: i64 = conn.pragma_query_value(None, "user_version", |r| r.get(0)).unwrap();
        assert_eq!(v, latest());
    }

    #[test]
    fn duplicate_sessions_after_a_restart_are_cleaned_up() {
        let mut conn = Connection::open_in_memory().unwrap();
        for sql in &MIGRATIONS[..18] {
            conn.execute_batch(sql).unwrap();
        }
        conn.pragma_update(None, "user_version", 18).unwrap();
        conn.execute_batch(
            "INSERT INTO games (id, name) VALUES (1, 'A'), (2, 'B');
             INSERT INTO play_sessions (id, game_id, started_at, ended_at, duration_secs, source) VALUES
               (1, 1, '2026-01-01T10:00:00Z', '2026-01-01T11:00:00Z', 3600, 'tracked'),
               (2, 1, '2026-01-01T10:00:00Z', '2026-01-01T12:00:00Z', 7200, 'tracked'),
               (3, 1, '2026-01-01T10:00:00Z', '2026-01-01T11:00:00Z', 3600, 'manual'),
               (4, 2, '2026-01-01T10:00:00Z', '2026-01-01T11:00:00Z', 3600, 'tracked'),
               (5, 2, '2026-01-01T10:00:00Z', '2026-01-01T11:00:00Z', 3600, 'tracked'),
               (6, 1, '2026-01-01T13:00:00Z', '2026-01-01T14:00:00Z', 3600, 'tracked');",
        )
        .unwrap();
        run(&mut conn).unwrap();
        let mut stmt = conn.prepare("SELECT id FROM play_sessions ORDER BY id").unwrap();
        let ids: Vec<i64> = stmt.query_map([], |r| r.get(0)).unwrap().map(Result::unwrap).collect();
        assert_eq!(ids, vec![2, 3, 5, 6]);
    }
}
