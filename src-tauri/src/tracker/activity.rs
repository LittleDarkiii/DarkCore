//! Aktive Spielzeit: Das Spiel ist im Vordergrund und es gab in den letzten 10 Minuten eine Eingabe.
//!
//! Nur für die Erfolge – die normale Spielzeit bleibt unverändert. DARKCORE fragt Windows lediglich, WANN zuletzt
//! etwas bedient wurde (Maus/Tastatur) und ob sich ein Controller bewegt. Was gedrückt wurde, wird weder
//! gespeichert noch ausgewertet; es gibt keine Hooks und keinen Zugriff auf das Spiel (Anti-Cheat).

use std::collections::HashMap;
use std::time::{Duration, Instant};
use windows_sys::Win32::Media::Multimedia::{joyGetPosEx, JOYINFOEX};
use windows_sys::Win32::System::SystemInformation::GetTickCount;
use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
use windows_sys::Win32::UI::Input::XboxController::{XInputGetState, XINPUT_STATE};
use windows_sys::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId};

/// So lange ohne Eingabe gilt man noch als aktiv (Zwischensequenzen, Ladebildschirme).
const IDLE_AFTER: Duration = Duration::from_secs(10 * 60);
/// Ist ein Controller angesteckt, dessen Bewegung nie ankam, gilt mehr Nachsicht – aber nicht unbegrenzt:
/// Ein bloß angesteckter Flightstick oder ein Lenkrad soll den Schutz nicht abschalten.
const IDLE_AFTER_UNCERTAIN: Duration = Duration::from_secs(60 * 60);
/// Angeschlossene Controller so oft suchen (die Suche ist langsamer als das Abfragen).
const SEARCH_EVERY: Duration = Duration::from_secs(30);
/// Längere Lücken (z. B. Energiesparmodus) zählen nicht als aktiv.
const MAX_STEP: Duration = Duration::from_secs(5);
/// Lief das Spiel schon, bevor DARKCORE offen war, zählt davon höchstens so viel als aktiv.
pub const MAX_UNSEEN_SECS: i64 = 2 * 3600;

/// Alle Achsen, Knöpfe und das Steuerkreuz lesen (fehlt in windows-sys)
const JOY_RETURNALL: u32 = 0xFF;
/// Xbox-Controller: nur echte Auslenkung zählt (Stick-Drift nicht).
const STICK_DEADZONE: u32 = 9000;
const TRIGGER_THRESHOLD: u8 = 30;
/// Andere Controller: so weit muss sich eine Achse (0–65535) bewegen.
const AXIS_MOVE: u32 = 6000;

#[derive(Debug, Clone, Copy, PartialEq)]
struct Joy {
    axes: [u32; 6],
    buttons: u32,
    pov: u32,
}

fn joy_moved(a: &Joy, b: &Joy) -> bool {
    a.buttons != b.buttons || a.pov != b.pov || a.axes.iter().zip(&b.axes).any(|(x, y)| x.abs_diff(*y) > AXIS_MOVE)
}

fn read_joy(id: u32) -> Option<Joy> {
    let mut i = JOYINFOEX { dwSize: size_of::<JOYINFOEX>() as u32, dwFlags: JOY_RETURNALL, ..Default::default() };
    // SAFETY: gültiger Zeiger auf eine Struktur mit gesetzter Größe
    let found = unsafe { joyGetPosEx(id, &mut i) } == 0;
    found.then_some(Joy { axes: [i.dwXpos, i.dwYpos, i.dwZpos, i.dwRpos, i.dwUpos, i.dwVpos], buttons: i.dwButtons, pov: i.dwPOV })
}

/// (Paketnummer, gerade benutzt?)
fn read_xbox(id: u32) -> Option<(u32, bool)> {
    let mut s = XINPUT_STATE::default();
    // SAFETY: gültiger Zeiger, Rückgabewert 0 = Controller vorhanden
    if unsafe { XInputGetState(id, &mut s) } != 0 {
        return None;
    }
    let g = s.Gamepad;
    let stick = [g.sThumbLX, g.sThumbLY, g.sThumbRX, g.sThumbRY].iter().any(|v| u32::from(v.unsigned_abs()) > STICK_DEADZONE);
    let used = g.wButtons != 0 || g.bLeftTrigger > TRIGGER_THRESHOLD || g.bRightTrigger > TRIGGER_THRESHOLD || stick;
    Some((s.dwPacketNumber, used))
}

/// Zeit seit der letzten Maus-/Tastatureingabe.
fn since_keyboard_or_mouse() -> Duration {
    let mut info = LASTINPUTINFO { cbSize: size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };
    // SAFETY: gültiger Zeiger auf eine Struktur mit gesetzter Größe
    unsafe {
        if GetLastInputInfo(&mut info) == 0 {
            return Duration::ZERO; // unbekannt → zugunsten des Spielers
        }
        Duration::from_millis(u64::from(GetTickCount().wrapping_sub(info.dwTime)))
    }
}

