# DARKCORE – Technische Architektur

> Stand: Version 1.12.1 (Dezember 2026) · Dieses Dokument beschreibt, **wie** DARKCORE aufgebaut ist und **warum**.
> Einzelentscheidungen mit Begründung stehen in [DECISIONS.md](DECISIONS.md).

---

## 1. Technologie

| Bereich | Technologie | Warum |
|---|---|---|
| Desktop-Hülle | **Tauri 2** | Nutzt das in Windows eingebaute WebView2 statt einen eigenen Chrome mitzuliefern. Gemessen in Phase 9 (Version 0.1.0): Hauptprozess ~47 MB, minimiert 0,04 % CPU (siehe [TESTBERICHT.md](TESTBERICHT.md)). Installer heute ca. 4 MB. |
| Backend (Systemzugriff) | **Rust** | Schnell, sparsam, sicher. Liest Hardwarewerte, startet Spiele, erkennt Prozesse, schreibt die Datenbank, verschickt Mitteilungen. |
| Oberfläche | **React 19 + TypeScript** | UI aus wiederverwendbaren Komponenten, TypeScript findet Fehler schon beim Schreiben. |
| Build-Tool / Tests | **Vite 7**, **Vitest** | Schnelle Entwicklungsansicht; Tests für Auswertungen, Rechner, Übersetzungen usw. |
| Datenbank | **SQLite** (über `rusqlite`, eingebaut) | Eine Datei auf dem PC. Kein Server, kein Konto. Struktur über nummerierte Migrationen. |
| Hardware: CPU/RAM/Disk/Netz/GPU | **`sysinfo`** | Echte Werte direkt aus Windows (GPU-Grundwerte herstellerunabhängig). |
| Hardware: CPU-Takt | **Windows-Leistungszähler (PDH)** | Echter Takt wie im Task-Manager. |
| Hardware: NVIDIA-GPU | **NVML** (`nvml-wrapper`) | Temperatur, Takt, VRAM, Strom, Lüfter direkt vom Treiber. |
| Hardware: CPU-Temperatur | **LibreHardwareMonitor** (optional, WMI oder dessen Webserver) | Ohne Kernel-Treiber nicht messbar; DARKCORE installiert bewusst keinen Treiber. |
| Musik | **Windows-Medienanzeige (GSMTC)** über `windows` | Liest, was die Spotify-App spielt, und steuert Zurück/Pause/Weiter – lokal, ohne Spotify-Konto. |
| HTTP (Cover, Feedback) | **`ureq`** | Nur auf Aktion des Nutzers: Cover-Suche, Künstlerbilder, Feedback. |
| Updates | **tauri-plugin-updater** | Signierte Updates aus dem öffentlichen Release-Repository `LittleDarkiii/DarkCore-Releases`. |
| Weitere Plugins | dialog, notification, autostart, single-instance, process | Dateiauswahl, Windows-Mitteilungen, Autostart, nur eine Instanz, Neustart nach Update. |
| Diagramme | **Eigene SVG-Komponenten** | Keine Zusatzbibliothek, exakt im DARKCORE-Design (D-020). |
| Routing / Zustand | **React Router 7** (HashRouter), **Zustand 5** | Seitenwechsel; geteilte Daten (Spiele, Einstellungen, Tracker, Timer …). |
| Sprachen | **Eigenes i18n** (`src/lib/i18n.ts`, `src-tauri/src/i18n.rs`) | Deutsch und Englisch, siehe Abschnitt 7 und D-073. |
| Schriften / Icons | **Fontsource** (gebündelt), **Lucide** | Offline, ohne externe Anfragen; 6 Schriftstile, Windows- oder eigene Schriften wählbar. |

### Warum nicht Electron?
Electron liefert einen kompletten Chrome-Browser + Node.js mit: 200–400 MB RAM im Leerlauf und ~100 MB Installer.
Für ein Tool, das *während des Spielens* im Hintergrund läuft, ist das zu schwer.

### Begriffe kurz erklärt
- **Frontend** = alles, was du siehst (Fenster, Buttons, Seiten). Hier: React + TypeScript.
- **Backend** = der unsichtbare Teil, der mit Windows spricht. Hier: Rust.
- **Command** = eine Funktion im Backend, die das Frontend aufrufen kann (z. B. `get_games`).
- **Migration** = ein nummeriertes SQL-Skript, das die Datenbankstruktur anlegt oder erweitert, ohne Daten zu löschen.
- **Modul** = zuschaltbarer Bereich (COMMAND, Systemwächter, Musik), der ausgeschaltet weder im Menü erscheint noch läuft.

