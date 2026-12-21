// Launcher – alle Gaming-Launcher an einem Ort: Status, Starten, Ordner, eigener Pfad.
import { useCallback, useEffect, useState } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { FolderOpen, Play, Radar, RefreshCw, Rocket, Settings2, Undo2 } from "lucide-react";
import { Button, EmptyState, PageHeader } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { errorText } from "../../lib/format";
import { toast } from "../../lib/store/toasts";
import type { LauncherInfo } from "../../lib/types";
import { ScanGamesDialog } from "../games/ScanGamesDialog";
import { PartnerLink } from "../games/PartnerCard";
import { partnersForLibrary } from "../games/partners";
import { useGames } from "../../lib/store/games";
import { useSettings } from "../../lib/store/settings";
import "./launchers.css";
import { t } from "../../lib/i18n";

/** Kurzzeichen statt Marken-Logos (keine geschützten Grafiken). */
const MONOGRAM: Record<string, string> = {
  steam: "ST",
  riot: "RC",
  epic: "EG",
  ubisoft: "UC",
  ea: "EA",
  battlenet: "BN",
  gog: "GG",
  rockstar: "RS",
  minecraft: "MC",
  curseforge: "CF",
  modrinth: "MR",
  lunar: "LC",
};

export function LaunchersPage() {
  const [launchers, setLaunchers] = useState<LauncherInfo[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [scanning, setScanning] = useState(false);

  const load = useCallback(async () => {
    if (!isTauri()) return;
    setLoading(true);
    try {
      setLaunchers(await api.listLaunchers());
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    // Status („läuft“) alle 10 s aktualisieren, solange die Seite offen und sichtbar ist
    const item = window.setInterval(() => !document.hidden && void load(), 10_000);
    return () => window.clearInterval(item);
  }, [load]);

  const installed = launchers?.filter((l) => l.installed) ?? [];
  const missing = launchers?.filter((l) => !l.installed) ?? [];

  return (
    <>
      <PageHeader
        eyebrow={t("Bibliothek")}
        title={t("Launcher")}
        description={t("Deine Gaming-Launcher an einem Ort. DARKCORE erkennt sie automatisch.")}
        actions={
          <>
            <Button variant="secondary" icon={<RefreshCw className={loading ? "dc-spin" : undefined} />} onClick={() => void load()}>
              {t("Aktualisieren")}</Button>
            <Button icon={<Radar />} onClick={() => setScanning(true)} disabled={!isTauri()}>
              {t("Spiele suchen")}</Button>
          </>
        }
      />

      {!isTauri() ? (
        <EmptyState icon={<Rocket />} title={t("Nur in der App verfügbar")} />
      ) : !launchers ? null : (
        <>
          <div className="dc-launchers">
            {installed.map((l) => (
              <LauncherCard key={l.id} launcher={l} onChanged={load} />
            ))}
          </div>
          {missing.length > 0 && (
            <>
              <h2 className="dc-launchers__heading">{t("Nicht gefunden")}</h2>
              <div className="dc-launchers dc-launchers--missing">
                {missing.map((l) => (
                  <LauncherCard key={l.id} launcher={l} onChanged={load} />
                ))}
              </div>
            </>
          )}
        </>
      )}

      <ScanGamesDialog open={scanning} onClose={() => setScanning(false)} />
    </>
  );
}

function LauncherCard({ launcher: l, onChanged }: { launcher: LauncherInfo; onChanged: () => Promise<void> }) {
  // Empfehlung für Riot-Spiele (RadTrack), nur wenn ein passendes Spiel in der Bibliothek ist
  const games = useGames((s) => s.games);
  const values = useSettings((s) => s.values);
  const riotPartner = l.id === "riot" ? partnersForLibrary(games, values)[0] : undefined;
  const run = async (fn: () => Promise<void>, ok?: string) => {
    try {
      await fn();
      if (ok) toast.success(ok);
    } catch (e) {
      toast.error(errorText(e));
    }
  };

  async function choosePath() {
    const path = await openDialog({
      title: t("{name}: Programmdatei wählen", { name: l.name }),
      multiple: false,
      filters: [{ name: t("Programme"), extensions: ["exe"] }],
    });
    if (typeof path !== "string") return;
    await run(() => api.setLauncherPath(l.id, path), "Pfad gespeichert");
    await onChanged();
  }

  return (
    <article className={l.running ? "dc-launcher is-running" : "dc-launcher"}>
      <div className="dc-launcher__head">
        <span className="dc-launcher__mono">{MONOGRAM[l.id] ?? "?"}</span>
        <div className="dc-launcher__title">
          <h3>{l.name}</h3>
          <span className={l.running ? "dc-launcher__state is-on" : "dc-launcher__state"}>
            {!l.installed ? t("Nicht installiert") : l.running ? t("Läuft") : t("Bereit")}
            {l.custom && " · eigener Pfad"}
          </span>
        </div>
      </div>
      {l.id === "riot" && riotPartner && <PartnerLink partner={riotPartner} />}
      {l.exePath && (
        <p className="dc-launcher__path" title={l.exePath}>
          {l.exePath}
        </p>
      )}
      <div className="dc-launcher__actions">
        {l.installed ? (
          <>
            <Button size="sm" icon={<Play />} onClick={() => void run(() => api.launchLauncher(l.id), t("{name} wird gestartet", { name: l.name }))}>
              {l.running ? t("Öffnen") : t("Starten")}
            </Button>
            <button className="dc-iconbtn" title={t("Ordner öffnen")} onClick={() => void run(() => api.openLauncherFolder(l.id))}>
              <FolderOpen />
            </button>
            <button className="dc-iconbtn" title={t("Anderen Pfad wählen")} onClick={() => void choosePath()}>
              <Settings2 />
            </button>
            {l.custom && (
              <button
                className="dc-iconbtn"
                title={t("Wieder automatisch erkennen")}
                onClick={() => void run(() => api.setLauncherPath(l.id, null)).then(onChanged)}
              >
                <Undo2 />
              </button>
            )}
          </>
        ) : (
          <Button size="sm" variant="secondary" icon={<Settings2 />} onClick={() => void choosePath()}>
            {t("Pfad festlegen")}</Button>
        )}
      </div>
    </article>
  );
}
