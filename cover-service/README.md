# DARKCORE Cover-Dienst

Mit diesem Dienst brauchen DARKCORE-Nutzer **keinen eigenen SteamGridDB-Schlüssel**.
Er leitet die Cover-Anfragen der App an SteamGridDB weiter und hängt dabei den Schlüssel des Entwicklers an.
SteamGridDB hat diese Nutzung erlaubt.

- **Adresse:** `https://darkcore-cover-service.vercel.app/v2`
- **Hosting:** Vercel, Konto `littledarkiii`, Projekt `darkcore-covers`
- **Schlüssel:** liegt nur als geheime Umgebungsvariable `SGDB_API_KEY` (Production, „sensitive“) bei Vercel, nie im Code

## Was der Dienst kann (und nur das)

| Anfrage | Bedeutung |
|---|---|
| `GET /v2/search/autocomplete/<Name>` | Spiele mit passendem Namen (id, name) |
| `GET /v2/grids/game/<ID>` | Hochformat-Cover (600×900 bzw. 342×482): nur statisch, ohne NSFW und Humor |
| `GET /v2/heroes/game/<ID>`, `/v2/logos/…`, `/v2/icons/…` | Hintergrund, Logo oder Symbol: nur statisch, ohne NSFW und Humor |

## Schutz und Kosten

- **Zwischenspeicher:** Treffer bleiben 7 Tage im Vercel-CDN, „nichts gefunden“ 1 Tag. Fragen viele Nutzer dasselbe Spiel ab, geht nur eine Anfrage an SteamGridDB.
- **App-Kennung:** Der Dienst antwortet nur auf Anfragen mit dem User-Agent `DARKCORE/…`.
- **Eingabeprüfung:** Namen dürfen höchstens 100 Zeichen lang sein, IDs nur aus Ziffern bestehen. Alle anderen Pfade ergeben 404.
- **Datenschutz:** Übertragen wird nur der Spielname. Vercel protokolliert technisch die IP-Adresse, DARKCORE speichert nichts.

## Ändern und veröffentlichen

```powershell
cd cover-service
```
```powershell
npx vercel@66.6.0 deploy --prod
```
Der Schlüssel bleibt bei Vercel gespeichert. Neuer Schlüssel: `npx vercel@66.6.0 env rm SGDB_API_KEY production`, danach `npx vercel@66.6.0 env add SGDB_API_KEY production --sensitive` und neu veröffentlichen.

## Testen

```powershell
cd src-tauri; cargo test live_cover_service -- --ignored --nocapture
```
