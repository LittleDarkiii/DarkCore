// „Spiele suchen“: findet installierte Spiele (Steam, Epic, Riot) und übernimmt ausgewählte in die Bibliothek.
import { useEffect, useMemo, useState } from "react";
import { Check, Loader2, Radar } from "lucide-react";
import { Button, EmptyState, Modal } from "../../components/ui";
import { api } from "../../lib/api";
import { errorText } from "../../lib/format";
import { autoCoverEnabled, useGames } from "../../lib/store/games";
import { toast } from "../../lib/store/toasts";
import type { FoundGame } from "../../lib/types";

const SOURCE_LABEL: Record<FoundGame["source"], string> = { steam: "Steam", epic: "Epic Games", riot: "Riot" };
const keyOf = (g: FoundGame) => `${g.source}:${g.externalId}`;

export function ScanGamesDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [found, setFound] = useState<FoundGame[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFound(null);
    setError(null);
    api
      .scanGames()
      .then((list) => {
        setFound(list);
        // Neue Spiele sind vorausgewählt
        setSelected(new Set(list.filter((g) => !g.inLibrary).map(keyOf)));
      })
      .catch((e) => setError(errorText(e)));
  }, [open]);

  const fresh = useMemo(() => found?.filter((g) => !g.inLibrary) ?? [], [found]);

  function toggle(g: FoundGame) {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(keyOf(g))) next.delete(keyOf(g));
      else next.add(keyOf(g));
      return next;
    });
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

  const allSelected = fresh.length > 0 && fresh.every((g) => selected.has(keyOf(g)));

  return (
    <Modal
      open={open}
      title="Installierte Spiele suchen"
      onClose={onClose}
      width={720}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Abbrechen
          </Button>
          <Button onClick={() => void importSelected()} disabled={importing || selected.size === 0}>
            {selected.size ? `${selected.size} hinzufügen` : "Hinzufügen"}
          </Button>
        </>
      }
    >
      <p className="dc-scan__note">
        Durchsucht die lokalen Daten von Steam, Epic Games und Riot. Es wird nichts verändert und nichts gesendet. Steam- und
        Epic-Spiele starten über ihren Launcher; Steam-Spiele bekommen ihr Cover automatisch.
      </p>

      {error ? (
        <EmptyState compact icon={<Radar />} title="Suche fehlgeschlagen" text={error} />
      ) : !found ? (
        <div className="dc-scan__loading">
          <Loader2 className="dc-spin" /> Suche installierte Spiele …
        </div>
      ) : found.length === 0 ? (
        <EmptyState compact icon={<Radar />} title="Keine Spiele gefunden" text="Weder Steam, Epic Games noch Riot melden installierte Spiele." />
      ) : (
        <>
          <div className="dc-scan__bar">
            <span>
              {found.length} gefunden · {fresh.length} neu
            </span>
            {fresh.length > 0 && (
              <button
                className="dc-scan__all"
                onClick={() => setSelected(allSelected ? new Set() : new Set(fresh.map(keyOf)))}
              >
                {allSelected ? "Keine auswählen" : "Alle neuen auswählen"}
              </button>
            )}
          </div>
          <ul className="dc-scan__list">
            {found.map((g) => {
              const checked = selected.has(keyOf(g));
              return (
                <li key={keyOf(g)} className={g.inLibrary ? "is-done" : undefined}>
                  <label>
                    <span className={checked || g.inLibrary ? "dc-scan__box is-on" : "dc-scan__box"}>
                      {(checked || g.inLibrary) && <Check />}
                    </span>
                    <input type="checkbox" hidden disabled={g.inLibrary} checked={checked} onChange={() => toggle(g)} />
                    <span className="dc-scan__name">{g.name}</span>
                    <span className="dc-chip">{SOURCE_LABEL[g.source]}</span>
                    <span className="dc-scan__path" title={g.installPath}>
                      {g.inLibrary ? "Bereits in der Bibliothek" : g.installPath}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Modal>
  );
}
