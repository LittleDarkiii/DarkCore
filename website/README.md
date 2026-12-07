# DARKCORE Website

Statische Seite ohne Build-Schritt (`index.html`, `impressum.html`, `datenschutz.html`, `assets/`) plus zwei kleine Vercel-Funktionen in `api/`.

- Farben und Schriften wie in der App (`src/styles/tokens.css`). Die Schriften liegen in `assets/fonts/` und werden **nicht** von Google geladen.
- Keine Cookies, kein Tracking über Websites hinweg. Skripte: `assets/download.js` (Versionsanzeige), Vercel Web Analytics
  und ein kleines Inline-Skript in `index.html` für die Sprachwahl.
- **Sprachen:** Deutsch (`/`, `impressum.html`, `datenschutz.html`) und Englisch (`/en/`, `en/imprint.html`, `en/privacy.html`).
  Umschalter DE | EN oben rechts. Wer von außen mit nicht-deutscher Browsersprache auf `/` kommt, landet einmalig auf `/en/`;
  „DE“ führt auf `/?lang=de`, Klicks innerhalb der Website leiten nie um. Gespeichert wird dabei nichts.
  Änderungen an Texten immer in beiden Fassungen machen.

## Download und Versionsanzeige

| Adresse | Was passiert |
|---|---|
| `/download` | Startet sofort den Download des aktuellen Installers (Weiterleitung auf die Datei im neuesten GitHub-Release). |
| `/api/release` | Version, Datum, Dateiname, Größe und Neuerungen als JSON für die Anzeige auf der Seite. |

- **Quelle** ist `latest.json` im neuesten Release von `LittleDarkiii/DarkCore-Releases`, also dieselbe Datei, die auch das Update-System der App nutzt.
  `scripts/release.ps1` veröffentlicht sie. **Bei neuen Versionen muss an der Website nichts geändert werden.**
- Das Vercel-CDN merkt sich die Angaben 10 Minuten (`/download`: 5 Minuten). Ein neues Release erscheint also spätestens nach etwa 10 Minuten.
- Ist GitHub nicht erreichbar, führt `/download` zur Release-Seite auf GitHub, und die Seite zeigt neutrale Texte statt einer Versionsnummer.
- Weitergeleitet wird nur auf `.exe`-Dateien aus dem eigenen Release-Repository (siehe `api/_lib/release.js`).
- Es werden keine Schlüssel oder Zugangsdaten gebraucht.

## Online

https://darkcore-website.vercel.app (Vercel-Projekt `darkcore-website` im Konto littledarkiii).

Neu veröffentlichen (im Ordner `website`):

```powershell
npx vercel@66.6.0 deploy --prod --yes
```
`.vercelignore` sorgt dafür, dass nur die Seite selbst hochgeladen wird.

## Lokal ansehen und testen

```powershell
cd website; node dev/server.js
```
Dann http://127.0.0.1:4321 öffnen. Der kleine Server in `dev/` spielt Vercel nach, inklusive `/download` und `/api/release`.

```powershell
cd website; node --test dev/release.test.js
```

