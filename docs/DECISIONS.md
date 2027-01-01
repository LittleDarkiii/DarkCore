# Technische Entscheidungen (Decision Log)

Kurze Einträge: Was wurde entschieden, warum, welche Alternative wurde verworfen.

---

### D-001 · Tauri 2 statt Electron (Phase 1)
**Entscheidung:** Tauri 2 mit Rust-Backend.
**Warum:** ~5–10× weniger RAM, kleiner Installer, nutzt vorhandenes WebView2. Läuft auf Windows 10/11.
**Verworfen:** Electron (zu schwer für Hintergrundbetrieb beim Gaming).

### D-002 · SQLite über `rusqlite` im Backend (Phase 1)
**Entscheidung:** Die Datenbank wird ausschließlich vom Rust-Backend geöffnet. Das Frontend fragt über
Commands an.
**Warum:** Der Spielzeit-Tracker läuft im Backend und muss selbst schreiben können. Eine einzige
Zugriffsstelle verhindert Konflikte. `bundled`-Feature → keine separate SQLite-Installation nötig.
**Verworfen:** `tauri-plugin-sql` (SQL im Frontend verstreut, Backend hätte zweiten Zugang gebraucht).

### D-003 · Migrationen als nummerierte SQL-Dateien (Phase 1)
**Entscheidung:** `src-tauri/src/db/migrations/NNN_name.sql`, beim Start automatisch ausgeführt,
Version in `PRAGMA user_version`.
**Warum:** Updates verändern die Struktur, ohne Nutzerdaten zu löschen. Leicht nachvollziehbar.

### D-004 · Daten im App-Datenordner (Phase 1)
**Entscheidung:** `%APPDATA%\com.darkcore.app\`.
**Warum:** Windows-Standard; bleibt bei App-Updates erhalten; keine Admin-Rechte nötig.

### D-005 · CPU-Temperatur nur über optionale Fremdquelle (Phase 1, geplant für Phase 4)
**Entscheidung:** Kein eigener Kernel-Treiber. Optional LibreHardwareMonitor, sonst „Nicht verfügbar“.
**Warum:** Kernel-Treiber sind ein Sicherheitsrisiko und können Anti-Cheat-Systeme (z. B. Vanguard)
auslösen. Ehrliche Anzeige statt erfundener Werte.

### D-006 · Eigene Titelleiste (Phase 2)
**Entscheidung:** `decorations: false` + eigene React-Titelleiste. Nur die nötigen Fensterrechte
(minimieren, maximieren, schließen, ziehen) sind in `capabilities/default.json` freigegeben.
**Warum:** Der Windows-Standardrahmen bricht die dunkle, eigenständige Optik.

### D-007 · Schriften und Icons in der App gebündelt (Phase 2)
**Entscheidung:** Oxanium (Überschriften) + Inter (Text) über `@fontsource-variable`, Icons über `lucide-react`.
**Warum:** Funktioniert offline, keine Anfragen an Google o. Ä. (Privatsphäre). Lucide lädt nur die
tatsächlich benutzten Icons. Beide Schriften sind frei lizenziert (SIL OFL).

### D-008 · HashRouter (Phase 2)
**Entscheidung:** Seitenadressen der Form `#/games`.
**Warum:** Funktioniert in der installierten App ohne Server-Konfiguration zuverlässig.

### D-009 · Zentrale Navigationsliste (Phase 2)
**Entscheidung:** `src/app/navigation.ts` definiert alle Bereiche; Sidebar, Router und Schnellzugriff lesen daraus.
Noch nicht gebaute Bereiche zeigen ihren geplanten Funktionsumfang statt Attrappen.

### D-010 · Dashboard-Layout als JSON-Einstellung (Phase 2)
**Entscheidung:** Aktives Layout liegt in `settings` unter `dashboard.layout` (Widget-ID, sichtbar, Breite).
Widgets sind in `widgets/registry.tsx` registriert; `parseLayout` repariert veraltete/kaputte Layouts.
**Warum:** Einfach, robust gegen Updates. Mehrere benannte Layouts (Tabelle `dashboard_layouts`) folgen in Phase 7.

### D-011 · Timer pausieren im Hintergrund (Phase 2)
**Entscheidung:** Zeitgesteuerte Aktualisierungen (z. B. Uhr) stoppen, wenn das Fenster verborgen/minimiert ist.
**Warum:** Keine CPU-Last während des Spielens.

### D-012 · Cover werden in den App-Ordner kopiert (Phase 3)
**Entscheidung:** Gewählte Bilder werden nach `%APPDATA%\com.darkcore.app\covers\<uuid>.<ext>` kopiert und über
das Tauri-Asset-Protokoll angezeigt (Freigabe nur für diesen Ordner). Verwaiste Cover werden beim Start entfernt.
**Warum:** Das Cover bleibt erhalten, auch wenn das Original verschoben wird; Backups (Phase 8) enthalten alles.

### D-013 · Spielstart-Strategie (Phase 3)
**Entscheidung:** `.exe` wird direkt gestartet (Arbeitsordner = Installationspfad). Verknüpfungen (`.lnk`, `.url`),
Skripte und EXEs mit Admin-Bedarf (Windows-Fehler 740) laufen über die Windows-Shell (`cmd /C start`), die
ggf. die UAC-Abfrage zeigt. Für den Shell-Weg werden Sonderzeichen (`& | < > ^ % "`) in Startparametern blockiert.
**Warum:** Funktioniert für normale Spiele, Launcher-Verknüpfungen (z. B. Steam-`.url`) und Admin-Spiele,
ohne Befehlseinschleusung zu ermöglichen.

### D-014 · Notizen als Feld am Spiel (Phase 3)
**Entscheidung:** Eine Notiz pro Spiel (`games.notes`), automatisch gespeichert. Statt der ursprünglich geplanten
Tabelle `game_notes`.
**Warum:** Einfacher und für den Zweck (Crosshair-Codes, Taktiken, Erinnerungen) ausreichend.
Persönliche Einstellungen liegen als geordnete Schlüssel/Wert-Liste in `game_settings`.

### D-016 · Automatische Cover über Steam (Phase 3, Erweiterung)
**Entscheidung:** Drei Wege, alle über `src-tauri/src/covers.rs`:
1. **Offline beim EXE-Auswählen:** Liegt die EXE unter `steamapps\common\<Ordner>` (oder ist eine
   `steam://rungameid/`-Verknüpfung), wird die App-ID über `appmanifest_*.acf` ermittelt und das Cover aus dem
   lokalen Steam-Cache (`appcache\librarycache`) übernommen. Kein Netzwerkzugriff.
2. **„Automatisch suchen“ im Formular:** Steam-Shop-Suche, Nutzer wählt das passende Bild aus.
3. **„Cover laden“ in der Bibliothek:** für alle Spiele ohne Cover; Online-Treffer nur bei exakt passendem
   Namen (lieber kein Cover als ein falsches).
**Datenschutz:** Online-Zugriffe nur auf Klick; übertragen werden nur Spielname bzw. App-ID.
**Grenze:** Spiele, die es nicht auf Steam gibt (z. B. Valorant, League of Legends), findet Steam nicht → D-017.

### D-017 · SteamGridDB als optionale zweite Cover-Quelle
**Entscheidung:** Der Nutzer kann unter Einstellungen → Cover-Quellen einen eigenen, kostenlosen
SteamGridDB-API-Schlüssel hinterlegen (wird vor dem Speichern online geprüft, liegt lokal in `settings` unter
`covers.sgdbKey`). Dann liefert die Cover-Suche zusätzlich Hochformat-Grids (600×900 / 342×482, nur statisch,
ohne NSFW/Humor). „Cover laden“ nutzt SteamGridDB nur bei exakt passendem Namen.
**Sicherheit:** Downloads nur von erlaubten Bild-Servern (`*.steamgriddb.com`, `s3.amazonaws.com`, Steam-CDN) –
das Frontend kann das Backend nicht dazu bringen, beliebige Adressen abzurufen.
**Hinweis:** Die Schnittstelle wurde anhand des offiziellen Node-Clients und echter API-Antworten geprüft
(Bearer-Header, `{ success, data, errors }`, 401 bei ungültigem Schlüssel).
**Verworfen:** IGDB/RAWG (Konto + Schlüssel nötig), Bilder von Websites „scrapen“ (unzuverlässig, rechtlich heikel).

### D-018 · Mess-Dienst mit Bedarfssteuerung (Phase 4)
**Entscheidung:** `src-tauri/src/monitor/` misst in einem eigenen Thread jede Sekunde – aber nur, solange die
Oberfläche Werte abfragt. 3 s ohne Abfrage → Pause (0 % CPU). Das Frontend fragt nur, wenn Monitor-Seite oder
Dashboard-Widget sichtbar sind und das Fenster nicht minimiert ist (`useMonitor`, Referenzzählung).
Nach einer Pause werden alte Werte verworfen, damit nichts Veraltetes angezeigt wird.
**Gemessen:** Debug-Build ~0,2 % CPU, ~52 MB RAM (Hauptprozess) bei laufender Messung.

### D-019 · Messquellen (Phase 4)
| Wert | Quelle |
|---|---|
| CPU-Auslastung, RAM, Datenträger (Platz + Lese-/Schreibrate), Netzwerk | `sysinfo` |
| CPU-Takt | Windows-Leistungszähler: *Processor Frequency × % Processor Performance* (wie Task-Manager). Die Standard-Abfrage meldet bei Ryzen fest 3600 MHz – wäre falsch. |
| GPU (NVIDIA) | NVML aus dem Treiber: Auslastung, Temperatur, VRAM, Chip-/Speichertakt, Leistung, Lüfter |
| GPU (AMD/Intel) | `sysinfo` über Windows (Auslastung + VRAM wie Task-Manager); weitere Werte „Nicht verfügbar“ |
| CPU-Temperatur | nur über LibreHardwareMonitor/OpenHardwareMonitor (WMI), falls gestartet – sonst „Nicht verfügbar“ mit Erklärung |
Virtuelle Netzwerkadapter (vEthernet, Loopback, WSL …) werden ignoriert, um Doppelzählung zu vermeiden.

