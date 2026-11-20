# DARKCORE – Gaming Command Center

Windows-Desktop-App (Tauri 2 · Rust · React · TypeScript · SQLite).

## Starten (Entwicklung)

```powershell
npm run app
```
Beim ersten Mal dauert der Rust-Build einige Minuten, danach wenige Sekunden.
Änderungen am Frontend (`src/`) erscheinen sofort, Änderungen am Backend (`src-tauri/`) starten die App automatisch neu.

## Testen

```powershell
npm run typecheck
```
```powershell
npm test
```
```powershell
cd src-tauri; cargo test
```

## Daten

Alle Daten liegen lokal in `%APPDATA%\com.darkcore.app\darkcore.db`.

## Dokumentation

- [Architektur](docs/ARCHITECTURE.md)
- [Entwicklungsplan](docs/ROADMAP.md)
- [Entscheidungen](docs/DECISIONS.md)
