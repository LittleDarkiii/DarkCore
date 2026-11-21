# DARKCORE – Testbericht (Phase 9)

> Stand: 21.11.2026 · Version 0.1.0 · Testsystem: AMD Ryzen 5 4500 (6 Kerne / 12 Threads), GTX 1070 8 GB, 16 GB RAM, Windows 10

## 1. Automatische Tests

| Bereich | Anzahl | Ergebnis |
|---|---|---|
| Rust-Unit-Tests (Datenbank, Spiele, Sitzungen, Statistik, Tracker, Cover, Scanner, Backup …) | 60 | ✅ alle bestanden |
| Live-Tests gegen das echte System (`cargo test -- --ignored`) | 8 | ✅ alle bestanden |
| Frontend-Tests (Taschenrechner, Dashboard-Layout) – `npm test` | 10 | ✅ alle bestanden |
| TypeScript-Prüfung (`npm run typecheck`, strict) | – | ✅ fehlerfrei |
| Rust-Linter Clippy (`cargo clippy --all-targets`) | – | ✅ 0 Meldungen (2 behoben) |

**Live-Tests im Detail:** lokaler Steam-Cache, Steam-Suche + Download, SteamGridDB (falscher Schlüssel wird abgelehnt),
Launcher-Erkennung (5 von 7 gefunden), Spiele-Scanner (Steam/Epic/Riot), echter Prozess wird über den
Installationsordner erkannt, Hardware-Messung, Backup + Wiederherstellung einer Kopie der echten Daten.

## 2. Rundgang durch alle Seiten
Alle 9 Bereiche + Spielprofil + unbekannte Adresse automatisch geöffnet: **keine Fehler, keine Konsolenmeldungen**.
Unbekanntes Spiel → „Spiel nicht gefunden“, unbekannte Adresse → Dashboard.

## 3. Ressourcenverbrauch (Release-Build)

Gemessen mit Windows-Prozesszählern, inkl. aller WebView2-Unterprozesse. CPU = Anteil am Gesamtsystem (12 Threads).

| Situation | CPU gesamt | davon Oberfläche | RAM DARKCORE-Prozess | RAM gesamt* |
|---|---|---|---|---|
| Fenster offen, Dashboard mit Live-Werten | **0,96 %** | 0,38 % | 47 MB | ~390 MB |
| **Minimiert (z. B. beim Spielen)** | **0,04 %** | 0,00 % | 47 MB | ~385 MB |
| Vor der Optimierung: minimiert | 1,25 % | 0,55 % | – | – |

\* Working Set aller Prozesse addiert – gemeinsam genutzter Speicher wird dabei mehrfach gezählt; der echte
Mehrverbrauch ist geringer. Der größte Teil entfällt auf WebView2 (Microsofts Browser-Komponente, die jede
Tauri-, Teams- oder Widgets-App nutzt). Der Grafik-Prozess von WebView2 reserviert zusätzlich Grafikspeicher
(schwankend, kein Leck – über 70 s beobachtet).

**Weitere Kennzahlen**
- Start bis sichtbares Fenster: **~0,5 s**
- Installer: **2,96 MB**, Programm: 7,2 MB, Oberfläche: 430 KB (JS) + 73 KB (CSS)
- Backup der echten Daten (21 Spiele, 21 Cover): 2,9 MB in 0,16 s

## 4. In Phase 9 gefundene und behobene Probleme

| # | Problem | Ursache | Lösung |
|---|---|---|---|
| 1 | **Minimiert verbrauchte DARKCORE CPU** (~1,2 %) | WebView2 erfährt nichts vom Minimieren | Energiesparmodus (`src-tauri/src/power.rs`): Oberfläche wird beim Minimieren unsichtbar gemeldet und **eingefroren** (`TrySuspend`), Speicher-Ziel „Low“ → 0,04 % |
| 2 | Verpasste Änderungen nach dem Einfrieren | Ereignisse (Spiel beendet, Timer) kommen nicht an | Beim Wiederherstellen werden Tracker-Status, Timer und Bibliothek neu geladen |
| 3 | **Doppelte Spielzeit möglich** | Zwei gleichzeitig laufende DARKCORE (z. B. Autostart + Doppelklick) = zwei Tracker | Nur eine Instanz erlaubt; ein zweiter Start holt das vorhandene Fenster nach vorn |
| 4 | Clippy-Hinweise | Sortier-Code umständlich | vereinfacht |

## 5. Bekannte Einschränkungen (bewusst)
- **CPU-Temperatur** nur mit LibreHardwareMonitor (kein eigener Kernel-Treiber – Sicherheit/Anti-Cheat).
- **Spiele außerhalb des Installationsordners** brauchen ggf. einen Prozessnamen.
- **Timer** gehen verloren, wenn DARKCORE beendet wird (laufen nur, solange die App läuft).
- **Sprache:** nur Deutsch.
- **Bundle-Kennung** `com.darkcore.app` erzeugt beim Build eine Warnung (nur für macOS relevant). Sie bleibt,
  weil der Datenordner davon abhängt – eine Änderung würde vorhandene Daten „verstecken“.

## 6. So wiederholst du die Tests
```powershell
npm run typecheck
npm test
cd src-tauri; cargo test; cargo test -- --ignored
```
