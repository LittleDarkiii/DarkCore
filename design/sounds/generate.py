"""DARKCORE-Mitteilungstöne erzeugen (reine Klangsynthese, keine fremden Aufnahmen – frei verwendbar).

    python design/sounds/generate.py

Schreibt nach src-tauri/sounds/*.wav (22,05 kHz, mono, 16 Bit). Die App bettet die Dateien beim Bauen ein.
"""
import math
import struct
import wave
from pathlib import Path

RATE = 22050
OUT = Path(__file__).resolve().parents[2] / "src-tauri" / "sounds"


def note(freq, dur, start=0.0, vol=1.0, decay=7.0, harmonics=((1, 1.0),), attack=0.004):
    """Ein Ton als Liste (Startindex, Samples) mit schnellem Anschlag und exponentiellem Ausklingen."""
    n = int(dur * RATE)
    out = []
    for i in range(n):
        t = i / RATE
        env = min(1.0, t / attack) * math.exp(-decay * t)
        v = sum(a * math.sin(2 * math.pi * freq * h * t) for h, a in harmonics)
        out.append(v * env * vol)
    return int(start * RATE), out


def render(name, notes, total):
    buf = [0.0] * int(total * RATE)
    for start, samples in notes:
        for i, v in enumerate(samples):
            if start + i < len(buf):
                buf[start + i] += v
    peak = max(1e-9, max(abs(x) for x in buf))
    scale = 0.72 / peak  # Spitzenpegel ~ -3 dB, nicht zu laut
    # sanftes Ausblenden am Ende gegen Knacken
    fade = int(0.02 * RATE)
    for i in range(fade):
        buf[-1 - i] *= i / fade
    OUT.mkdir(parents=True, exist_ok=True)
    with wave.open(str(OUT / f"{name}.wav"), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(b"".join(struct.pack("<h", int(max(-1, min(1, x * scale)) * 32767)) for x in buf))
    print(f"{name}.wav  {total:.2f} s")


bell = ((1, 1.0), (2, 0.35), (3, 0.12), (4.2, 0.06))  # glockenartig
soft = ((1, 1.0), (2, 0.18))
synth = ((1, 1.0), (2, 0.5), (3, 0.33), (4, 0.25), (5, 0.2))  # sägezahnähnlich, kurz

# Ping – zwei helle, kurze Töne nach oben (Standard)
render("ping", [note(1318.5, 0.32, 0.00, 0.9, 11, bell), note(1975.5, 0.40, 0.09, 0.75, 9, bell)], 0.55)
# Puls – zwei tiefe, weiche Synth-Impulse
render("pulse", [note(440, 0.16, 0.00, 0.9, 18, synth), note(440, 0.22, 0.17, 0.9, 14, synth), note(880, 0.22, 0.17, 0.25, 14, soft)], 0.45)
# Kern – aufsteigender Dreiklang, ruhig
render("core", [note(523.3, 0.5, 0.00, 0.8, 6, soft), note(659.3, 0.5, 0.11, 0.8, 6, soft), note(784.0, 0.7, 0.22, 0.85, 5, soft)], 0.95)
# Signal – drei schnelle, eindringliche Töne (gut für Warnungen)
render("signal", [note(987.8, 0.12, 0.00, 0.9, 10, synth), note(987.8, 0.12, 0.15, 0.9, 10, synth), note(1318.5, 0.25, 0.30, 0.9, 8, synth)], 0.6)

# ── Rangaufstiege ────────────────────────────────────────────


def sweep(f0, f1, dur, start=0.0, vol=1.0, harmonics=soft, swell=0.7):
    """Gleitender Ton, der bis `swell` (Anteil der Dauer) anschwillt und dann abreißt."""
    n = int(dur * RATE)
    out, phase = [], 0.0
    for i in range(n):
        p = i / n
        phase += 2 * math.pi * f0 * (f1 / f0) ** p / RATE
        env = (p / swell) ** 2 if p < swell else (1 - p) / (1 - swell)
        out.append(sum(a * math.sin(phase * h) for h, a in harmonics) * env * vol)
    return int(start * RATE), out


def pad(freq, dur, start, vol, rise=0.25):
    """Flächiger Klang: drei leicht verstimmte Stimmen, weich ein- und ausgeblendet."""
    n = int(dur * RATE)
    out = []
    for i in range(n):
        t, p = i / RATE, i / n
        env = min(1.0, t / rise) * (1 - p) ** 1.4
        out.append(sum(math.sin(2 * math.pi * freq * d * t) + 0.3 * math.sin(4 * math.pi * freq * d * t) for d in (0.996, 1.0, 1.005)) * env * vol / 3)
    return int(start * RATE), out


def boom(start, vol, f0=120, f1=38, dur=1.4):
    """Tiefer Schlag mit fallender Tonhöhe."""
    n = int(dur * RATE)
    out, phase = [], 0.0
    for i in range(n):
        t = i / RATE
        phase += 2 * math.pi * (f1 + (f0 - f1) * math.exp(-9 * t)) / RATE
        out.append(math.sin(phase) * math.exp(-3.2 * t) * vol)
    return int(start * RATE), out


# Aufstieg – kurzer Anlauf, dann ein heller Quartsprung
render("rankup", [sweep(220, 660, 0.5, 0, 0.35), boom(0.42, 0.7, dur=0.9), note(587.3, 0.9, 0.45, 0.6, 4, bell), note(784.0, 1.0, 0.56, 0.7, 3.6, bell), note(1174.7, 1.2, 0.68, 0.6, 3.2, bell)], 1.9)
# IMMORTAL – dunkler, breiter, in Moll
render("immortal", [sweep(70, 280, 1.1, 0, 0.6, synth, 0.92), boom(1.05, 1.1), pad(146.8, 2.8, 1.05, 0.55), pad(220.0, 2.8, 1.05, 0.4), pad(349.2, 2.7, 1.1, 0.35), note(1174.7, 1.6, 1.2, 0.3, 2.6, bell), note(1396.9, 1.6, 1.4, 0.26, 2.6, bell)], 4.0)
# CORE – Stille, drei Herzschläge, Zündung (3,4 s), großer offener Akkord. Zeiten passen zu RankPromotion.tsx
beats = [b for s in (0.2, 1.2, 2.1) for b in (boom(s, 0.55, 90, 42, 0.5), boom(s + 0.22, 0.38, 80, 40, 0.5))]
chord = [pad(f, 5.2, 3.4 + d, v, 0.12) for f, d, v in ((73.4, 0, 0.8), (110.0, 0, 0.6), (146.8, 0, 0.6), (220.0, 0.05, 0.5), (293.7, 0.1, 0.45), (370.0, 0.15, 0.4), (440.0, 0.2, 0.3))]
bells = [note(f, 2.4, 3.6 + 0.16 * i, 0.3, 1.9, bell) for i, f in enumerate((587.3, 740.0, 880.0, 1174.7, 1480.0, 1760.0))]
render("ascension", [*beats, sweep(55, 440, 1.5, 1.95, 0.7, synth, 0.95), boom(3.4, 1.7, 160, 32, 2.2), *chord, *bells], 8.8)
