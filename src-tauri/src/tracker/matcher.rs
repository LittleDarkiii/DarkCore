//! Erkennt, welche Spiele aus der Bibliothek gerade laufen.
//!
//! Regeln pro Spiel:
//! 1. Ist ein Prozessname hinterlegt → genau dieser Prozessname.
//! 2. Sonst: jeder Prozess, der aus dem Installationsordner des Spiels gestartet wurde
//!    (findet auch das „echte“ Spiel hinter einem Starter, z. B. VALORANT-Win64-Shipping.exe).
//!    Der Ordner muss eindeutig sein: kein Laufwerk-Stammordner, und kein Ordner, der einen
//!    anderen Spielordner enthält (sonst würden zwei Spiele gleichzeitig zählen).
//! 3. Fallback: Name der hinterlegten EXE-Datei.
//! 0. Vorrang: Erkennung über die Befehlszeile von java(w).exe (`match_cmd`, z. B. Minecraft-Modpacks).
//!    Alle Minecraft-Launcher starten `javaw.exe`; nur der Spielordner in der Befehlszeile verrät die Variante.
//!    Passen mehrere, gewinnt das genaueste Merkmal; der allgemeine Ordner `.minecraft` (Vanilla) zählt zuletzt,
//!    weil auch andere Launcher (z. B. Lunar Client) ihn nutzen.

use std::collections::{HashMap, HashSet};
use std::path::Path;

/// Ein laufender Prozess (nur die Daten, die wir brauchen).
#[derive(Debug, Clone)]
pub struct ProcInfo {
    pub pid: u32,
    /// Dateiname, kleingeschrieben, z. B. "valorant-win64-shipping.exe"
    pub name: String,
    /// Vollständiger Pfad, kleingeschrieben (falls Windows ihn verrät)
    pub path: Option<String>,
    /// Startzeit (Sekunden seit 1970)
    pub start_time: u64,
    /// Befehlszeile, kleingeschrieben mit Backslashes – nur bei java(w).exe gelesen
    pub cmd: Option<String>,
}

/// Was der Tracker über ein Spiel wissen muss.
#[derive(Debug, Clone)]
pub struct GameTarget {
    pub id: i64,
    pub exe_path: String,
    pub install_path: String,
    pub process_name: String,
    /// Merkmal in der Java-Befehlszeile (Spielordner), siehe Modulbeschreibung
    pub match_cmd: Option<String>,
}

#[derive(Debug)]
enum Rule {
    Name(String),
    Folder { dir: String, fallback_name: Option<String> },
    Cmd(String),
}

/// Ist das ein Java-Prozess? (Nur für diese wird die Befehlszeile gelesen.)
pub fn is_java(name: &str) -> bool {
    matches!(name, "javaw.exe" | "java.exe")
}

/// Rang eines Befehlszeilen-Merkmals: allgemeiner Vanilla-Ordner zuletzt, sonst je länger, desto genauer.
fn cmd_rank(needle: &str) -> (u8, usize) {
    (u8::from(!needle.ends_with("\\.minecraft")), needle.len())
}

/// Ordnerpfad vereinheitlichen: kleingeschrieben, Backslashes, mit abschließendem „\“.
fn norm_dir(p: &str) -> Option<String> {
    let p = p.trim().trim_matches('"').replace('/', "\\").to_lowercase();
    let p = p.trim_end_matches('\\');
    if p.is_empty() {
        return None;
    }
    // Laufwerk-Stammordner (z. B. "d:") sind viel zu allgemein.
    if p.len() <= 2 || !p.contains('\\') {
        return None;
    }
    Some(format!("{p}\\"))
}

fn exe_file_name(exe_path: &str) -> Option<String> {
    let path = Path::new(exe_path.trim());
    let is_exe = path.extension().is_some_and(|e| e.eq_ignore_ascii_case("exe"));
    is_exe.then(|| path.file_name()?.to_str().map(str::to_lowercase)).flatten()
}

