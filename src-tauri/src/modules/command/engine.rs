//! COMMAND: Ausführung einer Aktion – Schritt für Schritt, strikt nacheinander.
//!
//! Die eigentlichen Wirkungen (Spiel starten, Timer stellen …) stecken hinter `Executor`.
//! So lässt sich die Ablauflogik (Reihenfolge, Fehlerverhalten, Verschachtelung, Schleifenschutz)
//! testen, ohne dass dabei wirklich Programme starten.

use super::model::{Action, Step, StepError, MAX_DEPTH, MAX_STEPS};
use std::sync::atomic::{AtomicBool, Ordering};

/// Wirkungen der Schritte (in der App: echte Funktionen von DARKCORE; im Test: Attrappe).
pub trait Executor {
    /// Führt einen einzelnen Schritt aus. Kehrt erst zurück, wenn der Schritt abgeschlossen ist.
    /// (`RunAction` wird nicht hier, sondern von der Ablauflogik selbst erledigt.)
    fn execute(&self, step: &Step, cancel: &AtomicBool) -> Result<(), String>;
    /// Lädt eine Aktion (für „Andere Aktion ausführen“).
    fn load(&self, id: i64) -> Option<Action>;
    /// Kurzer, verständlicher Name des Schritts (z. B. „Spiel starten: VALORANT“).
    fn label(&self, step: &Step) -> String;
}

/// Fortschritt für die Anzeige.
#[derive(Debug, Clone, PartialEq)]
pub struct Progress {
    /// Laufende Nummer des gerade begonnenen Schritts über die ganze Ausführung (ab 1)
    pub step: usize,
    pub label: String,
    /// Verschachtelungsebene (1 = Hauptaktion)
    pub depth: usize,
}

#[derive(Debug, Clone, Default, PartialEq)]
pub struct Outcome {
    pub steps_total: usize,
    pub steps_ok: usize,
    pub errors: Vec<StepError>,
    pub cancelled: bool,
}

impl Outcome {
    /// "ok" | "partial" | "failed"
    pub fn status(&self, stopped: bool) -> &'static str {
        if self.errors.is_empty() && !self.cancelled {
            "ok"
        } else if stopped || self.cancelled || self.steps_ok == 0 {
            "failed"
        } else {
            "partial"
        }
    }
}

pub struct Runner<'a> {
    exec: &'a dyn Executor,
    cancel: &'a AtomicBool,
    progress: &'a mut dyn FnMut(Progress),
    stack: Vec<i64>,
    pub outcome: Outcome,
}

impl<'a> Runner<'a> {
    pub fn new(exec: &'a dyn Executor, cancel: &'a AtomicBool, progress: &'a mut dyn FnMut(Progress)) -> Self {
        Self { exec, cancel, progress, stack: Vec::new(), outcome: Outcome::default() }
    }

