# DARKCORE – Update-Konzept

> Stand: Phase 10 · **umgesetzt** in Version 1.0.0. Veröffentlichen einer neuen Version: [RELEASE.md](RELEASE.md).
>
> Dieselbe `latest.json` nutzt auch die Website (`website/api/`) für Download-Link, Versionsnummer und Dateigröße.

## Ziele
1. **Sicher:** Nur Updates, die mit dem DARKCORE-Schlüssel signiert sind, werden installiert.
2. **Transparent:** Der Nutzer sieht Version und Neuerungen und entscheidet selbst („Jetzt installieren“ / „Später“).
3. **Datenerhaltend:** Updates ersetzen nur das Programm – Daten in `%APPDATA%\com.darkcore.app\` bleiben unangetastet.
4. **Sparsam:** Eine Prüfung kurz nach dem Start, danach höchstens alle 6 Stunden (ab 1.0.4, für Nutzer mit Autostart). Kein eigener Hintergrunddienst.

## Technik: Tauri Updater (`tauri-plugin-updater`)

```
DARKCORE (installiert)                      Update-Server (statisch)
──────────────────────                      ────────────────────────
Start → nach 8 s:   GET latest.json  ──────▶ latest.json
(danach alle 6 h)
                    { version, notes,         (Version, Notizen,
                      url, signature }         Download-URL, Signatur)
Neue Version?  → Hinweis + Neuerungen
Zustimmung     → Download (NSIS-Installer)
               → Signatur prüfen (öffentlicher Schlüssel ist in der App eingebaut)
               → Backup erstellen  ◀── Sicherheitsnetz aus Phase 8
               → Installer starten, App neu starten
```

### Umsetzung (erledigt in Phase 10)
1. **Signaturschlüssel erzeugen:** `npx tauri signer generate -w ~/.tauri/darkcore.key`
   - Der **private** Schlüssel bleibt nur beim Entwickler (niemals ins Repository!).
   - Der **öffentliche** Schlüssel kommt in `tauri.conf.json → plugins.updater.pubkey`.
2. **Build mit Signatur:** `TAURI_SIGNING_PRIVATE_KEY` setzen, `npm run app:build` → Installer + `.sig`-Datei.
3. **Veröffentlichen:** GitHub Release mit Installer, Signatur und `latest.json`.
   Da das Repository privat ist, braucht es dafür ein **öffentliches Release-Repository** (nur Releases, kein Code)
   oder einen anderen statischen Speicherort.
4. **Endpunkt eintragen:** `plugins.updater.endpoints = ["https://…/latest.json"]`.
5. **Oberfläche:** In Einstellungen → „Über DARKCORE & Updates“: Schalter „Automatisch nach Updates suchen“,
   Button „Jetzt suchen“, Anzeige der Neuerungen.

## Datenbank bei Updates
- Neue Versionen bringen neue **Migrationen** mit (`src-tauri/src/db/migrations/NNN_*.sql`).
- Beim ersten Start nach dem Update laufen sie automatisch; bestehende Daten bleiben erhalten.
- Vor einem Update erstellt DARKCORE ein Backup (Art „Vor Update“).
- Ein Backup aus einer **neueren** Version lässt sich in einer **älteren** App nicht einspielen
  (Schutz in `backup::stage_restore`) – dann zuerst DARKCORE aktualisieren.

## Versionierung
Semantische Versionen `MAJOR.MINOR.PATCH` (z. B. 1.2.0). Die Version steht in `package.json`,
`src-tauri/Cargo.toml` und `src-tauri/tauri.conf.json` und muss in allen drei übereinstimmen.