fn install_dir(target: &GameTarget) -> Option<String> {
    if let Some(dir) = norm_dir(&target.install_path) {
        return Some(dir);
    }
    // Ohne Installationspfad: Ordner der EXE (nur bei echten .exe-Dateien, nicht bei Verknüpfungen)
    exe_file_name(&target.exe_path)?;
    norm_dir(Path::new(target.exe_path.trim()).parent()?.to_str()?)
}

fn build_rules(targets: &[GameTarget]) -> Vec<(i64, Rule)> {
    let dirs: Vec<(i64, Option<String>)> = targets.iter().map(|t| (t.id, install_dir(t))).collect();
    targets
        .iter()
        .zip(&dirs)
        .filter_map(|(t, (_, dir))| {
            if let Some(needle) = t.match_cmd.as_deref().map(|n| n.trim().replace('/', "\\").to_lowercase()).filter(|n| !n.is_empty()) {
                return Some((t.id, Rule::Cmd(needle)));
            }
            if !t.process_name.trim().is_empty() {
                return Some((t.id, Rule::Name(t.process_name.trim().to_lowercase())));
            }
            let fallback_name = exe_file_name(&t.exe_path);
            // Eindeutig? Kein anderer Spielordner darf gleich sein oder darin liegen.
            let usable = dir.as_ref().filter(|d| {
                !dirs
                    .iter()
                    .any(|(other_id, other)| *other_id != t.id && other.as_ref().is_some_and(|o| o.starts_with(d.as_str())))
            });
            match (usable, fallback_name) {
                (Some(dir), fallback_name) => Some((t.id, Rule::Folder { dir: dir.clone(), fallback_name })),
                (None, Some(name)) => Some((t.id, Rule::Name(name))),
                (None, None) => None,
            }
        })
        .collect()
}

/// Zu welchen Spielen gehört dieser Prozess?
fn matches(rules: &[(i64, Rule)], p: &ProcInfo) -> Vec<i64> {
    // Java: höchstens EIN Spiel je Prozess – das mit dem genauesten Merkmal
    if is_java(&p.name) {
        if let Some(cmd) = &p.cmd {
            let best = rules
                .iter()
                .filter_map(|(id, r)| match r {
                    Rule::Cmd(n) if cmd.contains(n.as_str()) => Some((*id, cmd_rank(n))),
                    _ => None,
                })
                .max_by_key(|(_, rank)| *rank);
            if let Some((id, _)) = best {
                return vec![id];
            }
        }
    }
    rules
        .iter()
        .filter(|(_, rule)| match rule {
            Rule::Cmd(_) => false,
            Rule::Name(n) => &p.name == n,
            Rule::Folder { dir, fallback_name } => match &p.path {
                Some(path) => path.starts_with(dir.as_str()),
                // Pfad nicht lesbar (z. B. geschützter Prozess) → Name als Ersatz
                None => fallback_name.as_ref().is_some_and(|n| &p.name == n),
            },
        })
        .map(|(id, _)| *id)
        .collect()
}

/// Liefert für jedes laufende Spiel die früheste Startzeit seiner Prozesse.
pub fn running_games(targets: &[GameTarget], processes: &[ProcInfo], ignore_name: &str) -> HashMap<i64, u64> {
    let rules = build_rules(targets);
    let mut found: HashMap<i64, u64> = HashMap::new();
    for p in processes.iter().filter(|p| p.name != ignore_name) {
        for id in matches(&rules, p) {
            let start = found.entry(id).or_insert(p.start_time);
            *start = (*start).min(p.start_time);
        }
    }
    found
}

/// Welcher Prozess gehört zu welchem laufenden Spiel? (Für „Ist das Spiel im Vordergrund?“.)
/// Großzügiger als die Erkennung: Auch ein anderes Programm aus dem Spielordner zählt, und bei Store-Spielen
/// gehört das Fenster immer `ApplicationFrameHost` – das gilt dann für alle laufenden Spiele.
pub fn window_owners(targets: &[GameTarget], processes: &[ProcInfo], running: &HashMap<i64, u64>) -> HashMap<u32, Vec<i64>> {
    let rules = build_rules(targets);
    let dirs: Vec<(i64, String)> = targets
        .iter()
        .filter(|t| running.contains_key(&t.id) && t.match_cmd.is_none())
        .filter_map(|t| Some((t.id, install_dir(t)?)))
        .collect();
    let mut owners = HashMap::new();
    for p in processes {
        let mut ids: Vec<i64> = if p.name == "applicationframehost.exe" {
            running.keys().copied().collect()
        } else {
            matches(&rules, p).into_iter().filter(|id| running.contains_key(id)).collect()
        };
        if let Some(path) = &p.path {
            ids.extend(dirs.iter().filter(|(_, d)| path.starts_with(d.as_str())).map(|(id, _)| *id));
        }
        ids.sort_unstable();
        ids.dedup();
        if !ids.is_empty() {
            owners.insert(p.pid, ids);
        }
    }
    owners
}