    /// Führt eine Aktion aus. Rückgabe: true = vollständig durchgelaufen (ggf. mit „weitermachen“-Fehlern),
    /// false = abgebrochen (Fehler mit „abbrechen“ oder vom Nutzer gestoppt).
    pub fn run(&mut self, action: &Action) -> bool {
        if self.stack.contains(&action.id) {
            self.fail(0, &action.name, tr!("Endlosschleife verhindert: Die Aktion ruft sich selbst wieder auf", "Endless loop prevented: the action calls itself again"));
            return false;
        }
        if self.stack.len() >= MAX_DEPTH {
            self.fail(0, &action.name, &trf!("Höchstens {MAX_DEPTH} Ebenen verschachtelter Aktionen", "No more than {MAX_DEPTH} levels of nested actions"));
            return false;
        }
        if action.steps.len() > MAX_STEPS {
            self.fail(0, &action.name, &trf!("Höchstens {MAX_STEPS} Schritte pro Aktion", "No more than {MAX_STEPS} steps per action"));
            return false;
        }
        self.stack.push(action.id);
        let depth = self.stack.len();
        let stop_on_error = action.on_error != "continue";
        let mut completed = true;

        for (i, step) in action.steps.iter().enumerate() {
            if self.cancel.load(Ordering::Relaxed) {
                self.outcome.cancelled = true;
                completed = false;
                break;
            }
            let label = self.exec.label(step);
            let label = if depth > 1 { format!("{} → {label}", action.name) } else { label };
            self.outcome.steps_total += 1;
            (self.progress)(Progress { step: self.outcome.steps_total, label: label.clone(), depth });

            let result = match step {
                Step::RunAction { action_id } => match self.exec.load(*action_id) {
                    None => Err(tr!("Die aufgerufene Aktion gibt es nicht mehr", "The called action no longer exists").to_string()),
                    Some(inner) if !inner.enabled => Err(trf!("„{}“ ist ausgeschaltet", "“{}” is turned off", inner.name)),
                    Some(inner) => {
                        if self.run(&inner) {
                            Ok(())
                        } else if self.cancel.load(Ordering::Relaxed) {
                            Err(tr!("Vom Nutzer gestoppt", "Stopped by user").to_string())
                        } else {
                            Err(trf!("„{}“ wurde wegen eines Fehlers abgebrochen", "“{}” was stopped because of an error", inner.name))
                        }
                    }
                },
                other => self.exec.execute(other, self.cancel),
            };

            match result {
                Ok(()) => self.outcome.steps_ok += 1,
                Err(message) => {
                    if self.cancel.load(Ordering::Relaxed) {
                        self.outcome.cancelled = true;
                        completed = false;
                        break;
                    }
                    // Fehler der inneren Aktion stehen schon im Verlauf – hier nur den Aufruf vermerken
                    self.fail(i + 1, &label, &message);
                    if stop_on_error {
                        completed = false;
                        break;
                    }
                }
            }
        }
        self.stack.pop();
        completed
    }

