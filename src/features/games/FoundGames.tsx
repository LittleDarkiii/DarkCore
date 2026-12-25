// „Neue Entdeckungen“: Funde der automatischen Erkennung, die auf eine Entscheidung warten.
import { useState } from "react";
import { Check, EyeOff, Loader2, Plus, Radar, Sparkles, Undo2 } from "lucide-react";
import { Link } from "react-router-dom";
import { Button, Card, EmptyState } from "../../components/ui";
import { formatRelative } from "../../lib/format";
import { useScan } from "../../lib/store/scan";
import type { NewFound } from "../../lib/types";
import { t } from "../../lib/i18n";
import { keyOf, SOURCE_LABEL } from "./scan";
import "../launchers/launchers.css";

export function FoundGames() {
  const { found, status, accept, ignore, scanNow } = useScan();
  const [busy, setBusy] = useState(false);
  const [showIgnored, setShowIgnored] = useState(false);
  const waiting = found.filter((f) => !f.ignored);
  const ignored = found.filter((f) => f.ignored);

  const run = async (job: Promise<void>) => {
    setBusy(true);
    await job;
    setBusy(false);
  };

  const row = (f: NewFound) => (
    <li key={keyOf(f.game)}>
      <div className="dc-found__main">
        <b>
          {f.game.likely && f.game.suggestion && <Sparkles aria-label={t("Spiel-Dateien gefunden")} />} {f.game.name}
        </b>
        <span title={f.game.installPath}>{f.game.installPath}</span>
        {f.also && <em>{t("Weitere Installation von {name}, das schon in deiner Bibliothek ist", { name: f.also })}</em>}
      </div>
      <span className="dc-chip">{SOURCE_LABEL[f.game.source]}</span>
      <span className="dc-found__when">{formatRelative(f.foundAt)}</span>
      {f.ignored ? (
        <Button size="sm" variant="ghost" icon={<Undo2 />} disabled={busy} onClick={() => void run(ignore([f], false))}>
          {t("Wieder zeigen")}
        </Button>
      ) : (
        <div className="dc-row-gap">
          <Button size="sm" icon={<Plus />} disabled={busy} onClick={() => void run(accept([f]))}>
            {t("Hinzufügen")}
          </Button>
          <Button size="sm" variant="ghost" icon={<EyeOff />} disabled={busy} onClick={() => void run(ignore([f], true))}>
            {t("Ignorieren")}
          </Button>
        </div>
      )}
    </li>
  );

  return (
    <Card
      title={t("Neue Entdeckungen")}
      icon={<Radar />}
      action={
        waiting.length > 1 && (
          <Button size="sm" icon={<Check />} disabled={busy} onClick={() => void run(accept(waiting))}>
            {t("Alle {n} hinzufügen", { n: waiting.length })}
          </Button>
        )
      }
    >
      {waiting.length ? (
        <ul className="dc-found">{waiting.map(row)}</ul>
      ) : (
        <EmptyState
          compact
          icon={<Radar />}
          title={t("Keine neuen Spiele")}
          text={status?.enabled ? t("DARKCORE sieht alle 3 Stunden nach. Was es findet, erscheint hier.") : t("Die automatische Erkennung ist ausgeschaltet.")}
          action={
            <Button size="sm" variant="secondary" icon={status?.running ? <Loader2 className="dc-spin" /> : <Radar />} disabled={status?.running} onClick={() => void scanNow()}>
              {t("Jetzt suchen")}
            </Button>
          }
        />
      )}
      {ignored.length > 0 && (
        <button className="dc-linkbtn dc-found__toggle" aria-expanded={showIgnored} onClick={() => setShowIgnored((v) => !v)}>
          {showIgnored ? t("Ignorierte ausblenden") : t("Ignorierte zeigen ({n})", { n: ignored.length })}
        </button>
      )}
      {showIgnored && <ul className="dc-found">{ignored.map(row)}</ul>}
      <p className="dc-found__hint">
        <Link to="/settings?to=set-data">{t("Automatische Erkennung einstellen")}</Link>
      </p>
    </Card>
  );
}
