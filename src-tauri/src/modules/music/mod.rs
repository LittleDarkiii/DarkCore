//! Modul Musik: erfasst, was in der Spotify-App läuft – ohne Spotify-Konto und ohne Internet.
//!
//! Spotify meldet den aktuellen Song an die Windows-Medienanzeige (dieselbe, die beim Drücken der
//! Lautstärketasten erscheint). DARKCORE liest sie alle 5 Sekunden, solange das Modul eingeschaltet ist.
//! - Gezählt wird nur die Zeit, in der wirklich abgespielt wird (Pausen nicht).
//! - Gespeichert wird ein Song erst, wenn er mindestens 30 Sekunden lief (bei kurzen Songs: die Hälfte).
//!   Kurz angespielte und weggeskippte Songs verfälschen die Statistik so nicht.
//! - Läuft gerade ein Spiel (Spielzeit-Erfassung), wird es mitgespeichert → „Musik beim Zocken“.
//! - Werbung und andere Apps (Browser, Videos) werden ignoriert.

use crate::db::music::{self as repo, PlayRow};
use crate::db::Database;
use crate::modules::ModuleService;
use crate::tracker::TrackerService;
use chrono::{DateTime, Utc};
use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::Duration;
use tauri::{AppHandle, Manager};

const POLL: Duration = Duration::from_secs(5);
/// Mindestens so lange muss ein Song laufen, damit er zählt
pub const MIN_LISTEN_SECS: f64 = 30.0;
/// Längere Lücken (z. B. Standby) zählen nicht als Hörzeit
const MAX_GAP_SECS: f64 = 15.0;

/// „Sofort neu lesen“ – z. B. nach Weiter/Zurück aus DARKCORE, damit der neue Song gleich erscheint.
pub static POKE: AtomicBool = AtomicBool::new(false);

/// Was die Medienanzeige gerade meldet.
#[derive(Debug, Clone, PartialEq)]
pub struct Sample {
    pub title: String,
    pub artist: String,
    pub album: String,
    pub playing: bool,
    pub position_secs: Option<f64>,
    pub duration_secs: Option<f64>,
    /// Album-Cover (Dateiname im Cover-Ordner), vom Dienst ergänzt
    pub art: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct NowPlaying {
    pub title: String,
    pub artist: String,
    pub album: String,
    pub playing: bool,
    pub position_secs: Option<f64>,
    pub duration_secs: Option<f64>,
    /// So lange läuft der Song schon (gehört, ohne Pausen)
    pub listened_secs: f64,
    pub art: Option<String>,
    /// Zeitpunkt der Messung (UTC, ISO) – damit die Oberfläche die Position flüssig weiterzählen kann
    pub sampled_at: String,
}

struct Current {
    sample: Sample,
    started_at: DateTime<Utc>,
    listened: f64,
    last_tick: DateTime<Utc>,
    game_id: Option<i64>,
}

/// Erfassung ohne Seiteneffekte (testbar): bekommt alle 5 s einen Messpunkt, liefert fertige Songs.
#[derive(Default)]
pub struct PlayTracker {
    current: Option<Current>,
}

fn counts(listened: f64, duration: Option<f64>) -> bool {
    listened >= MIN_LISTEN_SECS || duration.is_some_and(|d| d > 0.0 && listened >= d * 0.5 && listened >= 10.0)
}

impl PlayTracker {
    fn finish(cur: Current) -> Option<PlayRow> {
        counts(cur.listened, cur.sample.duration_secs).then(|| PlayRow {
            title: cur.sample.title,
            artist: cur.sample.artist,
            album: cur.sample.album,
            started_at: cur.started_at,
            listened_secs: cur.listened.round() as i64,
            duration_secs: cur.sample.duration_secs.map(|d| d.round() as i64),
            game_id: cur.game_id,
            art: cur.sample.art,
        })
    }