/// IDs der Spiele, die gar nicht automatisch erkannt werden können (für Hinweise in der Oberfläche).
pub fn untrackable(targets: &[GameTarget]) -> HashSet<i64> {
    let tracked: HashSet<i64> = build_rules(targets).into_iter().map(|(id, _)| id).collect();
    targets.iter().map(|t| t.id).filter(|id| !tracked.contains(id)).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn game(id: i64, exe: &str, install: &str, process: &str) -> GameTarget {
        GameTarget { id, exe_path: exe.into(), install_path: install.into(), process_name: process.into(), match_cmd: None }
    }

    fn proc(name: &str, path: Option<&str>, start: u64) -> ProcInfo {
        ProcInfo { pid: 0, name: name.into(), path: path.map(|p| p.to_lowercase()), start_time: start, cmd: None }
    }

    #[test]
    fn finds_real_game_behind_launcher_via_install_folder() {
        let games = vec![game(3, "D:\\Riot Games\\VALORANT\\live\\VALORANT.exe", "D:\\Riot Games\\VALORANT\\live", "")];
        let procs = vec![
            proc("riotclientservices.exe", Some("D:\\Riot Games\\Riot Client\\RiotClientServices.exe"), 10),
            proc(
                "valorant-win64-shipping.exe",
                Some("D:\\Riot Games\\VALORANT\\live\\ShooterGame\\Binaries\\Win64\\VALORANT-Win64-Shipping.exe"),
                50,
            ),
        ];
        assert_eq!(running_games(&games, &procs, "darkcore.exe"), HashMap::from([(3, 50)]));
    }

    #[test]
    fn uses_earliest_start_time_of_all_game_processes() {
        let games = vec![game(1, "D:\\Steam\\steamapps\\common\\Game\\game.exe", "", "")];
        let procs = vec![
            proc("game.exe", Some("D:\\Steam\\steamapps\\common\\Game\\game.exe"), 100),
            proc("crashhandler.exe", Some("D:\\Steam\\steamapps\\common\\Game\\bin\\crashhandler.exe"), 90),
        ];
        assert_eq!(running_games(&games, &procs, ""), HashMap::from([(1, 90)]));
    }

    #[test]
    fn finds_the_game_behind_the_active_window() {
        let games = vec![game(1, "", "D:\\Games\\A", "helper.exe"), game(2, "", "D:\\Games\\B", "")];
        let procs = vec![
            ProcInfo { pid: 10, ..proc("helper.exe", Some("D:\\Games\\A\\helper.exe"), 1) },
            ProcInfo { pid: 11, ..proc("a.exe", Some("D:\\Games\\A\\bin\\a.exe"), 1) },
            ProcInfo { pid: 12, ..proc("b.exe", Some("D:\\Games\\B\\b.exe"), 1) },
            ProcInfo { pid: 13, ..proc("applicationframehost.exe", None, 1) },
            ProcInfo { pid: 14, ..proc("discord.exe", Some("C:\\Discord\\discord.exe"), 1) },
        ];
        // Nur Spiel 1 läuft
        let owners = window_owners(&games, &procs, &HashMap::from([(1, 1)]));
        assert_eq!(owners, HashMap::from([(10, vec![1]), (11, vec![1]), (13, vec![1])]));
    }

    #[test]
    fn explicit_process_name_wins() {
        let games = vec![game(7, "C:\\Users\\me\\Desktop\\Spiel.url", "", "Spiel-Win64.exe")];
        let procs = vec![proc("spiel-win64.exe", None, 5)];
        assert_eq!(running_games(&games, &procs, ""), HashMap::from([(7, 5)]));
    }

    #[test]
    fn shared_parent_folder_falls_back_to_exe_name() {
        // Spiel A hat "D:\Games" als Ordner, Spiel B liegt darin → A darf nicht alles zählen.
        let games = vec![
            game(1, "D:\\Games\\a.exe", "D:\\Games", ""),
            game(2, "D:\\Games\\B\\b.exe", "D:\\Games\\B", ""),
        ];
        let procs = vec![proc("b.exe", Some("D:\\Games\\B\\b.exe"), 1)];
        assert_eq!(running_games(&games, &procs, ""), HashMap::from([(2, 1)]));
    }

    #[test]
    fn drive_roots_and_shortcuts_without_folder_are_not_guessed() {
        let games = vec![
            game(1, "C:\\Users\\me\\Desktop\\Game.url", "", ""),
            game(2, "D:\\game.exe", "D:\\", ""),
        ];
        assert_eq!(untrackable(&games), HashSet::from([1]));
        // Spiel 2 nutzt den EXE-Namen statt des Laufwerks D:\
        let procs = vec![proc("other.exe", Some("D:\\other.exe"), 1), proc("game.exe", Some("D:\\game.exe"), 2)];
        assert_eq!(running_games(&games, &procs, ""), HashMap::from([(2, 2)]));
    }

    #[test]
    fn minecraft_variants_are_told_apart_by_the_java_command_line() {
        let mc = |id, needle: &str| GameTarget {
            id,
            exe_path: String::new(),
            install_path: String::new(),
            process_name: String::new(),
            match_cmd: Some(needle.into()),
        };
        let games = vec![
            mc(1, "c:\\users\\x\\appdata\\roaming\\.minecraft"),
            mc(2, "c:\\users\\x\\curseforge\\minecraft\\instances\\pingucraft"),
            mc(3, ".lunarclient"),
        ];
        let java = |cmd: &str, start| ProcInfo { pid: 0, name: "javaw.exe".into(), path: None, start_time: start, cmd: Some(cmd.into()) };
        // CurseForge-Modpack
        let cf = java("c:\\java\\javaw.exe -xmx4g --gamedir c:\\users\\x\\curseforge\\minecraft\\instances\\pingucraft --version 1.21", 10);
        assert_eq!(running_games(&games, &[cf], ""), HashMap::from([(2, 10)]));
        // Lunar nutzt auch .minecraft als Spielordner – zählt trotzdem als Lunar, nicht als Vanilla
        let lunar = java("c:\\users\\x\\.lunarclient\\jre\\bin\\javaw.exe --gamedir c:\\users\\x\\appdata\\roaming\\.minecraft", 20);
        assert_eq!(running_games(&games, &[lunar], ""), HashMap::from([(3, 20)]));
        // Vanilla
        let vanilla = java("javaw.exe --gamedir c:\\users\\x\\appdata\\roaming\\.minecraft --assetsdir x", 30);
        assert_eq!(running_games(&games, &[vanilla], ""), HashMap::from([(1, 30)]));
        // Anderes Java-Programm: nichts
        let other = java("javaw.exe -jar c:\\tools\\something.jar", 40);
        assert!(running_games(&games, &[other], "").is_empty());
        // Merkmale nur bei Java-Prozessen
        let not_java = ProcInfo { pid: 0, name: "notepad.exe".into(), path: None, start_time: 1, cmd: Some(".lunarclient".into()) };
        assert!(running_games(&games, &[not_java], "").is_empty());
        assert!(untrackable(&games).is_empty());
    }

    #[test]
    fn ignores_darkcore_itself() {
        let games = vec![game(1, "C:\\Tools\\DARKCORE\\darkcore.exe", "C:\\Tools\\DARKCORE", "")];
        let procs = vec![proc("darkcore.exe", Some("C:\\Tools\\DARKCORE\\darkcore.exe"), 1)];
        assert!(running_games(&games, &procs, "darkcore.exe").is_empty());
    }
}
