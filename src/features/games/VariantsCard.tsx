// Varianten im Spielprofil (z. B. Minecraft: Vanilla, CurseForge-Modpacks, Modrinth-Profile, Lunar Client).
// Jede Variante hat ihre eigene Spielzeit und einen eigenen Start-Knopf (öffnet den passenden Launcher).
import { Link } from "react-router-dom";
import { Layers, Play } from "lucide-react";
import { Card } from "../../components/ui";
import { formatPlaytime, formatRelative } from "../../lib/format";
import { t, tp } from "../../lib/i18n";
import { useGames } from "../../lib/store/games";
import { useRunningSince } from "../../lib/store/tracker";
import type { Game, Stats } from "../../lib/types";
import { VARIANT_SOURCE, variantsOf } from "./variants";

export function VariantsCard({ game, stats }: { game: Game; stats: Stats | null }) {
  const games = useGames((s) => s.games);
  const variants = variantsOf(game.id, games);
  if (variants.length === 0) return null;
  const secs = new Map((stats?.perGame ?? []).map((p) => [p.gameId, p.secs]));
  // Meistgespielte zuerst, ungespielte danach nach Name
  const sorted = [...variants].sort((a, b) => (secs.get(b.id) ?? 0) - (secs.get(a.id) ?? 0) || a.name.localeCompare(b.name));

  return (
    <Card title={tp(variants.length, "{n} Variante", "{n} Varianten")} icon={<Layers />} className="dc-profile-grid__wide">
      <p className="dc-text-secondary dc-variants__hint">
        {t("Jede Variante wird einzeln erfasst – oben siehst du die Summe. DARKCORE erkennt am Spielordner, welche gerade läuft.")}
      </p>
      <ul className="dc-variants">
        {sorted.map((v) => (
          <VariantRow key={v.id} variant={v} secs={secs.get(v.id) ?? 0} />
        ))}
      </ul>
    </Card>
  );
}

function VariantRow({ variant, secs }: { variant: Game; secs: number }) {
  const launch = useGames((s) => s.launch);
  const running = useRunningSince(variant.id) != null;
  return (
    <li className="dc-variant">
      <div className="dc-variant__main">
        <Link to={`/games/${variant.id}`} className="dc-variant__name">
          {variant.name}
        </Link>
        <span className="dc-variant__meta">
          <span className="dc-chip">{VARIANT_SOURCE[variant.source] ?? variant.source}</span>
          {running ? (
            <span className="dc-runbadge">{t("Läuft gerade")}</span>
          ) : (
            variant.lastPlayedAt && <span>{t("Zuletzt: {when}", { when: formatRelative(variant.lastPlayedAt) })}</span>
          )}
        </span>
      </div>
      <span className="dc-variant__time">{secs > 0 ? formatPlaytime(secs) : t("Noch nicht gespielt")}</span>
      <button
        className="dc-iconbtn"
        disabled={!variant.exeExists}
        title={t("Launcher öffnen")}
        aria-label={t("{name} starten", { name: variant.name })}
        onClick={() => void launch(variant.id)}
      >
        <Play />
      </button>
    </li>
  );
}
