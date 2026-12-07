// Einstellungen → Datensicherung: Backups erstellen, exportieren, wiederherstellen.
import { useCallback, useEffect, useState } from "react";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { Archive, Download, FolderOpen, Loader2, Plus, RotateCcw, Trash2, Upload } from "lucide-react";
import { Button, Card, ConfirmDialog, Modal, Toggle } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { errorText, formatBytes, formatDateTime } from "../../lib/format";
import { useSetting, useSettings } from "../../lib/store/settings";
import { toast } from "../../lib/store/toasts";
import type { BackupInfo, BackupManifest } from "../../lib/types";
import { t } from "../../lib/i18n";

const KIND_LABEL = { manual: t("Manuell"), auto: t("Automatisch"), safety: t("Vor Wiederherstellung"), update: t("Vor Update") };

export function BackupCard() {
  const [backups, setBackups] = useState<BackupInfo[]>([]);
  const [creating, setCreating] = useState(false);
  const [toRestore, setToRestore] = useState<{ source: string; manifest: BackupManifest } | null>(null);
  const [toDelete, setToDelete] = useState<BackupInfo | null>(null);
  const [restartReady, setRestartReady] = useState(false);
  const auto = useSetting("backup.auto", "1") !== "0";
  const setSetting = useSettings((s) => s.set);

  const load = useCallback(async () => {
    if (!isTauri()) return;
    try {
      setBackups(await api.listBackups());
    } catch (e) {
      toast.error(errorText(e));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function create() {
    setCreating(true);
    try {
      const b = await api.createBackup();
      toast.success(t("Backup erstellt ({size})", { size: formatBytes(b.size) }));
      void load();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setCreating(false);
    }
  }

  async function exportBackup(b: BackupInfo) {
    const target = await saveDialog({ title: t("Backup speichern unter"), defaultPath: b.fileName, filters: [{ name: "DARKCORE-Backup", extensions: ["zip"] }] });
    if (!target) return;
    try {
      await api.exportBackup(b.fileName, target);
      toast.success(t("Backup gespeichert"));
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  async function restoreFromFile() {
    const path = await openDialog({ title: t("Backup wählen"), multiple: false, filters: [{ name: "DARKCORE-Backup", extensions: ["zip"] }] });
    if (typeof path !== "string") return;
    try {
      setToRestore({ source: path, manifest: await api.inspectBackup(path) });
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  async function confirmRestore() {
    if (!toRestore) return;
    try {
      await api.restoreBackup(toRestore.source);
      setToRestore(null);
      setRestartReady(true);
      void load();
    } catch (e) {
      toast.error(errorText(e));
      setToRestore(null);
    }
  }

  async function remove() {
    if (!toDelete) return;
    try {
      await api.deleteBackup(toDelete.fileName);
      void load();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setToDelete(null);
    }
  }

  return (
    <Card
      title={t("Datensicherung")}
      icon={<Archive />}
      className="dc-settings__wide"
      action={
        <div className="dc-row-gap">
          <button className="dc-iconbtn" title={t("Backup-Ordner öffnen")} onClick={() => void api.openBackupFolder().catch((e) => toast.error(errorText(e)))}>
            <FolderOpen />
          </button>
          <Button size="sm" variant="secondary" icon={<Upload />} onClick={() => void restoreFromFile()} disabled={!isTauri()}>
            {t("Aus Datei wiederherstellen")}</Button>
          <Button size="sm" icon={creating ? <Loader2 className="dc-spin" /> : <Plus />} onClick={() => void create()} disabled={creating || !isTauri()}>
            {t("Backup erstellen")}</Button>
        </div>
      }
    >
      <p className="dc-muted">
        {t("Ein Backup enthält deine komplette Bibliothek, Spielzeiten, Notizen, Einstellungen, Layouts, Verläufe und Cover als eine ZIP-Datei. Speichere wichtige Backups zusätzlich an einem anderen Ort (USB-Stick, Cloud-Ordner).")}</p>
      <Toggle
        checked={auto}
        onChange={(v) => void setSetting("backup.auto", v ? "1" : "0")}
        label={t("Täglich automatisch sichern (die letzten 7 automatischen Backups werden aufbewahrt)")}
      />

      {backups.length === 0 ? (
        <p className="dc-muted">{t("Noch keine Backups vorhanden.")}</p>
      ) : (
        <table className="dc-table">
          <thead>
            <tr>
              <th>{t("Erstellt")}</th>
              <th>{t("Art")}</th>
              <th>{t("Inhalt")}</th>
              <th>{t("Größe")}</th>
              <th aria-label={t("Aktionen")} />
            </tr>
          </thead>
          <tbody>
            {backups.map((b) => (
              <tr key={b.fileName}>
                <td>{formatDateTime(b.createdAt)}</td>
                <td>
                  <span className="dc-chip">{KIND_LABEL[b.kind] ?? b.kind}</span>
                </td>
                <td className="dc-table__muted">
                  {t("{games} Spiele · {sessions} Sitzungen · v{appVersion}", { games: b.games, sessions: b.sessions, appVersion: b.appVersion })}
                </td>
                <td className="dc-table__num">{formatBytes(b.size)}</td>
                <td className="dc-table__actions dc-backup__actions">
                  <button className="dc-iconbtn" title={t("Wiederherstellen")} onClick={() => setToRestore({ source: b.fileName, manifest: b })}>
                    <RotateCcw />
                  </button>
                  <button className="dc-iconbtn" title={t("Speichern unter …")} onClick={() => void exportBackup(b)}>
                    <Download />
                  </button>
                  <button className="dc-iconbtn" title={t("Löschen")} onClick={() => setToDelete(b)}>
                    <Trash2 />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <ConfirmDialog
        open={toRestore != null}
        title={t("Backup wiederherstellen?")}
        confirmLabel={t("Wiederherstellen")}
        message={
          toRestore
            ? t("Stand vom {createdAt} mit {games} Spielen und {sessions} Sitzungen. Deine aktuellen Daten werden dadurch ersetzt – vorher sichert DARKCORE sie automatisch als „Vor Wiederherstellung“-Backup. Danach ist ein Neustart nötig.", { createdAt: formatDateTime(toRestore.manifest.createdAt), games: toRestore.manifest.games, sessions: toRestore.manifest.sessions })
            : ""
        }
        onConfirm={confirmRestore}
        onClose={() => setToRestore(null)}
      />
      <ConfirmDialog
        open={toDelete != null}
        title={t("Backup löschen?")}
        message={toDelete ? t("{fileName} wird endgültig gelöscht.", { fileName: toDelete.fileName }) : ""}
        onConfirm={remove}
        onClose={() => setToDelete(null)}
      />
      <Modal
        open={restartReady}
        title={t("Bereit zur Wiederherstellung")}
        onClose={() => {
          void api.cancelRestore();
          setRestartReady(false);
          toast.info(t("Wiederherstellung abgebrochen"));
        }}
        width={460}
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                void api.cancelRestore();
                setRestartReady(false);
                toast.info(t("Wiederherstellung abgebrochen"));
              }}
            >
              {t("Abbrechen")}</Button>
            <Button onClick={() => void api.restartApp()}>{t("Jetzt neu starten")}</Button>
          </>
        }
      >
        <p className="dc-muted">
          {t("Das Backup wurde geprüft und ist bereit. Beim Neustart übernimmt DARKCORE die Daten. Dein bisheriger Stand ist als „Vor Wiederherstellung“-Backup gesichert.")}</p>
      </Modal>
    </Card>
  );
}