fn foreground_pid() -> u32 {
    let mut pid = 0;
    // SAFETY: Das Fenster darf null sein (dann bleibt pid 0)
    unsafe { GetWindowThreadProcessId(GetForegroundWindow(), &mut pid) };
    pid
}

#[derive(Default)]
struct Controllers {
    xbox: HashMap<u32, u32>,
    joys: HashMap<u32, Joy>,
    /// Hat sich ein anderer Controller schon einmal bewegt? Dann lässt er sich zuverlässig lesen.
    joys_work: bool,
    last_search: Option<Instant>,
    last_used: Option<Instant>,
}

impl Controllers {
    fn poll(&mut self, now: Instant) {
        let search = self.last_search.is_none_or(|t| now - t >= SEARCH_EVERY);
        if search {
            self.last_search = Some(now);
        }
        for id in 0..4 {
            if !search && !self.xbox.contains_key(&id) {
                continue;
            }
            if let Some((packet, used)) = read_xbox(id) {
                if self.xbox.insert(id, packet).is_some_and(|old| old != packet) && used {
                    self.last_used = Some(now);
                }
            } else {
                self.xbox.remove(&id);
            }
        }
        for id in 0..16 {
            if !search && !self.joys.contains_key(&id) {
                continue;
            }
            let Some(joy) = read_joy(id) else {
                self.joys.remove(&id);
                continue;
            };
            match self.joys.get(&id) {
                Some(old) if !joy_moved(old, &joy) => {} // alten Stand behalten: langsame Bewegung summiert sich
                Some(_) => {
                    self.joys.insert(id, joy);
                    self.joys_work = true;
                    self.last_used = Some(now);
                }
                None => {
                    self.joys.insert(id, joy);
                }
            }
        }
    }

    /// So lange ohne Eingabe gilt man noch als aktiv.
    fn idle_after(&self) -> Duration {
        if !self.joys_work && self.joys.len() > self.xbox.len() {
            IDLE_AFTER_UNCERTAIN
        } else {
            IDLE_AFTER
        }
    }
}

/// Misst sekündlich, ob gerade aktiv gespielt wird.
#[derive(Default)]
pub struct ActivityMeter {
    controllers: Controllers,
    last_tick: Option<Instant>,
}

impl ActivityMeter {
    /// Kein Spiel aktiv → Messung pausiert.
    pub fn pause(&mut self) {
        self.last_tick = None;
    }

    /// Gibt (Prozess im Vordergrund, aktive Zeit seit dem letzten Aufruf) zurück; None = gerade nicht aktiv.
    pub fn tick(&mut self) -> Option<(u32, Duration)> {
        let now = Instant::now();
        let step = self.last_tick.replace(now).map_or(Duration::ZERO, |t| now - t);
        self.controllers.poll(now);
        let idle = match self.controllers.last_used {
            Some(t) => since_keyboard_or_mouse().min(now - t),
            None => since_keyboard_or_mouse(),
        };
        (step <= MAX_STEP && idle < self.controllers.idle_after()).then(|| (foreground_pid(), step))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const REST: Joy = Joy { axes: [32767; 6], buttons: 0, pov: 65535 };

    #[test]
    fn small_drift_is_not_input() {
        let mut j = REST;
        j.axes[0] += 3000;
        assert!(!joy_moved(&REST, &j));
        j.axes[0] += 4000;
        assert!(joy_moved(&REST, &j));
        assert!(joy_moved(&REST, &Joy { buttons: 1, ..REST }));
    }

    #[test]
    fn unreadable_controllers_get_more_time_but_not_unlimited() {
        let mut c = Controllers::default();
        assert_eq!(c.idle_after(), IDLE_AFTER);
        c.joys.insert(0, REST);
        assert_eq!(c.idle_after(), IDLE_AFTER_UNCERTAIN);
        c.xbox.insert(0, 1); // derselbe Controller, über XInput lesbar
        assert_eq!(c.idle_after(), IDLE_AFTER);
        c.joys.insert(1, REST);
        c.joys_work = true;
        assert_eq!(c.idle_after(), IDLE_AFTER);
    }

    /// Echte Abfrage auf diesem PC: `cargo test live_activity -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn live_activity() {
        let mut m = ActivityMeter::default();
        for _ in 0..5 {
            let begin = Instant::now();
            let r = m.tick();
            let took = begin.elapsed();
            println!(
                "{r:?} · seit Maus/Tastatur {:?} · Xbox {} · andere {} · Abfrage {took:?}",
                since_keyboard_or_mouse(),
                m.controllers.xbox.len(),
                m.controllers.joys.len()
            );
            std::thread::sleep(Duration::from_secs(1));
        }
    }
}
