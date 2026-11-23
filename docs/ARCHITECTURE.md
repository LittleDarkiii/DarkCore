# DARKCORE – Technische Architektur

> Stand: Phase 1 · Dieses Dokument beschreibt, **wie** DARKCORE aufgebaut ist und **warum**.

---

## 1. Technologie-Entscheidung

| Bereich | Technologie | Warum |
|---|---|---|
| Desktop-Hülle | **Tauri 2** | Nutzt das in Windows eingebaute WebView2 (Edge-Engine) statt einen eigenen Chrome mitzuliefern. Gemessen: Hauptprozess ~47 MB, Installer 2,96 MB, minimiert 0,04 % CPU (siehe [TESTBERICHT.md](TESTBERICHT.md)). |
| Backend (Systemzugriff) | **Rust** | Schnell, sparsam, sicher. Liest Hardwarewerte, startet Spiele, überwacht Prozesse, schreibt die Datenbank. |
| Oberfläche | **React 18 + TypeScript** | React baut die UI aus wiederverwendbaren Bausteinen („Komponenten“). TypeScript findet Tippfehler schon beim Schreiben. |
| Build-Tool | **Vite** | Startet die Entwicklungsansicht in < 1 s, Änderungen erscheinen sofort. |
| Datenbank | **SQLite** (über `rusqlite`) | Eine einzige Datei auf deinem PC. Kein Server, kein Konto, kein Cloud-Zwang. Backup = Datei kopieren. |
| Hardware: CPU/RAM/Disk/Netz | **`sysinfo`** (Rust-Crate) | Liest echte Werte direkt aus Windows. |
| Hardware: CPU-Takt | **Windows-Leistungszähler (PDH)** | Echter Takt wie im Task-Manager (Standard-Abfrage meldet nur den Basistakt). |
| Hardware: NVIDIA-GPU | **NVML** (`nvml-wrapper`) | Offizielle NVIDIA-Schnittstelle, ist mit dem Treiber bereits installiert. Liefert Auslastung, Temperatur, VRAM, Takt. |
| Hardware: CPU-Temperatur | **LibreHardwareMonitor via WMI** (optional) | Ohne Kernel-Treiber nicht messbar → nur wenn LHM läuft. |
| Diagramme | **Eigene SVG-Komponenten** | Keine Zusatzbibliothek, exakt im DARKCORE-Design (siehe D-020). |
| Routing (Seitenwechsel) | **React Router** | Standard für Navigation zwischen Seiten. |
| Zustand (State) | **Zustand** | Winzige, einfache Bibliothek, um Daten zwischen Komponenten zu teilen. |
| Schriften | **Oxanium + Inter** (gebündelt) | Futuristische Überschriften, gut lesbarer Text – offline, ohne externe Anfragen. |
| Icons | **Lucide** | Einheitliche, saubere Linien-Icons; nur benutzte Icons landen in der App. |

### Warum nicht Electron?
Electron liefert einen kompletten Chrome-Browser + Node.js mit. Das bedeutet 200–400 MB RAM im Leerlauf und
~100 MB Installer. Für ein Tool, das *während des Spielens* im Hintergrund läuft, ist das zu schwer –
besonders mit 16 GB RAM und einer GTX 1070, wo jede Ressource fürs Spiel zählt.

### Begriffe kurz erklärt
- **Frontend** = alles, was du siehst (Fenster, Buttons, Seiten). Hier: React + TypeScript.
- **Backend** = der unsichtbare Teil, der mit Windows spricht. Hier: Rust.
- **Command** = eine Funktion im Backend, die das Frontend aufrufen kann (z. B. `get_games`).
- **Migration** = ein nummeriertes Skript, das die Datenbankstruktur anlegt oder erweitert, ohne bestehende Daten zu löschen.

---

## 2. Gesamtbild

