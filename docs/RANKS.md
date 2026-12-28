# Rangsystem und Erfolge (ab Version 1.20)

Der Rang entsteht **nur aus Erfolgen**, und Erfolge entstehen nur aus Daten, die DARKCORE selbst erfasst hat.
Alles liegt auf dem PC. Code: `src-tauri/src/achievements.rs` (Katalog, Bedingungen), `src-tauri/src/ranks.rs` (Punkte, Ränge),
`src/features/ranks/` (Oberfläche).

## Seltenheiten und Punkte

| Seltenheit | Punkte (RP) | Gedacht für |
|---|---|---|
| Bronze | 10 | leicht, erste Schritte |
| Silber | 25 | braucht Wochen |
| Gold | 60 | braucht Monate |
| Diamant | 150 | braucht viele Monate bis Jahre |
| Geheim | Punkte seiner inneren Schwierigkeit **+ 10** | Bedingung erst nach dem Freischalten sichtbar |

Dazu gibt es **50 % mehr**, wenn die Bedingung mindestens **30 verschiedene Tage** voraussetzt (abgerundet). So lohnt sich
Dranbleiben mehr als ein einzelner Marathon. Der Katalog hat **151 Erfolge**: 77 Spiele, 45 Musik, 29 DARKCORE.
Alle zusammen ergeben 9222 RP, ohne Module und Geheimnisse 5444 RP.

## Ränge

| Rang | 1 | 2 | 3 |
|---|---|---|---|
| IRON | 0 | 30 | 60 |
| BRONZE | 100 | 150 | 210 |
| SILVER | 280 | 360 | 450 |
| GOLD | 550 | 660 | 780 |
| PLATINUM | 910 | 1050 | 1200 |
| DIAMOND | 1360 | 1530 | 1710 |
| ASCENDANT | 1900 | 2100 | 2310 |
| IMMORTAL | 2530 | 2760 | 3000 |
| **CORE** | **3300** | | |

### Wie lange dauert das? (simuliert)
Test `ranks_take_the_time_they_should`, Tage bis zur ersten Division:

| Spielertyp | BRONZE | SILVER | GOLD | PLATINUM | DIAMOND | ASCENDANT | IMMORTAL | CORE |
|---|---|---|---|---|---|---|---|---|
| Gelegentlich | 83 | 181 | 349 | 363 | 1168 | 1749 | – | – |
| Regelmäßig | 33 | 81 | 179 | 348 | 438 | 870 | 1473 | – |
| Regelmäßig + Musik | 24 | 53 | 99 | 174 | 348 | 364 | 499 | 874 |
| Viel | 11 | 39 | 83 | 169 | 333 | 359 | 583 | 1332 |
| Viel + Musik | 10 | 33 | 58 | 99 | 166 | 299 | 359 | 499 |

„–“: in den simulierten sechs Jahren nicht erreicht. Das sind Modellrechnungen, keine Messwerte echter Nutzer.

## Regeln
- **Jeder Erfolg zählt genau einmal.** `rank_awards` hat die Erfolgs-ID als Schlüssel. Gutschrift und Freischaltung laufen in
  derselben Transaktion.
- **Kein Abstieg.** Punkte bleiben, auch wenn Sitzungen oder Spiele gelöscht oder Erfolge neu berechnet werden.
- **Einstufung beim Umstieg:** Vorhandene Erfolge zählen sofort, es erscheint eine Einstufung statt vieler Aufstiege.
- **Mehrere Ränge auf einmal** ergeben eine Animation. `rank_steps` hält fest, wann jede Stufe erreicht wurde.
- **Kein Druck:** Wer sich eine Spielzeit-Grenze gesetzt hat, sieht nicht, wie viele Punkte bis zum nächsten Rang fehlen.
- Aufstiege erscheinen nie während eines Spiels, sondern danach (Benachrichtigung am Sitzungsende, Animation in DARKCORE).

## Neue Datenquellen
- **100 % geschafft** (`games.perfect_at`): eigene Markierung an durchgespielten Spielen.
- **DARKCORE-Nutzung** (`app_use`): höchstens ein Eintrag je Tag und Bereich, nur bei sichtbarem Fenster, kein Hintergrundprozess.
- **Genres** aus den Steam-Schlagwörtern der Spiele-Datenbank und den eigenen Kategorien, höchstens zwei je Spiel.

Aufwand: Die Berechnung läuft beim Öffnen der App, nach Sitzungen und beim ersten Besuch eines Bereichs am Tag. Gemessen im Testbau:
23 ms mit echten Daten, 650 ms mit 100.000 Songs zusätzlich.

Nicht möglich, weil die Daten fehlen: Musikgenres (kein Player liefert sie zuverlässig), automatisches Erkennen von 100 %
und Tage mit DARKCORE vor Version 1.20.

## Belohnung für CORE: der eigene Kern
Ein lebendiger Reaktor (WebGL, `reactor.ts`), gezeichnet aus der eigenen Spielgeschichte (`core_dna`):

| Teil | Bedeutung |
|---|---|
| 24 Flammen | Spielzeit je Uhrzeit, Mitternacht oben |
| Ringe | die fünf meistgespielten Spiele, Bogenlänge = Anteil |
| Funken | durchgespielte Spiele (höchstens 12 sichtbar) |
| Puls | längste Serie |
| Farbe der Spitzen | Lieblings-Tageszeit |