    /// Neuer Messpunkt (`None` = Spotify spielt nichts / ist geschlossen). Gibt einen fertigen Song zurück.
    pub fn tick(&mut self, sample: Option<Sample>, now: DateTime<Utc>, game: Option<i64>) -> Option<PlayRow> {
        // Zeit seit dem letzten Messpunkt dem laufenden Song gutschreiben (nur wenn er spielte)
        if let Some(cur) = &mut self.current {
            let gap = (now - cur.last_tick).num_milliseconds() as f64 / 1000.0;
            if cur.sample.playing && gap > 0.0 {
                cur.listened += gap.min(MAX_GAP_SECS);
            }
            cur.last_tick = now;
        }
        let Some(sample) = sample else {
            return self.current.take().and_then(Self::finish);
        };
        let same = self.current.as_ref().is_some_and(|c| {
            c.sample.title == sample.title && c.sample.artist == sample.artist && c.sample.album == sample.album
        });
        // Gleicher Song von vorn (Wiederholen): Position springt zurück, nachdem schon gezählt wurde
        let restarted = same
            && self.current.as_ref().is_some_and(|c| {
                matches!((c.sample.position_secs, sample.position_secs), (Some(old), Some(new)) if new + 20.0 < old && new < 10.0)
                    && c.listened >= MIN_LISTEN_SECS
            });
        if same && !restarted {
            let cur = self.current.as_mut().expect("geprüft");
            cur.sample = sample;
            if cur.game_id.is_none() {
                cur.game_id = game;
            }
            return None;
        }
        let done = self.current.take().and_then(Self::finish);
        self.current = Some(Current { sample, started_at: now, listened: 0.0, last_tick: now, game_id: game });
        done
    }

    /// Beim Ausschalten: laufenden Song abschließen.
    pub fn flush(&mut self) -> Option<PlayRow> {
        self.current.take().and_then(Self::finish)
    }

