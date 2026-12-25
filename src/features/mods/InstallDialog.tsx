// Vorschau vor dem Installieren: Was kommt neu dazu, was wird ersetzt, was fehlt?
import { useEffect, useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { Button, Modal } from "../../components/ui";
import { formatBytes } from "../../lib/format";
import type { ModIncoming, ModPreview, ModTarget } from "../../lib/types";
import { t, tp } from "../../lib/i18n";
import { nameOf } from "./list";

const label = (i: ModIncoming): string => {
  const v = { old: i.installedVersion || "?", next: i.meta.version || "?" };
  switch (i.status) {
    case "new":
      return t("Neu");
    case "update":
      return t("Update: {old} → {next}", v);
    case "older":
      return t("Ältere Version: {old} → {next}", v);
    case "same":
      return t("Gleiche Version, wird ersetzt");
    default:
      return t("Ersetzt eine vorhandene Datei");
  }
};

interface Props {
  preview: ModPreview | null;
  target: ModTarget;
  busy: boolean;
  progress: { done: number; total: number } | null;
  onClose: () => void;
  onInstall: (files: string[]) => Promise<void>;
}

export function InstallDialog({ preview, target, busy, progress, onClose, onInstall }: Props) {
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  // Ältere Versionen sind nicht vorausgewählt – die würden etwas verschlechtern
  useEffect(() => setChosen(new Set(preview?.items.filter((i) => i.status !== "older").map((i) => i.file))), [preview]);
  if (!preview) return null;
  const list = preview.items.filter((i) => chosen.has(i.file));
  const replaced = list.reduce((n, i) => n + i.replaces.length, 0);

  return (
    <Modal
      open
      title={t("Mods installieren")}
      onClose={() => !busy && onClose()}
      width={760}
      footer={
        <>
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            {t("Abbrechen")}
          </Button>
          <Button disabled={busy || !list.length} icon={busy ? <Loader2 className="dc-spin" /> : undefined} onClick={() => void onInstall([...chosen])}>
            {busy && progress?.total ? `${Math.round((progress.done / progress.total) * 100)} %` : t("{n} installieren", { n: list.length })}
          </Button>
        </>
      }
    >
      <p className="dc-text-secondary">
        {t("Ziel: {name}", { name: target.name })} · <span className="dc-mono">{target.dir}</span>
      </p>
      {preview.items.length > 0 && (
        <ul className="dc-incoming">
          {preview.items.map((i) => (
            <li key={i.file}>
              <label>
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={chosen.has(i.file)}
                  onChange={() =>
                    setChosen((s) => {
                      const next = new Set(s);
                      if (!next.delete(i.file)) next.add(i.file);
                      return next;
                    })
                  }
                />
                <span>
                  <b>{nameOf(i)}</b>
                  <small>
                    {i.file} · {formatBytes(i.size)}
                  </small>
                </span>
                <em className={i.status === "new" ? "is-new" : i.status === "older" ? "is-warn" : undefined}>{label(i)}</em>
              </label>
              {i.notes.map((n) => (
                <p key={n}>
                  <AlertTriangle /> {n}
                </p>
              ))}
            </li>
          ))}
        </ul>
      )}
      {preview.failed.length > 0 && (
        <>
          <h4 className="dc-scan__head">{t("Nicht installierbar")}</h4>
          <ul className="dc-incoming">
            {preview.failed.map(([name, reason]) => (
              <li key={name}>
                <b>{name}</b>
                <p>
                  <AlertTriangle /> {reason}
                </p>
              </li>
            ))}
          </ul>
        </>
      )}
      {replaced > 0 && <p className="dc-modnote">{tp(replaced, "{n} vorhandene Datei wird ersetzt. Ist die automatische Sicherung an, wird sie vorher gesichert.", "{n} vorhandene Dateien werden ersetzt. Ist die automatische Sicherung an, werden sie vorher gesichert.")}</p>}
    </Modal>
  );
}