Er steht versiegelt in der Kernkammer und erwacht mit CORE: dort, im Dashboard und als Logo (beides abschaltbar), dazu als Bild
zum Teilen. Er ruht bei laufendem Spiel, verstecktem Fenster, außerhalb des Bildschirms und bei „Animationen aus“. Ohne WebGL
erscheint das CORE-Icon.

## Neue Erfolge in 1.20

In Klammern: Ziel und Seltenheit.

| Kategorie | Neu |
|---|---|
| Stunden in einem Spiel | Lebenswerk (500 Std., Diamant) |
| Stunden insgesamt | Im Fluss (250 Std., Silber), Zeitlos (2000 Std., Diamant) |
| Verschiedene Spiele | Weltenbummler (50, Diamant) |
| Verschiedene Genres | Geschmackssache (3, Bronze), Allrounder (8, Silber), Genre-Kenner (15, Gold) |
| Neue Spiele in kurzer Zeit | Frischer Wind (3, Bronze), Neuland (6, Silber) |
| Spielsitzungen | Immer wieder (1000, Diamant) |
| Lange Sitzungen | Sitzfleisch (1, Bronze), Ausdauer (10, Silber), Marathon (50, Gold) |
| Spieltage insgesamt | Stammplatz (30, Bronze), Hundert Tage (100, Silber), Fester Bestandteil (250, Gold), Jahr um Jahr (500, Diamant) |
| Tage in Folge | Eiserner Wille (60, Diamant) |
| Wochen in Folge | Taktgeber (4, Bronze), Ein Quartal (12, Silber), Halbes Jahr (26, Gold), Ein ganzes Jahr (52, Diamant) |
| Wochenenden | Endlich Wochenende (5, Bronze), Wochenendkrieger (25, Silber), Samstagsritual (50, Gold) |
| Abende unter der Woche | Feierabend (10, Bronze), Abendprogramm (50, Silber), Zweite Schicht (150, Gold) |
| Einem Spiel treu | Treue Seele (180, Silber), Jahrestag (365, Gold), Unzertrennlich (730, Diamant) |
| Wieder ausgepackt | Wiederentdeckt (3, Bronze), Alte Bekannte (10, Silber), Nie vergessen (25, Gold) |
| Deine Bibliothek | Volles Regal (10, Bronze), Gut sortiert (30, Bronze), Archiv (75, Silber) |
| Durchgespielt | Ende gut, alles gut (25, Diamant) |
| 100 % geschafft | Restlos (1, Silber), Perfektionist (5, Gold), Makellos (10, Diamant) |
| Musik insgesamt | Dauerton (500 Std., Silber), Unendliche Melodie (5000 Std., Diamant) |
| Tage mit Musik | Ständiger Begleiter (30, Bronze), Hintergrundmusik (100, Silber), Soundtrack des Alltags (250, Gold), Ohne Musik geht nichts (500, Diamant) |
| Einem Künstler treu | Treuer Fan (3, Bronze), Lieblingsband (6, Silber), Fan fürs Leben (12, Gold) |
| Ein Album | Meisterwerk (100 Std., Diamant) |
| Verschiedene Künstler | Tausend Stimmen (1000, Diamant) |
| Verschiedene Alben | Reingehört (10, Bronze), Albumhörer (50, Silber), Diskografie (200, Gold) |
| Verschiedene Songs | Abwechslung (100, Bronze), Playlist-Profi (500, Silber), Jukebox (2000, Gold) |
| Tage in Folge mit Musik | Jeden einzelnen Tag (365, Diamant) |
| Musik beim Zocken | Filmreif (250 Std., Diamant) |
| Tage mit DARKCORE | Eingezogen (7, Bronze), Eingelebt (30, Silber), Zuhause (100, Gold), DARKCORE-Veteran (365, Diamant) |
| Bereiche entdeckt | Umgesehen (5, Bronze), Ortskundig (10, Silber), Alles gesehen (15, Gold) |
| Erfolge gesammelt | Trophäenregal (10, Bronze), Trophäenjäger (25, Silber), Vitrine (50, Gold), Schatzkammer (75, Diamant), Lebende Legende (100, Diamant) |
| Quizrunden | Quizfreund (5, Bronze), Ratefuchs (25, Silber), Quizmaster (100, Gold) |
| Fehlerfreie Quizrunden | Volle Punktzahl (1, Silber), Allwissend (10, Gold) |
| Projekt-Aufgaben | Abgehakt (10, Bronze), Macher (50, Silber), Projektleiter (200, Gold) |
| COMMAND-Aktionen | Automatisiert (10, Bronze), Kommandozentrale (100, Silber) |
| Installierte Mods | Bastler (5, Bronze), Mod-Werkstatt (25, Silber) |
| Wunschliste | Auf dem Zettel (3, Bronze), Vorfreude (10, Bronze) |
| Geheim (11) | Süßes oder Saures, Unglückstag, Zeitkapsel, Uhrwerk, Leet, Besser spät als nie, Alte Liebe, Dauerbeschallung, Kernschmelze, Cheatcode, Großer Rundgang |

## In der Demo testen
*Erfolge → Rang*, Karte „Rangsystem ansehen“: CORE-Vorschau, jede der 25 Stufen, alle Aufstiege mit Ton. Das speichert nichts.
„Drei Jahre im Zeitraffer“ erreicht CORE über die echte Berechnung, „Beispieldaten zurückholen“ stellt die Demo wieder her.
In den Bereichen *Spiele*, *Musik* und *DARKCORE* steht die Karte „Erfolge testen“ mit den einzelnen Szenarien.
Die Demo hat eine eigene Datenbank und erreicht die Daten der normalen App nicht.
