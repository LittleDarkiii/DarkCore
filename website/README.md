# DARKCORE Website

Statische Seite ohne Build-Schritt (`index.html`, `changelog.html`, `impressum.html`, `datenschutz.html`, `404.html`, `assets/`)
plus drei kleine Vercel-Funktionen in `api/` (`download`, `release`, `feedback`).

- **Saubere Adressen:** `vercel.json` setzt `cleanUrls` – `/impressum`, `/datenschutz`, `/changelog` (und `/en/…`) liefern die
  `.html`-Dateien, `….html` leitet auf die Adresse ohne Endung um. Unbekannte Adressen zeigen die gestaltete `404.html`.
  Interne Links immer absolut schreiben (`/impressum`, `/en/privacy`), dann ist der Schrägstrich am Ende egal.

- Farben und Schriften wie in der App (`src/styles/tokens.css`). Die Schriften liegen in `assets/fonts/` und werden **nicht** von Google geladen.
- Keine Cookies, kein Tracking über Websites hinweg. Skripte: `assets/download.js` (Versionsanzeige), `assets/season.js` (Saison-Deko nach Datum), `assets/site.js`
  (mobiles Menü, Screenshots, „Neu“-Hinweise, Changelog), Vercel Web Analytics und ein kleines Inline-Skript in `index.html` für die Sprachwahl.
- **Sprachen:** Deutsch (`/`, `/changelog`, `/impressum`, `/datenschutz`) und Englisch (`/en/`, `/en/changelog`, `/en/imprint`, `/en/privacy`).
  Umschalter DE | EN oben rechts. Wer von außen mit nicht-deutscher Browsersprache auf `/` kommt, landet einmalig auf `/en/`;
  „DE“ führt auf `/?lang=de`, Klicks innerhalb der Website leiten nie um. Gespeichert wird dabei nichts.
  Änderungen an Texten immer in beiden Fassungen machen.

## Screenshots

Echte App-Screenshots einfach in `assets/screens/` ablegen – kein Code nötig (Anleitung: `assets/screens/LIESMICH.txt`).

| Datei | Wo sie erscheint |
|---|---|
| `dashboard.webp` | Großes Bild oben (ersetzt die vereinfachte Nachbildung) |
| `library.webp` | „Alle Spiele an einem Ort“ |
| `statistics.webp` | „Spielzeit, die sich selbst zählt“ |
| `monitor.webp` | „Dein PC im Blick“ |
| `mini.webp` | „Immer dabei, nie im Weg“ (nur das Mini-Fenster, wird in Originalgröße gezeigt) |
| `music.webp` | „Deine Musik beim Zocken“ |

16:9, 1920 × 1080; WebP empfohlen, PNG/JPG gehen auch. Originale können in `assets/screens/_originale/` liegen (nicht in Git, nicht auf der Website).
Für Screenshots ohne eigene Daten gibt es die Demo-Version: `scripts/demo-build.ps1`. Englische Fassungen optional unter `assets/screens/en/`.
Fehlt eine Datei, zeigt die Seite einen Platzhalter. Ein Klick auf einen Screenshot öffnet ihn in voller Größe.

## Changelog

`assets/changelog.json` ist die eine Quelle für die Seiten `/changelog` und `/en/changelog` und für „Neu in dieser Version“ im
Download-Bereich (Deutsch und Englisch, mit echten Umlauten). **Bei jedem Release einen Eintrag oben ergänzen** (`version`, `date`, `de`, `en`) – oder `scripts/release.ps1` mit
`-Notes '…' -NotesEn '…'` aufrufen, dann legt das Skript ihn an. Das Skript nimmt die Texte von hier auch für GitHub und
den Update-Hinweis der App.
`dev/changelog.test.js` prüft Reihenfolge, beide Sprachen und Umlaute.
„Neu in x.y“-Hinweise auf der Startseite (`data-new-in="1.12"`) erscheinen nur, solange x.y die neueste Version ist.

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

