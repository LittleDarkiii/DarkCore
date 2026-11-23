// „Spiele suchen“: findet installierte Spiele und übernimmt ausgewählte in die Bibliothek.
// Quellen: Launcher (vorausgewählt), eigene Spiele-Ordner und Vorschläge aus der Windows-Programmliste
// (z. B. Spiele von CD) – die Vorschläge wählt der Nutzer selbst aus.
import { useCallback, useEffect, useMemo, useState } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { Check, ChevronDown, FolderPlus, Loader2, Radar, Sparkles, X } from "lucide-react";
import { Button, EmptyState, Modal } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { errorText } from "../../lib/format";
import { autoCoverEnabled, useGames } from "../../lib/store/games";
import { toast } from "../../lib/store/toasts";
import type { FoundGame } from "../../lib/types";
import { groupFound, initialSelection, keyOf, SOURCE_LABEL } from "./scan";
import "../launchers/launchers.css";

export function ScanGamesDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [found, setFound] = useState<FoundGame[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [folders, setFolders] = useState<string[]>([]);
  const [showAll, setShowAll] = useState(false);

  const scan = useCallback(async (keep?: Set<string>) => {
    setFound(null);
    setError(null);
    try {
      const list = await api.scanGames();
      setFound(list);
      setSelected(initialSelection(list, keep));
    } catch (e) {
      setError(errorText(e));
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setShowAll(false);
    if (isTauri()) api.getScanFolders().then(setFolders).catch(() => undefined);
    void scan();
  }, [open, scan]);

  const groups = useMemo(() => groupFound(found ?? []), [found]);
  const fresh = useMemo(() => found?.filter((g) => !g.inLibrary) ?? [], [found]);

  function toggle(g: FoundGame) {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(keyOf(g))) next.delete(keyOf(g));
      else next.add(keyOf(g));
      return next;
    });
  }

  async function saveFolders(next: string[]) {
    try {
      setFolders(await api.setScanFolders(next));
      await scan(selected);
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  async function addFolder() {
    const path = await openDialog({ title: "Spiele-Ordner wählen (z. B. D:\\Spiele)", directory: true, multiple: false });
    if (typeof path === "string") await saveFolders([...folders, path]);
  }

  async function importSelected() {
    const games = fresh.filter((g) => selected.has(keyOf(g)));
    if (!games.length) return;
    setImporting(true);
    try {
      const n = await api.importGames(games);
      await useGames.getState().load();
      toast.success(`${n} ${n === 1 ? "Spiel" : "Spiele"} hinzugefügt`);
      onClose();
      // Cover für die neuen Spiele im Hintergrund laden
      if (n > 0 && autoCoverEnabled()) {
        api
          .autoFillCovers()
          .then((r) => {
            if (r.updated) toast.success(`${r.updated} Cover automatisch geladen`);
            return useGames.getState().load();
          })
          .catch(() => undefined);
      }
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setImporting(false);
    }
  }

  const count = fresh.filter((g) => selected.has(keyOf(g))).length;
  const row = (g: FoundGame) => <FoundRow key={keyOf(g)} game={g} checked={selected.has(keyOf(g))} onToggle={() => toggle(g)} />;

  return (
    <Modal
      open={open}
      title="Installierte Spiele suchen"
      onClose={onClose}
      width={760}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Abbrechen
          </Button>
          <Button onClick={() => void importSelected()} disabled={importing || count === 0}>
            {count ? `${count} hinzufügen` : "Hinzufügen"}
          </Button>
        </>
      }
    >
      <p className="dc-scan__note">
        Durchsucht Steam, Epic Games, Riot, GOG, Ubisoft Connect, EA app, Battle.net und den Rockstar Games Launcher,
        dazu deine Spiele-Ordner und die Windows-Programmliste (z. B. Spiele von CD). Es wird nichts verändert und nichts gesendet.
      </p>

      <div className="dc-scan__folders">
        <span className="dc-scan__folders-label">Spiele-Ordner:</span>
        {folders.map((f) => (
          <span key={f} className="dc-chip dc-scan__folder" title={f}>
            {f}
            <button title="Ordner entfernen" aria-label={`${f} entfernen`} onClick={() => void saveFolders(folders.filter((x) => x !== f))}>
              <X />
            </button>
          </span>
        ))}
        <Button size="sm" variant="secondary" icon={<FolderPlus />} onClick={() => void addFolder()} disabled={!isTauri() || folders.length >= 10}>
          Ordner hinzufügen
        </Button>
      </div>

      {error ? (
        <EmptyState compact icon={<Radar />} title="Suche fehlgeschlagen" text={error} />
      ) : !found ? (
        <div className="dc-scan__loading">
          <Loader2 className="dc-spin" /> Suche installierte Spiele …
        </div>
      ) : found.length === 0 ? (
        <EmptyState compact icon={<Radar />} title="Keine Spiele gefunden" text="Füge oben einen Ordner hinzu, in dem deine Spiele liegen." />
      ) : (
        <div className="dc-scan__groups">
          {groups.launcher.length > 0 && (
            <section>
              <h4 className="dc-scan__head">
                Über Launcher gefunden <span>{groups.launcher.length}</span>
              </h4>
              <ul className="dc-scan__list">{groups.launcher.map(row)}</ul>
            </section>
          )}
          {groups.folder.length > 0 && (
            <section>
              <h4 className="dc-scan__head">
                Aus deinen Spiele-Ordnern <span>{groups.folder.length}</span>
              </h4>
              <p className="dc-scan__hint">Je Unterordner ein Spiel. Prüfe, ob die richtige Startdatei gewählt ist.</p>
              <ul className="dc-scan__list">{groups.folder.map(row)}</ul>
            </section>
          )}
          {groups.likely.length + groups.other.length > 0 && (
            <section>
              <h4 className="dc-scan__head">
                Vorschläge aus der Windows-Programmliste <span>{groups.likely.length + groups.other.length}</span>
              </h4>
              <p className="dc-scan__hint">
                Hier stehen auch normale Programme – hake nur an, was ein Spiel ist. <Sparkles /> = Spiel-Dateien im Ordner gefunden.
              </p>
              {groups.likely.length > 0 && <ul className="dc-scan__list">{groups.likely.map(row)}</ul>}
              {groups.other.length > 0 && (
                <>
                  <button className="dc-scan__more" onClick={() => setShowAll((v) => !v)} aria-expanded={showAll}>
                    <ChevronDown className={showAll ? "is-open" : undefined} />
                    {showAll ? "Weitere Programme ausblenden" : `Weitere Programme anzeigen (${groups.other.length})`}
                  </button>
                  {showAll && <ul className="dc-scan__list">{groups.other.map(row)}</ul>}
                </>
              )}
            </section>
          )}
        </div>
      )}
    </Modal>
  );
}

function FoundRow({ game: g, checked, onToggle }: { game: FoundGame; checked: boolean; onToggle: () => void }) {
  const exe = g.suggestion ? g.launchTarget.split(/[\\/]/).pop() : null;
  return (
    <li className={g.inLibrary ? "is-done" : undefined}>
      <label>
        <span className={checked || g.inLibrary ? "dc-scan__box is-on" : "dc-scan__box"}>{(checked || g.inLibrary) && <Check />}</span>
        <input type="checkbox" hidden disabled={g.inLibrary} checked={checked} onChange={onToggle} />
        <span className="dc-scan__name">
          {g.suggestion && g.likely && <Sparkles className="dc-scan__likely" aria-label="Spiel-Dateien gefunden" />}
          {g.name}
        </span>
        <span className="dc-chip">{SOURCE_LABEL[g.source]}</span>
        <span className="dc-scan__path" title={`${g.installPath}${exe ? ` → ${exe}` : ""}`}>
          {g.inLibrary ? "Bereits in der Bibliothek" : exe ? `${g.installPath} · startet ${exe}` : g.installPath}
        </span>
      </label>
    </li>
  );
}
