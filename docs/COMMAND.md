# DARKCORE COMMAND & Systemwächter

Zwei **zuschaltbare Module**, die vorhandene DARKCORE-Funktionen verbinden. Beide sind standardmäßig **aus**.
Einschalten unter **Einstellungen → Module**. Ausgeschaltete Module haben keinen Menüpunkt, kein Widget und keinen Hintergrund-Dienst.

## Für Nutzer

### COMMAND
- **Aktion** = Name, Symbol, Beschreibung und bis zu **25 Schritte**, die **strikt nacheinander** laufen.
- **Schritte:**
  - Spiel starten
  - Launcher starten
  - Schnellzugriff
  - Programm oder Datei
  - Link öffnen
  - Ordner öffnen
  - Timer starten
  - Benachrichtigung
  - Warten (1–600 s)
  - Andere Aktion (höchstens 3 Ebenen tief)
- **Bei Fehler:** abbrechen oder mit dem nächsten Schritt weitermachen (je Aktion einstellbar).
- **Auslöser:**
  - beim Spielstart oder Spielende
  - für ein bestimmtes Spiel, eine Kategorie oder jedes Spiel
  - beim Spielende zusätzlich mit Mindestspielzeit (z. B. „nur ab 30 Minuten“)
- **Skripte** (`.ps1`, `.bat`, `.cmd`):
  - nur als vorhandene Datei auswählbar, es gibt keinen Editor
  - laufen erst nach ausdrücklicher Freigabe
  - ändert sich der Inhalt, ist eine neue Freigabe nötig
  - laufen unsichtbar, ohne Administratorrechte, höchstens 10 Minuten
- **Verlauf:** die letzten 500 Ausführungen mit Auslöser, Zeiten, Ergebnis und Fehlertexten.
- **Dashboard-Widget „COMMAND“:** in der Customization hinzufügen.
- **Spielprofil → „Automatisierungen“:** zeigt, was bei Start und Ende des Spiels läuft.

### Systemwächter
Warnt bei:

| Regel | Standard | Warnt nach | Während eines Spiels |
|---|---|---|---|
| CPU-Temperatur | 90 °C | 30 s darüber | **sofort** (kritisch) |
| GPU-Temperatur | 85 °C | 30 s darüber | **sofort** (kritisch) |
| Arbeitsspeicher | 90 % belegt | 60 s darüber | danach gesammelt |
| Speicherplatz (je Regel: alle internen Laufwerke oder ein gewähltes) | 10 % frei | sofort | danach gesammelt |

**Speicherplatz (ab 1.2.1):** Es gibt beliebig viele Speicherplatz-Warnungen (bis 16). Jede gilt entweder für
„Alle internen Laufwerke“ oder für genau ein Laufwerk, dann auch für ein externes, und hat ihren eigenen Grenzwert.
So lassen sich z. B. C: mit 10 % und die Spiele-Festplatte D: mit 20 % überwachen. Ist ein gewähltes Laufwerk
gerade nicht verbunden, wird die Regel einfach übersprungen. Die alte Einzelregel aus 1.2.0 wird beim ersten
Laden automatisch als „Alle internen Laufwerke“ übernommen.

Nach einer Warnung kommt die nächste erst, wenn zwei Bedingungen erfüllt sind:
- Der Wert hat sich deutlich erholt (Temperatur 5 °C, RAM 5 %, Speicher 2 % unter bzw. über dem Grenzwert).
- Die Abkühlzeit ist vorbei (Temperatur 10 Min., RAM 30 Min., Speicher 6 Std.).

Die CPU-Temperatur ist nur messbar, wenn LibreHardwareMonitor läuft.

### Mitteilungen
- Während ein Spiel läuft, sammelt DARKCORE **gewöhnliche** Mitteilungen und zeigt sie nach dem Spiel, mehrere als Zusammenfassung.
  Dazu gehören z. B. „Sitzung beendet“, RAM- und Speicherwarnungen und Fehler automatischer Aktionen.
- **Sofort** erscheinen:
  - kritische Temperaturwarnungen
  - selbst gestellte Timer
  - der COMMAND-Schritt „Benachrichtigung“
- **Mitteilungsverlauf** (die letzten 500) unter **Einstellungen → Mitteilungen**.

### PC Monitor & Performance
- **PC Monitor → Prozesse:**
  - zeigt laufende Prozesse mit CPU, RAM und PID
  - Suche, Sortierung, gleichnamige Prozesse zusammenfassen
  - **Beenden** (ab 1.5.0) über das X am Zeilenende, nach Bestätigung – zusammengefasste Zeilen beenden alle gleichnamigen
  - Windows-Kernprozesse (z. B. csrss, winlogon, svchost) und DARKCORE selbst sind gesperrt (Schloss)
  - läuft ein Prozess mit Administratorrechten, verweigert Windows das Beenden – DARKCORE meldet das
