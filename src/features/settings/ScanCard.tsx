// Einstellungen → Automatische Spieleerkennung: an/aus, Ordner, letzte und nächste Suche.
import { useEffect, useState } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { FolderPlus, Loader2, Radar, X } from "lucide-react";
import { Link } from "react-router-dom";
import { Button, Card, Toggle } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { errorText, formatDateTime } from "../../lib/format";
import { useScan } from "../../lib/store/scan";
import { useSettings } from "../../lib/store/settings";
import { toast } from "../../lib/store/toasts";
import { t, tp } from "../../lib/i18n";

const at = (secs: number | null) => (secs ? formatDateTime(new Date(secs * 1000).toISOString()) : "—");

export function ScanCard() {
  const { status, load, scanNow } = useScan();
  const set = useSettings((s) => s.set);
  const [folders, setFolders] = useState<string[]>([]);

  useEffect(() => {
    if (!isTauri()) return;
    void load();
    api.getScanFolders().then(setFolders).catch(() => undefined);
  }, [load]);

  const change = async (key: string, on: boolean) => {
    await set(key, on ? "1" : "0");
    await load();
  };

  async function saveFolders(next: string[]) {
    try {
      setFolders(await api.setScanFolders(next));
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  async function addFolder() {
    const path = await openDialog({ title: t("Spiele-Ordner wählen (z. B. D:\\Spiele)"), directory: true, multiple: false });
    if (typeof path === "string") await saveFolders([...folders, path]);
  }

  const r = status?.report;
  const result = !r
    ? t("Noch keine Suche")
    : r.error
      ? t("Fehlgeschlagen: {error}", { error: r.error })
      : [
          tp(r.found, "{n} Spiel gefunden", "{n} Spiele gefunden"),
          r.added.length > 0 && t("{n} hinzugefügt", { n: r.added.length }),
          r.waiting.length > 0 && t("{n} neu entdeckt", { n: r.waiting.length }),
          r.moved.length > 0 && tp(r.moved.length, "{n} Pfad angepasst", "{n} Pfade angepasst"),
        ]
          .filter(Boolean)
          .join(" · ");

  return (
    <Card
      title={t("Automatische Spieleerkennung")}
      icon={<Radar />}
      className="dc-settings__wide"
      action={
        <Button size="sm" variant="secondary" icon={status?.running ? <Loader2 className="dc-spin" /> : <Radar />} disabled={!status || status.running} onClick={() => void scanNow()}>
          {status?.running ? t("Sucht …") : t("Jetzt suchen")}
        </Button>
      }
    >
      <p className="dc-text-secondary">{t("DARKCORE vergleicht alle 3 Stunden deine Launcher und Spiele-Ordner mit der Bibliothek, solange es läuft, auch im Hintergrund. Während du spielst, wartet die Suche.")}</p>
      <div className="dc-scanset__toggles">
        <Toggle checked={status?.enabled ?? true} disabled={!status} onChange={(v) => void change("scan.auto", v)} label={t("Automatisch nach neuen Spielen suchen")} />
        <Toggle checked={status?.autoAdd ?? false} disabled={!status?.enabled} onChange={(v) => void change("scan.autoAdd", v)} label={t("Neue Spiele sofort zur Bibliothek hinzufügen")} />
        <p className="dc-text-secondary">{status?.autoAdd ? t("Programme aus der Windows-Liste musst du trotzdem bestätigen, weil dort nicht nur Spiele stehen.") : t("Neue Spiele erscheinen zuerst unter „Neue Entdeckungen“ und warten auf dein Okay.")}</p>
      </div>
      <dl className="dc-kv dc-scanset__facts">
        <dt>{t("Abstand")}</dt>
        <dd>{t("Alle 3 Stunden")}</dd>
        <dt>{t("Letzte Suche")}</dt>
        <dd>{at(status?.last ?? null)}</dd>
        <dt>{t("Nächste Suche")}</dt>
        <dd>{status?.enabled ? at(status.next) : t("Ausgeschaltet")}</dd>
        <dt>{t("Ergebnis")}</dt>
        <dd>{result}</dd>
      </dl>
      {(status?.waiting ?? 0) > 0 && (
        <p>
          <Link to="/games?view=found">{tp(status!.waiting, "{n} Spiel wartet auf deine Entscheidung", "{n} Spiele warten auf deine Entscheidung")}</Link>
        </p>
      )}
      <div className="dc-scan__folders">
        <span className="dc-scan__folders-label">{t("Spiele-Ordner:")}</span>
        {folders.map((f) => (
          <span key={f} className="dc-chip dc-scan__folder" title={f}>
            {f}
            <button title={t("Ordner entfernen")} aria-label={t("{f} entfernen", { f })} onClick={() => void saveFolders(folders.filter((x) => x !== f))}>
              <X />
            </button>
          </span>
        ))}
        <Button size="sm" variant="secondary" icon={<FolderPlus />} onClick={() => void addFolder()} disabled={!isTauri() || folders.length >= 20}>
          {t("Ordner hinzufügen")}
        </Button>
      </div>
      <p className="dc-text-secondary">{t("Steam, Epic Games, GOG und die anderen Launcher findet DARKCORE selbst, auf allen Laufwerken. Hier trägst du nur eigene Ordner ein. Ein Ordner auf einem abgezogenen Laufwerk gilt nicht als gelöscht.")}</p>
    </Card>
  );
}