    pub fn now_playing(&self) -> Option<NowPlaying> {
        self.current.as_ref().map(|c| NowPlaying {
            title: c.sample.title.clone(),
            artist: c.sample.artist.clone(),
            album: c.sample.album.clone(),
            playing: c.sample.playing,
            position_secs: c.sample.position_secs,
            duration_secs: c.sample.duration_secs,
            listened_secs: c.listened,
            art: c.sample.art.clone(),
            sampled_at: crate::db::sessions::iso(c.last_tick),
        })
    }
}

/// Werbung und leere Einträge erkennen.
pub fn is_music(title: &str, artist: &str) -> bool {
    let t = title.trim().to_lowercase();
    !t.is_empty() && !artist.trim().is_empty() && t != "advertisement" && t != "spotify" && artist.trim() != "Spotify"
}

/// Spotify-Sitzung der Windows-Medienanzeige lesen (Desktop-App oder Store-Version).
#[cfg(windows)]
pub fn read_spotify() -> Option<Sample> {
    use windows::Media::Control::{
        GlobalSystemMediaTransportControlsSessionManager as Manager,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
    };
    let manager = Manager::RequestAsync().ok()?.join().ok()?;
    let sessions = manager.GetSessions().ok()?;
    for session in sessions {
        let app = session.SourceAppUserModelId().map(|s| s.to_string()).unwrap_or_default();
        if !app.to_lowercase().contains("spotify") {
            continue;
        }
        let props = session.TryGetMediaPropertiesAsync().ok()?.join().ok()?;
        let title = props.Title().map(|s| s.to_string()).unwrap_or_default();
        let artist = props.Artist().map(|s| s.to_string()).unwrap_or_default();
        if !is_music(&title, &artist) {
            return None;
        }
        let album = props.AlbumTitle().map(|s| s.to_string()).unwrap_or_default();
        let playing = session.GetPlaybackInfo().ok().and_then(|i| i.PlaybackStatus().ok()) == Some(Status::Playing);
        // Zeitangaben in 100-ns-Schritten
        let timeline = session.GetTimelineProperties().ok();
        let secs = |d: windows::Foundation::TimeSpan| d.Duration as f64 / 10_000_000.0;
        let duration_secs = timeline.as_ref().and_then(|t| t.EndTime().ok()).map(secs).filter(|d| *d > 0.0);
        // Spotify meldet die Position nur bei Änderungen (Start, Pause, Spulen) – mit dem Zeitpunkt der
        // Meldung lässt sich die echte Position berechnen.
        let position_secs = timeline.as_ref().and_then(|t| t.Position().ok()).map(secs).map(|pos| {
            let updated = timeline.as_ref().and_then(|t| t.LastUpdatedTime().ok()).map(|d| d.UniversalTime);
            corrected_position(pos, updated, playing, duration_secs, Utc::now())
        });
        return Some(Sample { title, artist, album, playing, position_secs, duration_secs, art: None });
    }
    None
}

#[cfg(not(windows))]
pub fn read_spotify() -> Option<Sample> {
    None
}

/// Windows-Zeit (100-ns-Schritte seit 1601) → UTC
fn from_filetime(ticks: i64) -> Option<DateTime<Utc>> {
    const UNIX_OFFSET: i64 = 116_444_736_000_000_000;
    let since_unix = ticks.checked_sub(UNIX_OFFSET)?;
    DateTime::from_timestamp(since_unix.div_euclid(10_000_000), (since_unix.rem_euclid(10_000_000) * 100) as u32)
}

/// Position jetzt = gemeldete Position + Zeit seit der Meldung (nur beim Abspielen, höchstens bis Songende).
pub fn corrected_position(pos: f64, updated: Option<i64>, playing: bool, duration: Option<f64>, now: DateTime<Utc>) -> f64 {
    let Some(at) = updated.filter(|_| playing).and_then(from_filetime) else { return pos };
    let elapsed = (now - at).num_milliseconds() as f64 / 1000.0;
    if !(0.0..=3600.0).contains(&elapsed) {
        return pos;
    }
    let p = pos + elapsed;
    duration.map_or(p, |d| p.min(d))
}

/// Steuerung aus DARKCORE: „prev“, „toggle“ oder „next“ an die Spotify-App schicken.
#[cfg(windows)]
pub fn control(action: &str) -> Result<(), String> {
    use windows::Media::Control::GlobalSystemMediaTransportControlsSessionManager as Manager;
    let manager = Manager::RequestAsync().and_then(|m| m.join()).map_err(|e| e.to_string())?;
    for session in manager.GetSessions().map_err(|e| e.to_string())? {
        let app = session.SourceAppUserModelId().map(|s| s.to_string()).unwrap_or_default();
        if !app.to_lowercase().contains("spotify") {
            continue;
        }
        let op = match action {
            "prev" => session.TrySkipPreviousAsync(),
            "next" => session.TrySkipNextAsync(),
            _ => session.TryTogglePlayPauseAsync(),
        };
        let ok = op.and_then(|o| o.join()).map_err(|e| e.to_string())?;
        return if ok { Ok(()) } else { Err(tr!("Spotify hat den Befehl abgelehnt", "Spotify rejected the command").into()) };
    }
    Err(tr!("Spotify läuft gerade nicht", "Spotify isn't running right now").into())
}

#[cfg(not(windows))]
pub fn control(_action: &str) -> Result<(), String> {
    Err(tr!("Nur unter Windows verfügbar", "Only available on Windows").into())
}

/// Album-Cover der Spotify-Sitzung als Bytes (PNG/JPEG) – nur bei Songwechsel abgefragt.
#[cfg(windows)]
pub fn read_spotify_cover() -> Option<Vec<u8>> {
    use windows::Media::Control::GlobalSystemMediaTransportControlsSessionManager as Manager;
    use windows::Storage::Streams::DataReader;
    let manager = Manager::RequestAsync().ok()?.join().ok()?;
    for session in manager.GetSessions().ok()? {
        let app = session.SourceAppUserModelId().map(|s| s.to_string()).unwrap_or_default();
        if !app.to_lowercase().contains("spotify") {
            continue;
        }
        let props = session.TryGetMediaPropertiesAsync().ok()?.join().ok()?;
        let stream = props.Thumbnail().ok()?.OpenReadAsync().ok()?.join().ok()?;
        let size = u32::try_from(stream.Size().ok()?).ok().filter(|s| *s > 0 && *s < 8_000_000)?;
        let reader = DataReader::CreateDataReader(&stream).ok()?;
        reader.LoadAsync(size).ok()?.join().ok()?;
        let mut buf = vec![0u8; size as usize];
        reader.ReadBytes(&mut buf).ok()?;
        return Some(buf);
    }
    None
}

#[cfg(not(windows))]
pub fn read_spotify_cover() -> Option<Vec<u8>> {
    None
}

/// Dateiname für ein Bild aus einem Schlüssel (z. B. Künstler + Album) – immer gleich, ohne Sonderzeichen.
pub fn image_name(prefix: &str, key: &str, bytes: &[u8]) -> String {
    use sha2::{Digest, Sha256};
    let hash: String = Sha256::digest(key.trim().to_lowercase().as_bytes()).iter().take(8).map(|b| format!("{b:02x}")).collect();
    let ext = if bytes.starts_with(&[0x89, b'P', b'N', b'G']) { "png" } else { "jpg" };
    format!("{prefix}-{hash}.{ext}")
}

/// Album-Cover holen und speichern (einmal je Künstler + Album). Gibt den Dateinamen zurück.
fn album_cover(covers_dir: &std::path::Path, s: &Sample) -> Option<String> {
    let key = format!("{}|{}", s.artist, if s.album.is_empty() { &s.title } else { &s.album });
    // schon vorhanden? (jpg oder png)
    for ext in ["jpg", "png"] {
        let probe = image_name("music", &key, if ext == "png" { &[0x89, b'P', b'N', b'G'] } else { &[] });
        if covers_dir.join(&probe).is_file() {
            return Some(probe);
        }
    }
    let bytes = read_spotify_cover()?;
    let is_image = bytes.starts_with(&[0xFF, 0xD8]) || bytes.starts_with(&[0x89, b'P', b'N', b'G']);
    if !is_image {
        return None;
    }
    let name = image_name("music", &key, &bytes);
    std::fs::write(covers_dir.join(&name), &bytes).ok()?;
    Some(name)
}

/// Was gerade läuft (für Seite und Widget). Wird vom Dienst aktualisiert.
#[derive(Default)]
pub struct MusicNow(pub Mutex<Option<NowPlaying>>);

pub struct MusicService {
    stop: Arc<AtomicBool>,
    handle: Option<JoinHandle<()>>,
    app: AppHandle,
}

impl MusicService {
    pub fn start(app: AppHandle) -> Option<Self> {
        let stop = Arc::new(AtomicBool::new(false));
        let flag = stop.clone();
        let worker = app.clone();
        let handle = std::thread::Builder::new()
            .name("darkcore-music".into())
            .spawn(move || {
                let mut tracker = PlayTracker::default();
                // Album-Cover je Künstler + Album (nur einmal abfragen)
                let mut covers: std::collections::HashMap<String, Option<String>> = std::collections::HashMap::new();
                let covers_dir = worker.state::<crate::paths::AppPaths>().covers_dir.clone();
                let save = |row: Option<PlayRow>| {
                    if let Some(row) = row {
                        let _ = repo::insert(&worker.state::<Database>(), &row);
                    }
                };
                while !flag.load(Ordering::Relaxed) {
                    let game = worker.try_state::<TrackerService>().and_then(|t| t.status().running.first().map(|r| r.game_id));
                    let sample = read_spotify().map(|mut s| {
                        let key = format!("{}|{}", s.artist, s.album);
                        s.art = covers.entry(key).or_insert_with(|| album_cover(&covers_dir, &s)).clone();
                        s
                    });
                    save(tracker.tick(sample, Utc::now(), game));
                    if let Some(now) = worker.try_state::<MusicNow>() {
                        *now.0.lock().unwrap_or_else(|e| e.into_inner()) = tracker.now_playing();
                    }
                    // in kleinen Schritten warten, damit Ausschalten sofort wirkt
                    for _ in 0..(POLL.as_millis() / 250) {
                        if flag.load(Ordering::Relaxed) {
                            break;
                        }
                        if POKE.swap(false, Ordering::Relaxed) {
                            // Spotify braucht einen Moment, bis der neue Song gemeldet wird
                            std::thread::sleep(Duration::from_millis(450));
                            break;
                        }
                        std::thread::sleep(Duration::from_millis(250));
                    }
                }
                save(tracker.flush());
                if let Some(now) = worker.try_state::<MusicNow>() {
                    *now.0.lock().unwrap_or_else(|e| e.into_inner()) = None;
                }
            })
            .ok()?;
        Some(Self { stop, handle: Some(handle), app })
    }
}

impl ModuleService for MusicService {
    fn stop(mut self: Box<Self>) {
        self.stop.store(true, Ordering::Relaxed);
        if let Some(h) = self.handle.take() {
            let _ = h.join();
        }
        let _ = &self.app;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::Duration as Dur;

    fn s(title: &str, playing: bool, pos: f64) -> Option<Sample> {
        Some(Sample {
            title: title.into(),
            artist: "Sleep Token".into(),
            album: "Even In Arcadia".into(),
            playing,
            position_secs: Some(pos),
            duration_secs: Some(382.0),
            art: Some("music-x.jpg".into()),
        })
    }

    fn t0() -> DateTime<Utc> {
        DateTime::parse_from_rfc3339("2026-12-07T18:00:00Z").unwrap().with_timezone(&Utc)
    }

    #[test]
    fn counts_only_playing_time_and_saves_on_track_change() {
        let mut t = PlayTracker::default();
        let at = |secs: i64| t0() + Dur::seconds(secs);
        assert!(t.tick(s("Emergence", true, 0.0), at(0), Some(7)).is_none());
        for i in 1..=8 {
            assert!(t.tick(s("Emergence", true, i as f64 * 5.0), at(i * 5), None).is_none());
        }
        // 20 s Pause zählen nicht
        t.tick(s("Emergence", false, 40.0), at(45), None);
        t.tick(s("Emergence", false, 40.0), at(55), None);
        t.tick(s("Emergence", false, 40.0), at(65), None);
        assert!((t.now_playing().unwrap().listened_secs - 45.0).abs() < 0.01);
        let row = t.tick(s("Vore", true, 0.0), at(70), None).expect("Emergence ist fertig");
        assert_eq!(row.title, "Emergence");
        assert_eq!(row.listened_secs, 45);
        assert_eq!(row.game_id, Some(7));
        assert_eq!(row.started_at, at(0));
        assert_eq!(row.art.as_deref(), Some("music-x.jpg"));
    }

    #[test]
    fn position_is_corrected_by_the_time_since_the_last_update() {
        let now = t0();
        // Windows-Zeit für now − 12 s
        let ticks = (now.timestamp() - 12) * 10_000_000 + 116_444_736_000_000_000;
        assert!((corrected_position(30.0, Some(ticks), true, Some(200.0), now) - 42.0).abs() < 0.01);
        assert_eq!(corrected_position(30.0, Some(ticks), false, Some(200.0), now), 30.0, "pausiert: unverändert");
        assert_eq!(corrected_position(195.0, Some(ticks), true, Some(200.0), now), 200.0, "nie über das Songende");
        assert_eq!(corrected_position(30.0, None, true, None, now), 30.0);
        assert_eq!(corrected_position(30.0, Some(0), true, None, now), 30.0, "unsinnige Zeit wird ignoriert");
    }

    #[test]
    fn skipped_songs_do_not_count() {
        let mut t = PlayTracker::default();
        t.tick(s("A", true, 0.0), t0(), None);
        t.tick(s("A", true, 10.0), t0() + Dur::seconds(10), None);
        assert!(t.tick(s("B", true, 0.0), t0() + Dur::seconds(15), None).is_none(), "15 s reichen nicht");
    }

    #[test]
    fn standby_gaps_are_capped() {
        let mut t = PlayTracker::default();
        t.tick(s("A", true, 0.0), t0(), None);
        t.tick(s("A", true, 5.0), t0() + Dur::hours(2), None);
        assert!(t.now_playing().unwrap().listened_secs <= MAX_GAP_SECS);
    }

    #[test]
    fn repeat_of_the_same_song_counts_twice() {
        let mut t = PlayTracker::default();
        let mut now = t0();
        t.tick(s("A", true, 0.0), now, None);
        for i in 1..=10 {
            now = t0() + Dur::seconds(i * 5);
            t.tick(s("A", true, i as f64 * 5.0), now, None);
        }
        let row = t.tick(s("A", true, 2.0), now + Dur::seconds(5), None).expect("Wiederholung beginnt neu");
        assert_eq!(row.listened_secs, 55);
        assert!(t.flush().is_none(), "neuer Durchlauf hat noch keine 30 s");
    }

    #[test]
    fn stopping_spotify_saves_the_song() {
        let mut t = PlayTracker::default();
        t.tick(s("A", true, 0.0), t0(), None);
        for i in 1..=7 {
            t.tick(s("A", true, i as f64 * 5.0), t0() + Dur::seconds(i * 5), None);
        }
        let row = t.tick(None, t0() + Dur::seconds(40), None).expect("Spotify geschlossen → speichern");
        assert_eq!(row.listened_secs, 40);
        assert!(t.now_playing().is_none());
    }

    #[test]
    fn ads_are_not_music() {
        assert!(is_music("Emergence", "Sleep Token"));
        assert!(!is_music("Advertisement", ""));
        assert!(!is_music("Spotify", "Spotify"));
        assert!(!is_music("", "X"));
    }

    #[test]
    fn image_names_are_stable_and_safe() {
        let a = image_name("music", "Sleep Token|Even In Arcadia", &[0xFF, 0xD8]);
        assert_eq!(a, image_name("music", "sleep token|even in arcadia ", &[0xFF, 0xD8]));
        assert!(a.starts_with("music-") && a.ends_with(".jpg") && a.len() == "music-".len() + 16 + 4);
        assert!(image_name("artist", "X", &[0x89, b'P', b'N', b'G']).ends_with(".png"));
    }

    /// Echt lesen: `cargo test live_spotify -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn live_spotify() {
        println!("Spotify meldet: {:?}", read_spotify());
        let cover = read_spotify_cover();
        println!("Cover: {:?} Bytes, Anfang {:02x?}", cover.as_ref().map(Vec::len), cover.as_ref().map(|c| &c[..4.min(c.len())]));
    }
}
