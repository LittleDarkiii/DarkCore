// Cover-Suche: zeigt Vorschläge aus Steam an, der Nutzer wählt das passende Bild aus.
import { useCallback, useEffect, useState } from "react";
import { HardDrive, ImageOff, Loader2, Search, SearchX } from "lucide-react";
import { Button, EmptyState, Modal } from "../../components/ui";
import { api, COVER_SERVICE_SETTING, SGDB_KEY_SETTING } from "../../lib/api";
import { errorText } from "../../lib/format";
import { useSetting } from "../../lib/store/settings";
import { toast } from "../../lib/store/toasts";
import type { CoverCandidate, CoverRef } from "../../lib/types";

interface CoverSearchDialogProps {
  open: boolean;
  initialQuery: string;
  exePath: string;
  onPick: (cover: CoverRef) => void;
  onClose: () => void;
}

export function CoverSearchDialog({ open, initialQuery, exePath, onPick, onClose }: CoverSearchDialogProps) {
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<CoverCandidate[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [broken, setBroken] = useState<Set<string>>(new Set());
  const [picking, setPicking] = useState<string | null>(null);
  const ownKey = Boolean(useSetting(SGDB_KEY_SETTING).trim());
  const serviceOn = useSetting(COVER_SERVICE_SETTING, "1") !== "0";
  const hasSgdbKey = ownKey || serviceOn;

  const search = useCallback(
    async (term: string) => {
      if (!term.trim() && !exePath) return;
      setSearching(true);
      setError(null);
      setBroken(new Set());
      try {
        setResults(await api.findCovers(term, exePath));
      } catch (e) {
        setResults(null);
        setError(errorText(e));
      } finally {
        setSearching(false);
      }
    },
    [exePath],
  );

  // Beim Öffnen sofort mit dem Spielnamen suchen.
  useEffect(() => {
    if (!open) return;
    setQuery(initialQuery);
    setResults(null);
    void search(initialQuery);
  }, [open, initialQuery, search]);

  async function pick(candidate: CoverCandidate) {
    setPicking(candidate.key);
    try {
      onPick(await api.fetchCover(candidate));
      onClose();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setPicking(null);
    }
  }

  return (
    <Modal open={open} title="Cover suchen" onClose={onClose} width={820}>
      <form
        className="dc-coversearch__bar"
        onSubmit={(e) => {
          e.preventDefault();
          void search(query);
        }}
      >
        <div className="dc-search">
          <Search />
          <input
            className="dc-input"
            autoFocus
            value={query}
            placeholder="Spielname"
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <Button type="submit" disabled={searching}>
          Suchen
        </Button>
      </form>
      <p className="dc-coversearch__note">
        Quellen: Steam{hasSgdbKey ? " und SteamGridDB" : ""}. Übertragen wird nur der Suchbegriff – keine weiteren
        Daten.
        {!hasSgdbKey && " Tipp: Schalte in Einstellungen → Cover-Quellen den Cover-Dienst ein, dann findest du auch Nicht-Steam-Spiele."}
      </p>

      {searching && (
        <div className="dc-coversearch__state">
          <Loader2 className="dc-spin" /> Suche läuft …
        </div>
      )}

      {!searching && error && (
        <EmptyState compact icon={<SearchX />} title="Suche fehlgeschlagen" text={error} />
      )}

      {!searching && results && results.length === 0 && (
        <EmptyState
          compact
          icon={<SearchX />}
          title="Keine Treffer"
          text={
            hasSgdbKey
              ? "Versuche einen anderen Suchbegriff oder wähle über „Eigenes Bild“ ein Cover von deinem PC."
              : "Spiele, die es nicht auf Steam gibt (z. B. Valorant), findest du mit dem Cover-Dienst (Einstellungen → Cover-Quellen) – oder du wählst über „Eigenes Bild“ ein Cover von deinem PC."
          }
        />
      )}

      {!searching && results && results.length > 0 && (
        <div className="dc-coversearch__grid">
          {results.map((c) => {
            const isBroken = broken.has(c.key);
            return (
              <button
                key={c.key}
                type="button"
                className="dc-coversearch__item"
                disabled={isBroken || picking !== null}
                title={isBroken ? "Kein Hochformat-Cover verfügbar" : `${c.title} übernehmen`}
                onClick={() => void pick(c)}
              >
                <div className="dc-cover">
                  {isBroken ? (
                    <div className="dc-coversearch__missing">
                      <ImageOff />
                      <span>Kein Cover</span>
                    </div>
                  ) : (
                    <img
                      src={c.previewUrl}
                      alt=""
                      loading="lazy"
                      onError={() => setBroken((b) => new Set(b).add(c.key))}
                    />
                  )}
                  {picking === c.key && (
                    <div className="dc-coversearch__busy">
                      <Loader2 className="dc-spin" />
                    </div>
                  )}
                </div>
                {c.installed && (
                  <span className="dc-coversearch__badge">
                    <HardDrive /> Installiert
                  </span>
                )}
                <span className="dc-coversearch__title">{c.title}</span>
                <span className="dc-coversearch__source">{c.source === "steam" ? "Steam" : "SteamGridDB"}</span>
              </button>
            );
          })}
        </div>
      )}
    </Modal>
  );
}