- **Performance:**
  - Minutenwerte 30 Tage, danach Stundenwerte 365 Tage
  - neue Zeiträume „90 Tage“ und „1 Jahr“
  - der bisherige Verlauf bleibt erhalten

## Technik

```
Spielzeit-Tracker ─┐                      ┌─▶ COMMAND-Auslöser (nur wenn Modul an) ─▶ CommandRuntime ─▶ Schritte
Timer ─────────────┼─▶ EventBus (events.rs)┤
Systemwächter ─────┘                      └─▶ (weitere Zuhörer später)

PC Monitor (Sampler, alle 5 s) ─▶ Systemwächter (nur wenn Modul an) ─▶ notify.rs ─▶ Windows + ntf_log
```

| Teil | Datei |
|---|---|
| Ereignis-Leitung | `src-tauri/src/events.rs` |
| Zentrale Mitteilungen + Verlauf | `src-tauri/src/notify.rs` |
| Modulverwaltung (Ein/Aus, Dienste) | `src-tauri/src/modules/mod.rs` |
| COMMAND: Modell, Prüfung, DB | `src-tauri/src/modules/command/model.rs` |
| COMMAND: Ablauf (testbar) | `src-tauri/src/modules/command/engine.rs` |
| COMMAND: Ausführung, echte Schritte | `src-tauri/src/modules/command/mod.rs` |
| COMMAND: Auslöser-Dienst | `src-tauri/src/modules/command/triggers.rs` |
| Systemwächter | `src-tauri/src/modules/watchdog/mod.rs` |
| Prozessübersicht | `src-tauri/src/monitor/processes.rs` |
| Oberfläche | `src/features/command/`, `src/features/watchdog/`, `src/features/monitor/ProcessesView.tsx`, `src/features/settings/ModulesCard.tsx` |

**Datenbank** (nur neue Tabellen, bestehende unverändert):

| Migration | Tabellen |
|---|---|
| 007 | `cmd_actions`, `cmd_triggers`, `cmd_runs` |
| 008 | `ntf_log` |
| 009 | `perf_hourly` (verdichtet beim Update die vorhandenen Minutenwerte) |

Backups enthalten die neuen Tabellen automatisch, weil die ganze Datenbank gesichert wird.

**Modulzustand:**
- liegt in den Einstellungen unter `module.command` und `module.watchdog` (`"1"` = an, fehlt = aus)
- `set_setting` lehnt `module.*` ab, geschaltet wird nur über `set_module_enabled`, das die Dienste startet und stoppt

**Wiederverwendet, nicht neu gebaut:**
- Spiel starten: `commands::games::start_game`
- Launcher: `commands::launchers::start_launcher`
- Schnellzugriff: `commands::tools::run_shortcut`
- Programme, Ordner und Links: `launcher.rs`
- `TimerService`
- Spielzeit-Tracker
- Messungen des PC Monitors
- Widget-Register und Navigation

## Selbst testen (in der installierten Version)
Diese Punkte lassen sich nicht automatisch testen, weil echte Programme starten oder echte Hardware gemessen wird.
**DARKCORE dafür selbst starten, nicht aus Claude heraus** (siehe RELEASE.md).

1. Einstellungen → Module → COMMAND einschalten → „Neue Aktion“ mit diesen Schritten:
   1. Discord-Schnellzugriff
   2. Riot Client
   3. 10 s warten
   4. VALORANT
   5. Timer 120 Min.
   6. Benachrichtigung

   Dann „Ausführen“. Die Schritte müssen nacheinander kommen, der Fortschritt muss auf der Karte erscheinen.
2. Auslöser „Beim Spielende · VALORANT · ab 1 Min.“: 2 Minuten spielen und beenden → die Aktion muss im Verlauf erscheinen (Erkennung bis 15 s).
3. Ein kleines `.bat`-Skript wählen → ohne Freigabe schlägt der Schritt fehl, mit Freigabe läuft es.
   Danach das Skript ändern → erneut „nicht freigegeben“.
4. Systemwächter einschalten → GPU-Grenzwert auf 50 °C setzen, ein Spiel starten → nach etwa 30 s kommt eine Warnung,
   die auch im Spiel sofort erscheint.
5. PC Monitor → Prozesse: Werte mit dem Task-Manager vergleichen.
6. Module wieder ausschalten → Menüpunkt und Widget verschwinden. Im Task-Manager sollte DARKCORE minimiert wieder etwa 0 % CPU brauchen.
