# DARKCORE Website

Statische Seite ohne Build-Schritt: `index.html`, `impressum.html`, `datenschutz.html`, `assets/`.

- Farben und Schriften wie in der App (`src/styles/tokens.css`). Die Schriften liegen in `assets/fonts/` und werden **nicht** von Google geladen.
- Kein JavaScript, keine Cookies, kein Tracking.
- Die Download-Buttons zeigen immer auf `github.com/LittleDarkiii/DarkCore-Releases/releases/latest`. Bei neuen Versionen muss hier nichts geändert werden.

## Online

https://darkcore-website.vercel.app (Vercel-Projekt `darkcore-website` im Konto littledarkiii).

Neu veröffentlichen (im Ordner `website`):

```powershell
npx vercel@66.6.0 deploy --prod --yes
```
`.vercelignore` sorgt dafür, dass nur die Seite selbst hochgeladen wird.

## Lokal ansehen

```powershell
python -m http.server 4321 --bind 127.0.0.1 --directory website
```
Dann http://127.0.0.1:4321 öffnen.

## Noch offen

Im Impressum und in der Datenschutzerklärung die rot umrandeten Platzhalter (`[Vorname Nachname]` …) durch echte Angaben ersetzen.
