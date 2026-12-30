// Mod-Profile: verschiedene Zusammenstellungen desselben Mod-Ordners.
import { useState } from "react";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { Check, Copy, Download, Layers, ListChecks, Pencil, Play, Plus, Save, Search, Trash2, Upload } from "lucide-react";
import { Button, ConfirmDialog, EmptyState, Field, Modal } from "../../components/ui";
import { api } from "../../lib/api";
import { formatBytes, formatRelative } from "../../lib/format";
import type { ModProfile, ModProfileAction, ModProfileImport, ModProfileItem, ModsView } from "../../lib/types";
import { t, tp } from "../../lib/i18n";
import type { Run } from "./GameMods";
import { ImportDialog, MissingDialog } from "./ImportDialog";
import { nameOf, switched } from "./list";
import type { Work } from "./Sources";

export function Profiles({ view, locked, run, work, onFind }: { view: ModsView; locked: boolean; run: Run; work: Work; onFind: (term: string) => void }) {
  const { target: x, mods, profiles } = view;
  const [naming, setNaming] = useState<{ id: number | null; name: string } | null>(null);
  const [deleting, setDeleting] = useState<ModProfile | null>(null);
  const [switching, setSwitching] = useState<ModProfile | null>(null);
  const [importing, setImporting] = useState<{ path: string; data: ModProfileImport } | null>(null);
  const [missing, setMissing] = useState<{ name: string; items: ModProfileItem[] } | null>(null);
  const [securing, setSecuring] = useState<ModProfile | null>(null);
  const [editing, setEditing] = useState<ModProfile | null>(null);
  const act = (action: ModProfileAction, done?: string) => run(() => api.modsProfile(x.key, action), done);
  const active = profiles.find((p) => p.active);

  const activate = async (p: ModProfile, unsaved: "ask" | "save" | "discard") => {
    // Dialog gleich schließen, damit der Fortschritt der Sicherung zu sehen ist
    setSecuring(null);
    if (await act({ type: "activate", id: p.id, unsaved }, t("Profil „{name}“ ist aktiv", { name: p.name }))) setSwitching(null);
  };

  async function exportTo(p: ModProfile) {
    const path = await saveDialog({ title: t("Profil exportieren"), defaultPath: `${p.name.replace(/[^\p{L}\p{N} _-]/gu, "")}.json`, filters: [{ name: "JSON", extensions: ["json"] }] });
    if (path) await act({ type: "export", id: p.id, path }, t("Profil gespeichert. Es enthält die Liste der Mods, nicht die Mods selbst."));
  }
  async function importFrom() {
    const path = await openDialog({ title: t("Profil importieren"), multiple: false, filters: [{ name: "JSON", extensions: ["json"] }] });
    if (typeof path !== "string") return;
    const data = await work(() => api.modsProfileInspect(x.key, path));
    if (data) setImporting({ path, data });
  }
  async function confirmImport(name: string) {
    const { path, data } = importing!;
    if (!(await act({ type: "import", path, name, digest: data.digest }, t("Profil importiert")))) return;
    setImporting(null);
    const gone = data.entries.filter((e) => e.status === "missing");
    if (gone.length) setMissing({ name, items: gone });
  }
  const start = (p: ModProfile) => {
    if (active?.changed && active.id !== p.id) setSwitching(p);
    else if (p.imported && switched(mods, p).length) setSecuring(p);
    else void activate(p, "discard");
  };
  /** Hinweis auf die Sicherung vor dem ersten Aktivieren eines importierten Profils */
  const backupNote = (p: ModProfile) => {
    const list = switched(mods, p);
    return p.imported && list.length > 0 ? (
      <p className="dc-modnote" style={{ marginTop: "var(--dc-space-4)" }}>
        {tp(list.length, "Vorher sichert DARKCORE die {n} Mod, die sich dabei ändert ({size}). Unter „Backups“ holst du den jetzigen Stand zurück.", "Vorher sichert DARKCORE die {n} Mods, die sich dabei ändern ({size}). Unter „Backups“ holst du den jetzigen Stand zurück.", { size: formatBytes(list.reduce((n, m) => n + m.size, 0)) })}
      </p>
    ) : null;
  };

  if (!x.canToggle) return <EmptyState icon={<Layers />} title={t("Hier nicht möglich")} text={t("Profile brauchen Mods, die sich einzeln ausschalten lassen. Das geht bei diesem Spiel nicht.")} />;

  const buttons = (
    <div className="dc-row-gap">
      <Button icon={<Plus />} onClick={() => setNaming({ id: null, name: "" })}>
        {t("Neues Profil")}
      </Button>
      <Button variant="secondary" icon={<Upload />} disabled={locked && !view.running} onClick={() => void importFrom()}>
        {t("Importieren")}
      </Button>
    </div>
  );

  return (
    <>
      {profiles.length === 0 ? (
        <EmptyState icon={<Layers />} title={t("Noch keine Profile")} text={t("Ein Profil merkt sich, welche Mods eingeschaltet sind. So wechselst du mit einem Klick zwischen zwei Höfen oder Servern.")} action={buttons} />
      ) : (
        <>
          <div className="dc-toolbar">{buttons}</div>
          <ul className="dc-profiles">
            {profiles.map((p) => (
              <li key={p.id} className={p.active ? "is-active" : undefined}>
                <div className="dc-profiles__main">
                  <b>
                    {p.name} {p.active && <span className="dc-chip">{t("Aktiv")}</span>}
                    {p.imported && <span className="dc-chip">{t("Importiert")}</span>}
                  </b>
                  <span>
                    {tp(p.items.length, "{n} Mod", "{n} Mods")} · {t("geändert {when}", { when: formatRelative(p.updatedAt) })}
                  </span>
                  {p.missing.length > 0 && (
                    <span className="dc-warn-text">
                      {tp(p.missing.length, "{n} Mod des Profils ist nicht installiert", "{n} Mods des Profils sind nicht installiert")}{" "}
                      <button className="dc-linkbtn" onClick={() => setMissing({ name: p.name, items: p.missing })}>
                        {t("Anzeigen")}
                      </button>
                    </span>
                  )}
                  {p.changed && (
                    <span className="dc-warn-text">
                      {t("Der Mod-Ordner weicht vom Profil ab.")}{" "}
                      <button className="dc-linkbtn" onClick={() => void act({ type: "saveActive" }, t("Profil gespeichert"))}>
                        <Save size={13} /> {t("Jetzigen Stand speichern")}
                      </button>
                    </span>
                  )}
                </div>
                <div className="dc-row-gap">
                  {(!p.active || p.changed) && (
                    <Button size="sm" icon={p.active ? <Check /> : <Play />} disabled={locked} onClick={() => start(p)}>
                      {p.active ? t("Wiederherstellen") : t("Aktivieren")}
                    </Button>
                  )}
                  <button className="dc-iconbtn dc-iconbtn--boxed" title={t("Mods zuweisen")} aria-label={t("Mods zuweisen")} onClick={() => setEditing(p)}>
                    <ListChecks />
                  </button>
                  <button className="dc-iconbtn dc-iconbtn--boxed" title={t("Umbenennen")} aria-label={t("Umbenennen")} onClick={() => setNaming({ id: p.id, name: p.name })}>
                    <Pencil />
                  </button>
                  <button className="dc-iconbtn dc-iconbtn--boxed" title={t("Duplizieren")} aria-label={t("Duplizieren")} onClick={() => void act({ type: "duplicate", id: p.id })}>
                    <Copy />
                  </button>
                  <button className="dc-iconbtn dc-iconbtn--boxed" title={t("Exportieren")} aria-label={t("Exportieren")} onClick={() => void exportTo(p)}>
                    <Download />
                  </button>
                  <button className="dc-iconbtn dc-iconbtn--boxed" title={t("Löschen")} aria-label={t("Löschen")} onClick={() => setDeleting(p)}>
                    <Trash2 />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      <Modal
        open={naming != null}
        title={naming?.id == null ? t("Neues Profil") : t("Profil umbenennen")}
        onClose={() => setNaming(null)}
        width={440}
        footer={
          <>
            <Button variant="ghost" onClick={() => setNaming(null)}>
              {t("Abbrechen")}
            </Button>
            <Button disabled={!naming?.name.trim()} onClick={() => void act(naming!.id == null ? { type: "create", name: naming!.name } : { type: "rename", id: naming!.id, name: naming!.name }).then((ok) => ok && setNaming(null))}>
              {t("Speichern")}
            </Button>
          </>
        }
      >
        <Field label={t("Name")} hint={naming?.id == null ? t("Das Profil übernimmt die Mods, die gerade eingeschaltet sind.") : undefined}>
          <input className="dc-input" autoFocus maxLength={60} value={naming?.name ?? ""} onChange={(e) => setNaming((n) => n && { ...n, name: e.target.value })} />
        </Field>
      </Modal>

      <Modal
        open={switching != null}
        title={t("Ungespeicherte Änderungen")}
        onClose={() => setSwitching(null)}
        width={520}
        footer={
          <>
            <Button variant="ghost" onClick={() => setSwitching(null)}>
              {t("Abbrechen")}
            </Button>
            <Button variant="secondary" disabled={locked} onClick={() => void activate(switching!, "discard")}>
              {t("Verwerfen")}
            </Button>
            <Button disabled={locked} onClick={() => void activate(switching!, "save")}>
              {t("Speichern und wechseln")}
            </Button>
          </>
        }
      >
        <p className="dc-text-secondary">{t("Du hast Mods ein- oder ausgeschaltet, seit „{name}“ zuletzt gespeichert wurde. Sollen diese Änderungen im Profil bleiben?", { name: active?.name ?? "" })}</p>
        {switching && backupNote(switching)}
      </Modal>

      <Modal
        open={securing != null}
        title={t("„{name}“ aktivieren?", { name: securing?.name ?? "" })}
        onClose={() => setSecuring(null)}
        width={520}
        footer={
          <>
            <Button variant="ghost" onClick={() => setSecuring(null)}>
              {t("Abbrechen")}
            </Button>
            <Button disabled={locked} onClick={() => void activate(securing!, "discard")}>
              {t("Sichern und aktivieren")}
            </Button>
          </>
        }
      >
        <p className="dc-text-secondary">{t("Dieses Profil stammt aus einer Datei. Es schaltet genau seine Mods ein und alle anderen aus. Gelöscht wird nichts.")}</p>
        {securing && backupNote(securing)}
      </Modal>

      {importing && <ImportDialog data={importing.data} profiles={profiles} target={x} busy={locked && !view.running} onClose={() => setImporting(null)} onImport={(name) => void confirmImport(name)} />}
      {missing && <MissingDialog name={missing.name} items={missing.items} target={x} onClose={() => setMissing(null)} onFind={onFind} />}

      {editing && <Assign profile={editing} mods={mods} onClose={() => setEditing(null)} onSave={(files) => act({ type: "setFiles", id: editing.id, files }, t("Profil gespeichert")).then((ok) => void (ok && setEditing(null)))} />}

      <ConfirmDialog
        open={deleting != null}
        title={t("Profil löschen?")}
        message={t("Nur die Zusammenstellung „{name}“ wird gelöscht. Deine Mods bleiben, wie sie sind.", { name: deleting?.name ?? "" })}
        onConfirm={async () => {
          await act({ type: "delete", id: deleting!.id });
          setDeleting(null);
        }}
        onClose={() => setDeleting(null)}
      />
    </>
  );
}

function Assign({ profile: p, mods, onClose, onSave }: { profile: ModProfile; mods: ModsView["mods"]; onClose: () => void; onSave: (files: string[]) => void }) {
  const [chosen, setChosen] = useState(new Set(p.items.map((i) => i.file)));
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const shown = mods.filter((m) => !q || `${m.meta.name} ${m.file}`.toLowerCase().includes(q));
  return (
    <Modal
      open
      title={t("Mods in „{name}“", { name: p.name })}
      onClose={onClose}
      width={640}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("Abbrechen")}
          </Button>
          <Button onClick={() => onSave([...chosen])}>{t("{n} Mods speichern", { n: chosen.size })}</Button>
        </>
      }
    >
      <div className="dc-search dc-assign__search">
        <Search />
        <input className="dc-input" placeholder={t("Mod suchen …")} value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      {p.active && <p className="dc-modnote">{t("Das Profil ist gerade aktiv. Der Mod-Ordner ändert sich erst, wenn du danach „Wiederherstellen“ wählst.")}</p>}
      <ul className="dc-assign">
        {shown.map((m) => (
          <li key={m.file}>
            <label>
              <input
                type="checkbox"
                checked={chosen.has(m.file)}
                onChange={() =>
                  setChosen((s) => {
                    const next = new Set(s);
                    if (!next.delete(m.file)) next.add(m.file);
                    return next;
                  })
                }
              />
              <span>{nameOf(m)}</span>
              <small>{m.meta.version}</small>
            </label>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
