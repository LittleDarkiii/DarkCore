// Mod-Backups: erstellen, umbenennen, löschen, ganz oder teilweise zurückholen.
import { useCallback, useEffect, useState } from "react";
import { Archive, Loader2, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { Button, Card, ConfirmDialog, EmptyState, Field, Modal } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { errorText, formatBytes, formatDateTime } from "../../lib/format";
import { toast } from "../../lib/store/toasts";
import type { ModBackup, ModBackupAction, ModBackups, ModItem, ModProfile, ModTarget } from "../../lib/types";
import { t, tp } from "../../lib/i18n";

const KIND: Record<ModBackup["kind"], string> = { manual: t("Von Hand"), auto: t("Automatisch"), profile: t("Profil") };

interface Props {
  /** Ohne Spiel: alle Backups, nur ansehen, umbenennen und löschen */
  target?: ModTarget;
  mods?: ModItem[];
  profiles?: ModProfile[];
  locked?: boolean;
  onRestored?: () => Promise<void>;
}

export function Backups({ target, mods = [], profiles = [], locked, onRestored }: Props) {
  const [data, setData] = useState<ModBackups | null>(null);
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState<{ label: string; what: string } | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; label: string } | null>(null);
  const [deleting, setDeleting] = useState<ModBackup | null>(null);
  const [restoring, setRestoring] = useState<{ backup: ModBackup; files: Set<string> } | null>(null);

  const load = useCallback(async () => {
    if (!isTauri()) return setData({ dir: "", items: [] });
    try {
      setData(await api.modsBackups());
    } catch (e) {
      toast.error(errorText(e));
    }
  }, []);
  useEffect(() => void load(), [load]);

  async function act(action: ModBackupAction, done: string): Promise<boolean> {
    setBusy(true);
    try {
      setData(await api.modsBackup(action));
      toast.success(done);
      return true;
    } catch (e) {
      toast.error(errorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const list = (data?.items ?? []).filter((b) => !target || b.target === target.key);
  // In der Übersicht nur zeigen, wenn es etwas zu zeigen gibt
  if (!target && !list.length) return null;

  const create = target && (
    <Button size="sm" icon={busy ? <Loader2 className="dc-spin" /> : <Archive />} disabled={busy || locked || !mods.length} onClick={() => setCreating({ label: "", what: "all" })}>
      {t("Backup erstellen")}
    </Button>
  );

  return (
    <Card title={target ? t("Backups") : t("Alle Mod-Backups")} icon={<Archive />} action={create}>
      {list.length === 0 ? (
        <EmptyState compact icon={<Archive />} title={t("Noch keine Backups")} text={t("Sichere alle Mods oder nur ein Profil. Vor dem Ersetzen und Entfernen sichert DARKCORE von selbst, wenn du das nicht abschaltest.")} />
      ) : (
        <ul className="dc-found">
          {list.map((b) => (
            <li key={b.id}>
              <div className="dc-found__main">
                <b>{b.label || formatDateTime(b.createdAt)}</b>
                <span>{[target ? null : b.game, formatDateTime(b.createdAt), tp(b.mods.length, "{n} Mod", "{n} Mods"), formatBytes(b.size)].filter(Boolean).join(" · ")}</span>
              </div>
              <span className="dc-chip">{KIND[b.kind]}</span>
              <div className="dc-row-gap">
                {target && (
                  <Button size="sm" variant="secondary" icon={<RotateCcw />} disabled={busy || locked} onClick={() => setRestoring({ backup: b, files: new Set(b.mods.map((m) => m.file)) })}>
                    {t("Zurückholen")}
                  </Button>
                )}
                <button className="dc-iconbtn dc-iconbtn--boxed" title={t("Umbenennen")} aria-label={t("Umbenennen")} onClick={() => setRenaming({ id: b.id, label: b.label })}>
                  <Pencil />
                </button>
                <button className="dc-iconbtn dc-iconbtn--boxed" title={t("Löschen")} aria-label={t("Löschen")} disabled={busy} onClick={() => setDeleting(b)}>
                  <Trash2 />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Modal
        open={creating != null}
        title={t("Backup erstellen")}
        onClose={() => !busy && setCreating(null)}
        width={480}
        footer={
          <>
            <Button variant="ghost" disabled={busy} onClick={() => setCreating(null)}>
              {t("Abbrechen")}
            </Button>
            <Button
              disabled={busy}
              icon={busy ? <Loader2 className="dc-spin" /> : undefined}
              onClick={() => void act({ type: "create", key: target!.key, label: creating!.label.trim(), files: [], profile: creating!.what === "all" ? null : Number(creating!.what) }, t("Backup erstellt")).then((ok) => ok && setCreating(null))}
            >
              {t("Sichern")}
            </Button>
          </>
        }
      >
        <div className="dc-modset">
          <Field label={t("Name")} hint={t("Leer lassen, dann zählt das Datum.")}>
            <input className="dc-input" autoFocus maxLength={80} value={creating?.label ?? ""} onChange={(e) => setCreating((c) => c && { ...c, label: e.target.value })} />
          </Field>
          <Field label={t("Umfang")}>
            <select className="dc-input" value={creating?.what ?? "all"} onChange={(e) => setCreating((c) => c && { ...c, what: e.target.value })}>
              <option value="all">{t("Alle Mods ({n}, {size})", { n: mods.length, size: formatBytes(mods.reduce((n, m) => n + m.size, 0)) })}</option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {t("Profil: {name}", { name: p.name })}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </Modal>

      <Modal
        open={renaming != null}
        title={t("Backup umbenennen")}
        onClose={() => setRenaming(null)}
        width={440}
        footer={
          <>
            <Button variant="ghost" onClick={() => setRenaming(null)}>
              {t("Abbrechen")}
            </Button>
            <Button onClick={() => void act({ type: "rename", id: renaming!.id, label: renaming!.label.trim() }, t("Gespeichert")).then((ok) => ok && setRenaming(null))}>{t("Speichern")}</Button>
          </>
        }
      >
        <input className="dc-input" autoFocus aria-label={t("Name")} maxLength={80} value={renaming?.label ?? ""} onChange={(e) => setRenaming((r) => r && { ...r, label: e.target.value })} />
      </Modal>

      <Modal
        open={restoring != null}
        title={t("Mods zurückholen")}
        onClose={() => !busy && setRestoring(null)}
        width={600}
        footer={
          <>
            <Button variant="ghost" disabled={busy} onClick={() => setRestoring(null)}>
              {t("Abbrechen")}
            </Button>
            <Button
              disabled={busy || !restoring?.files.size}
              icon={busy ? <Loader2 className="dc-spin" /> : undefined}
              onClick={() =>
                void act({ type: "restore", key: target!.key, id: restoring!.backup.id, files: [...restoring!.files] }, t("Mods zurückgeholt")).then(async (ok) => {
                  if (!ok) return;
                  setRestoring(null);
                  await onRestored?.();
                })
              }
            >
              {t("{n} zurückholen", { n: restoring?.files.size ?? 0 })}
            </Button>
          </>
        }
      >
        <p className="dc-text-secondary">{t("Gleichnamige Mods im Ordner werden durch die gesicherten ersetzt. Alle anderen bleiben, wie sie sind.")}</p>
        <ul className="dc-assign">
          {restoring?.backup.mods.map((m) => (
            <li key={m.file}>
              <label>
                <input
                  type="checkbox"
                  checked={restoring.files.has(m.file)}
                  onChange={() => {
                    const files = new Set(restoring.files);
                    if (!files.delete(m.file)) files.add(m.file);
                    setRestoring({ ...restoring, files });
                  }}
                />
                <span>{m.name || m.file}</span>
                <small>{[m.version, formatBytes(m.size)].filter(Boolean).join(" · ")}</small>
              </label>
            </li>
          ))}
        </ul>
      </Modal>

      <ConfirmDialog
        open={deleting != null}
        title={t("Backup löschen?")}
        message={t("Das Backup „{name}“ wird endgültig gelöscht. Deine installierten Mods bleiben, wie sie sind.", { name: deleting ? deleting.label || formatDateTime(deleting.createdAt) : "" })}
        onConfirm={async () => {
          await act({ type: "delete", id: deleting!.id }, t("Backup gelöscht"));
          setDeleting(null);
        }}
        onClose={() => setDeleting(null)}
      />
    </Card>
  );
}
