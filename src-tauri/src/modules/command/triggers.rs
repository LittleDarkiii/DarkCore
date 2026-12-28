//! COMMAND: automatische Auslöser bei Spielstart und Spielende.
//!
//! Der Dienst hört an der Ereignis-Leitung auf „Spiel gestartet/beendet“ (gemeldet vom Spielzeit-Tracker)
//! und startet passende Aktionen. Er läuft nur, solange das Modul COMMAND eingeschaltet ist.

use super::model::{self, Action, Trigger};
use super::CommandRuntime;
use crate::db::{games::Game, Database};
use crate::events::{DcEvent, EventBus};
use crate::modules::ModuleService;
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::RecvTimeoutError;
use std::sync::Arc;
use std::thread::JoinHandle;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};

/// Derselbe Auslöser für dasselbe Spiel feuert höchstens einmal in diesem Zeitraum
/// (schützt z. B. vor Spielen, die beim Start kurz neu starten).
const COOLDOWN: Duration = Duration::from_secs(90);

/// Welche Aktionen passen zu diesem Ereignis? (reine Logik, ohne Seiteneffekte)
pub fn matching_actions(
    triggers: &[Trigger],
    actions: &[Action],
    event: &str,
    game: &Game,
    played_secs: Option<i64>,
) -> Vec<i64> {
    let mut ids: Vec<i64> = triggers
        .iter()
        .filter(|t| t.enabled && t.event == event)
        .filter(|t| match t.scope.as_str() {
            "game" => t.game_id == Some(game.id),
            "category" => t
                .category
                .as_deref()
                .is_some_and(|c| game.categories.iter().any(|g| g.eq_ignore_ascii_case(c))),
            "any" => true,
            _ => false,
        })
        .filter(|t| t.min_minutes == 0 || played_secs.is_some_and(|s| s >= t.min_minutes * 60))
        .filter(|t| actions.iter().any(|a| a.id == t.action_id && a.enabled))
        .map(|t| t.action_id)
        .collect();
    // Eine Aktion mit mehreren passenden Auslösern nur einmal starten
    ids.sort_unstable();
    ids.dedup();
    ids
}

pub struct TriggerService {
    stop: Arc<AtomicBool>,
    handle: Option<JoinHandle<()>>,
}

