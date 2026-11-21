# DARKCORE – Gaming Command Center

Windows-Desktop-App (Tauri 2 · Rust · React · TypeScript · SQLite).

**Download für Nutzer:** [DarkCore-Releases](https://github.com/LittleDarkiii/DarkCore-Releases/releases/latest)

**Website:** [darkcore-website.vercel.app](https://darkcore-website.vercel.app) (Quelltext in [`website/`](website/README.md))

## Starten (Entwicklung)

```powershell
npm run app
```
Beim ersten Mal dauert der Rust-Build einige Minuten, danach wenige Sekunden.
Änderungen am Frontend (`src/`) erscheinen sofort, Änderungen am Backend (`src-tauri/`) starten die App automatisch neu.

> **Oberfläche wirkt veraltet?** Während der Entwicklung werden Änderungen „live“ eingespielt (Hot-Reload).
> Klappt das einmal nicht vollständig, im DARKCORE-Fenster **Strg + R** drücken – die Oberfläche lädt dann neu.
> (Betrifft nur die Entwicklung, nicht die installierte App.)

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
- [Update-Konzept](docs/UPDATES.md)
- [Neue Version veröffentlichen](docs/RELEASE.md)

## Datensicherung

Backups (ZIP) liegen in `%APPDATA%\com.darkcore.app\backups\`. Erstellen, exportieren und wiederherstellen:
**Einstellungen → Datensicherung**.
