//! Welche Player erfasst werden. Jeder Player meldet sich bei der Windows-Medienanzeige mit einer Kennung
//! (`SourceAppUserModelId`, z. B. „Spotify.exe“, „Chrome“, „AppleInc.AppleMusicWin_…!App“).
//!
//! - **Nur Spotify:** wie bis 1.11.
//! - **Musik-Apps (Standard):** Spotify und alle anderen Apps außer Browsern und Videoplayern – also auch unbekannte
//!   Musik-Apps (z. B. Spotify-Alternativen). Browser zählen nur, wenn sie ein Album mitschicken: YouTube Music,
//!   Spotify Web oder Deezer Web tun das, normale YouTube-Videos nicht. Welche Seite läuft, verrät Windows nicht.
//! - **Alles:** jede Wiedergabe mit Titel und Interpret (auch Videos).

/// Einstellung „Erfasste Player“
pub const SETTING_SOURCES: &str = "music.sources";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Mode {
    Spotify,
    Music,
    All,
}

pub fn parse_mode(raw: Option<&str>) -> Mode {
    match raw.map(str::trim) {
        Some("spotify") => Mode::Spotify,
        Some("all") => Mode::All,
        _ => Mode::Music,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    Spotify,
    Browser,
    Video,
    /// Alle anderen Apps – fast immer Musik-Player
    App,
}

/// Browser (Kennung klein geschrieben). Firefox meldet sich mit einer festen Zeichenfolge statt mit seinem Namen.
const BROWSERS: [&str; 8] = ["chrome", "msedge", "firefox", "308046b0af4a39cb", "opera", "brave", "vivaldi", "thebrowsercompany"];
/// Videoplayer und Streaming-Apps für Filme/Serien
const VIDEO_APPS: [&str; 11] = ["vlc", "mpc-hc", "mpc-be", "potplayer", "mpv", "netflix", "zunevideo", "disney", "primevideo", "plex", "twitch"];

pub fn kind(app_id: &str) -> Kind {
    let a = app_id.to_lowercase();
    if a.contains("spotify") {
        Kind::Spotify
    } else if BROWSERS.iter().any(|b| a.contains(b)) {
        Kind::Browser
    } else if VIDEO_APPS.iter().any(|v| a.contains(v)) {
        Kind::Video
    } else {
        Kind::App
    }
}

/// Soll diese Wiedergabe erfasst werden?
pub fn accepts(mode: Mode, kind: Kind, album: &str) -> bool {
    match mode {
        Mode::Spotify => kind == Kind::Spotify,
        Mode::All => true,
        Mode::Music => match kind {
            Kind::Spotify | Kind::App => true,
            Kind::Browser => !album.trim().is_empty(),
            Kind::Video => false,
        },
    }
}

/// Lesbarer Name des Players („Spotify“, „Chrome“, „Apple Music“, sonst aus der Kennung abgeleitet).
pub fn player_name(app_id: &str) -> String {
    let a = app_id.to_lowercase();
    const KNOWN: [(&str, &str); 22] = [
        ("spotify", "Spotify"),
        ("youtube-music", "YouTube Music"),
        ("youtubemusic", "YouTube Music"),
        ("applemusic", "Apple Music"),
        ("itunes", "iTunes"),
        ("amazonmusic", "Amazon Music"),
        ("amazon music", "Amazon Music"),
        ("deezer", "Deezer"),
        ("tidal", "TIDAL"),
        ("foobar2000", "foobar2000"),
        ("musicbee", "MusicBee"),
        ("aimp", "AIMP"),
        ("winamp", "Winamp"),
        ("zunemusic", "Media Player"),
        ("msedge", "Edge"),
        ("chrome", "Chrome"),
        ("308046b0af4a39cb", "Firefox"),
        ("firefox", "Firefox"),
        ("opera", "Opera"),
        ("brave", "Brave"),
        ("vivaldi", "Vivaldi"),
        ("vlc", "VLC"),
    ];
    if let Some((_, name)) = KNOWN.iter().find(|(k, _)| a.contains(k)) {
        return (*name).to_string();
    }
    // „Firma.App_abc123!App“ → „App“, „C:\…\Spotifast.exe“ / „Spotifast.exe“ → „Spotifast“
    let raw = app_id.trim();
    let part = raw.rsplit(['\\', '/']).next().unwrap_or(raw);
    let part = match part.split_once('!') {
        Some((_, app)) if !app.eq_ignore_ascii_case("app") => app.to_string(),
        Some((pkg, _)) => pkg.split('_').next().unwrap_or(pkg).rsplit('.').next().unwrap_or(pkg).to_string(),
        None => part.to_string(),
    };
    let name = part.strip_suffix(".exe").or_else(|| part.strip_suffix(".EXE")).unwrap_or(&part).trim();
    if name.is_empty() {
        return tr!("Unbekannter Player", "Unknown player").to_string();
    }
    let name: String = name.chars().take(40).collect();
    // „spotifast“ → „Spotifast“ (nur wenn alles kleingeschrieben ist, „foobar2000“-Stil bleibt sonst erhalten)
    if name.chars().any(char::is_uppercase) {
        name
    } else {
        let mut c = name.chars();
        c.next().map(|f| f.to_uppercase().chain(c).collect()).unwrap_or_default()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classifies_players() {
        assert_eq!(kind("Spotify.exe"), Kind::Spotify);
        assert_eq!(kind("SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify"), Kind::Spotify);
        assert_eq!(kind("Chrome"), Kind::Browser);
        assert_eq!(kind("MSEdge"), Kind::Browser);
        assert_eq!(kind("308046B0AF4A39CB"), Kind::Browser);
        assert_eq!(kind("VideoLAN.VLC"), Kind::Video);
        assert_eq!(kind("com.github.th-ch.youtube-music"), Kind::App);
        assert_eq!(kind("Spotifast.exe"), Kind::App);
    }

    #[test]
    fn music_mode_skips_videos_but_keeps_music_apps_and_youtube_music() {
        // YouTube Music im Browser schickt ein Album mit, ein normales YouTube-Video nicht
        assert!(accepts(Mode::Music, Kind::Browser, "Even In Arcadia"));
        assert!(!accepts(Mode::Music, Kind::Browser, ""));
        assert!(accepts(Mode::Music, Kind::App, ""));
        assert!(!accepts(Mode::Music, Kind::Video, "Album"));
        // Nur Spotify = Verhalten bis 1.11
        assert!(!accepts(Mode::Spotify, Kind::App, "Album"));
        assert!(accepts(Mode::Spotify, Kind::Spotify, ""));
        assert!(accepts(Mode::All, Kind::Video, ""));
        assert_eq!(parse_mode(None), Mode::Music);
        assert_eq!(parse_mode(Some("spotify")), Mode::Spotify);
        assert_eq!(parse_mode(Some("all")), Mode::All);
    }

    #[test]
    fn readable_player_names() {
        assert_eq!(player_name("SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify"), "Spotify");
        assert_eq!(player_name("com.github.th-ch.youtube-music"), "YouTube Music");
        assert_eq!(player_name("308046B0AF4A39CB"), "Firefox");
        assert_eq!(player_name("AppleInc.AppleMusicWin_nzyj5cx40ttqa!App"), "Apple Music");
        assert_eq!(player_name("C:\\Tools\\Spotifast.exe"), "Spotifast");
        assert_eq!(player_name("Spotifast.exe"), "Spotifast");
        // So meldet sich Spotifast wirklich (gemessen)
        assert_eq!(player_name("spotifast.exe"), "Spotifast");
        assert_eq!(kind("spotifast.exe"), Kind::App);
        assert_eq!(player_name("Contoso.CoolPlayer_123abc!App"), "CoolPlayer");
    }
}