impl TriggerService {
    pub fn start(app: AppHandle) -> Option<Self> {
        let rx = app.state::<EventBus>().subscribe("command");
        let stop = Arc::new(AtomicBool::new(false));
        let flag = stop.clone();
        let handle = std::thread::Builder::new()
            .name("darkcore-command-triggers".into())
            .spawn(move || {
                let mut last_fired: HashMap<(i64, &'static str, i64), Instant> = HashMap::new();
                while !flag.load(Ordering::Relaxed) {
                    match rx.recv_timeout(Duration::from_millis(500)) {
                        Ok(event) => handle_event(&app, event, &mut last_fired),
                        Err(RecvTimeoutError::Timeout) => {}
                        Err(RecvTimeoutError::Disconnected) => break,
                    }
                }
                // Beim Verlassen wird `rx` freigegeben → die Ereignis-Leitung entfernt den Zuhörer.
            })
            .ok()?;
        Some(Self { stop, handle: Some(handle) })
    }
}

impl ModuleService for TriggerService {
    fn stop(mut self: Box<Self>) {
        self.stop.store(true, Ordering::Relaxed);
        if let Some(h) = self.handle.take() {
            let _ = h.join();
        }
    }
}

fn handle_event(app: &AppHandle, event: DcEvent, last_fired: &mut HashMap<(i64, &'static str, i64), Instant>) {
    let (kind, game_id, played) = match event {
        // Lief das Spiel schon, bevor DARKCORE es bemerkt hat → kein „Start“-Moment, nichts auslösen
        DcEvent::GameStarted { late: true, .. } => return,
        DcEvent::GameStarted { game_id, .. } => ("gameStart", game_id, None),
        DcEvent::GameEnded { game_id, played_secs } => ("gameEnd", game_id, Some(played_secs)),
        _ => return,
    };
    let db = app.state::<Database>();
    let (Ok(game), Ok(triggers), Ok(actions)) =
        (crate::db::games::get(&db, game_id), model::list_triggers(&db, None), model::list_actions(&db))
    else {
        return;
    };
    let runtime = app.state::<CommandRuntime>();
    let now = Instant::now();
    last_fired.retain(|_, t| now.duration_since(*t) < COOLDOWN);
    for action_id in matching_actions(&triggers, &actions, kind, &game, played) {
        let key = (action_id, kind, game_id);
        if last_fired.contains_key(&key) {
            continue;
        }
        last_fired.insert(key, now);
        // Fehler (z. B. „läuft bereits“) landen nicht im Verlauf, weil die Ausführung gar nicht begonnen hat.
        let _ = runtime.start(action_id, kind, &game.name);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn game(id: i64, categories: &[&str]) -> Game {
        Game {
            id,
            name: format!("Spiel {id}"),
            description: String::new(),
            cover_file: None,
            exe_path: String::new(),
            launch_args: String::new(),
            install_path: String::new(),
            process_name: String::new(),
            source: "manual".into(),
            favorite: false,
            notes: String::new(),
            created_at: String::new(),
            updated_at: String::new(),
            last_played_at: None,
            categories: categories.iter().map(|c| c.to_string()).collect(),
            backlog_status: None,
            progress: None,
            backlog_updated_at: None,
            perfect: false,
            track: true,
            external_id: None,
            parent_id: None,
            match_cmd: None,
        }
    }

    fn action(id: i64, enabled: bool) -> Action {
        Action {
            id,
            name: format!("A{id}"),
            icon: "zap".into(),
            description: String::new(),
            steps: vec![],
            on_error: "stop".into(),
            enabled,
            created_at: String::new(),
            updated_at: String::new(),
        }
    }

    fn trigger(action_id: i64, event: &str, scope: &str, game_id: Option<i64>, cat: Option<&str>, min: i64) -> Trigger {
        Trigger {
            id: 0,
            action_id,
            event: event.into(),
            scope: scope.into(),
            game_id,
            category: cat.map(String::from),
            min_minutes: min,
            enabled: true,
        }
    }

    #[test]
    fn matches_game_category_and_any() {
        let actions = [action(1, true), action(2, true), action(3, true)];
        let triggers = [
            trigger(1, "gameStart", "game", Some(7), None, 0),
            trigger(2, "gameStart", "category", None, Some("shooter"), 0),
            trigger(3, "gameStart", "any", None, None, 0),
        ];
        let valorant = game(7, &["Shooter"]);
        assert_eq!(matching_actions(&triggers, &actions, "gameStart", &valorant, None), vec![1, 2, 3]);
        let stardew = game(8, &["Farming"]);
        assert_eq!(matching_actions(&triggers, &actions, "gameStart", &stardew, None), vec![3]);
        // Spielende-Auslöser reagieren nicht auf Spielstart
        assert!(matching_actions(&triggers, &actions, "gameEnd", &valorant, Some(9999)).is_empty());
    }

    #[test]
    fn minimum_playtime_on_game_end() {
        let actions = [action(1, true)];
        let triggers = [trigger(1, "gameEnd", "game", Some(7), None, 30)];
        let g = game(7, &[]);
        assert!(matching_actions(&triggers, &actions, "gameEnd", &g, Some(29 * 60)).is_empty());
        assert_eq!(matching_actions(&triggers, &actions, "gameEnd", &g, Some(30 * 60)), vec![1]);
    }

    #[test]
    fn disabled_actions_and_triggers_are_ignored() {
        let actions = [action(1, false), action(2, true)];
        let mut off = trigger(2, "gameStart", "any", None, None, 0);
        off.enabled = false;
        let triggers = [trigger(1, "gameStart", "any", None, None, 0), off];
        assert!(matching_actions(&triggers, &actions, "gameStart", &game(1, &[]), None).is_empty());
    }

    #[test]
    fn one_action_runs_once_even_with_several_matching_triggers() {
        let actions = [action(1, true)];
        let triggers = [trigger(1, "gameStart", "any", None, None, 0), trigger(1, "gameStart", "game", Some(1), None, 0)];
        assert_eq!(matching_actions(&triggers, &actions, "gameStart", &game(1, &[]), None), vec![1]);
    }
}
