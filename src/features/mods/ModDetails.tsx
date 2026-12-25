// Alles über eine installierte Mod.
import { ExternalLink, Trash2 } from "lucide-react";
import { Button, Modal } from "../../components/ui";
import { api } from "../../lib/api";
import { errorText, formatBytes, formatDate, formatDateTime } from "../../lib/format";
import { toast } from "../../lib/store/toasts";
import type { ModIssue, ModItem } from "../../lib/types";
import { t } from "../../lib/i18n";
import { CATEGORY_LABEL, nameOf, SOURCE_LABEL } from "./list";

const KIND = { required: t("nötig"), optional: t("empfohlen"), breaks: t("verträgt sich nicht") };

export function ModDetails({ mod: m, mods, issues, locked, onClose, onRemove }: { mod: ModItem | null; mods: ModItem[]; issues: ModIssue[]; locked: boolean; onClose: () => void; onRemove: (file: string) => void }) {
  if (!m) return null;
  const found = issues.filter((i) => i.files.includes(m.file));
  const has = (id: string) => mods.find((x) => [x.meta.id, ...x.meta.provides].some((y) => y.toLowerCase() === id.toLowerCase()));
  return (
    <Modal
      open
      title={nameOf(m)}
      onClose={onClose}
      width={680}
      footer={
        <>
          <Button variant="ghost" icon={<Trash2 />} disabled={locked} onClick={() => onRemove(m.file)}>
            {t("Entfernen")}
          </Button>
          <Button onClick={onClose}>{t("Schließen")}</Button>
        </>
      }
    >
      {found.map((i, n) => (
        <p key={n} className={`dc-modnote ${i.level === "sure" ? "is-warn" : ""}`}>
          <b>{i.title}</b> {i.text}
        </p>
      ))}
      <p className="dc-moddetail__text">{m.meta.description || t("Die Mod bringt keine Beschreibung mit.")}</p>
      <dl className="dc-kv">
        <dt>{t("Version")}</dt>
        <dd>{m.meta.version || t("Nicht angegeben")}</dd>
        <dt>{t("Autor")}</dt>
        <dd>{m.meta.author || t("Nicht angegeben")}</dd>
        {m.meta.category && (
          <>
            <dt>{t("Art")}</dt>
            <dd>{CATEGORY_LABEL[m.meta.category]}</dd>
          </>
        )}
        <dt>{t("Zustand")}</dt>
        <dd>{m.enabled ? t("Aktiv") : t("Ausgeschaltet")}</dd>
        <dt>{t("Installiert")}</dt>
        <dd>{m.installedAt ? formatDateTime(m.installedAt) : t("Unbekannt, Datei vom {date}", { date: formatDate(new Date(m.modified * 1000).toISOString()) })}</dd>
        <dt>{t("Größe")}</dt>
        <dd>{formatBytes(m.size)}</dd>
        <dt>{t("Quelle")}</dt>
        <dd>
          {SOURCE_LABEL[m.source] ?? m.source}{" "}
          {m.url && (
            <button className="dc-linkbtn" onClick={() => void api.modsOpenUrl(m.url).catch((e) => toast.error(errorText(e)))}>
              <ExternalLink size={13} /> {t("Seite öffnen")}
            </button>
          )}
        </dd>
        {m.meta.loaders.length > 0 && (
          <>
            <dt>{t("Mod-Loader")}</dt>
            <dd>{m.meta.loaders.join(", ")}</dd>
          </>
        )}
        <dt>{t("Datei")}</dt>
        <dd className="dc-mono">{m.path}</dd>
      </dl>
      {m.meta.deps.length > 0 && (
        <>
          <h4 className="dc-scan__head dc-moddeps__head">{t("Abhängigkeiten")}</h4>
          <ul className="dc-moddeps">
            {m.meta.deps.map((d, n) => (
              <li key={n}>
                <b>{d.id}</b>
                <span>{[KIND[d.kind], d.versions.join(" / ")].filter(Boolean).join(" · ")}</span>
                <em>{has(d.id) ? (has(d.id)!.enabled ? t("vorhanden") : t("ausgeschaltet")) : d.kind === "required" ? t("fehlt") : "—"}</em>
              </li>
            ))}
          </ul>
        </>
      )}
    </Modal>
  );
}
