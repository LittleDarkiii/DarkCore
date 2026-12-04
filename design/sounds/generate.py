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