```
┌──────────────────────────────────────────────────────────────┐
│  DARKCORE.exe                                                │
│                                                              │
│  ┌─────────────── Frontend (WebView2) ───────────────┐       │
│  │ React-Seiten: Dashboard · Games · Monitor · ...   │       │
│  │ Designsystem (tokens.css, UI-Komponenten)         │       │
│  │ src/lib/api.ts  ──  einzige Stelle für Backend-   │       │
│  │                     Aufrufe (typisiert)           │       │
│  └──────────────────────┬────────────────────────────┘       │
│                         │ invoke("command", args)            │
│                         │ events ("monitor://tick")          │
│  ┌──────────────────────▼────────────────────────────┐       │
│  │ Backend (Rust)                                    │       │
│  │  commands/   → dünne Schicht, ruft Services auf   │       │
│  │  db/         → SQLite, Migrationen, Repositories  │       │
│  │  monitor/    → sysinfo + NVML (nur wenn sichtbar) │       │
│  │  tracker/    → Prozess-Erkennung für Spielzeit    │       │
│  │  launcher/   → Spiele/Launcher starten, Scanner   │       │
│  └──────────────────────┬────────────────────────────┘       │
└─────────────────────────┼────────────────────────────────────┘
                          ▼
   %APPDATA%\com.darkcore.app\darkcore.db   (deine Daten)
   %APPDATA%\com.darkcore.app\covers\       (Spielcover)
   %APPDATA%\com.darkcore.app\backups\      (Sicherungen)
```

---

## 3. Projektstruktur

```
DarkCore/
├─ docs/                     Dokumentation (dieses Dokument, Roadmap, Entscheidungen)
├─ src/                      FRONTEND
│  ├─ main.tsx               Einstiegspunkt
│  ├─ app/                   App-Rahmen, Router
│  ├─ components/
│  │  ├─ ui/                 Designsystem-Bausteine (Button, Card, Input, ...)
│  │  └─ layout/             Sidebar, Titelleiste, Seitenrahmen
│  ├─ features/              Ein Ordner pro Modul – unabhängig voneinander
│  │  ├─ dashboard/
│  │  ├─ games/              (My Games + Game Profiles)
│  │  ├─ monitor/
│  │  ├─ statistics/
│  │  ├─ tools/
│  │  ├─ launchers/
│  │  ├─ performance/
│  │  ├─ customization/
│  │  └─ settings/
│  ├─ lib/                   api.ts (Backend-Aufrufe), types.ts, Hilfsfunktionen
│  └─ styles/                tokens.css (Farben/Abstände), global.css
└─ src-tauri/                BACKEND
   ├─ tauri.conf.json        Fenster-, Build- und Installer-Einstellungen
   ├─ Cargo.toml             Rust-Abhängigkeiten
   └─ src/
      ├─ main.rs             Startet die App
      ├─ lib.rs              Verdrahtet alle Module + Commands
      ├─ error.rs            Einheitliche Fehlerbehandlung
      ├─ db/                 mod.rs, migrations/*.sql, Repositories
      ├─ commands/           Ein Modul pro Feature
      ├─ monitor/            (Phase 4)
      ├─ tracker/            (Phase 5)
      └─ launcher/           (Phase 3/6)
```

**Regel:** Ein Feature greift nie direkt in die Interna eines anderen Features. Gemeinsames liegt in
`components/ui`, `lib` (Frontend) bzw. `db` (Backend). So bleibt alles erweiterbar und Änderungen an
einem Modul beschädigen keine anderen.

---

## 4. Datenmodell (SQLite)

Alle Tabellen sind von Anfang an geplant. Migrationen legen sie Phase für Phase an.

| Tabelle | Inhalt | Phase |
|---|---|---|
| `meta` | Schema-Version | 1 |
| `settings` | Schlüssel/Wert-Einstellungen (Name, Sprache, Akzentfarbe, …) | 1 |
| `games` | Name, Beschreibung, Cover-Datei, EXE, Startparameter, Installationspfad, Quelle (manual/steam/…), Favorit, Notizen, Erstellt/Zuletzt gestartet | 3 ✓ |
| `categories`, `game_categories` | Kategorien + Zuordnung (n:m); ungenutzte Kategorien werden automatisch entfernt | 3 ✓ |
| `game_settings` | Persönliche Einstellungen pro Spiel (geordnete Schlüssel/Wert-Liste) | 3 ✓ |
| `play_sessions` | Start, Ende, Dauer, Quelle (`tracked` / `manual`), Notiz; `games.process_name` für die Erkennung | 5 ✓ |
| `perf_samples` | Verdichtete Hardware-Verläufe (1 Zeile/Minute, 30 Tage), `game_id` des laufenden Spiels, `metrics` (JSON) für späteres FPS-Tracking | 7 ✓ |
| `notes` | Allgemeiner Notizblock (Titel, Inhalt, angeheftet) | 6 ✓ |
| `shortcuts` | Eigene Schnellzugriffe (Ordner, Programme, erlaubte Links) | 6 ✓ |
| Launcher-Pfade | werden automatisch erkannt; eigene Pfade als Einstellung `launcher.<id>.path` (keine eigene Tabelle) | 6 ✓ |
| `dashboard_layouts` | Mehrere benannte Widget-Layouts (das aktive Layout liegt seit Phase 2 in `settings` → `dashboard.layout`) | 7 ✓ |

