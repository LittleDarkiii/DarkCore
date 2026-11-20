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
