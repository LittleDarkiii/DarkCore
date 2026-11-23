# Gaming Project Manager

Fester Bereich **„Projekte“** im Menü unter „Werkzeuge“, für Mods, Videos, Streams, Maps und eigene Spiele. Er ist bewusst einfach gehalten. Es gibt keine Zeiterfassung, keine Git-Anbindung, keine Cloud und keine Teamfunktionen.

## Für Nutzer
- **Projekt:**
  - Name, Art (Modding, Content, Entwicklung, Sonstiges), Status (Idee, Aktiv, Pausiert, Fertig), Farbe und Beschreibung
  - kann mit beliebig vielen Spielen verknüpft werden
- **Aufgaben-Board** mit drei Spalten: Offen, In Arbeit, Erledigt.
  - Verschieben per Ziehen & Ablegen oder mit den Pfeilen auf der Karte.
  - Jede Aufgabe kann eine Priorität und ein Fälligkeitsdatum haben. Überfällige Aufgaben sind rot markiert, bald fällige gelb.
- **Notizen:** werden automatisch gespeichert.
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