### D-020 · Eigene SVG-Diagramme statt uPlot (Phase 4)
**Entscheidung:** `components/charts/LineChart` – schlankes SVG, 60-Sekunden-Fenster, eine Y-Achse,
2px-Linien, Hover mit Fadenkreuz + Infofeld, Legende ab 2 Serien. Serienfarben `--dc-chart-1` (#E04444) und
`--dc-chart-2` (#4A90DA) wurden mit dem Paletten-Validator geprüft (inkl. Farbsehschwäche, dunkler Hintergrund).
**Warum:** Keine zusätzliche Abhängigkeit, volle Kontrolle über das Design.

### D-021 · Error Boundaries (Phase 4)
**Entscheidung:** Jede Seite und jedes Dashboard-Widget ist in eine `ErrorBoundary` gehüllt.
**Warum:** Ein Fehler in einem Bereich ließ beim Testen die komplette App schwarz werden. Jetzt erscheint nur an
der betroffenen Stelle eine Meldung mit „Erneut versuchen“.

### D-022 · Spielzeit-Erfassung über Prozesse (Phase 5)
**Entscheidung:** `src-tauri/src/tracker/` prüft alle 15 s die Prozessliste (nur Name, Pfad, Startzeit).
Ein Spiel gilt als laufend, wenn
1. sein hinterlegter **Prozessname** läuft, sonst
2. **irgendein Prozess aus seinem Installationsordner** läuft (findet auch das echte Spiel hinter einem Starter,
   z. B. `VALORANT-Win64-Shipping.exe`), sonst
3. der Name seiner EXE läuft.
Ordner, die zu allgemein sind (Laufwerk-Stamm) oder andere Spielordner enthalten, werden nicht für Regel 2 genutzt.
**Details:** Startzeit = echte Startzeit des Spielprozesses (auch wenn DARKCORE später startet). Laufende
Sitzungen werden alle 15 s gespeichert (absturzsicher). Sitzungen < 1 Minute werden verworfen. Nach einem
Spielstart über DARKCORE wird nach 6 s gezielt geprüft. Änderungen meldet das Backend per Ereignis
`tracker://status` an die Oberfläche.
**Datenschutz:** Nur lokal; gespeichert wird nur, welches Bibliotheksspiel wann lief. Abschaltbar
(Statistiken / Einstellungen → `tracking.enabled`).

### D-023 · Statistik im Backend berechnet (Phase 5)
**Entscheidung:** `src-tauri/src/stats.rs` berechnet alle Kennzahlen aus `play_sessions` (reine Funktion, getestet).
Zeiträume in lokaler Zeit; eine Sitzung zählt zum Tag ihres Beginns; Wochen beginnen montags (KW nach ISO 8601).
Spielzeit wird nie separat gespeichert, sondern immer aus den Sitzungen berechnet → keine Widersprüche.

### D-024 · Launcher-Erkennung (Phase 6)
**Entscheidung:** `src-tauri/src/launchers.rs` erkennt Steam, Riot Client, Epic, Ubisoft Connect, EA App, Battle.net
und GOG Galaxy über Registry, „Programme deinstallieren“-Einträge und Launcher-Konfigurationsdateien. Ein eigener
Pfad (Einstellung `launcher.<id>.path`) hat Vorrang. Statt Marken-Logos werden neutrale Kürzel gezeigt
(keine geschützten Grafiken).

### D-025 · Spiele-Scanner und App-Links (Phase 6)
**Entscheidung:** `src-tauri/src/scanner.rs` liest nur lokale Launcher-Dateien:
Steam (`libraryfolders.vdf` + `appmanifest_*.acf`, Hilfsprogramme gefiltert), Epic (`Manifests\*.item`, nur
Kategorie „games“), Riot (`Metadata\<produkt>.live\*.product_settings.yaml`, nur „live“, Ordner muss existieren).
Importierte Spiele starten über ihren Launcher: `steam://rungameid/…`, `com.epicgames.launcher://…`,
Riot Client mit `--launch-product`. Herkunft wird in `games.source/external_id` gespeichert (kein Doppelimport).
App-Links werden nur aus einer Erlaubt-Liste (`https`, `discord`, `steam`, `com.epicgames.launcher`, …) über den
Explorer geöffnet – nie über die Kommandozeile.

### D-026 · Quick Tools (Phase 6)
- **Timer im Backend** (`timer.rs`): Windows drosselt Zeitgeber in minimierten Fenstern; der Backend-Thread ist pünktlich
  und meldet sich per Windows-Benachrichtigung + Ereignis `timer://finished`. Stoppuhr läuft im Frontend (Anzeige).
- **Taschenrechner ohne `eval`** (`lib/calculator.ts`): eigener Parser, Prozent wie im Alltag (200 + 10 % = 220),
  getestet mit **Vitest** (`npm test`).
- **Notizblock** (Tabelle `notes`) mit Autosave; **Schnellzugriffe** (Tabelle `shortcuts`) für Ordner, Programme, Links.
- **Screenshots**: Quellen Windows (Known Folder), Xbox Game Bar, Steam (`userdata\…\screenshots`), eigene Ordner.
  Anzeige über das Asset-Protokoll, das zur Laufzeit nur für diese Ordner freigegeben wird. Öffnen/Anzeigen nur für
  Bilddateien innerhalb dieser Ordner. Kein Löschen (vermeidet versehentlichen Datenverlust).

### D-027 · Leistungsverlauf (Phase 7)
**Entscheidung:** Der Mess-Dienst hat zwei Betriebsarten: **Live** (Monitor sichtbar, 1 Messung/s) und
**Verlauf** (sonst 1 Messung alle 5 s). Messungen werden zu **Minutenwerten** verdichtet (Durchschnitt + Maximum,
mindestens 3 Messungen) und in `perf_samples` gespeichert (`ts` = Minutenbeginn in Unix-Sekunden).
Eine Minute zählt zu einem Spiel, wenn es in mindestens der Hälfte der Messungen lief.
Aufbewahrung 30 Tage (stündliches Aufräumen), abschaltbar (`perf.recording`), löschbar.
Für Diagramme verdichtet das Backend auf ≤ 180 Punkte; Zeiträume ohne Daten bleiben als Lücke sichtbar.
**FPS-Vorbereitung:** Spalte `metrics` (JSON) für spätere Bildraten, ohne Schemaänderung.

### D-028 · Akzentfarben und Diagrammfarben (Phase 7)
**Entscheidung:** Akzentfarbe, Design (4 Hintergrund-Sets) und Animationen werden zur Laufzeit als CSS-Variablen
gesetzt (`lib/theme.ts`). Die Schriftfarbe auf Akzentflächen (`--dc-on-accent`) wird automatisch gewählt
(Weiß, wenn Kontrast ≥ 3:1, sonst fast Schwarz).
**Diagramme:** Mehrere Serien behalten das geprüfte Paar Rot/Blau (`--dc-chart-1/2`), weil der Paletten-Validator für
die meisten Akzentfarben keine farbsehschwäche-sichere Zweitfarbe fand. Einzelne Linien/Säulen übernehmen die
Akzentfarbe (alle Vorauswahlen ≥ 4:1 Kontrast zur Kartenfläche).

### D-029 · Customization Studio (Phase 7)
- Widgets: Reihenfolge per Drag & Drop (HTML5), ein/aus, Breite aus `allowedSpans`; Live-Vorschau im 12er-Raster.
  Neue Widgets sind standardmäßig **aus** (`defaultEnabled: false`), damit sich das Dashboard nicht ungefragt ändert.
- Benannte Layouts in `dashboard_layouts`; das aktive Layout bleibt in `settings → dashboard.layout`.
- Sidebar-Bereiche ausblendbar (`ui.sidebar.hidden`); Dashboard, Customization und Einstellungen bleiben immer sichtbar.

### D-030 · Gefundene Fehler in Phase 7
- Seitenwechsel behielt die Scroll-Position → jede Seite beginnt oben.
- Diagramm-Fläche wurde über Lücken (PC aus) gespannt → Fläche je zusammenhängendem Stück; einzelne Messpunkte als Punkt.
  (Erst mit echten Verlaufsdaten aufgefallen – Beispieldaten hatten keine Lücken.)

### D-031 · Datensicherung als ZIP (Phase 8)
**Entscheidung:** `src-tauri/src/backup.rs`. Ein Backup = ZIP mit `darkcore-backup.json` (App, Version, Schema, Datum,
Art, Anzahl Spiele/Sitzungen), `darkcore.db` (konsistente Kopie per SQLite `VACUUM INTO`) und `covers/`.
Wird erst als `.partial` geschrieben und dann umbenannt (nie halbe Backups). Ablage: `%APPDATA%\com.darkcore.app\backups\`.
- **Automatisch:** 30 s nach dem Start, wenn das letzte automatische Backup älter als 24 h ist; die neuesten 7 bleiben.
- **Export:** beliebiger Speicherort über „Speichern unter“.
**Wiederherstellen in zwei Schritten:** (1) prüfen – kein fremdes Archiv, Schema nicht neuer als die App,
`PRAGMA integrity_check` – und nach `restore-pending\` entpacken; vorher automatisches „Vor Wiederherstellung“-Backup.
(2) Neustart → `apply_pending` ersetzt Datenbank und Cover, **bevor** die Datenbank geöffnet wird; danach laufen die
Migrationen (ältere Backups werden so aktualisiert). Nur bekannte ZIP-Einträge mit sicheren Pfaden werden entpackt.
**Getestet:** Rundlauf-Test + Live-Test mit einer Kopie der echten Daten (21 Spiele, 2,9 MB, 0,16 s).

### D-032 · Autostart und Benachrichtigungen (Phase 8)
**Entscheidung:** `tauri-plugin-autostart` (Windows-Registry „Run“) mit Startargument `--autostart`; ist
„minimiert starten“ an, wird das Fenster dann minimiert. Benachrichtigungen (Timer, Sitzungsende mit Spielzeit)
sind einzeln abschaltbar (`notify.timer`, `notify.session`). Startseite wählbar (`ui.startPage`).
**Sprache:** Derzeit nur Deutsch; die Auswahl ist sichtbar, aber gesperrt (ehrlich statt Attrappe).

### D-033 · Updates (Konzept, Phase 8 → Umsetzung Phase 10)
Siehe [UPDATES.md](UPDATES.md): Tauri Updater mit signierten Updates, Zustimmung des Nutzers, Backup vor dem Update,
öffentliches Release-Repository nötig, da der Code privat bleibt.

### D-034 · Energiesparmodus beim Minimieren (Phase 9)
**Entscheidung:** `src-tauri/src/power.rs` reagiert auf Minimieren/Wiederherstellen: `SetIsVisible(false)` +
`TrySuspend` + `MemoryUsageTargetLevel = Low` – beim Wiederherstellen umgekehrt. Das Frontend lädt beim
Sichtbarwerden Tracker-Status, Timer und Bibliothek neu (verpasste Ereignisse).
**Gemessen:** minimiert 1,25 % → **0,04 %** CPU (Release-Build). Alles Wichtige (Spielzeit, Timer, Verlauf,
Backups) läuft im Backend und ist nicht betroffen.
**Hinweis:** Chromium meldet eine Seite auch als „hidden“, wenn das Fenster von anderen Fenstern **verdeckt** ist –
Messungen „offen“ müssen daher mit DARKCORE im Vordergrund erfolgen.

### D-035 · Nur eine Instanz (Phase 9)
**Entscheidung:** `tauri-plugin-single-instance`. Ein zweiter Start bringt das vorhandene Fenster nach vorn.
**Warum:** Zwei Instanzen hätten zwei Spielzeit-Tracker → doppelte Sitzungen.

### D-036 · Qualitätssicherung (Phase 9)
Clippy ohne Meldungen, TypeScript strict, 60 Rust- + 10 Frontend-Tests, 8 Live-Tests gegen das echte System.
Ergebnisse und Messwerte: [TESTBERICHT.md](TESTBERICHT.md).

### D-037 · Installer ohne Administratorrechte (Phase 10)
NSIS mit `installMode: currentUser`: Installation nach `%LOCALAPPDATA%\DARKCORE`, keine UAC-Abfrage,
Updates laufen ebenfalls ohne Admin. Ein Installer-Hook entfernt beim Deinstallieren den Autostart-Eintrag,
bei Updates nicht. Daten in `%APPDATA%\com.darkcore.app` bleiben beim Deinstallieren erhalten,
damit eine Neuinstallation nichts verliert.

### D-038 · Signierte Updates über ein öffentliches Release-Repository (Phase 10)
Der Code bleibt privat. Downloads und `latest.json` liegen im öffentlichen Repository `DarkCore-Releases`.
Jedes Update ist mit dem privaten Schlüssel (nur lokal, `~/.tauri/darkcore.key`) signiert, und die App
prüft die Signatur mit dem eingebauten öffentlichen Schlüssel. Geprüft wird einmal pro Start, 8 s verzögert
und abschaltbar. Installiert wird nur nach Zustimmung, vorher entsteht ein Backup „Vor Update“.
Kein kostenpflichtiges Code-Signing-Zertifikat, daher kann SmartScreen beim ersten Download warnen
(im Release-README erklärt).

### D-039 · Cover-Dienst statt eigener Schlüssel (1.0.1)
SteamGridDB hat erlaubt, dass ein Schlüssel für alle DARKCORE-Nutzer verwendet wird. Eine Vercel-Funktion
(`cover-service/`) hält den Schlüssel geheim und lässt nur Suche und Hochformat-Cover zu, mit festen Filtern.
Antworten bleiben 7 Tage im CDN. Die App nutzt den Dienst standardmäßig (abschaltbar). Ein eigener Schlüssel
geht weiter direkt zu SteamGridDB. Neue Spiele bekommen beim Hinzufügen automatisch ein Cover, auch das ist abschaltbar.

### D-040 · Eigener Bild-Kanal für Cover (1.0.3)
In der installierten Version lehnte Tauris `asset:`-Protokoll vorhandene Cover mit 403 ab, weil es aufgelöste
Windows-Pfade (`\\?\C:\…`) mit der Freigabe-Regel vergleicht. Cover laufen jetzt über `dccover://`
(`src-tauri/src/cover_protocol.rs`). Der Kanal liefert nur einfache Bild-Dateinamen direkt aus dem Cover-Ordner,
keine Pfade und keine anderen Dateien, und ist mit Tests abgesichert. Zusätzlich entfernt der Start Verweise auf
fehlende Cover-Dateien, damit „Cover laden“ diese Spiele wieder findet.
**Lehre:** Jede Version vor dem Veröffentlichen installiert testen, nicht nur im Entwicklungsmodus.

### D-041 · Download direkt über die Website, Quelle bleibt GitHub Releases
`/download` auf der Website leitet auf den Installer des neuesten Releases weiter, und `/api/release` liefert
Version, Datum, Größe und Neuerungen. Beides liest **dieselbe `latest.json`** wie das Update-System der App.
So gibt es eine einzige Quelle. Weil `latest.json` über `releases/latest/download/…` geladen wird, nutzt die
Website keine GitHub-API: kein Schlüssel, kein API-Limit. Vercel-CDN-Cache 10 Minuten. Weitergeleitet wird nur
auf `.exe`-Dateien aus dem eigenen Release-Repository. Fällt GitHub aus, geht `/download` zur Release-Seite.
Verworfen: Links von Hand pflegen (veralten), Installer bei Vercel spiegeln (doppelte Ablage, Größenlimits).

### D-042 · DARKCORE bleibt kostenlos und Closed Source
Kein Premium, keine Abos, keine eingeschränkten Funktionen. Das steht dezent auf der Website (Hinweis, FAQ, Download-Bereich).
Der Quellcode bleibt privat. Öffentlich sind nur Installer, Signatur und `latest.json` in `DarkCore-Releases`.

### D-043 · Erneute Update-Prüfung alle 6 Stunden (1.0.4)
Viele Nutzer starten DARKCORE mit Windows und lassen es tagelang laufen. Bisher fiel ein neues Release erst nach
einem Neustart auf. Jetzt prüft die App alle 6 Stunden erneut, außerdem beim Zurückholen aus dem minimierten
Zustand, wenn die letzte Prüfung so lange her ist. Ist schon ein Update gefunden, fragt sie nicht erneut.
Kein neues System: Es wird dieselbe Funktion `checkNow()` genutzt.

### D-044 · Zuschaltbare Module statt eigenem Programm (COMMAND, Systemwächter)
COMMAND und der Systemwächter sind Teil von DARKCORE, aber **standardmäßig aus**. Der Zustand steht in den
Einstellungen (`module.<id>`). Nur eingeschaltete Module bekommen Menüpunkt, Widget, Route und Hintergrund-Dienst
(`modules/mod.rs`, `ModuleService::stop` gibt alles frei). Geschaltet wird nur über `set_module_enabled`, nicht über
`set_setting`. Verworfen wurden ein eigenes Programm (doppelter RAM, doppeltes Update-System), Serververwaltung und
ein Plugin-System für fremden Code. Siehe [COMMAND.md](COMMAND.md).

### D-045 · Interne Ereignis-Leitung und zentrale Mitteilungen
`events.rs`: Tracker, Timer und Systemwächter melden Ereignisse, Module hören über einen eigenen Kanal zu.
Ohne Zuhörer kostet ein Ereignis nichts. `notify.rs` ist die einzige Stelle für Windows-Mitteilungen.
Gewöhnliche Mitteilungen werden während eines Spiels gesammelt und danach gezeigt. Wichtige (Timer, eigene
Benachrichtigung) und kritische (Temperatur) kommen sofort. Jede Mitteilung landet im Verlauf `ntf_log` (500).

### D-046 · COMMAND: Ablauf getrennt von den Wirkungen
`engine.rs` enthält Reihenfolge, Fehlerverhalten, Verschachtelung (max. 3), Schleifen- und Doppelstart-Schutz und
ist mit einer Attrappe getestet. Die echten Schritte rufen nur vorhandene Funktionen auf. Jede Ausführung läuft in
einem eigenen Backend-Thread (max. 4 gleichzeitig), also auch bei eingefrorener Oberfläche. Spät erkannte Spiele
(DARKCORE startete erst während des Spiels) lösen keinen Start-Auslöser aus. Derselbe Auslöser feuert höchstens
einmal pro 90 s.

### D-047 · Skripte nur mit Freigabe, gebunden an den Inhalt
`.ps1`, `.bat` und `.cmd` laufen nur, wenn der Nutzer sie ausdrücklich freigegeben hat. Gespeichert wird der
SHA-256 des Skripts, nachgeprüft vor jeder Ausführung. Ein mitgeschickter Fingerabdruck allein zählt nicht.
Skript-Hosts wie `.vbs`, `.js`, `.hta`, `.reg` oder `.msi` sind gesperrt. Die Ausführung ist unsichtbar,
ohne Administratorrechte und auf 10 Minuten begrenzt; der PowerShell-Bypass gilt nur für diesen einen Aufruf.
`sha2` war bereits über Tauri im Projekt, es kam also kein fremder Code hinzu.

### D-048 · Systemwächter nutzt die Messungen des PC Monitors
Der Wächter meldet sich beim `MonitorService` als Empfänger an und bekommt dieselben Messpunkte (alle 5 s), die
auch für den Verlauf entstehen. Ausgeschaltet meldet er sich ab; der Monitor schläft dann wieder. Warnungen kommen
erst nach einer Mindestdauer und danach erst wieder nach Erholung (Hysterese) und Abkühlzeit.

### D-049 · Längere Verläufe durch Stundenwerte
Neue Tabelle `perf_hourly`. Abgeschlossene Stunden werden stündlich aus den Minutenwerten verdichtet; die Migration
verdichtet den vorhandenen Verlauf sofort. Minutenwerte bleiben 30 Tage, Stundenwerte 365 Tage länger (insgesamt
395 Tage), zusammen etwa 1 MB. „Leistung pro Spiel“ bleibt bei den Minutenwerten (30 Tage).

### D-050 · Gaming Project Manager als fester Bereich
Auf Wunsch fester Bereich „Projekte“, kein zuschaltbares Modul, ohne Zeiterfassung. Er braucht keinen
Hintergrund-Dienst und kostet ohne Nutzung nichts. Eigene Tabellen (`prj_*`, Migration 010). Verknüpft über das
Dashboard-Widget, das Spielprofil und den COMMAND-Schritt „Projekt öffnen“. Ressourcen vom Typ Programm oder Skript
werden nie gestartet, nur im Explorer gezeigt. Verworfen: Git-Anbindung, Cloud, Teamfunktionen und ein Datei-Editor.

### D-051 · Speicherplatz-Warnungen je Laufwerk (1.2.1)
Statt einer Regel für alle Laufwerke eine Liste `disks` (höchstens 16) mit `mount` (leer = alle internen Laufwerke)
und eigenem Grenzwert. Ein gewähltes Laufwerk wird auch geprüft, wenn es extern ist. Laufwerksbuchstaben werden
vereinheitlicht („d:“ = „D:\“). Die alte Einzelregel `disk` wird beim Laden übernommen und nicht mehr gespeichert;
löscht jemand alle Regeln, bleibt die Liste leer. Jede Regel hat ihren eigenen Warnzustand, so dass sich zwei
Regeln für dasselbe Laufwerk nicht gegenseitig blockieren.

### D-052 · Farben für den Projekt-Status (1.2.1)
Die Projektfarbe (oben) bleibt die Wahl des Nutzers; der Status bekommt eigene Farben (Idee violett, Aktiv grün,
Pausiert gelb, Fertig blau) als Etikett mit Symbol und Text sowie als Streifen links. Farbe allein trägt nie die
Bedeutung. Der Filter „Laufend“ heißt jetzt passend „Aktiv“. Aufgaben: Spalten Offen violett, In Arbeit gelb,
Erledigt grün; Priorität Hoch rot, Normal blau, Niedrig grau. Die Priorität wird jetzt auch bei „Normal“ angezeigt.

### D-053 · Spielesuche auch ohne Launcher (1.3)
Neu erkannt werden GOG, Ubisoft Connect, EA app, Battle.net und der Rockstar Games Launcher. Für Spiele ohne
Launcher (z. B. von CD) gibt es zwei Wege: eigene Spiele-Ordner (je Unterordner ein Spiel) und Vorschläge aus der
Windows-Programmliste. Die Programmliste enthält auch Treiber und Werkzeuge, darum werden ihre Einträge nie
vorausgewählt; Einträge mit typischen Spiel-Dateien (Unity, Unreal, Bink, FMOD, Spiel-Archive wie `.gar`, `.bsa`,
`.rpf`) stehen oben, der Rest ist eingeklappt. Bewusst kein `.pak`, weil Chromium/Electron-Programme das auch
mitbringen. Startwege: Ubisoft über `uplay://`, Battle.net über „<Spiel> Launcher.exe“, Rockstar über
`Play….exe` bzw. `Launcher.exe -launchTitleInFolder`, GOG/EA/sonstige direkt über die Spiel-.exe.

### D-054 · Neues Logo „Reaktor“
Drei rote Ringsegmente um einen hellen Kern („Core“, „Command Center“), ausgewählt aus vier Entwürfen. Quellen:
`design/logo-app.svg` (App-Icon mit dunkler Kachel, daraus erzeugt `npx tauri icon design/logo-app.svg` alle
Icon-Größen – die zusätzlich erzeugten Ordner `android/` und `ios/` werden gelöscht) und `design/logo-mark.svg`
(nur das Zeichen). In der App folgt das Zeichen der Akzentfarbe (`Logo.tsx`), Website: `assets/logo.svg`,
`icon.png` (256 px) und `favicon.png` (64 px).

### D-055 · Schriftarten wählbar (1.4.0)
Einstellung `ui.font`: `preset:<id>` (mitgelieferte Schriftstile aus @fontsource, alle frei lizenziert, offline),
`system:<Familie>` (Windows-Schriften aus der Registry; „Bold/Italic/Fett/Kursiv/Standard“ werden abgeschnitten,
andere Schnitte wie „Arial Black“ sind eigene Familien) oder `custom:<Datei>` (TTF/OTF/WOFF/WOFF2 bis 15 MB,
höchstens 20, geprüft an den ersten Bytes, gespeichert in `%APPDATA%\com.darkcore.app\fonts`). Eigene Schriften
werden nicht in Windows installiert; das Frontend lädt die Bytes über `read_custom_font` und registriert sie per
`FontFace` – so braucht es keine Datei-URL und keine CSP-Änderung. Fehlt die Datei, gilt der Standard mit Hinweis.
Schriftstile setzen Überschrift und Text gemeinsam; Windows- und eigene Schriften gelten für beides.

### D-056 · Installer lädt Symbole neu
Nach dem Logo-Wechsel zeigte die Desktop-Verknüpfung noch das alte Symbol (Taskleiste und Startmenü schon das
neue): Windows hatte es zwischengespeichert. Der Installer ruft deshalb nach jeder Installation
`SHChangeNotify(SHCNE_ASSOCCHANGED)` auf (`installer/hooks.nsh`, `NSIS_HOOK_POSTINSTALL`).

### D-057 · Prozesse beenden (1.5.0)
Ersetzt die frühere Regel „Prozessübersicht nur lesend“: Auf Wunsch lassen sich Prozesse wie im Task-Manager beenden,
immer nach Bestätigung. Gesperrt sind PID ≤ 4, DARKCORE selbst und Windows-Kernprozesse (System, Registry, smss,
csrss, wininit, winlogon, services, lsass, lsaiso, svchost, fontdrvhost, dwm, sihost …) – ihr Beenden führt zu
Bluescreen oder Abmeldung. Vor dem Beenden prüft das Backend, dass unter der PID noch ein Prozess mit genau diesem
Namen läuft (PIDs werden wiederverwendet). DARKCORE fordert keine Administratorrechte an; solche Prozesse meldet es
als „verweigert“.

### D-058 · Mehrere Kategorien filtern (1.5.0)
„My Games“: Kategorien als Auswahl-Chips statt Liste. Standard: Ein Spiel erscheint, wenn es mindestens EINE gewählte
Kategorie hat; umschaltbar auf „alle gewählten“. Groß-/Kleinschreibung egal (`features/games/filter.ts`).

### D-059 · LibreHardwareMonitor: Anleitung statt Mitinstallation (1.5.0)
Gewünscht war Mitinstallieren oder ein Link. Entschieden: Link und Anleitung in Einstellungen → CPU-Temperatur, dazu
eine Statusprüfung (`temperature_status`: nicht gefunden / läuft ohne CPU-Wert → als Administrator starten / läuft).
Kein Mitinstallieren, weil LibreHardwareMonitor Administratorrechte und einen Kernel-Treiber braucht, DARKCORE sich
bewusst ohne Adminrechte installiert und manche Anti-Cheat-Systeme auf solche Treiber reagieren. Der Link ist fest
im Backend hinterlegt (`open_lhm_download`), das Frontend kann keine beliebigen Adressen öffnen.

### D-060 · CPU-Temperatur auch über den LHM-Webserver (1.5.1)
LibreHardwareMonitor hat die WMI-Schnittstelle in Version 0.9.5 entfernt – DARKCORE bekam mit aktuellen Versionen
keine Temperatur mehr (beim Einrichten bemerkt). Neu: Ist kein WMI-Namespace da, liest DARKCORE
`http://127.0.0.1:8085/data.json` (LHM: „Options → Remote Web Server → Run“). Nur die eigene Adresse, Zeitlimit
800 ms, gleicher Rhythmus wie WMI (alle 2 s lesen, sonst alle 30 s neu suchen). Zahlen kommen in der Sprache von
Windows („52,4 °C“) und werden entsprechend gelesen. Der LHM-Webserver lauscht im ganzen Netzwerk; die Anleitung
empfiehlt deshalb, die Firewall-Abfrage nicht zuzulassen. WMI bleibt für ältere LHM- und OpenHardwareMonitor-Versionen.

### D-061 · Hinweis „Start über Launcher“ (1.6.0)
Spiele aus Riot Client und Epic Games Launcher (erkannt an Herkunft oder Startziel) bekommen ein Ausrufezeichen auf der
Karte und einen Hinweis im Profil: Der Launcher öffnet sich beim Start, die Spielzeit erfasst DARKCORE trotzdem.
Bewusst nur Riot und Epic (Wunsch: VALORANT, Fortnite); Steam & Co. starten meist ohne sichtbaren Zwischenschritt.

### D-062 · Spielzeit-Verlauf: Klick zeigt Spiele, Historie nach Tagen (1.6.0)
Klick (oder Enter) auf eine Säule öffnet die Aufteilung nach Spielen für diesen Tag, diese Woche oder diesen Monat –
mit Anteil, Balken und den einzelnen Sitzungen (beim Tag mit Uhrzeit). Backend: `stats_breakdown(from, to)`, gleiche
Regel wie die übrige Statistik (eine Sitzung zählt zu ihrem Starttag, lokale Zeit), höchstens 400 Tage. Die
Gaming-Historie ist nach Tagen gruppiert (Heute, Gestern, Datum) mit Tagessumme, Cover, Uhrzeit von–bis und
„Ältere Sitzungen anzeigen“ statt einer flachen Tabelle.

### D-063 · Eigene Mitteilungstöne (1.7.0)
Beim Prüfen fiel auf: DARKCORE-Toasts waren stumm – notify-rust setzt `<audio silent="true"/>`, wenn kein Ton gewählt
ist, und eigene Tondateien erlaubt Windows nur verpackten Apps. Deshalb spielt DARKCORE seinen Ton selbst (`sound.rs`,
`PlaySoundW` aus dem Speicher, in eigenem Thread) direkt nach dem Anzeigen des Toasts. Vier eigene, synthetisch erzeugte
Töne (Ping, Puls, Kern, Signal; `design/sounds/generate.py`, frei verwendbar) sind in die EXE eingebettet (~110 KB),
dazu „Aus“ und eine Lautstärke (Samples werden skaliert). Einstellungen `notify.sound` (Standard ping), `notify.volume`.
Gesammelte Mitteilungen nach dem Spiel klingen beim Ausliefern.

### D-064 · Dashboard anpassbar (1.7.0)
- Kopfbereich (`dash.*`): an/aus, Begrüßung automatisch/eigener Text/aus, 12/24 h, Sekunden, Datum.
- Hintergrundbild: eigenes Bild (wird wie ein Cover in den Cover-Ordner kopiert, gespeichert nur als Dateiname) oder
  Cover eines Spiels; Abdunkeln 0–90 %, Unschärfe 0–20 px. Liegt als „sticky“-Ebene oben im Scrollbereich hinter der
  Seite; Karten werden dabei leicht durchscheinend.
- Widget-Einstellungen: im Register als `options` beschrieben (Auswahl oder Schalter), im Layout pro Widget gespeichert
  und beim Laden gegen das Register geprüft; Zahnrad im Customization Studio.
- Neue Widgets (anfangs aus): „Was spiele ich heute?“, „Meistgespielt“ (Woche/Monat/insgesamt), „Speicherplatz“,
  „Systemwächter“ (nur mit eingeschaltetem Modul).

### D-065 · Aufgabenbeschreibung beim Überfahren (1.7.0)
Hat eine Aufgabe Details, zeigt ein Notiz-Symbol das an; beim Überfahren (nach 0,35 s) oder per Tastatur-Fokus
erscheint die Beschreibung unter der Karte. Beim Ziehen ausgeblendet.

### D-066 · Innere Scrollbereiche erst nach Klick (1.7.0)
Verschachtelte Scrollbereiche (Mitteilungsverlauf, Schriftliste, Notizen, Spieleauswahl …) fingen das Mausrad ab, bis
sie ganz durchgescrollt waren. Jetzt gilt app-weit (`lib/scrollGuard.ts`, einmal in der AppShell eingeschaltet): Das
Mausrad scrollt die Seite, solange man nicht in den inneren Bereich geklickt oder per Tastatur hineingesprungen ist;
dann scrollt der Bereich selbst. Ein Klick daneben schaltet zurück. Beim ersten abgefangenen Scrollen erscheint kurz
„Zum Scrollen hineinklicken“. Seiten-Scroller (normales Verhalten): Hauptbereich, Dialoginhalt, Seitenleiste.
Strg + Mausrad (Zoom) bleibt unberührt. Gilt automatisch auch für künftige Bereiche.

### D-067 · Modul Musik: Spotify lokal über die Windows-Medienanzeige (1.8.0)
Gewünscht: Hörzeit und meistgehörte Songs je Tag/Woche/Monat. Geprüfte Wege:
1. **Windows-Medienanzeige (gewählt):** Die Spotify-Desktop-App meldet Titel, Künstler, Album, Status, Position und
   Länge an `GlobalSystemMediaTransportControlsSessionManager` (WinRT, `windows`-Crate 0.62, war über Tauri schon im
   Projekt). Kein Spotify-Konto, kein Internet, nichts verlässt den PC. Grenze: nur Musik auf diesem PC, während
   DARKCORE läuft.
2. Spotify Web API: verworfen – liefert nur die letzten 50 Songs; Freigabe für viele Nutzer praktisch nicht möglich.
3. Spotify-Datenexport (erweiterter Verlauf) einlesen: mögliche spätere Ergänzung.

Umsetzung: zuschaltbares Modul `music` (anfangs aus). Dienst liest alle 5 s (`modules/music`), zählt nur
Abspielzeit (Lücken > 15 s, z. B. Standby, werden gekappt), speichert einen Song ab 30 s (kurze Songs: halbe Länge),
erkennt Wiederholungen am Positionssprung, ignoriert Werbung und andere Apps. Läuft ein Spiel, wird es mitgespeichert
(„Musik beim Zocken“ im Spielprofil). Tabelle `music_plays` (Migration 011). Auswertung `music_stats(from, to, game)`
in lokaler Zeit wie die Spielzeit: Hörzeit, Songs, verschiedene Songs, Top 10 Songs und Künstler (mehrere Künstler
„A, B“ zählen einzeln), Tageswerte bis 31 Tage. Seite „Musik“, Widget „Läuft gerade“.

### D-068 · Musik: Album-Cover lokal, Künstlerbilder von Deezer (1.8.0)
- Album-Cover kommt lokal aus der Windows-Medienanzeige (`Thumbnail` der Spotify-Sitzung, PNG/JPEG), einmal je
  Künstler + Album als `music-<hash>` im Cover-Ordner; Spalte `music_plays.art` (Migration 012).
- Künstlerbilder gibt es lokal nicht. Quelle: öffentliche Deezer-Schnittstelle (`api.deezer.com/search/artist`, ohne
  Konto/Schlüssel). Nur ein Treffer mit gleichem Namen zählt, Platzhalterbilder werden ignoriert. Gespeichert als
  `artist-<hash>`, Ergebnis in `music_artists` zwischengespeichert; „kein Bild“ wird 7 Tage gemerkt, ein
  Verbindungsfehler gar nicht. Höchstens 12 Abfragen je Aufruf. Abschaltbar (`music.artistImages`), in der
  Datenschutzerklärung genannt. Verworfen: Spotify Web API (Konto/Freigabe nötig).
- Fehler gefunden und behoben: Das Aufräumen verwaister Cover beim Start löschte auch das eigene
  Dashboard-Hintergrundbild aus 1.7.0 (`dash.bg = file:…`). Es und alle `music-`/`artist-`-Bilder bleiben jetzt erhalten.

### D-069 · Projekte v2: Übersicht, Projektseite, Labels, Checklisten, Markdown (1.9.0)
- **Datenbank (Migration 013):** `prj_projects` bekommt `deadline` und `archived`; neue Tabellen `prj_milestones`,
  `prj_labels` (je Projekt, Name ohne Groß-/Kleinschreibung eindeutig, Farbe `#RRGGBB`), `prj_task_labels`,
  `prj_checklist`. Alles hängt per `ON DELETE CASCADE` am Projekt bzw. an der Aufgabe. Grenzen: 30 Meilensteine,
  20 Labels, 30 Checklistenpunkte. `TaskInput.labels/checklist` weglassen = unverändert (ältere Aufrufe wie COMMAND
  und Schnellanlage bleiben gültig). Labels anderer Projekte werden abgelehnt (`project_extras.rs`).
- **Archiv statt nur Löschen:** Archivierte Projekte bleiben vollständig erhalten, erscheinen aber nur im Filter
  „Archiv“ – nicht in den anderen Filtern, im Dashboard-Widget oder im Spielprofil. Wiederherstellen jederzeit.
- **Übersicht:** Suche (Name, Beschreibung), Sortierung (zuletzt bearbeitet, Name, Deadline, Fortschritt) und
  Karten-/Listenansicht; Sortierung und Ansicht werden gespeichert (`projects.sort`, `projects.view`).
  Fortschritt = erledigte Aufgaben, ohne Aufgaben die erreichten Meilensteine (`overview.ts`, getestet).
- **Projektseite** mit Tabs Übersicht / Aufgaben / Notizen / Dateien & Links (Tab steht in der Adresse `?tab=`),
  großer Fortschrittsbalken und Deadline mit Countdown (gelb ab 7 Tagen, rot wenn überschritten).
- **Aufgaben:** Filterleiste (Priorität, Fälligkeit, Label, `taskfilter.ts`, getestet); neue Aufgaben übernehmen
  einen aktiven Label-/Prioritätsfilter, damit sie nicht sofort unsichtbar sind. Labels zeigen Farbe als Punkt, der
  Text bleibt in Textfarbe (lesbar bei jeder Farbe).
- **Notizen in Markdown:** eigener kleiner Parser (`markdown.ts`) statt einer Bibliothek; React rendert nur Text,
  kein `innerHTML` – HTML in Notizen bleibt sichtbarer Text. Links nur `http(s)`, geöffnet über den neuen Befehl
  `project_open_link` (prüft das Schema erneut). Checkboxen der Vorschau ändern direkt den Text.
  In der Vorschau gefunden und behoben: Zitate (`>`) liefen in eine Endlosschleife (Test ergänzt).

### D-070 · Hintergrundbild in allen Bereichen (1.9.0)
Das Dashboard-Hintergrundbild wird jetzt im App-Rahmen (`AppShell`) gezeichnet statt nur auf dem Dashboard. Schalter
„In allen Bereichen zeigen“ (`dash.bg.everywhere`, Standard an). Karten, Kacheln und Projektkarten werden bei aktivem
Bild leicht durchsichtig mit Unschärfe, damit Text lesbar bleibt.

### D-071 · Musik-Tab v2: Steuerung, Highlights, Lieblingszeiten, Verlauf (1.9.0)
- **Steuerung:** Zurück / Abspielen-Pause / Weiter über dieselbe Windows-Medienanzeige
  (`TrySkipPreviousAsync`, `TryTogglePlayPauseAsync`, `TrySkipNextAsync`) – nur an die Spotify-Sitzung, ohne
  Internet. Danach liest der Musik-Dienst sofort neu (`POKE`, 450 ms Wartezeit, bis Spotify den neuen Song meldet).
  Im Dashboard-Widget ist deshalb nicht mehr die ganze Karte ein Link (sonst würden die Knöpfe die Seite wechseln).
- **Genauere Position:** Spotify meldet die Position nur bei Start/Pause/Spulen. Mit `LastUpdatedTime` wird die echte
  Position berechnet; die Oberfläche zählt sie zwischen den Messungen sekundengenau weiter (`sampledAt`).
- **Akzentfarbe aus dem Cover:** berechnet im Browser aus einem 24×24-Abbild (`accentFromPixels`, getestet). Dafür
  liefert der Cover-Kanal `Access-Control-Allow-Origin: *` (nur Bilddateien aus dem Cover-Ordner). Ältere
  zwischengespeicherte Antworten ohne den Kopf umgeht ein eigener Abruf mit `?c=1`.
- **Auswertung:** `music_stats` liefert zusätzlich Top-Alben (Songs ohne Album zählen nicht) und Hörzeit nach
  Wochentag × Stunde (Beginn des Songs, lokale Zeit) für die Heatmap. Vergleich mit dem gleich langen Zeitraum davor
  (Vorwoche bis zum selben Wochentag usw., `previousRange`). Hör-Serie (`music_streak`): Tage am Stück, zählt weiter,
  wenn heute noch nichts lief, aber gestern.
- **Verlauf:** `music_recent` (neueste zuerst, 60 je Seite, Suche in Titel/Künstler/Album mit wörtlichem `%`/`_`),
  nach Tagen gruppiert, mit dem Spiel, das dabei lief.

### D-072 · Musik: gleiche Anordnung in jedem Zeitraum (1.9.1)
Vorher erschien „Hörzeit pro Tag“ nur bei mehr als einem Tag und höchstens 31 Tagen – die Seite sah je Tab anders
aus. Jetzt stehen in jedem Zeitraum Säulen und Heatmap nebeneinander (`listenBars`, getestet): Heute → 24 Stunden
(aus der Heatmap), Woche → immer Mo–So, Monat → alle Tage des Monats mit Wochentag, Jahr → Jan–Dez, Insgesamt →
Monate ab der ersten Musik (`music_stats.monthly`). Das Säulendiagramm kürzt Beschriftungen bei Platzmangel selbst
(„Mo“ → „M“, danach nur jede n-te), damit sich nichts überlappt.

### D-073 · Mehrsprachigkeit: Deutsch und Englisch (1.10.0)
- **Oberfläche:** Der deutsche Text im Code ist zugleich der Schlüssel (`t("Spiel hinzufügen")`), Englisch steht in
  `src/locales/en.json`. Fehlt eine Übersetzung, bleibt der deutsche Text. Platzhalter `{name}`, Einzahl/Mehrzahl mit
  `tp(n, "{n} Spiel", "{n} Spiele")`, Sätze mit Hervorhebungen mit `tj("Klicke auf <b>{x}</b>")` (nur einfache Tags,
  kein HTML aus Übersetzungen). Ein Test prüft, dass jeder Text eine Übersetzung hat und Platzhalter/Tags erhalten bleiben.
- **Sprache:** Einstellung `ui.language` (Windows-Sprache, Deutsch, Englisch), Standard ist die Windows-Sprache;
  unbekannte Sprachen → Englisch. Sie steht vor dem Laden der Einstellungen fest (Spiegel in localStorage), ein Wechsel
  lädt die Oberfläche neu, damit auch Datums- und Zahlenformate (`LOCALE`) passen.
  Bei Englisch mit nicht-englischem Windows gilt `en-GB` (Tag zuerst, 24 Stunden), sonst die englische Windows-Region.
- **Mitteilungsverlauf:** Gespeicherte Mitteilungen bleiben in der Sprache, in der sie entstanden sind.
- **Backend:** Fehlermeldungen und Windows-Mitteilungen über `tr!("de", "en")` / `trf!(…)`. Die Oberfläche legt die
  tatsächliche Sprache in `ui.language.resolved` ab; das Backend liest sie beim Start und bei jeder Änderung.
- **Rechner:** Ergebnis wird ohne Tausendertrennzeichen weiterverwendet, Dezimaltaste je Sprache („,“ bzw. „.“).

### D-074 · Feedback aus der App über die Website
- **Wo:** *Einstellungen → Feedback* (`FeedbackCard`). Kategorien Feature-Wunsch, Fehlerbericht, Sonstiges; Text 10–2000 Zeichen;
  optionale Kontaktangabe (höchstens 120 Zeichen) für Rückfragen.
- **Weg:** Das Rust-Backend (`commands/feedback.rs`, `send_feedback`) schickt die Nachricht per HTTPS an
  `https://darkcore-website.vercel.app/api/feedback`. Die Oberfläche selbst braucht dafür keinen Netzwerkzugriff.
  Die Website stellt sie per E-Mail über Resend zu (`RESEND_API_KEY`, `FEEDBACK_TO`, optional `FEEDBACK_FROM` bei Vercel)
  und speichert nichts. Ohne Einrichtung antwortet sie mit 503, die App meldet „nicht verfügbar“.
- **Datensparsam:** Nur Kategorie, Text, Kontakt, DARKCORE-Version und Sprache – keine Systemdaten, keine Spiele, keine Kennung.
  Gesendet wird nur auf Klick.
- **Spam-Schutz:** Honigtopf-Feld, Mindest-Ausfüllzeit 3 s, höchstens 3 Links, 8 KB, 5 Nachrichten pro Stunde je Absender
  (gekürzter IP-Hash nur im Arbeitsspeicher), in der App 60 s Abstand. Spam erhält dieselbe Antwort wie Erfolg.
- **Kein Analytics in der App:** Vercel Web Analytics gibt es nur auf der Website. Ein automatisch erzeugter PR, der
  `@vercel/analytics` in die Desktop-App einbauen wollte (PR #1), wurde geschlossen.

### D-075 · Im Hintergrund weiterlaufen statt Schließen (1.11.0)
- **Problem:** Wer DARKCORE schloss, hatte große Lücken im Performance-Verlauf und keine Spielzeit-Erfassung.
- **Entscheidung:** Das ✕ blendet das Hauptfenster nur aus (`app_window.rs`, Einstellung `app.closeToTray`, Standard an).
  Ein Symbol im Infobereich öffnet DARKCORE (Linksklick) und bietet „Mini-Modus“ und „Beenden“. Ausgeblendet schläft die
  Oberfläche wie beim Minimieren (`power::set`). Beim ersten Ausblenden erklärt eine Mitteilung, wo DARKCORE geblieben ist.
- **Abschaltbar:** Mit `app.closeToTray = 0` beendet das ✕ DARKCORE wie bisher.

### D-076 · Mini-Modus als zweites Fenster (1.11.0)
- Eigenes Fenster `mini` (immer im Vordergrund, ohne Rahmen, nicht in der Taskleiste), erstellt vom Backend
  (`mini_toggle`). Es lädt dieselbe Oberfläche; `main.tsx` erkennt die Fensterkennung und zeigt nur `MiniApp`.
- Inhalt frei wählbar und sortierbar (`mini.items`, JSON-Liste): Uhr, Sitzungs-Spielzeit, Spielzeit heute, Ziele & Serien,
  Gaming-Timer (mit Schnellstart), Musik (mit Steuerung, Modul Musik), Schnellstart-Spiele (`mini.launchGames`, bis 3,
  sonst Favoriten), COMMAND-Aktionen (`mini.commandActions`, bis 4, Modul COMMAND), CPU/GPU (Last, Temperatur), RAM, VRAM,
  Netzwerk, Datenträger. Hardware wird nur gemessen, wenn ein Hardware-Wert gewählt ist; „heute“ und „Ziele“ laden jede
  Minute neu (die laufende Sitzung steht alle 15 s in der Datenbank). Die Fensterhöhe passt sich an.
- Aussehen: Größe (`mini.size`), Breite (`mini.width`), Deckkraft 60–100 % (`mini.opacity`; das Fenster ist durchsichtig,
  ohne Windows-Schatten), Kopfleiste ein/aus (`mini.header`, sonst schmaler Griff zum Verschieben), Position sperren (`mini.locked`).
- **Wichtig (Windows):** Fenster nie in einem synchronen Command oder Ereignis-Handler bauen – das blockiert die App
  (Tauri-Hinweis zu `WebviewWindowBuilder`). `mini_toggle` ist `async`, das Tray-Menü nutzt einen eigenen Thread.
- Bewusst ohne FPS-Anzeige: dafür müsste sich DARKCORE in die Grafik der Spiele einklinken (Anti-Cheat-Risiko).
- Position wird beim Schließen gespeichert (`mini.position`) und nur übernommen, wenn sie auf einem Bildschirm liegt.
- Einstellungen wirken sofort in beiden Fenstern: `set_setting` sendet `settings://changed`.

### D-077 · Command Palette, Backlog, Ziele, Screenshot-Filter (1.11.0)
- **Command Palette (Strg+K / Strg+P):** sucht Aktionen, Bereiche, Spiele, Projekte, Schnellzugriffe und COMMAND-Aktionen.
  Bewertung in `palette/search.ts` (Anfang > Wortanfang > enthalten > Schlüsselwort > Buchstabenfolge). Strg+Enter startet ein Spiel.
- **Backlog:** Migration 014 (`backlog_status`, `progress`, `backlog_updated_at` in `games`). Status: will ich spielen,
  angefangen, durchgespielt (setzt 100 %), abgebrochen. Startet ein „geplantes“ Spiel, wird es automatisch „angefangen“.
  Ansicht in My Games (`?view=backlog`) und im Spielprofil.
- **Ziele & Serien:** nur Einstellungen (`goals.weeklyHours`, `goals.dailyMinutes`, `goals.kind` = Ziel oder Grenze);
  alles andere wird aus den vorhandenen Statistiken berechnet (`statistics/goals.ts`). Karte in Statistiken und Widget.
- **Screenshot-Spielfilter:** Steam legt Screenshots unter `…\760\remote\<App-ID>\screenshots` ab. Die App-ID kommt aus dem
  Pfad; der Name aus der Bibliothek (importiertes Steam-Spiel oder am Startpfad erkannt), sonst aus Steams appmanifest.
- **Bewusst weggelassen:** Savegame-Backup – Speicherorte sind je Spiel verschieden, das Risiko für echte Spielstände zu hoch.

### D-078 · Spielzeit-Erfassung pro Spiel abschaltbar (1.11.1)
- **Problem:** Programme, die über Steam laufen, aber keine Spiele sind (z. B. Wallpaper Engine), liefen den ganzen Tag
  und machten die Statistik unbrauchbar (ein Nutzer hatte über 500 Stunden „Spielzeit“).
- **Entscheidung:** Migration 015 (`games.track`, Standard 1). Jedes Spiel wird weiter von Anfang an erfasst; im Spielprofil
  lässt sich die Erfassung je Spiel abschalten. Beim Abschalten fragt DARKCORE, ob die bisherige Zeit gelöscht werden soll
  (`set_game_tracking`, `sessions::delete_for_game`). Der Tracker sucht nur Spiele mit `track = 1`.
- **Hinweis statt Automatik:** Die Statistik zeigt verdächtige Einträge – bekannte Programme (Steam-App-ID oder Name,
  `games/tracking.ts`) oder Ø-Sitzung ≥ 6 Std. bei ≥ 24 Std. gesamt. Abschalten entscheidet der Nutzer; „Ist ein Spiel“
  blendet den Hinweis aus (`tracking.notSuspicious`). Ausgenommene Spiele stehen unter Einstellungen → Spielzeit-Erfassung.
- Der Scanner importiert solche Programme weiterhin, damit man sie aus DARKCORE starten kann.

### D-079 · Musik aus allen Playern (1.12.0)
- Die Windows-Medienanzeige kennt jeden Player, nicht nur Spotify. `modules/music/players.rs` ordnet die Kennung
  (`SourceAppUserModelId`) ein: Spotify, Browser, Videoplayer oder andere App. Einstellung `music.sources`:
  `spotify` (wie bis 1.11), `music` (Standard: Spotify + alle anderen Apps; Browser nur mit Album – YouTube Music und
  Spotify Web schicken eins mit, normale YouTube-Videos nicht), `all` (auch Videos).
- Laufen mehrere Player, zählt der, der gerade abspielt. Steuerung und Cover gehen an genau diesen Player.
- Migration 016: `music_plays.source` (Name des Players; alte Einträge = „Spotify“). Gemessen: Spotifast meldet sich
  als `spotifast.exe` mit Titel, Interpret, Album, Position und Cover.

### D-080 · Musik-Wochenrückblick (1.12.0)
- `music_recap` liefert für eine Woche (Mo–So): Top 5 Songs/Künstler/Alben, Vergleich zur Vorwoche, Hörzeit je Player
  und das Spiel, bei dem am meisten Musik lief (mit Spielzeit der Woche).
- Ab Montag einmal pro Woche eine Mitteilung (`music.recapNotified`), nur wenn es in der Vorwoche Musik gab.
  Im Musik-Tab steht der Rückblick als Karte mit „Neu“ (`music.recapSeen`), ältere Wochen lassen sich durchblättern.
- Anzeige als animierte Kartenfolge (Story-Format 9:16). Export: Zusammenfassung als PNG (Datei oder Zwischenablage)
  oder alle Karten als PNG-Slideshow (1080 × 1920, im Canvas gezeichnet; `save_png` schreibt nur .png an den gewählten Ort).
- Ein echtes Video ist bewusst noch nicht dabei – die Karten sind dafür schon im passenden Format.

### D-081 · Spotifast & Co.: Wiederholungen und Hauptkünstler (1.12.1)
- **Gemessen:** Spotifast meldet die Position nicht zuverlässig (beim Abspielen stand sie auf dem Songende) und schickt
  alle beteiligten Künstler („K/DA, League of Legends, i-dle, …“), Spotify nur den ersten.
- **Folge:** Wiederholte Songs zählten nur einmal, Songs mit Gastkünstlern als eigene Einträge.
- **Lösung:** Wiederholung zusätzlich über die gehörte Zeit erkennen (länger als Songlänge + 10 s → neuer Durchlauf,
  Pausen zählen nicht). Gespeichert wird nur der Hauptkünstler (`players::primary_artist`, Bandnamen mit Komma
  ausgenommen). Migration 017 kürzt bereits gespeicherte Einträge anderer Player; zusammengezogene Wiederholungen
  lassen sich nachträglich nicht trennen.

### D-082 · Minecraft als ein Spiel mit Varianten (1.13.0)
- **Problem:** Alle Minecraft-Launcher (Minecraft Launcher, CurseForge, Modrinth, Lunar Client) starten `javaw.exe`.
  Am Prozessnamen lässt sich nicht erkennen, welches Modpack läuft; jedes Modpack als eigenes Spiel wirkt unaufgeräumt.
- **Lösung:** Ein Spiel „Minecraft“ in der Bibliothek, darunter Varianten (`games.parent_id`, Migration 018). Jede
  Variante wird einzeln erfasst; erkannt wird sie an ihrem Spielordner in der Java-Befehlszeile (`games.match_cmd`).
  Der genaueste Ordner gewinnt, `\.minecraft` (Vanilla) zuletzt; Lunar über `.lunarclient`. Die Befehlszeile wird nur
  für java/javaw gelesen.
- **Statistik:** Gesamtwerte zählen Varianten beim übergeordneten Spiel, das Spielprofil zeigt die Varianten einzeln.
- **Grenze:** CurseForge- und Modrinth-Varianten öffnen die jeweilige App, nicht direkt das Modpack.

### D-083 · Spiele-Wochenrückblick (1.13.0)
- **Wie bei der Musik (D-080):** letzte abgeschlossene Woche (Mo–So, lokale Zeit), Karte „Neu“ in den Statistiken,
  Mitteilung ab Montag einmal pro Woche (`games.recapNotified`), nur wenn gespielt wurde.
- **Inhalt:** Spielzeit mit Vergleich zur Vorwoche, Top 5 (Varianten beim Hauptspiel, meistgespielte Variante genannt),
  stärkster Tag, längste Sitzung, Wochenziel und durchgespielte Spiele.
- **Export:** Bild, Zwischenablage, Slideshow (eine PNG je Karte). Video folgt später.

### D-084 · Gaming Achievements (1.14.0)
- **Berechnung:** reine Funktion über die erfassten Sitzungen (`achievements.rs`), dadurch rückwirkend mit echtem Datum.
  Gespeichert wird nur das Freigeschaltete (`ach_unlocks`, Migration 019). Es bleibt auch nach dem Löschen von Spielen;
  „Neu berechnen“ entfernt, was sich nicht mehr belegen lässt.
- **Gegen Laufenlassen:** aktive Zeit, höchstens 8 Std. pro Tag, Spieltage bei Stunden-Erfolgen, Pausen unter 30 Min.
  gehören zur selben Sitzung, Sitzungen und Spieltage ab 15 Min. Von Hand Eingetragenes zählt nicht.
- **Aktive Zeit** (`tracker/activity.rs`, `play_sessions.active_secs`): Spiel im Vordergrund und Eingabe in den letzten
  10 Min. (GetLastInputInfo, XInput, winmm). Keine Hooks, kein Zugriff auf das Spiel. Die normale Spielzeit ändert sich
  nicht. Alte Sitzungen (NULL) zählen mit ihrer Dauer. Lief das Spiel schon vor DARKCORE: höchstens 2 Std. davon.
- **Controller ohne lesbare Bewegung:** 60 statt 10 Min. Nachsicht. Unbegrenzt ging nicht: Ein nur angesteckter
  Flightstick hätte den Schutz abgeschaltet (auf dem Entwicklungs-PC so gemessen).
- **Nicht nerven:** Meldung erst nach dem Spiel, zusammen mit „Sitzung beendet“; im Spiel nur kurzes Aufleuchten im
  Mini-Modus. Mit einer Spielzeit-Grenze entfallen „noch …“-Hinweise.
- **Versteckte Erfolge:** Das Backend liefert Namen und Bedingung erst nach dem Freischalten.

### D-085 · Keine doppelte Zeit nach einem Neustart (1.14.0)
- **Fehler:** Startete DARKCORE während eines laufenden Spiels neu, entstand eine zweite Sitzung ab Spielstart; die Zeit
  davor zählte doppelt.
- **Lösung:** Läuft noch derselbe Spielprozess, geht die vorhandene Sitzung weiter (`sessions::resume_or_start`).
  Migration 019 entfernt automatisch erfasste Doppelungen mit gleichem Spiel und gleichem Beginn; die längste bleibt.

### D-086 · Musik-Erfolge (1.15.0)
- **24 Erfolge** im selben System wie die Spiele-Erfolge (`achievements.rs`, Gruppe „Musik“), rückwirkend aus
  `music_plays`: Musik insgesamt, ein Künstler, ein Album, ein Song, verschiedene Künstler, Tage in Folge, Musik beim
  Zocken, 2 versteckte.
- **Gegen Dauerschleifen:** höchstens 10 Std. pro Tag, je Song höchstens 10 Wiedergaben am Tag; Künstler ab 10 Min.,
  Musiktag ab 15 Min. Hören im Hintergrund zählt (anders als beim Spielen).
- **Mitteilungen:** Musik-Erfolge entstehen auch ohne Spiel. Der Tracker gleicht dann alle 15 Min. ab und meldet
  höchstens einmal am Tag (`achievements.idleNotified`), nie während eines Spiels.
- Bei Musik-Erfolgen steht in `ach_unlocks.game_name` der Künstler, das Album oder der Song, dazu das Cover
  (Migration 020). Ohne Musik-Modul sind Musik-Erfolge ausgeblendet, bleiben aber gespeichert.

### D-087 · Empfehlungen des Entwicklers (1.15.0)
- RadTrack (VALORANT/LoL-Tracker) erscheint nur, wenn ein passendes Spiel in der Bibliothek ist: Spielprofil,
  Dashboard-Widget, Suche, „Meistgespielt“, Riot-Launcher, Einstellungen → Empfehlungen.
- Gekennzeichnet als Empfehlung des Entwicklers (keine Kooperation, kein Geld). Kein Bild, nichts nachgeladen, kein
  Tracking; geöffnet wird nur eine fest eingetragene Adresse (`open_partner`). Überall ausblendbar.
- **Seit 1.16.0 Ref-Link** (`radtrack.live/r/darkcore`): RadTrack zählt darüber Besuche und Anmeldungen. Deshalb steht
  das überall dabei, und „kein Tracking“ sowie „kostenlos“ (es gibt dort jetzt ein Abo) sind aus den Texten raus.
- Demo-Version mit Bernstein-Icon (`icons-demo`) und Tooltip „DARKCORE Demo“, damit sie nicht mit der echten App
  verwechselt wird.

### D-088 · Modul Quiz (1.16.0, Wunsch aus dem Feedback)
- **Zuschaltbares Modul** ohne Hintergrund-Dienst, standardmäßig aus. Seite unter „Bibliothek“.
- **Spiele-Quiz:** 145 selbst geschriebene Fragen (Minecraft, VALORANT, Fortnite, Gaming) in `features/quiz/questions`,
  DE und EN in einer Zeile, mit fester Kennung. Nur Fakten, die nicht mit dem nächsten Patch veralten. Keine Logos,
  Bilder oder Sounds, Hinweis „inoffiziell“.
- **Persönliche Quiz:** reine Funktionen (`personal.ts`) über vorhandene Statistiken, Erfolge und Musik. „Was mehr?“ nur
  bei mindestens 15 % Abstand; gesperrte versteckte Erfolge kommen nicht vor.
- **Gespeichert** (Migration 021): Ergebnisse und wann eine Frage zuletzt kam, damit neue Fragen Vorrang haben.
- **Später:** eigene Quiz-Erfolge, Persönlichkeitstests.

### D-089 · Quiz: mehr Wechsel und Bilder (1.17.0)
- **242 Fragen** statt 145. Reihenfolge: ungesehene zuerst, dann gemischt aus der älteren Hälfte der gesehenen. Vorher kamen
  nach einem Durchgang immer dieselben Zehnergruppen zusammen. Höchstens drei gleichartige Fragen je Runde (`MAX_SAME_KIND`).
- **Gesehen ab der Antwort** (`quiz_seen`), nicht erst am Rundenende, und auch bei persönlichen Fragen (kurze feste Kennung).
  Musikfragen nutzen zusätzlich die letzten 30 Tage und die letzten sechs Monate.
- **Bilder zeichnet die App selbst** (`sprites.ts`, `QuizArt.tsx`, Zuordnung in `pictures.ts`), dazu eigene Cover, Künstlerbilder
  und Badges. Keine Grafiken aus den Spielen: Riot verbietet das in Apps ausdrücklich. Flaggen: Paket `flag-icons` (MIT).
- **Kein Bild verrät die Antwort:** Cover und Badges sind bis zur Antwort unscharf, Antwortbilder gibt es nur für alle vier.
- **Bilder zum Teilen** nennen `darkcore.radtrack.live`. Die App selbst (Feedback, Cover, Updates) spricht weiter direkt mit
  Vercel und GitHub, damit sie nicht von einer fremden Domain abhängt und Feedback nicht über einen weiteren Anbieter läuft.

### D-090 · Saison-Modi (1.18.0)
- **Ein Verzeichnis für alle Modi** (`features/season/seasons.ts`): Zeitraum, drei Farben, Partikel-Art, Abdunkelung. Ein
  weiterer Modus (z. B. Sommer) ist ein neuer Eintrag. Eigene Deko in `SeasonDeco.tsx` ist freiwillig, ohne sie bekommen
  Karten den Farbverlauf des Modus.
- **Zeiträume in Ortszeit, Ende ausschließlich:** Weihnachten 1.–26.12., Silvester 31.12.–1.1., Karfreitag bis Ostermontag
  (Meeus/Jones/Butcher), Halloween 30.10.–1.11. Geprüft wird beim Start, um Mitternacht, jede Minute und wenn das Fenster
  wieder sichtbar wird (Ruhezustand, eingefrorene Oberfläche).
- **Überlagert nur die Anzeige:** `applyTheme` ersetzt die Akzentfarbe zur Laufzeit, `ui.accent` bleibt unberührt.
- **Leistung:** eine Leinwand je Fenster hinter dem Inhalt, höchstens rund 30 Bilder/s. Steht still, wenn ein Spiel läuft, das
  Fenster verborgen ist oder Animationen aus sind; Feuerwerk verschwindet im Spiel ganz, statt mitten im Knall einzufrieren. Kein Unschärfe-Filter hinter bewegten Partikeln.
- **Vorschau nur in der Demo** (`season.preview`, Karte auf der Seite „Erfolge“). Die echte App ignoriert den Wert.
- **Website:** gleiche Zeiträume in `website/assets/season.js`, nach dem Datum des Besuchers, ohne Speichern oder Senden.
  Eigene Fassung, weil die Website keinen Build-Schritt hat; `dev/season.test.js` vergleicht beide Kalender Tag für Tag bis
  2060. `season.css` wird nur während eines Modus geladen, auf Handys gibt es deutlich weniger Partikel.

### D-091 · Weihnachts-Special (1.18.0)
- **Zeitraum im Saison-Verzeichnis:** `special` am Eintrag Weihnachten (24. bis einschließlich 26.12., jedes Jahr). Oberfläche
  fragt nur `useSpecial()`. Hängt am Schalter „Saison-Modi automatisch“: aus heißt auch keine Box, kein Quiz, kein Roulette.
- **Versteckte Erfolge** `hidden-5` (24.–26.12.) und `hidden-6` (31.12./1.1.) rechnet Rust aus den Sitzungen, unabhängig vom
  Schalter. Es zählt nur der Teil einer Sitzung innerhalb des Zeitraums, ab 15 Minuten. Die Kennungen sind neutral, weil die
  Oberfläche sie auch gesperrt sieht. Eigenes Symbol und eigene Farben in `AchievementBadge.tsx`.
- **Geschenkbox:** ein Wert `gift.christmas` = Jahr des letzten Öffnens. Jedes Jahr liegt eine neue Box da, das Hintergrundbild
  bleibt ab dem ersten Öffnen freigeschaltet. Es wird nie ungefragt gesetzt, sonst ginge ein eigenes Bild verloren.
- **Hintergrundbild** „Winternacht“: selbst gezeichnetes SVG, `dash.bg = special:christmas`.
- **Quiz** `christmas`: 31 Fragen im normalen Katalog, die Kachel erscheint nur im Zeitraum. Eine laufende Runde bleibt offen.
- **Vorschau** nur in der Demo (`season.preview = christmas-special`), dazu Prüfszenarien. „Alles prüfen“ rechnet mit einem
  festen Tag, sonst lägen Ende Dezember auch andere Szenarien in den Feiertagen.

### D-092 · Link zum DARKCORE-Discord
- **Website (DE/EN):** Fußzeile, Download-Bereich und FAQ „Fehler melden“. **App:** Zeile in *Einstellungen → Feedback*
  (ab der nächsten Version nach 1.18.0).
- **Nur ein Link:** kein Widget, kein Logo, nichts von Discord nachgeladen. Die Datenschutzseiten nennen, was beim Klick passiert.
- **Adresse fest im Rust-Code** (`DISCORD_URL`, `open_discord` ohne Parameter). Nicht in `PARTNER_URLS`: Der Discord ist
  keine Empfehlung und nicht ausblendbar. Ändert sich die Einladung, müssen App und Website angepasst werden.

### D-093 · Eine Spiele-Datenbank für alles
- **`catalog_games`** ist der Grundeintrag je Spiel (Shop-Angaben, Wunschliste, Bewertung, Besitz). `games` bleibt die
  Bibliothek mit Installationen und verweist über `catalog_id` darauf. Spiele, die man nicht hat, stehen **nie** in `games`.
- **Zuordnung:** zuerst über die Shop-ID, dann über den genauen Namen (deutsch und englisch). Im Zweifel bleiben zwei
  Einträge getrennt, statt falsch zusammengelegt zu werden.

### D-094 · Automatische Spieleerkennung alle 3 Stunden
- Läuft in DARKCORE selbst, kein Windows-Dienst. Fällige Suchen holt der nächste Start nach; während eines Spiels wartet sie.
- **Neues erscheint zuerst unter „Neue Entdeckungen“.** Einträge der Windows-Programmliste werden nie von selbst übernommen.
- Ein Ordner auf einem fehlenden Laufwerk heißt nicht „deinstalliert“.

### D-095 · Game Discovery: Quellen
- Steam-Shop (Angaben, Preise, Bewertungen), GOG und Epic (nur Angebote mit genau passendem Namen), SteamGridDB (Bilder).
  Jeder Preis zeigt, wann er abgerufen wurde. CheapShark blieb weg: zusätzlicher Dienst mit Weiterleitungslinks.
- Empfehlungen rechnet DARKCORE auf dem PC aus Genres, Spielzeit, Favoriten, Bewertungen und Wunschliste.
- Bilder laufen über `dcart://` durchs Backend (feste Liste erlaubter Server, Zwischenspeicher mit Obergrenze).

### D-096 · Mod Manager: Adapter und Quellen
- **Adapter** in `mods/targets.rs`: Landwirtschafts-Simulator, Minecraft, gewöhnlicher Mod-Ordner. Eine LS-Mod ist die ZIP
  selbst (nie entpacken oder umbenennen), Minecraft schaltet über `.jar.disabled` ab, andere über einen Nachbarordner.
- **Modrinth** als einzige Quelle für Suche, Laden und Updates (offene API). ModHub hat keine API, CurseForge und Nexus
  verlangen Schlüssel bzw. verbieten das Einbauen: dort nur Links in den Browser.
- **Keine erfundenen Konflikte:** „sicher“ heißt, es steht in den Dateien. Fehlen Angaben, sagt DARKCORE genau das.

### D-097 · Mod-Dateien sicher anfassen
- Jede Änderung ist ein Verschieben mit Protokoll (`mod_journal`): ganz oder gar nicht, auch nach einem Absturz.
- **Entpacken in einem eigenen Prozess:** Die App läuft mit `panic = "abort"`; ein kaputtes Archiv darf sie nicht beenden.
  Pfade, Verknüpfungen, Zahl und Größe der Dateien werden geprüft.
- **RAR** über die unrar-Bibliothek: Entpacken ist frei erlaubt, ein RAR-Packprogramm damit zu bauen nicht.
- Die Demo arbeitet nur in ihrem eigenen Übungsordner.

### D-098 · Rangsystem aus Erfolgen
- **Punkte kommen nur aus Erfolgen**, nicht direkt aus Spielzeit: ein System statt zweier, und jede Herkunft ist nachvollziehbar.
- **Eigenes Punktebuch** (`rank_awards`, `rank_steps`) statt laufender Berechnung. So geht beim Löschen oder Neuberechnen nie
  ein Rang verloren, und kein Erfolg zählt doppelt. Rechnung, Schwellen und Simulation: [RANKS.md](RANKS.md).

### D-099 · Seltenheiten statt Stufen
- Bronze, Silber, Gold, Diamant, Geheim. Aus dem alten „Core“ wurde Diamant, weil CORE jetzt der höchste Rang ist.
  Freigeschaltete Erfolge behalten ID und Datum.
- Bedingungen geheimer Erfolge verlassen das Backend erst nach dem Freischalten.

### D-100 · CORE-Belohnung: persönlicher Kern
- Gezeichnet aus eigenen Daten statt eines festen Bildes. Ein einzelner WebGL-Shader ohne zusätzliche Bibliothek,
  höchstens 30 Bilder je Sekunde und nur, wenn er zu sehen ist.

### D-101 · Mod-Profile als Datei teilen
- **Nur die Liste der Mods**, nie die Mods selbst, keine Pfade, Links oder Namen eigener Welten (`mods/profiles.rs`, eigene Struktur `File`).
- Das Format bleibt bei Version 1 mit freiwilligen Feldern: 1.19 und 1.20 lesen neue Dateien weiter und umgekehrt.
- **Erkannt wird über Dateiname, Modrinth-Projekt oder Mod-Kennung**, in dieser Reihenfolge. Minecraft-Dateien tragen ihre Version im Namen.
- Eine Prüfsumme erkennt Schäden und Änderungen von Hand. Sie beweist keine Herkunft, deshalb wird jeder Eintrag geprüft;
  ein einziger unzulässiger lehnt die ganze Datei ab.
- Vor dem ersten Aktivieren wird gesichert, was sich dabei ändert, samt Zustand. Ohne Sicherung kein Wechsel.
- Die Reihenfolge wird mitgegeben und behalten. Eine Ladereihenfolge im Spiel steuert DARKCORE nicht.

### D-102 · Erfolgs-Vitrine im Mini-Modus
- Eigene Auswahl (`achievements.pinned`, höchstens drei, auch offene Erfolge) neben der fürs Dashboard (höchstens fünf, nur erreichte).
- **Der Mini-Modus liest nur** (`pinned_achievements`). Würde er selbst freischalten, bliebe die Mitteilung des Trackers aus.
  Sind alle drei schon erreicht, wird gar nicht gerechnet. Neu gelesen wird bei Änderungen und sonst alle 5 Minuten.

### D-103 · Start-Befehle für andere Programme
- `darkcore.exe --toggle-mini` und `--open-screenshots` (`remote.rs`). **Nur diese zwei festen Befehle**, keine Pfade oder Seiten von außen,
  kein Netzwerk. Läuft DARKCORE schon, führt die laufende App den Befehl aus.
- Beim Start schreibt DARKCORE eine Kennung (`remote.control`) mit Pfad, Größe und Änderungszeit der eigenen Programmdatei.
  Andere Programme schicken die Befehle nur, wenn sie passt. Ältere Versionen würden sie ignorieren und nur ihr Fenster öffnen.

### D-104 · Links öffnet Windows selbst, Epic-Spiele starten über Epic
- `launcher::open_url` nutzt `ShellExecuteW` statt `explorer <Link>`. **Warum:** Der Explorer verschluckt Links mit `?a=b` und öffnet
  stattdessen „Dokumente“ – Epic-Spiele ließen sich so nie per Link starten. Nur `shell:AppsFolder` (Store-Apps) bleibt beim Explorer.
- `scanner/epic.rs` liest auch den neuen Epic-Launcher (`com.epicgames.eglv2\installations.jsonl`, je Installation gilt die letzte Zeile;
  Namen aus dem Katalog-Zwischenspeicher). Der bisherige Manifest-Ordner wird weiter gelesen. Nie Anmeldedaten.
- Ist bei einem Spiel direkt eine Epic-Spieldatei hinterlegt, startet DARKCORE sie über Epic (`link_for_exe`). Das gilt nur für die
  eigentliche Start-Datei und `*-Win64-Shipping*.exe`; Mod-Starter im selben Ordner bleiben unangetastet. Der Eintrag wird nicht geändert.

### D-105 · Farbverläufe
- `ui.gradient.on` und `ui.gradient` (zwei oder drei Farben). `ui.accent` bleibt dabei gespeichert und gilt nach dem Ausschalten wieder.
- `--dc-accent` ist **immer eine feste Farbe** (Linien, Symbole, kleine Schrift, Diagramme, Bilder). Gefüllte Flächen nutzen
  `--dc-accent-fill`; neue Flächen bitte ebenso. Verlaufsschrift nur bei Überschriften, Spielername und Logo-Schriftzug.
- Schriftfarbe auf Verläufen richtet sich nach der am schlechtesten lesbaren Stelle. Vorlagen sind per Test geprüft. Ein Saison-Modus hat Vorrang.

### D-015 · Gemeinsamer Spiele-Speicher im Frontend (Phase 3)
**Entscheidung:** `useGames` (Zustand) lädt die Bibliothek einmal; Bibliothek, Profil und Dashboard lesen daraus.
**Warum:** Ein Favorit oder Spielstart ist sofort überall sichtbar, ohne erneutes Laden.
