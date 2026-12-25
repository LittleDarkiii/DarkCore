// Mod Manager: Übersicht aller Spiele mit Mod-Ordner, darunter je Spiel Mods, Profile, Konflikte, Updates und Backups.
import { useCallback, useEffect, useMemo, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { useSearchParams } from "react-router-dom";
import { loaderName } from "./list";
import { Archive, FolderOpen, FolderPlus, HardDriveDownload, Package, Puzzle, ShieldAlert } from "lucide-react";
import { Button, Card, EmptyState, PageHeader, Toggle } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { errorText, formatBytes } from "../../lib/format";
import { useGames } from "../../lib/store/games";
import { useSetting, useSettings } from "../../lib/store/settings";
import { toast } from "../../lib/store/toasts";
import type { ModTargetInfo } from "../../lib/types";
import { t, tp } from "../../lib/i18n";
import { GameCover } from "../games/GameCover";
import { coverOf } from "../games/variants";
import { Backups } from "./Backups";
import { GameMods } from "./GameMods";
import "../games/games.css";
import "../launchers/launchers.css";
import "../projects/projects.css";
import "../discovery/discovery.css";
import "./mods.css";

export function ModsPage() {
  const [params] = useSearchParams();
  const key = params.get("spiel");
  return key ? <GameMods key={key} id={key} /> : <Overview />;
}

function Overview() {
  const [, setParams] = useSearchParams();
  const games = useGames((s) => s.games);
  const [targets, setTargets] = useState<ModTargetInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!isTauri()) return setTargets([]);
    try {
      setTargets(await api.modsTargets());
      setError(null);
    } catch (e) {
      setError(errorText(e));
    }
  }, []);

  useEffect(() => {
    void load();
    if (!isTauri()) return;
    const un = listen("mods://changed", () => void load());
    return () => void un.then((f) => f());
  }, [load]);

  const total = useMemo(() => (targets ?? []).reduce((n, x) => n + x.count, 0), [targets]);
  const own = (targets ?? []).filter((x) => x.custom);
  const candidates = games.filter((g) => g.parentId == null && !(targets ?? []).some((x) => x.gameId === g.id));

  async function addFolder(gameId: number) {
    const path = await openDialog({ title: t("Mod-Ordner des Spiels wählen"), directory: true, multiple: false });
    if (typeof path !== "string") return;
    try {
      await api.modsSetCustom(gameId, path);
      await load();
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  return (
    <>
      <PageHeader
        eyebrow={t("Bibliothek")}
        title={t("Mod Manager")}
        description={total ? t("{mods} Mods in {games} Mod-Ordnern", { mods: total, games: targets!.length }) : t("Mods installieren, ordnen und sichern.")}
      />
      {error ? (
        <EmptyState icon={<ShieldAlert />} title={t("Mod-Ordner konnten nicht gelesen werden")} text={error} />
      ) : !targets ? (
        <div className="dc-modgames">{Array.from({ length: 4 }, (_, i) => <div key={i} className="dc-modgame dc-modgame--wait" />)}</div>
      ) : targets.length === 0 ? (
        <EmptyState
          icon={<Puzzle />}
          title={t("Noch kein Spiel mit Mods gefunden")}
          text={t("DARKCORE erkennt den Landwirtschafts-Simulator, Minecraft-Instanzen und einige weitere Spiele von selbst. Für andere Spiele gibst du unten den Mod-Ordner an.")}
        />
      ) : (
        <div className="dc-modgames">
          {targets.map((x) => {
            const game = games.find((g) => g.id === x.gameId);
            return (
              <button key={x.key} className="dc-modgame" onClick={() => setParams({ spiel: x.key })}>
                <GameCover name={x.name} coverPath={game ? coverOf(game, games) : null} className="dc-modgame__cover" />
                <div className="dc-modgame__main">
                  <h3>{x.name}</h3>
                  <p>
                    {[loaderName(x.loader), x.adapter !== "farming" && x.gameVersion, x.managedBy && t("aus {name}", { name: x.managedBy })].filter(Boolean).join(" · ") || (x.custom ? t("Eigener Mod-Ordner") : t("Mod-Ordner"))}
                  </p>
                  <p className="dc-modgame__count">
                    <Package /> {x.exists ? t("{on} von {n} aktiv", { on: x.enabled, n: x.count }) : t("Noch keine Mods")}
                    {x.size > 0 && ` · ${formatBytes(x.size)}`}
                  </p>
                  {x.profile && <span className="dc-chip">{t("Profil: {name}", { name: x.profile })}</span>}
                  {x.sure > 0 && (
                    <span className="dc-modgame__warn">
                      <ShieldAlert /> {tp(x.sure, "{n} Konflikt", "{n} Konflikte")}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      <div className="dc-modcards">
        <Card title={t("Anderes Spiel hinzufügen")} icon={<FolderPlus />}>
          <p className="dc-text-secondary">{t("Hat ein Spiel einen gewöhnlichen Mod-Ordner, kannst du ihn hier angeben. DARKCORE liest darin Dateien und Ordner. Namen und Versionen kennt es nur, wenn die Mods sie selbst angeben.")}</p>
          <select className="dc-input" value="" aria-label={t("Spiel wählen")} disabled={!candidates.length} onChange={(e) => void addFolder(Number(e.target.value))}>
            <option value="">{t("Spiel wählen …")}</option>
            {candidates.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
          {own.length > 0 && (
            <ul className="dc-modown">
              {own.map((x) => (
                <li key={x.key}>
                  <b>{x.name}</b> <span title={x.dir}>{x.dir}</span>
                  <Button size="sm" variant="ghost" title={t("Die Mods selbst bleiben unverändert")} onClick={() => void api.modsSetCustom(x.gameId!, null).then(load).catch((e) => toast.error(errorText(e)))}>
                    {t("Entfernen")}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <SettingsCard />
      </div>
      <Backups />
    </>
  );
}

function SettingsCard() {
  const set = useSettings((s) => s.set);
  const auto = useSetting("mods.autoBackup", "1") !== "0";
  const updates = useSetting("mods.autoUpdates", "0") === "1";
  const dir = useSetting("mods.backupDir");

  async function choose() {
    const path = await openDialog({ title: t("Ordner für Mod-Backups wählen"), directory: true, multiple: false });
    if (typeof path === "string") await set("mods.backupDir", path);
  }

  return (
    <Card title={t("Einstellungen")} icon={<Archive />}>
      <div className="dc-modset">
        <Toggle checked={auto} onChange={(v) => void set("mods.autoBackup", v ? "1" : "0")} label={t("Vor dem Ersetzen oder Entfernen automatisch sichern")} />
        <Toggle checked={updates} onChange={(v) => void set("mods.autoUpdates", v ? "1" : "0")} label={t("Einmal am Tag bei Modrinth nach Updates sehen")} />
        <p className="dc-text-secondary">{t("DARKCORE sagt dann nur Bescheid. Installiert wird ein Update erst, wenn du es anklickst.")}</p>
        <div className="dc-modset__dir">
          <HardDriveDownload />
          <span title={dir}>{dir || t("Backups liegen im Datenordner von DARKCORE")}</span>
          <Button size="sm" variant="secondary" onClick={() => void choose()} disabled={!isTauri()}>
            {t("Ändern")}
          </Button>
          {dir && (
            <Button size="sm" variant="ghost" onClick={() => void set("mods.backupDir", "")}>
              {t("Standard")}
            </Button>
          )}
          <button className="dc-iconbtn dc-iconbtn--boxed" title={t("Backup-Ordner öffnen")} aria-label={t("Backup-Ordner öffnen")} onClick={() => void api.modsOpenFolder("backups").catch((e) => toast.error(errorText(e)))}>
            <FolderOpen />
          </button>
        </div>
        {dir && <p className="dc-text-secondary">{t("Ältere Backups bleiben im bisherigen Ordner. Verschiebe sie selbst, wenn du sie hier sehen willst.")}</p>}
      </div>
    </Card>
  );
}
