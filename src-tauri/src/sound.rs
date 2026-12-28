//! Mitteilungstöne. Windows-Toasts von DARKCORE sind stumm (die Bibliothek schaltet den Ton ab, wenn keiner
//! gesetzt ist, und eigene Tondateien erlaubt Windows nur „verpackten“ Apps). Deshalb spielt DARKCORE seinen
//! Ton selbst ab – eigene, synthetisch erzeugte Töne (design/sounds/generate.py), in die EXE eingebettet.
//!
//! Einstellungen: `notify.sound` = ping | pulse | core | signal | off (Standard: ping),
//! `notify.volume` = 0–100 (Standard: 80).

use crate::db::{self, Database};
use tauri::{AppHandle, Manager};

pub const SETTING_SOUND: &str = "notify.sound";
pub const SETTING_VOLUME: &str = "notify.volume";
pub const DEFAULT_SOUND: &str = "ping";
const DEFAULT_VOLUME: u8 = 80;

pub const SOUNDS: [(&str, &[u8]); 7] = [
    ("ping", include_bytes!("../sounds/ping.wav")),
    ("pulse", include_bytes!("../sounds/pulse.wav")),
    ("core", include_bytes!("../sounds/core.wav")),
    ("signal", include_bytes!("../sounds/signal.wav")),
    // Rangaufstiege (nicht in der Tonauswahl): normal, IMMORTAL, CORE
    ("rankup", include_bytes!("../sounds/rankup.wav")),
    ("immortal", include_bytes!("../sounds/immortal.wav")),
    ("ascension", include_bytes!("../sounds/ascension.wav")),
];

fn wav(id: &str) -> Option<&'static [u8]> {
    SOUNDS.iter().find(|(n, _)| *n == id).map(|(_, b)| *b)
}

/// WAV-Datei (PCM 16 Bit) mit geänderter Lautstärke. Andere Formate bleiben unverändert.
pub fn scaled(wav: &[u8], volume: u8) -> Vec<u8> {
    let mut out = wav.to_vec();
    let factor = f32::from(volume.min(100)) / 100.0;
    if out.len() < 12 || &out[0..4] != b"RIFF" || &out[8..12] != b"WAVE" {
        return out;
    }
    // Chunks durchgehen: „fmt “ (16 Bit?) und „data“ finden
    let mut pos = 12;
    let mut bits16 = false;
    while pos + 8 <= out.len() {
        let id = [out[pos], out[pos + 1], out[pos + 2], out[pos + 3]];
        let size = u32::from_le_bytes([out[pos + 4], out[pos + 5], out[pos + 6], out[pos + 7]]) as usize;
        let body = pos + 8;
        if &id == b"fmt " && body + 16 <= out.len() {
            bits16 = u16::from_le_bytes([out[body + 14], out[body + 15]]) == 16;
        }
        if &id == b"data" && bits16 {
            let end = (body + size).min(out.len());
            for i in (body..end.saturating_sub(1)).step_by(2) {
                let s = i16::from_le_bytes([out[i], out[i + 1]]);
                let v = (f32::from(s) * factor).round().clamp(-32768.0, 32767.0) as i16;
                out[i..i + 2].copy_from_slice(&v.to_le_bytes());
            }
            break;
        }
        pos = body + size + (size & 1);
    }
    out
}

/// Ton abspielen (im Hintergrund, blockiert nicht). Unbekannte Namen und „off“ spielen nichts.
pub fn play(id: &str, volume: u8) {
    let Some(data) = wav(id) else { return };
    if volume == 0 {
        return;
    }
    let buf = scaled(data, volume);
    let _ = std::thread::Builder::new().name("darkcore-sound".into()).spawn(move || play_blocking(&buf));
}

#[cfg(windows)]
fn play_blocking(buf: &[u8]) {
    use windows_sys::Win32::Media::Audio::{PlaySoundW, SND_MEMORY, SND_NODEFAULT, SND_SYNC};
    // SND_SYNC im eigenen Thread: der Puffer lebt, bis der Ton fertig ist
    unsafe {
        PlaySoundW(buf.as_ptr() as *const u16, std::ptr::null_mut(), SND_MEMORY | SND_SYNC | SND_NODEFAULT);
    }
}

#[cfg(not(windows))]
fn play_blocking(_: &[u8]) {}

/// Gewählten Ton mit gewählter Lautstärke abspielen (für echte Mitteilungen).
pub fn play_configured(app: &AppHandle) {
    let Some(db) = app.try_state::<Database>() else { return };
    let get = |k: &str| db::settings::get(&db, k).ok().flatten();
    let id = get(SETTING_SOUND).unwrap_or_else(|| DEFAULT_SOUND.into());
    let volume = get(SETTING_VOLUME).and_then(|v| v.parse::<u8>().ok()).unwrap_or(DEFAULT_VOLUME);
    play(&id, volume);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn all_sounds_are_valid_16bit_wavs() {
        for (name, bytes) in SOUNDS {
            assert_eq!(&bytes[0..4], b"RIFF", "{name}");
            assert_eq!(&bytes[8..12], b"WAVE", "{name}");
            assert!(bytes.len() > 10_000 && bytes.len() < if name == "ascension" { 420_000 } else { 200_000 }, "{name}: {} Bytes", bytes.len());
        }
        assert!(wav("ping").is_some());
        assert!(wav("off").is_none());
    }

    #[test]
    fn volume_scales_samples() {
        let src = SOUNDS[0].1;
        let half = scaled(src, 50);
        let silent = scaled(src, 0);
        assert_eq!(half.len(), src.len());
        // Header bleibt gleich, Daten werden leiser
        assert_eq!(&half[..44], &src[..44]);
        let peak = |b: &[u8]| b[44..].as_chunks::<2>().0.iter().map(|c| i16::from_le_bytes(*c).unsigned_abs()).max().unwrap();
        let (p_src, p_half) = (peak(src), peak(&half));
        assert!(p_half < p_src && p_half > p_src / 3, "{p_src} → {p_half}");
        assert_eq!(peak(&silent), 0);
        assert_eq!(scaled(b"kein wav", 50), b"kein wav".to_vec());
    }
}

#[cfg(test)]
mod live {
    /// Ton wirklich abspielen: `cargo test live_sound -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn live_sound() {
        let t = std::time::Instant::now();
        super::play_blocking(&super::scaled(super::SOUNDS[0].1, 80));
        println!("abgespielt in {} ms", t.elapsed().as_millis());
    }
}
