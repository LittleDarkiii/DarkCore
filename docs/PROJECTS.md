# Gaming Project Manager

Fester Bereich **„Projekte“** im Menü unter „Werkzeuge“, für Mods, Videos, Streams, Maps und eigene Spiele. Er ist bewusst einfach gehalten. Es gibt keine Zeiterfassung, keine Git-Anbindung, keine Cloud und keine Teamfunktionen.

## Für Nutzer
- **Projekt:**
  - Name, Art (Modding, Content, Entwicklung, Sonstiges), Status (Idee, Aktiv, Pausiert, Fertig), Farbe und Beschreibung
  - kann mit beliebig vielen Spielen verknüpft werden
  - **Status-Farben (ab 1.2.1):** Idee = violett, Aktiv = grün, Pausiert = gelb, Fertig = blau. Jeder Status hat
    zusätzlich ein Symbol und seinen Namen, damit er nie nur an der Farbe hängt. Karten zeigen ihn als Etikett und
    als Streifen links; pausierte Projekte sind etwas blasser, Ideen gestrichelt umrandet. Die Filter haben
    passende Farbpunkte, im Dialog wird der Status über farbige Knöpfe gewählt.
- **Aufgaben-Board** mit drei Spalten: Offen, In Arbeit, Erledigt.
  - **Farben (ab 1.2.1):** Spalten Offen = violett, In Arbeit = gelb, Erledigt = grün (farbiger Kopf mit Symbol).
    Priorität Hoch = rot, Normal = blau, Niedrig = grau, als Etikett mit Symbol auf jeder Aufgabe und als Streifen
    links. Im Aufgaben-Dialog werden Spalte und Priorität über farbige Knöpfe gewählt.
  - Das Fälligkeitsdatum steht als eigenes Etikett auf der Aufgabe: hell, in den nächsten 3 Tagen und heute gelb,
    überfällig rot.
  - Verschieben per Ziehen & Ablegen oder mit den Pfeilen auf der Karte.
  - Jede Aufgabe kann eine Priorität und ein Fälligkeitsdatum haben. Überfällige Aufgaben sind rot markiert, bald fällige gelb.
- **Ab 1.9.0:**
  - **Übersicht:** Suche, Sortierung (zuletzt bearbeitet, Name, Deadline, Fortschritt), Karten oder Liste,
    Fortschritt in Prozent, Deadline-Etikett (gelb ab 7 Tagen, rot wenn überschritten).
  - **Archiv:** Projekte archivieren statt löschen; sie stehen dann nur im Filter „Archiv“ und lassen sich
    wiederherstellen.
  - **Projektseite mit Tabs:** Übersicht (Meilensteine, „Als Nächstes“), Aufgaben, Notizen, Dateien & Links;
    oben Fortschrittsbalken und Deadline mit Countdown.
  - **Meilensteine** mit optionalem Datum, abhakbar.
  - **Aufgaben:** Checklisten (Teilschritte, auf der Karte z. B. 2/5), farbige Labels je Projekt, Filter nach
    Priorität, Fälligkeit und Label.
- **Notizen:** werden automatisch gespeichert. Ab 1.9.0 mit Markdown (Überschriften, fett/kursiv, Listen,
  Checkboxen zum Abhaken, Code, Zitate, Links) – umschaltbar zwischen Bearbeiten und Vorschau.
- **Ordner, Dateien und Links:**
  - Ein Klick öffnet den Eintrag.
  - „Projekt öffnen“ öffnet alle Ordner und Links auf einmal (höchstens 10).
  - Programme und Skripte werden aus Sicherheitsgründen **nicht gestartet**, sondern nur im Explorer markiert.
  - Entfernen löscht nur den Eintrag, nie die Datei selbst.
- **Verknüpfungen mit dem restlichen DARKCORE:**
  - Dashboard-Widget „Aktive Projekte“, über die Customization hinzufügen
  - Abschnitt „Projekte“ im Spielprofil, mit „Projekt anlegen“ für dieses Spiel
  - COMMAND-Schritt „Projekt öffnen“: Ein Projekt, das eine Aktion noch benutzt, lässt sich nicht löschen.

## Technik

| Teil | Datei |
|---|---|
| Datenbank (Migration 010) | `prj_projects`, `prj_project_games`, `prj_tasks`, `prj_resources` |
| Datenbank (Migration 013) | `deadline`, `archived`, `prj_milestones`, `prj_labels`, `prj_task_labels`, `prj_checklist` (`db/project_extras.rs`) |
| Logik ohne Oberfläche (getestet) | `overview.ts`, `taskfilter.ts`, `markdown.ts` |
| Modell, Prüfung, Abfragen | `src-tauri/src/db/projects.rs` |
| Commands, Öffnen von Ressourcen | `src-tauri/src/commands/projects.rs` |
| Oberfläche | `src/features/projects/`, `ProjectsWidget.tsx`, `GameProjectsCard.tsx` |

- Löschen eines Projekts entfernt auch dessen Aufgaben, Verknüpfungen und Einträge.
- Löschen eines Spiels entfernt nur die Verknüpfung zum Projekt.
- Backups enthalten die neuen Tabellen automatisch.

## Selbst testen (installierte Version)
1. Projekte → „Neues Projekt“ mit einem verknüpften Spiel anlegen. Das Projekt muss im Spielprofil erscheinen.
2. Aufgaben anlegen und zwischen den Spalten ziehen. DARKCORE neu starten, die Reihenfolge muss erhalten bleiben.
3. Einen Ordner und einen Link hinzufügen und „Projekt öffnen“ klicken. Ordner und Link müssen sich öffnen.
4. Eine `.exe` als Datei hinzufügen und anklicken. Sie darf nur im Explorer markiert werden, nicht starten.
5. COMMAND: Schritt „Projekt öffnen“ in einer Aktion ausführen. Danach muss das Löschen des Projekts mit einem Hinweis gesperrt sein.
6. (1.9.0) Deadline setzen, Meilensteine anlegen und abhaken: Fortschritt und Countdown stimmen.
7. (1.9.0) Labels anlegen, einer Aufgabe zuweisen, Checkliste füllen; danach nach Label filtern.
8. (1.9.0) Notizen mit `# Titel`, `- [ ] Punkt` und einem Link schreiben, Vorschau öffnen, Punkt abhaken, neu starten.
9. (1.9.0) Projekt archivieren: es verschwindet aus „Aktiv“ und dem Dashboard-Widget, steht im Archiv, Wiederherstellen klappt.
