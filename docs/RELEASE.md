# DARKCORE – Neue Version veröffentlichen

Diese Anleitung beschreibt, wie aus dem Code eine neue Version wird, die alle Nutzer automatisch als Update angeboten bekommen.

## Überblick

| Was | Wo |
|---|---|
| Code (privat) | `github.com/LittleDarkiii/DarkCore` |
| Downloads (öffentlich, kein Code) | `github.com/LittleDarkiii/DarkCore-Releases` |
| Signaturschlüssel (privat) | `C:\Users\<du>\.tauri\darkcore.key` |
| Öffentlicher Schlüssel | in `src-tauri/tauri.conf.json` unter `plugins.updater.pubkey` |
| Update-Adresse | `https://github.com/LittleDarkiii/DarkCore-Releases/releases/latest/download/latest.json` |

## ⚠️ Der Signaturschlüssel

- `darkcore.key` ist der **private** Schlüssel. Nur damit signierte Updates akzeptiert DARKCORE.
- **Niemals** ins Repository, in einen Chat oder an andere weitergeben (`*.key` steht in `.gitignore`).
- **Sicher aufbewahren**, zum Beispiel auf einem USB-Stick oder in einem Passwort-Manager.
  Geht er verloren, können bestehende Installationen **keine Updates mehr** bekommen.
  Nutzer müssten DARKCORE dann einmal von Hand neu installieren.

## Schritt für Schritt

1. **Version erhöhen** in allen drei Dateien (gleiche Nummer!):
   - `package.json` → `"version"`
   - `src-tauri/Cargo.toml` → `version`
   - `src-tauri/tauri.conf.json` → `"version"`

   Regel: `1.0.1` für Fehlerbehebungen, `1.1.0` für neue Funktionen, `2.0.0` für große Umbauten.
2. **Testen:** `npm run typecheck`, `npm test`, `cd src-tauri; cargo test`.
3. **Committen und pushen** (privates Code-Repository).
4. **Installiert testen:** `.\scripts\release.ps1 -Notes 'Neu: …' -NotesEn 'New: …' -DryRun` baut nur und legt den
   Changelog-Eintrag in `website/assets/changelog.json` an (mehrere Punkte mit ` | ` trennen). Dann
   `src-tauri\target\release\bundle\nsis\DARKCORE_x.y.z_x64-setup.exe` installieren und prüfen:
   Cover, Statistiken, Monitor, Einstellungen. Manche Fehler gibt es nur in der installierten Version.

   > ⚠️ **Installer und App immer selbst per Doppelklick oder über das Startmenü starten, nie aus Claude heraus.**
   > Die Claude-Desktop-App läuft in einer Windows-Sandbox (MSIX). Programme, die Claude startet, speichern ihre Daten
   > in einer versteckten Kopie (`%LOCALAPPDATA%\Packages\Claude_…\LocalCache\Roaming\com.darkcore.app`) statt in
   > `%APPDATA%\com.darkcore.app`. Danach wirkt die Bibliothek beim normalen Start leer (passiert am 21.11.2026).
5. **Veröffentlichen** (dauert etwa 5 Minuten):
   ```powershell
   .\scripts\release.ps1 -SkipBuild
   ```
   Das Skript prüft die Versionsnummern, erzeugt `latest.json` und lädt alles als GitHub-Release hoch (ohne `-SkipBuild`
   baut es vorher den signierten Installer).
   **Texte:** Die Neuerungen kommen aus `website/assets/changelog.json` – derselbe Eintrag erscheint auf der Website
   (Changelog und Download-Bereich), im GitHub-Release (Abschnitte Deutsch/English) und im Update-Hinweis der App
   (`latest.json`, beide Sprachen in einer Zeile). Fehlt der Eintrag, legt das Skript ihn aus `-Notes` (Deutsch) und
   `-NotesEn` (Englisch) an; ohne beides bricht es ab. Umlaute und „…“ sind erlaubt, Text in einfache Anführungszeichen `'…'`.
   GitHub bekommt die Notizen über eine UTF-8-Datei, nicht über die Befehlszeile.
   **Danach** die geänderte `changelog.json` committen und pushen – erst dann zeigt die Website die neuen Texte.
6. **Fertig.** Installierte DARKCORE-Versionen finden das Update beim nächsten Start, spätestens nach 6 Stunden Laufzeit,
   oder über **Einstellungen → Über DARKCORE & Updates → Nach Updates suchen**.
   Die **Website** zeigt die neue Version samt Download nach spätestens etwa 10 Minuten. Dort muss nichts geändert werden.

   Das Skript bricht ab, wenn die Versionsnummer nicht höher ist als die veröffentlichte. Am Ende prüft es,
   ob die Update-Adresse die neue Version liefert.

Nur ausprobieren, ohne hochzuladen: `.\scripts\release.ps1 -DryRun -SkipBuild` (beim Probelauf ist eine schon
veröffentlichte Versionsnummer nur eine Warnung).

## Was passiert beim Nutzer?

1. DARKCORE lädt etwa 8 Sekunden nach dem Start `latest.json` und danach alle 6 Stunden erneut. Das lässt sich in den Einstellungen abschalten.
2. Ist die Version neuer, erscheint oben ein Hinweis. In den Einstellungen stehen die Neuerungen.
3. Nach dem Klick auf „Jetzt installieren“ läuft Folgendes ab:
   1. Ein Backup „Vor Update“ wird erstellt.
   2. Der Installer wird geladen, und die Signatur wird geprüft.
   3. Das Update wird installiert, danach startet DARKCORE neu.
4. Daten in `%APPDATA%\com.darkcore.app\` bleiben unangetastet. Neue Datenbank-Migrationen laufen beim ersten Start.

## Installer-Einstellungen (`tauri.conf.json → bundle.windows.nsis`)

- `installMode: currentUser`: keine Administratorrechte, Installation nach `%LOCALAPPDATA%\DARKCORE`.
- Startmenü-Ordner „DARKCORE“ und Desktop-Verknüpfung.
- Sprache Deutsch (Englisch als Reserve).
- Hook `src-tauri/installer/hooks.nsh`: Beim Deinstallieren wird der Autostart-Eintrag entfernt, bei Updates nicht.
- Bei Updates läuft der Installer im Modus `passive`: nur ein Fortschrittsbalken, keine Fragen.
