//! Commands = Funktionen, die das Frontend über `invoke("name")` aufrufen kann.
//! Sie sind bewusst dünn: prüfen Eingaben, rufen `db`/Services auf, geben Ergebnis zurück.

pub mod app;
pub mod command;
pub mod discovery;
pub mod feedback;
pub mod fonts;
pub mod games;
pub mod launchers;
pub mod mods;
pub mod modules;
pub mod music;
pub mod monitor;
pub mod performance;
pub mod projects;
pub mod quiz;
pub mod stats;
pub mod system;
pub mod tools;
pub mod watchdog;
pub mod settings;