---

## 2. Gesamtbild

```
┌──────────────────────────────────────────────────────────────────┐
│  DARKCORE.exe                                                    │
│                                                                  │
│  ┌──────────────── Frontend (WebView2) ─────────────────┐        │
│  │ Seiten: Dashboard · My Games · Statistiken · Launcher│        │
│  │   · PC Monitor · Performance · Quick Tools · Projekte│        │
│  │   · Customization · Einstellungen                    │        │
│  │   · Module: COMMAND · Systemwächter · Musik          │        │
│  │ src/lib/api.ts – einzige Stelle für Backend-Aufrufe  │        │
│  │ src/lib/i18n.ts – Texte in der aktiven Sprache       │        │
│  └──────────────────────┬───────────────────────────────┘        │
│                         │ invoke("command", args) · Events       │
│                         │ dccover://  (Cover- und Musikbilder)   │
│  ┌──────────────────────▼───────────────────────────────┐        │
│  │ Backend (Rust)                                       │        │
│  │  commands/  dünne Schicht für das Frontend           │        │
│  │  db/        SQLite, Migrationen, Repositories        │        │
│  │  monitor/   Live-Messung + Verlaufsaufzeichnung      │        │
│  │  tracker/   Spielzeit über die Prozessliste          │        │
│  │  modules/   command · watchdog · music               │        │
│  │  scanner/   Spiele in Launchern und Ordnern finden   │        │
│  │  notify · events · timer · backup · power · i18n     │        │
│  └──────────────────────┬───────────────────────────────┘        │
└─────────────────────────┼────────────────────────────────────────┘
                          ▼
   %APPDATA%\com.darkcore.app\darkcore.db    (deine Daten)
   %APPDATA%\com.darkcore.app\covers\        (Spiel-Cover, Musikbilder, Hintergründe)
   %APPDATA%\com.darkcore.app\backups\       (Sicherungen als ZIP)

   Online (nur bei Bedarf):
   GitHub Releases (Updates) · DARKCORE-Cover-Dienst/Steam (Cover)
   Deezer (Künstlerbilder, abschaltbar) · darkcore-website/api/feedback (Feedback auf Klick)
```

---

## 3. Projektstruktur

```
DarkCore/
├─ docs/                     Architektur, Entscheidungen, Roadmap, Release, Testbericht, COMMAND, Projekte
├─ scripts/release.ps1       Bauen, signieren, latest.json erzeugen, Release veröffentlichen
├─ src/                      FRONTEND
│  ├─ main.tsx               Einstiegspunkt (Hauptfenster → App, Fenster „mini“ → MiniApp)
│  ├─ app/                   App-Rahmen, Router, zentrale Navigationsliste (navigation.ts)
│  ├─ components/
│  │  ├─ ui/                 Designsystem (Button, Card, Field, Modal, Toggle, Toaster, ErrorBoundary …)
│  │  ├─ layout/             Titelleiste, Seitenleiste, AppShell
│  │  └─ charts/             SVG-Diagramme (Säulen, Linien, Anzeigen)
│  ├─ features/              Ein Ordner pro Bereich
│  │  ├─ dashboard/          Startseite, Widgets (widgets/registry.tsx), Hintergrundbild
│  │  ├─ games/              My Games, Backlog, Game Profile, Spiele-Scanner, Cover-Suche
│  │  ├─ statistics/         Spielzeit-Auswertungen, Ziele & Serien, Historie, Sitzungen
│  │  ├─ launchers/          Launcher-Übersicht
│  │  ├─ monitor/            PC Monitor, Prozesse
│  │  ├─ performance/        Hardware-Verläufe
│  │  ├─ tools/              Timer, Rechner, Notizen, Screenshots, Schnellzugriffe
│  │  ├─ projects/           Project Manager (Board, Meilensteine, Labels, Markdown-Notizen)
│  │  ├─ command/            Modul COMMAND
│  │  ├─ watchdog/           Modul Systemwächter
│  │  ├─ music/              Modul Musik
│  │  ├─ customization/      Designs, Akzentfarben, Schriften, Widgets, Seitenleiste
│  │  ├─ settings/           Einstellungen inkl. Hintergrund/Mini-Modus, Backups, Updates, Feedback
│  │  ├─ mini/               Mini-Modus (eigenes kleines Fenster)
│  │  ├─ palette/            Command Palette (Strg+K)
│  │  └─ coming-soon/        Platzhalter für noch nicht gebaute Bereiche
│  ├─ lib/                   api.ts, types.ts, i18n.ts, format.ts, theme.ts, fonts.ts, store/ (Zustand), hooks/
│  ├─ locales/en.json        Englische Übersetzungen (Deutsch steht im Code)
│  └─ styles/                tokens.css (Farben/Abstände), global.css
├─ src-tauri/                BACKEND
│  ├─ tauri.conf.json        Fenster, Build, Installer (NSIS, ohne Adminrechte), Updater
│  ├─ Cargo.toml             Rust-Abhängigkeiten
│  └─ src/
│     ├─ main.rs / lib.rs    Start, Verdrahtung aller Dienste und Commands
│     ├─ i18n.rs             Sprache für Mitteilungen und Fehlermeldungen (tr!/trf!)
│     ├─ error.rs            Einheitlicher Fehlertyp (Meldung in der aktiven Sprache)
│     ├─ commands/           Ein Modul pro Bereich (games, stats, music, projects, feedback …)
│     ├─ db/                 Verbindung, migrations/001–021, Repositories
│     ├─ monitor/            Messung (sampler, gpu, temperature, processes) + Verlauf (recorder)
│     ├─ tracker/            Spielzeit-Erkennung
│     ├─ modules/            command/ (Engine, Auslöser), watchdog/, music/
│     ├─ scanner/            Steam, Epic, Riot, GOG, Ubisoft, EA, Battle.net, Rockstar, Ordner, Programmliste
│     ├─ covers.rs, cover_protocol.rs   Cover-Suche und Bild-Kanal dccover://
│     ├─ launcher.rs, launchers.rs      Spiele/Launcher/Dateien starten, Launcher erkennen
│     ├─ notify.rs, events.rs, timer.rs, sound.rs   Mitteilungen, interne Ereignisse, Timer, Töne
│     ├─ app_window.rs       Tray-Symbol, Schließen = Hintergrund, Mini-Fenster
│     ├─ backup.rs, power.rs, screenshots.rs, stats.rs, paths.rs
├─ website/                  Website (statisch, Deutsch + /en/) mit Vercel-Funktionen api/download, api/release, api/feedback
└─ cover-service/            Eigener Cover-Dienst (Vercel) vor SteamGridDB, Schlüssel nur als Umgebungsvariable
```

