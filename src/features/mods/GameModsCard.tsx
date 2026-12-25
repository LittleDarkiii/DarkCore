// Spielprofil: Mod-Ordner dieses Spiels mit Stand und Konflikten. Spiele ohne Mod-Ordner zeigen nichts.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, Puzzle, ShieldAlert } from "lucide-react";
import { Card } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import type { Game, ModTargetInfo } from "../../lib/types";
import { t, tp } from "../../lib/i18n";
import "../discovery/discovery.css";

export function GameModsCard({ game }: { game: Game }) {
  const [targets, setTargets] = useState<ModTargetInfo[]>([]);
  useEffect(() => {
    if (!isTauri()) return;
    let gone = false;
    api.modsTargets().then((l) => !gone && setTargets(l.filter((x) => x.gameId === game.id))).catch(() => undefined);
    return () => {
      gone = true;
    };
  }, [game.id]);
  if (!targets.length) return null;
  return (
    <Card title={t("Mods")} icon={<Puzzle />}>
      <ul className="dc-modlinks">
        {targets.map((x) => (
          <li key={x.key}>
            <Link to={`/mods?spiel=${encodeURIComponent(x.key)}`}>
              <b>{x.name}</b>
              {x.sure > 0 && (
                <span className="dc-warn-text">
                  <ShieldAlert size={13} /> {tp(x.sure, "{n} Konflikt", "{n} Konflikte")}
                </span>
              )}
              <span>{x.exists ? t("{on} von {n} aktiv", { on: x.enabled, n: x.count }) : t("Noch keine Mods")}</span>
              <ChevronRight size={16} />
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}
