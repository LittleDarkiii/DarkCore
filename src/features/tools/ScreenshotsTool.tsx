// Screenshot-Verwaltung: neueste Screenshots aus Windows, Xbox Game Bar, Steam und eigenen Ordnern.
import { useCallback, useEffect, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { ChevronLeft, ChevronRight, ExternalLink, FolderOpen, FolderPlus, Gamepad2, Image, RefreshCw, X } from "lucide-react";
import { Button, Card, EmptyState, Modal } from "../../components/ui";
import { api, fileUrl, isTauri } from "../../lib/api";
import { errorText, formatBytes, formatDateTime } from "../../lib/format";
import { toast } from "../../lib/store/toasts";
import type { Screenshot, ScreenshotGame, ScreenshotSource } from "../../lib/types";
import { t } from "../../lib/i18n";

const PAGE = 48;

export function ScreenshotsTool() {
  const [sources, setSources] = useState<ScreenshotSource[]>([]);
  const [filter, setFilter] = useState<string | null>(null);
  const [app, setApp] = useState<number | null>(null);
  const [games, setGames] = useState<ScreenshotGame[]>([]);
  const [shots, setShots] = useState<Screenshot[] | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [viewing, setViewing] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (!isTauri()) return;
    try {
      const [src, list] = await Promise.all([api.screenshotSources(), api.listScreenshots(filter ?? undefined, limit + 1, app ?? undefined)]);
      setSources(src);
      setShots(list);
    } catch (e) {
      toast.error(errorText(e));
    }
  }, [filter, limit, app]);

  // „/tools?view=screenshots“ (z. B. per Startbefehl): zur Galerie scrollen, sie steht ganz unten.
  // Kurz warten, weil beim Seitenwechsel erst nach oben gescrollt wird; nach dem Laden noch einmal.
  const [params] = useSearchParams();
  const { key } = useLocation();
  const wanted = params.get("view") === "screenshots";
  const loaded = shots != null;
  useEffect(() => {
    if (!wanted) return;
    const timer = setTimeout(() => document.querySelector(".dc-tools__shots")?.scrollIntoView({ block: "start" }), 120);
    return () => clearTimeout(timer);
  }, [wanted, loaded, key]);

  // Steam-Spiele für den Spielfilter (nur beim Öffnen und Aktualisieren – der Ordner kann groß sein)
  const loadGames = useCallback(() => {
    if (isTauri()) api.screenshotGames().then(setGames).catch(() => setGames([]));
  }, []);

  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => loadGames(), [loadGames]);

  async function addFolder() {
    const path = await openDialog({ title: t("Screenshot-Ordner hinzufügen"), directory: true, multiple: false });
    if (typeof path !== "string") return;
    try {
      setSources(await api.addScreenshotFolder(path));
      void load();
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  async function removeFolder(path: string) {
    try {
      setSources(await api.removeScreenshotFolder(path));
      setFilter(null);
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  const visible = shots?.slice(0, limit) ?? [];
  const hasMore = (shots?.length ?? 0) > limit;

  return (
    <Card
      title={t("Screenshots")}
      icon={<Image />}
      className="dc-tools__shots"
      action={
        <div className="dc-row-gap">
          <button
            className="dc-iconbtn"
            title={t("Aktualisieren")}
            onClick={() => {
              void load();
              loadGames();
            }}
          >
            <RefreshCw />
          </button>
          <Button size="sm" variant="secondary" icon={<FolderPlus />} onClick={() => void addFolder()} disabled={!isTauri()}>
            {t("Ordner hinzufügen")}</Button>
        </div>
      }
    >
      <div className="dc-shots__filters">
        <button
          className={filter == null ? "dc-filterbtn is-on" : "dc-filterbtn"}
          onClick={() => {
            setFilter(null);
            setLimit(PAGE);
          }}
        >
          {t("Alle")}</button>
        {sources.map((s) => (
          <span key={s.id} className="dc-shots__source">
            <button
              className={filter === s.id ? "dc-filterbtn is-on" : "dc-filterbtn"}
              title={s.path}
              onClick={() => {
                setFilter(s.id);
                setLimit(PAGE);
                // Spielfilter gibt es nur für Steam
                if (s.kind !== "steam") setApp(null);
              }}
            >
              {s.name}
            </button>
            {s.kind === "custom" && (
              <button className="dc-shots__remove" title={t("Ordner entfernen")} onClick={() => void removeFolder(s.path)}>
                <X />
              </button>
            )}
          </span>
        ))}
        {games.length > 0 && (filter == null || sources.find((s) => s.id === filter)?.kind === "steam") && (
          <label className="dc-shots__game" title={t("Nur Steam-Screenshots (F12) sind einem Spiel zugeordnet")}>
            <Gamepad2 />
            <select
              className="dc-input"
              value={app ?? ""}
              aria-label={t("Spiel")}
              onChange={(e) => {
                setApp(e.target.value ? Number(e.target.value) : null);
                setLimit(PAGE);
              }}
            >
              <option value="">{t("Alle Spiele")}</option>
              {games.map((g) => (
                <option key={g.appId} value={g.appId}>
                  {g.name} ({g.count})
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {shots && visible.length === 0 ? (
        <EmptyState
          compact
          icon={<Image />}
          title={t("Keine Screenshots gefunden")}
          text={t("Mit Win + Druck (Windows), Win + Alt + Druck (Xbox Game Bar) oder F12 (Steam) erstellte Screenshots erscheinen hier automatisch.")}
        />
      ) : (
        <>
          <div className="dc-shots">
            {visible.map((s, i) => (
              <button key={s.path} className="dc-shot" onClick={() => setViewing(i)} title={s.name}>
                <img src={fileUrl(s.path)} alt="" loading="lazy" decoding="async" draggable={false} />
              </button>
            ))}
          </div>
          {hasMore && (
            <div className="dc-shots__more">
              <Button size="sm" variant="secondary" onClick={() => setLimit((l) => l + PAGE)}>
                {t("Mehr anzeigen")}</Button>
            </div>
          )}
        </>
      )}

      <Lightbox shots={visible} index={viewing} onIndex={setViewing} />
    </Card>
  );
}

function Lightbox({ shots, index, onIndex }: { shots: Screenshot[]; index: number | null; onIndex: (i: number | null) => void }) {
  const shot = index != null ? shots[index] : null;

  useEffect(() => {
    if (index == null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" && index < shots.length - 1) onIndex(index + 1);
      if (e.key === "ArrowLeft" && index > 0) onIndex(index - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, shots.length, onIndex]);

  const act = async (fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (e) {
      toast.error(errorText(e));
    }
  };

  return (
    <Modal open={shot != null} title={shot?.name ?? ""} onClose={() => onIndex(null)} width={1100}>
      {shot && (
        <div className="dc-lightbox">
          <div className="dc-lightbox__stage">
            <button className="dc-lightbox__nav" disabled={index === 0} onClick={() => onIndex(index! - 1)} aria-label={t("Vorheriges")}>
              <ChevronLeft />
            </button>
            <img src={fileUrl(shot.path)} alt={shot.name} />
            <button
              className="dc-lightbox__nav"
              disabled={index === shots.length - 1}
              onClick={() => onIndex(index! + 1)}
              aria-label={t("Nächstes")}
            >
              <ChevronRight />
            </button>
          </div>
          <div className="dc-lightbox__bar">
            <span>
              {formatDateTime(new Date(shot.modified).toISOString())} · {formatBytes(shot.size)}
            </span>
            <div className="dc-row-gap">
              <Button size="sm" variant="secondary" icon={<FolderOpen />} onClick={() => void act(() => api.revealScreenshot(shot.path))}>
                {t("Im Ordner zeigen")}</Button>
              <Button size="sm" icon={<ExternalLink />} onClick={() => void act(() => api.openScreenshot(shot.path))}>
                {t("Öffnen")}</Button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