**Regel:** Ein Bereich greift nie direkt in die Interna eines anderen. Gemeinsames liegt in `components/ui`, `lib`
(Frontend) bzw. `db`, `events`, `notify` (Backend).

---

## 4. Datenmodell (SQLite)

Migrationen `001`–`017` (`src-tauri/src/db/migrations/`) legen die Tabellen an; bestehende Daten bleiben bei Updates erhalten.

| Tabelle | Inhalt |
|---|---|
| `meta` | Schema-Version |
| `settings` | Schlüssel/Wert-Einstellungen (Name, Sprache, Design, Module, Dashboard-Layout …) |
| `games`, `categories`, `game_categories`, `game_settings` | Bibliothek inkl. Backlog-Status, Fortschritt und Erfassung an/aus, Kategorien (n:m), persönliche Einstellungen je Spiel |
| `play_sessions` | Spielzeit: Start, Ende, Dauer, Quelle (`tracked`/`manual`), Notiz |
| `perf_samples`, `perf_hourly` | Hardware-Verlauf: Minutenwerte 30 Tage, danach Stundenwerte 365 Tage (D-049) |
| `notes`, `shortcuts` | Notizblock, eigene Schnellzugriffe |
| `dashboard_layouts` | Gespeicherte Dashboard-Layouts |
| `cmd_actions`, `cmd_triggers`, `cmd_runs` | COMMAND: Aktionen, Auslöser, Verlauf |
| `ntf_log` | Mitteilungsverlauf |
| `prj_projects`, `prj_project_games`, `prj_tasks`, `prj_resources` | Projekte, Spiele-Zuordnung, Aufgaben, Ordner/Dateien/Links |
| `prj_milestones`, `prj_labels`, `prj_task_labels`, `prj_checklist` | Meilensteine, Labels, Checklisten |
| `music_plays`, `music_artists` | Gehörte Songs (mit Spiel, falls eins lief, und Player), Künstlerbilder |

Spielzeit wird **nie** fest gespeichert, sondern immer aus `play_sessions` berechnet → Statistiken sind konsistent.

---

## 5. Ressourcen-Strategie

1. **Hardware-Abfrage nur bei Bedarf:** Live-Messung (1×/s) nur, wenn eine Seite oder ein Widget sie zeigt; sonst nur die
   Verlaufsaufzeichnung (1×/5 s, abschaltbar). Der Systemwächter nutzt dieselben Messwerte.
