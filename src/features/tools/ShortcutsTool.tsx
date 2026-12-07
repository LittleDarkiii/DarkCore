// Schnellzugriffe: Ordner, Programme und Links (z. B. Discord) mit einem Klick öffnen.
import { useCallback, useEffect, useState } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { AppWindow, FolderOpen, Globe, MessageCircle, Pencil, Plus, Zap } from "lucide-react";
import { Button, Card, EmptyState, Field, Modal } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { errorText } from "../../lib/format";
import { toast } from "../../lib/store/toasts";
import type { Shortcut, ShortcutInput, ShortcutKind } from "../../lib/types";
import { t } from "../../lib/i18n";

const KIND_ICON = { folder: FolderOpen, program: AppWindow, url: Globe };
const KIND_LABEL: Record<ShortcutKind, string> = { folder: t("Ordner"), program: t("Programm"), url: "Link" };

export function ShortcutsTool() {
  const [items, setItems] = useState<Shortcut[]>([]);
  const [discord, setDiscord] = useState(false);
  const [editing, setEditing] = useState<Shortcut | "new" | null>(null);

  const load = useCallback(async () => {
    if (!isTauri()) return;
    try {
      const [list, hasDiscord] = await Promise.all([api.listShortcuts(), api.discordInstalled()]);
      setItems(list);
      setDiscord(hasDiscord);
    } catch (e) {
      toast.error(errorText(e));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const hasDiscordShortcut = items.some((s) => s.target.toLowerCase().startsWith("discord://"));

  async function addDiscord() {
    try {
      await api.createShortcut({ name: "Discord", kind: "url", target: "discord://", args: "" });
      toast.success(t("Discord hinzugefügt"));
      void load();
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  async function open(s: Shortcut) {
    try {
      await api.openShortcut(s.id);
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  return (
    <Card
      title={t("Schnellzugriffe")}
      icon={<Zap />}
      className="dc-tools__shortcuts"
      action={
        <Button size="sm" variant="secondary" icon={<Plus />} onClick={() => setEditing("new")} disabled={!isTauri()}>
          {t("Neu")}</Button>
      }
    >
      {discord && !hasDiscordShortcut && (
        <button className="dc-shortcut-suggest" onClick={() => void addDiscord()}>
          <MessageCircle /> {t("Discord wurde gefunden – als Schnellzugriff hinzufügen")}</button>
      )}
      {items.length === 0 ? (
        <EmptyState
          compact
          icon={<Zap />}
          title={t("Noch keine Schnellzugriffe")}
          text={t("Lege Ordner (z. B. Clips), Programme oder Links (z. B. Discord) an – ein Klick öffnet sie.")}
        />
      ) : (
        <div className="dc-shortcuts">
          {items.map((s) => {
            const Icon = s.target.toLowerCase().startsWith("discord://") ? MessageCircle : KIND_ICON[s.kind];
            return (
              <div key={s.id} className="dc-shortcut">
                <button className="dc-shortcut__open" onClick={() => void open(s)} title={s.target}>
                  <Icon />
                  <span>{s.name}</span>
                </button>
                <button className="dc-shortcut__edit" title={t("Bearbeiten")} onClick={() => setEditing(s)}>
                  <Pencil />
                </button>
              </div>
            );
          })}
        </div>
      )}
      <ShortcutDialog
        shortcut={editing === "new" ? null : editing}
        open={editing != null}
        onClose={() => setEditing(null)}
        onSaved={() => void load()}
      />
    </Card>
  );
}

function ShortcutDialog({
  shortcut,
  open,
  onClose,
  onSaved,
}: {
  shortcut: Shortcut | null;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<ShortcutInput>({ name: "", kind: "folder", target: "", args: "" });

  useEffect(() => {
    if (!open) return;
    setForm(
      shortcut
        ? { name: shortcut.name, kind: shortcut.kind, target: shortcut.target, args: shortcut.args }
        : { name: "", kind: "folder", target: "", args: "" },
    );
  }, [open, shortcut]);

  const patch = (p: Partial<ShortcutInput>) => setForm((f) => ({ ...f, ...p }));

  async function browse() {
    const path =
      form.kind === "folder"
        ? await openDialog({ title: t("Ordner wählen"), directory: true, multiple: false })
        : await openDialog({
            title: t("Programm wählen"),
            multiple: false,
            filters: [{ name: t("Programme & Verknüpfungen"), extensions: ["exe", "lnk", "url", "bat"] }],
          });
    if (typeof path !== "string") return;
    const base = path.split(/[\\/]/).pop()?.replace(/\.[^.]+$/, "") ?? "";
    patch({ target: path, name: form.name || base });
  }

  async function save() {
    try {
      if (shortcut) await api.updateShortcut(shortcut.id, form);
      else await api.createShortcut(form);
      onSaved();
      onClose();
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  async function remove() {
    if (!shortcut) return;
    try {
      await api.deleteShortcut(shortcut.id);
      onSaved();
      onClose();
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  return (
    <Modal
      open={open}
      title={shortcut ? t("Schnellzugriff bearbeiten") : t("Neuer Schnellzugriff")}
      onClose={onClose}
      width={520}
      footer={
        <>
          {shortcut && (
            <Button variant="ghost" onClick={() => void remove()} className="dc-mr-auto">
              {t("Löschen")}</Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            {t("Abbrechen")}</Button>
          <Button onClick={() => void save()} disabled={!form.name.trim() || !form.target.trim()}>
            {t("Speichern")}</Button>
        </>
      }
    >
      <div className="dc-manual">
        <div className="dc-segmented">
          {(Object.keys(KIND_LABEL) as ShortcutKind[]).map((k) => (
            <button key={k} className={form.kind === k ? "is-active" : undefined} onClick={() => patch({ kind: k, target: "" })}>
              {KIND_LABEL[k]}
            </button>
          ))}
        </div>
        <Field
          label={form.kind === "url" ? t("Adresse") : form.kind === "folder" ? t("Ordner") : t("Programm")}
          required
          hint={form.kind === "url" ? t("Web-Links (https://…) oder App-Links wie discord:// oder steam://") : undefined}
        >
          <div className="dc-field__row">
            <input
              className="dc-input"
              value={form.target}
              placeholder={form.kind === "url" ? "https://" : ""}
              onChange={(e) => patch({ target: e.target.value })}
            />
            {form.kind !== "url" && (
              <Button variant="secondary" onClick={() => void browse()}>
                {t("Durchsuchen")}</Button>
            )}
          </div>
        </Field>
        <Field label={t("Name")} required>
          <input className="dc-input" value={form.name} maxLength={60} onChange={(e) => patch({ name: e.target.value })} />
        </Field>
        {form.kind === "program" && (
          <Field label={t("Startparameter")} hint={t("Optional")}>
            <input className="dc-input" value={form.args} maxLength={500} onChange={(e) => patch({ args: e.target.value })} />
          </Field>
        )}
      </div>
    </Modal>
  );
}
