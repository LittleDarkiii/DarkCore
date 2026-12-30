// Mod-Profil aus einer Datei: erst zeigen, was da ist und was fehlt, dann importieren. Und die Liste fehlender Mods.
import { useState } from "react";
import { AlertTriangle, Loader2, Search } from "lucide-react";
import { Button, Field, Modal } from "../../components/ui";
import type { ModProfile, ModProfileImport, ModProfileItem, ModTarget } from "../../lib/types";
import { t, tp } from "../../lib/i18n";
import { SiteLinks } from "./GameMods";
import { byStatus, searchTerm, usesModrinth } from "./list";

const show = (v: string) => v || "?";

export function ImportDialog({ data, profiles, target, busy, onClose, onImport }: { data: ModProfileImport; profiles: ModProfile[]; target: ModTarget; busy: boolean; onClose: () => void; onImport: (name: string) => void }) {
  const [name, setName] = useState(data.suggested ?? data.name);
  const taken = profiles.some((p) => p.name.toLowerCase() === name.trim().toLowerCase());
  const { missing, other, here, unsure } = byStatus(data.entries);
  return (
    <Modal
      open
      title={t("Profil importieren")}
      onClose={() => !busy && onClose()}
      width={680}
      footer={
        <>
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            {t("Abbrechen")}
          </Button>
          <Button disabled={busy || taken || !name.trim()} icon={busy ? <Loader2 className="dc-spin" /> : undefined} onClick={() => onImport(name.trim())}>
            {t("Importieren")}
          </Button>
        </>
      }
    >
      <p className="dc-text-secondary">{t("„{name}“ für {game}. Beim Import werden keine Mods geladen, ein- oder ausgeschaltet.", { name: data.name, game: target.name })}</p>
      <ul className="dc-importsum">
        <li className="is-good">
          <b>{here.length}</b> {t("vorhanden")}
          {unsure > 0 && <small>{t("davon {n} ohne vergleichbare Version", { n: unsure })}</small>}
        </li>
        <li className={other.length ? "is-warn" : undefined}>
          <b>{other.length}</b> {t("in anderer Version")}
        </li>
        <li className={missing.length ? "is-bad" : undefined}>
          <b>{missing.length}</b> {tp(missing.length, "fehlt", "fehlen")}
        </li>
      </ul>
      {data.notes.map((n) => (
        <p key={n} className="dc-modnote is-warn">
          <AlertTriangle /> {n}
        </p>
      ))}
      <Field label={t("Name des Profils")} hint={taken ? t("Ein Profil mit diesem Namen gibt es schon.") : data.suggested ? t("„{name}“ gibt es schon, deshalb der andere Vorschlag.", { name: data.name }) : undefined}>
        <input className="dc-input" maxLength={60} value={name} aria-invalid={taken} onChange={(e) => setName(e.target.value)} />
      </Field>
      {data.entries.length === 0 && <p className="dc-text-secondary">{t("In diesem Profil ist keine Mod eingeschaltet.")}</p>}
      <div className="dc-importlists">
        <Group title={t("Fehlt auf diesem PC")} items={missing.map((e) => ({ ...e, info: e.version }))} />
        <Group title={t("In anderer Version vorhanden")} items={other.map((e) => ({ ...e, info: t("im Profil {a}, bei dir {b}", { a: show(e.version), b: show(e.localVersion) }) }))} />
        <Group title={t("Vorhanden")} items={here.map((e) => ({ ...e, info: e.localVersion || t("Version unbekannt") }))} />
      </div>
    </Modal>
  );
}

function Group({ title, items }: { title: string; items: (ModProfileItem & { info: string })[] }) {
  if (!items.length) return null;
  return (
    <section>
      <h4 className="dc-scan__head">
        {title} ({items.length})
      </h4>
      <ul className="dc-modlines">
        {items.map((i) => (
          <li key={i.file}>
            <span title={i.file}>{i.name || i.file}</span>
            <small>{i.info}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Mods eines Profils, die es hier nicht gibt. Gesucht wird nur auf Klick, geladen wird hier nichts. */
export function MissingDialog({ name, items, target, onClose, onFind }: { name: string; items: ModProfileItem[]; target: ModTarget; onClose: () => void; onFind: (term: string) => void }) {
  const online = usesModrinth(target);
  return (
    <Modal
      open
      title={t("Fehlende Mods in „{name}“", { name })}
      onClose={onClose}
      width={600}
      footer={
        <Button variant="ghost" onClick={onClose}>
          {t("Schließen")}
        </Button>
      }
    >
      <p className="dc-text-secondary">
        {online
          ? t("Suche sie bei Modrinth und entscheide selbst, was du lädst. Sobald eine Mod da ist, erkennt das Profil sie, auch in anderer Version.")
          : t("Lade sie auf der Seite des Anbieters und wähle sie dann über „Mods installieren“ aus. Sobald eine Mod da ist, erkennt das Profil sie.")}
      </p>
      <ul className="dc-modlines">
        {items.map((i) => (
          <li key={i.file}>
            <span title={i.file}>{i.name || i.file}</span>
            <small>{i.version}</small>
            {online && (
              <Button size="sm" variant="secondary" icon={<Search />} onClick={() => onFind(searchTerm(i))}>
                {t("Bei Modrinth suchen")}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {!online && <SiteLinks links={target.links} />}
    </Modal>
  );
}