2. **Energiesparmodus:** Minimiert oder in den Infobereich ausgeblendet wird die Oberfläche eingefroren (`power.rs`).
   Das ✕ blendet nur aus (abschaltbar, D-075) – Erfassung und Verlauf laufen im Backend weiter.
   Der Mini-Modus misst Hardware nur, wenn ein Hardware-Wert gewählt ist (D-076).
3. **Spielzeit-Tracker** prüft die Prozessliste alle 15 Sekunden, nur auf Spiele aus der Bibliothek.
4. **Module** laufen nur, wenn sie eingeschaltet sind (`ModuleManager`); Musik fragt alle 5 Sekunden ab.
5. **Verläufe werden verdichtet** (Minuten- und Stundenwerte), damit die Datenbank klein bleibt.
6. **Während eines Spiels** werden weniger dringende Mitteilungen gesammelt und danach gezeigt.

---

## 6. Ehrlichkeit bei Messwerten

- Werte, die Windows ohne Zusatzsoftware nicht liefert, erscheinen als **„Nicht verfügbar“** mit Erklärung – nie geschätzt.
- **CPU-Temperatur** nur über LibreHardwareMonitor (Anleitung in *Einstellungen → CPU-Temperatur*).
- **GPU-Werte** ausführlich über NVML (NVIDIA); bei anderen Herstellern Auslastung und VRAM wie im Task-Manager.

---

## 7. Querschnittsthemen

### Zuschaltbare Module
- `src-tauri/src/modules/`: je Modul ein Ordner (`command/`, `watchdog/`, `music/`). `ModuleManager` startet nur die Dienste
  eingeschalteter Module, `ModuleService::stop` beendet sie.
- `events.rs`: interne Ereignis-Leitung (Spiel gestartet/beendet, Timer fertig, Grenzwert).
- `notify.rs`: zentrale Windows-Mitteilungen mit Verlauf und „während des Spiels sammeln“.
- Frontend: `NavItem.module` und `WidgetDefinition.module` blenden Bereiche/Widgets ausgeschalteter Module aus.
  Details: [COMMAND.md](COMMAND.md), [PROJECTS.md](PROJECTS.md).

### Sprachen (D-073)
- Frontend: Der deutsche Text ist der Schlüssel (`t("…")`, `tp(n, …)`, `tj("… <b>{x}</b>")`), Englisch in `src/locales/en.json`.
  Ein Test prüft, dass jeder Text übersetzt ist und Platzhalter erhalten bleiben. Datums- und Zahlenformat über `LOCALE`.
- Backend: `tr!("de", "en")` / `trf!(…)` für Fehlermeldungen und Mitteilungen. Die Oberfläche legt die Sprache in
  `ui.language.resolved` ab, das Backend liest sie beim Start und bei Änderungen.

### Updates und Verteilung
- `scripts/release.ps1` baut, signiert und veröffentlicht im Repository `LittleDarkiii/DarkCore-Releases` (siehe [RELEASE.md](RELEASE.md), [UPDATES.md](UPDATES.md)).
- Die App prüft beim Start und alle 6 Stunden `latest.json`; vor jedem Update entsteht ein Backup.
- Die Website liest dieselbe `latest.json` für Download und Versionsanzeige und wird per Push auf `main` veröffentlicht
  (Vercel, Root Directory `website`).

### Netzwerk und Datenschutz
- Alle Daten bleiben lokal; kein Konto, keine Telemetrie, **kein Analytics in der App** (Vercel Web Analytics nur auf der Website).
- Internet nur für: Update-Prüfung, Cover-Suche (Spielname), Künstlerbilder (Künstlername, abschaltbar) und Feedback
  (nur auf Klick: Kategorie, Text, optionaler Kontakt, Version, Sprache – D-074).

### Erweiterbarkeit
- **Widgets:** registrierte Komponenten mit ID, Standardgröße und Einstellungen (`widgets/registry.tsx`).
- **Navigation:** neue Bereiche nur in `src/app/navigation.ts` eintragen.
- **FPS-Tracking (später):** `perf_samples` hat eine optionale `game_id` und eine offene `metrics`-Spalte (JSON).

### Tests
- Frontend: `npm test` (Vitest, u. a. Auswertungen, Markdown, Filter, Übersetzungen).
- Backend: `cargo test` und `cargo clippy --all-targets -- -D warnings` in `src-tauri/`.
- Website: `npm test` in `website/` (Versions-Erkennung, Feedback-Prüfung).