    fn fail(&mut self, step: usize, label: &str, message: &str) {
        self.outcome.errors.push(StepError { step, label: label.into(), message: message.into() });
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;
    use std::collections::HashMap;

    /// Attrappe: merkt sich die Reihenfolge, „Benachrichtigung“ mit Titel „FEHLER“ schlägt fehl.
    #[derive(Default)]
    struct Fake {
        log: RefCell<Vec<String>>,
        actions: HashMap<i64, Action>,
        cancel_after: Option<usize>,
        cancel_flag: Option<&'static AtomicBool>,
    }

    impl Executor for Fake {
        fn execute(&self, step: &Step, _cancel: &AtomicBool) -> Result<(), String> {
            let label = self.label(step);
            self.log.borrow_mut().push(label.clone());
            if let (Some(n), Some(flag)) = (self.cancel_after, self.cancel_flag) {
                if self.log.borrow().len() >= n {
                    flag.store(true, Ordering::Relaxed);
                }
            }
            if label == "FEHLER" {
                Err("absichtlich".into())
            } else {
                Ok(())
            }
        }
        fn load(&self, id: i64) -> Option<Action> {
            self.actions.get(&id).cloned()
        }
        fn label(&self, step: &Step) -> String {
            match step {
                Step::Notify { title, .. } => title.clone(),
                Step::Wait { seconds } => format!("warten {seconds}"),
                Step::RunAction { action_id } => format!("Aktion {action_id}"),
                _ => "?".into(),
            }
        }
    }

    fn n(t: &str) -> Step {
        Step::Notify { title: t.into(), message: String::new() }
    }

    fn action(id: i64, steps: Vec<Step>, on_error: &str) -> Action {
        Action {
            id,
            name: format!("A{id}"),
            icon: "zap".into(),
            description: String::new(),
            steps,
            on_error: on_error.into(),
            enabled: true,
            created_at: String::new(),
            updated_at: String::new(),
        }
    }

    fn run(fake: &Fake, a: &Action) -> (bool, Outcome, Vec<Progress>) {
        let cancel = fake.cancel_flag.unwrap_or(Box::leak(Box::new(AtomicBool::new(false))));
        let mut seen = Vec::new();
        let mut progress = |p: Progress| seen.push(p);
        let mut runner = Runner::new(fake, cancel, &mut progress);
        let ok = runner.run(a);
        let outcome = runner.outcome;
        (ok, outcome, seen)
    }

    #[test]
    fn steps_run_strictly_in_order() {
        let fake = Fake::default();
        let a = action(1, vec![n("Discord"), n("Riot"), Step::Wait { seconds: 10 }, n("VALORANT")], "stop");
        let (ok, out, progress) = run(&fake, &a);
        assert!(ok);
        assert_eq!(*fake.log.borrow(), vec!["Discord", "Riot", "warten 10", "VALORANT"]);
        assert_eq!(out.status(!ok), "ok");
        assert_eq!(progress.iter().map(|p| p.step).collect::<Vec<_>>(), vec![1, 2, 3, 4]);
    }

    #[test]
    fn stop_on_error_aborts_the_rest() {
        let fake = Fake::default();
        let a = action(1, vec![n("eins"), n("FEHLER"), n("drei")], "stop");
        let (ok, out, _) = run(&fake, &a);
        assert!(!ok);
        assert_eq!(*fake.log.borrow(), vec!["eins", "FEHLER"]);
        assert_eq!(out.errors.len(), 1);
        assert_eq!(out.errors[0].step, 2);
        assert_eq!(out.status(!ok), "failed");
    }

    #[test]
    fn continue_on_error_runs_everything() {
        let fake = Fake::default();
        let a = action(1, vec![n("eins"), n("FEHLER"), n("drei")], "continue");
        let (ok, out, _) = run(&fake, &a);
        assert!(ok);
        assert_eq!(fake.log.borrow().len(), 3);
        assert_eq!(out.steps_ok, 2);
        assert_eq!(out.status(!ok), "partial");
    }

    #[test]
    fn nested_actions_run_inline() {
        let mut fake = Fake::default();
        fake.actions.insert(2, action(2, vec![n("innen 1"), n("innen 2")], "stop"));
        let a = action(1, vec![n("vorher"), Step::RunAction { action_id: 2 }, n("nachher")], "stop");
        let (ok, out, _) = run(&fake, &a);
        assert!(ok);
        assert_eq!(*fake.log.borrow(), vec!["vorher", "innen 1", "innen 2", "nachher"]);
        assert_eq!(out.steps_total, 5); // 3 außen + 2 innen
    }

    #[test]
    fn loops_are_stopped_at_runtime() {
        // Falls die Datenbank (z. B. durch ein altes Backup) doch einen Kreis enthält
        let mut fake = Fake::default();
        fake.actions.insert(1, action(1, vec![Step::RunAction { action_id: 2 }], "stop"));
        fake.actions.insert(2, action(2, vec![Step::RunAction { action_id: 1 }], "stop"));
        let (ok, out, _) = run(&fake, &fake.actions[&1].clone());
        assert!(!ok);
        assert!(out.errors.iter().any(|e| e.message.contains("Endlosschleife")));
    }

    #[test]
    fn nesting_is_limited_to_three_levels() {
        let mut fake = Fake::default();
        fake.actions.insert(2, action(2, vec![Step::RunAction { action_id: 3 }], "stop"));
        fake.actions.insert(3, action(3, vec![Step::RunAction { action_id: 4 }], "stop"));
        fake.actions.insert(4, action(4, vec![n("zu tief")], "stop"));
        let a = action(1, vec![Step::RunAction { action_id: 2 }], "stop");
        let (ok, out, _) = run(&fake, &a);
        assert!(!ok);
        assert!(fake.log.borrow().is_empty());
        assert!(out.errors.iter().any(|e| e.message.contains("Ebenen")));
    }

    #[test]
    fn disabled_nested_actions_do_not_run() {
        let mut fake = Fake::default();
        let mut off = action(2, vec![n("innen")], "stop");
        off.enabled = false;
        fake.actions.insert(2, off);
        let (ok, _, _) = run(&fake, &action(1, vec![Step::RunAction { action_id: 2 }], "stop"));
        assert!(!ok);
        assert!(fake.log.borrow().is_empty());
    }

    #[test]
    fn stopping_ends_the_run_after_the_current_step() {
        static CANCEL: AtomicBool = AtomicBool::new(false);
        let fake = Fake { cancel_after: Some(2), cancel_flag: Some(&CANCEL), ..Default::default() };
        let a = action(1, vec![n("eins"), n("zwei"), n("drei")], "continue");
        let (ok, out, _) = run(&fake, &a);
        assert!(!ok);
        assert_eq!(fake.log.borrow().len(), 2);
        assert!(out.cancelled);
        assert_eq!(out.status(!ok), "failed");
    }
}
