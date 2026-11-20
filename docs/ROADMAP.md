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
| 10 | **Release** | Icons, Windows-Installer (NSIS/MSI), Versionierung | `DARKCORE-Setup.exe` installieren |

## Status

- [x] Phase 1 – Fundament
- [x] Phase 2 – Design & Rahmen
- [ ] Phase 3 – Spielebibliothek & Profile
- [ ] Phase 4 – PC Monitor
- [ ] Phase 5 – Statistiken & Spielzeit
- [ ] Phase 6 – Quick Tools & Launcher
- [ ] Phase 7 – Performance & Customization
- [ ] Phase 8 – Settings & Backup
- [ ] Phase 9 – Qualität
- [ ] Phase 10 – Release