## DarkDeck

| Adresse | Inhalt |
|---|---|
| `/darkdeck` · `/en/darkdeck` | Vorstellung und Download |
| `/darkdeck/datenschutz` · `/en/darkdeck/privacy` | Datenschutz der App DarkDeck |
| `/darkdeck/nutzungsbedingungen` · `/en/darkdeck/terms` | Nutzungsbedingungen |
| `/darkdeck/download` | Startet den Download (Englisch: `?lang=en`). Ohne Release zurück zum Download-Bereich |
| `/api/darkdeck/release` | Stand für die Anzeige |

- **Repository:** nur an einer Stelle, `REPO` in `api/_lib/darkdeck.js`. Es muss öffentlich sein.
- **Release:** Tag `v1.0.0`, Installer `DarkDeck_1.0.0_x64-setup.exe` (Version gleich). Eine `latest.json` ist nicht nötig.
- **Anzeige:** Fehlt Repository, Release oder Datei, steht dort „Kommt bald“. Antwortet GitHub nicht, ein neutraler Hinweis.
- Ein neues Release erscheint nach spätestens etwa 10 Minuten, das allererste nach etwa 2.
- Tests: `dev/darkdeck.test.js`.

## Feedback aus der App

| Adresse | Was passiert |
|---|---|
| `POST /api/feedback` | Nimmt Feature-Wünsche, Fehlerberichte und sonstiges Feedback aus DARKCORE an (*Einstellungen → Feedback*) und schickt sie per E-Mail über [Resend](https://resend.com). |

- **Felder:** `category` (`feature` · `bug` · `other`), `message` (10–2000 Zeichen), `contact` (optional, höchstens 120 Zeichen),
  `version`, `lang` sowie die Spam-Schutz-Felder `website` (Honigtopf, muss leer sein) und `elapsedMs` (Formular mindestens 3 s offen).
  Alles andere wird verworfen. Gespeichert wird nichts.
- **Spam-Schutz:** Honigtopf, Mindest-Ausfüllzeit, höchstens 3 Links, Größenlimit 8 KB, höchstens 5 Nachrichten pro Stunde je Absender
  (gekürzter IP-Hash im Arbeitsspeicher). Spam bekommt dieselbe Antwort wie Erfolg. Die App wartet zusätzlich 60 s zwischen zwei Nachrichten.
- **Einrichtung** (Vercel → Projekt `darkcore-website` → *Settings → Environment Variables*, Umgebung *Production*):
  - `RESEND_API_KEY` – API-Schlüssel von Resend (als *Sensitive* markieren)
  - `FEEDBACK_TO` – Empfängeradresse
  - `FEEDBACK_FROM` – optional, verifizierter Absender (ohne eigene Domain: `onboarding@resend.dev`, dann nur an die
    Adresse des Resend-Kontos zustellbar)

  Fehlt `RESEND_API_KEY` oder `FEEDBACK_TO`, antwortet der Endpunkt mit 503 und die App zeigt „Feedback ist gerade nicht verfügbar“.
- Logik und Prüfungen: `api/_lib/feedback.js`, Tests: `dev/feedback.test.js`.

## Online

https://darkcore-website.vercel.app (Vercel-Projekt `darkcore-website` im Konto littledarkiii).

**Neu veröffentlichen:** Das Vercel-Projekt ist mit dem GitHub-Repository verbunden (Root Directory `website`).
Ein Push auf `main` veröffentlicht die Website automatisch. Danach die Live-Seite prüfen.
Ein Deploy per `vercel deploy` aus diesem Ordner funktioniert seitdem nicht mehr (Vercel sucht dann `website/website`).

## Lokal ansehen und testen

```powershell
cd website; node dev/server.js
```
Dann http://127.0.0.1:4321 öffnen. Der kleine Server in `dev/` spielt Vercel nach, inklusive `/download` und `/api/release`.

```powershell
cd website; npm test
```