Spielzeit wird **nie** fest gespeichert, sondern immer aus `play_sessions` berechnet → Statistiken sind
immer konsistent und nachvollziehbar.

---

## 5. Ressourcen-Strategie (wichtig für deinen PC)

1. **Hardware-Abfrage nur bei Bedarf:** Live-Messung (1×/s) nur, wenn eine Seite/ein Widget sie anzeigt;
   sonst nur die Verlaufsaufzeichnung (1×/5 s, abschaltbar).
1a. **Energiesparmodus:** Minimiert wird die Oberfläche eingefroren (`power.rs`) → 0,04 % CPU.
2. **Spielzeit-Tracker** prüft die Prozessliste nur alle 15 Sekunden und nur auf bekannte EXE-Namen –
   praktisch 0 % CPU.
3. **Keine Animationen im Hintergrund**, nur kurze CSS-Übergänge (GPU-schonend).
4. **Verläufe werden verdichtet** gespeichert (Minutenmittelwerte), damit die DB klein bleibt.

---

## 6. Ehrlichkeit bei Messwerten

- Werte, die Windows ohne Zusatzsoftware nicht liefert, werden als **„Nicht verfügbar“** mit Erklärung
  angezeigt – niemals geschätzt oder erfunden.
- **CPU-Temperatur:** Windows bietet dafür keine zuverlässige Standard-Schnittstelle (AMD-Sensoren
  brauchen einen Kernel-Treiber). Lösung (Phase 4): optionale Anbindung an **LibreHardwareMonitor**
  (kostenlos, Open Source), falls der Nutzer es installiert; sonst „Nicht verfügbar“.
- **GPU-Werte** kommen über NVML direkt vom NVIDIA-Treiber – auf deinem System verfügbar
  (`nvidia-smi` bereits erfolgreich getestet).

---

## 7. Erweiterbarkeit

### Zuschaltbare Module (seit COMMAND)
- `src-tauri/src/modules/`: ein Unterordner pro Modul (`command/`, `watchdog/`). `ModuleManager` startet nur die
  Dienste eingeschalteter Module, `ModuleService::stop` beendet sie wieder.
- `src-tauri/src/events.rs`: interne Ereignis-Leitung (Spiel gestartet/beendet, Timer fertig, Grenzwert).
- `src-tauri/src/notify.rs`: zentrale Stelle für Windows-Mitteilungen samt Verlauf und „während des Spiels sammeln“.
- Frontend: `NavItem.module` und `WidgetDefinition.module` blenden Bereiche und Widgets ausgeschalteter Module aus
  (`availableNavItems`, `isWidgetAvailable`). Details: [COMMAND.md](COMMAND.md).


- **FPS-Tracking (später):** `perf_samples` hat bereits eine optionale `game_id` und eine offene
  `metrics`-Spalte (JSON). Eine spätere Anbindung an z. B. PresentMon kann Daten dort ablegen,
  ohne das Schema zu brechen.
- **Spiele-Scanner** (`src-tauri/src/scanner/`):
  - `mod.rs`: Steam, Epic, Riot; `merge` entfernt Doppelte (gleicher Ordner oder gleiche Start-Datei)
  - `stores.rs`: GOG, Ubisoft Connect, EA app, Battle.net, Rockstar Games Launcher
  - `uninstall.rs`: Windows-Programmliste lesen; Vorschläge für Spiele ohne Launcher (z. B. von CD)
  - `folder.rs`: vom Nutzer gewählte Spiele-Ordner (Einstellung `scan.folders`, höchstens 10), je Unterordner ein Spiel
  - `exe.rs`: die passende Spiel-.exe im Ordner finden und „sieht aus wie ein Spiel“ erkennen
- **Widgets:** Jedes Widget ist eine registrierte Komponente mit ID, Standardgröße und Einstellungen.
- **Sprache:** Texte liegen zentral (`src/lib/i18n`), Deutsch zuerst, Englisch vorbereitet.
- **Updates:** Tauri-Updater-Plugin (signierte Updates) wird in Phase 8 vorbereitet.
