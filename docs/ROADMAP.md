# DARKCORE – Entwicklungsplan

Jede Phase endet mit: **funktioniert · getestet · dokumentiert**. Erst dann geht es weiter.

| # | Phase | Inhalt | Ergebnis zum Testen |
|---|---|---|---|
| 1 | **Fundament** | Rust/Tauri/React-Projekt, Ordnerstruktur, SQLite mit Migrationen, erster Backend-Aufruf | App-Fenster öffnet sich, zeigt Version + Datenbankstatus |
| 2 | **Design & Rahmen** | Designsystem (Farben, Schrift, Buttons, Cards), eigene Titelleiste, Sidebar, Seitenübergänge, Dashboard (Begrüßung, Uhr, erste Widgets) | Durch alle Bereiche navigieren, Dashboard sieht fertig aus |
| 3 | **Spielebibliothek & Profile** | Spiele hinzufügen/bearbeiten/löschen, Cover, Kategorien, Favoriten, Suche/Filter, Spiele starten, Profilseite mit Notizen | Eigene Spiele eintragen und starten |
| 4 | **PC Monitor** | CPU/RAM/Disk/Netz via sysinfo, GPU via NVML, Live-Diagramme, „Nicht verfügbar“-Logik | Echte Live-Werte sehen, mit Task-Manager vergleichen |
| 5 | **Statistiken & Spielzeit** | Prozess-Tracker, manuelle Einträge, Tages-/Wochen-/Monatsauswertung, Rekorde | Spiel starten → Spielzeit erscheint |
| 6 | **Quick Tools & Launcher** | Notizblock, Timer, Rechner, Screenshot-Ordner, Schnellzugriffe, Discord, Launcher-Erkennung + Start, optionaler Spiele-Scanner | Launcher aus DARKCORE starten |
| 7 | **Performance & Customization** | Verläufe speichern/anzeigen, Widgets verschieben/Größe/aus, Layouts, Akzentfarben, Sidebar anpassen | Dashboard nach Wunsch umbauen |
| 8 | **Settings & Backup** | Autostart, Benachrichtigungen, Sprache, Backup/Restore, DB-Info, Update-Konzept | Backup erstellen und wiederherstellen |
| 9 | **Qualität** | Gesamttests, Fehlerbehebung, Performance-Messung (RAM/CPU von DARKCORE selbst) | Stabiler Dauerbetrieb |
| 10 | **Release** | Icons, Windows-Installer (NSIS/MSI), Versionierung, **Cover-Dienst** (siehe unten) | `DARKCORE-Setup.exe` installieren |

### Cover-Dienst (erledigt in 1.0.1)
Damit Nutzer keinen eigenen SteamGridDB-Schlüssel brauchen:
- Kleiner Proxy-Dienst (z. B. Cloudflare Worker / Vercel Function) mit dem Schlüssel des Entwicklers,
  Zwischenspeicher (Cache) und Anfragebegrenzung.
- DARKCORE nutzt den Dienst standardmäßig; eigener Schlüssel bleibt als Option für Fortgeschrittene.
- Cover automatisch beim Hinzufügen eines Spiels laden (abschaltbar).
- **Vorher klären:** Erlaubnis von SteamGridDB für die Nutzung eines Schlüssels für viele Nutzer;
  Hinweis in der Datenschutzerklärung (Spielnamen laufen über den Dienst).

## Status

- [x] Phase 1 – Fundament
- [x] Phase 2 – Design & Rahmen
- [x] Phase 3 – Spielebibliothek & Profile
- [x] Phase 4 – PC Monitor
- [x] Phase 5 – Statistiken & Spielzeit
- [x] Phase 6 – Quick Tools & Launcher
- [x] Phase 7 – Performance & Customization
- [x] Phase 8 – Settings & Backup
- [x] Phase 9 – Qualität ([Testbericht](TESTBERICHT.md))
- [x] Phase 10 – Release: Installer, signierte Updates, [Version 1.0.0](https://github.com/LittleDarkiii/DarkCore-Releases/releases/tag/v1.0.0) ([Anleitung](RELEASE.md))
- [x] Cover-Dienst mit Erlaubnis von SteamGridDB ([cover-service](../cover-service/README.md)), ab Version 1.0.1
- [x] Module COMMAND und Systemwächter, Prozessübersicht, Verläufe bis 1 Jahr ([COMMAND.md](COMMAND.md)), noch nicht veröffentlicht
- [x] Gaming Project Manager: Projekte, Aufgaben-Board, Notizen, Ressourcen ([PROJECTS.md](PROJECTS.md)), noch nicht veröffentlicht
