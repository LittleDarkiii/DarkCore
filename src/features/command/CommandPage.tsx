// COMMAND – eigene Aktionen aus mehreren Schritten, manuell oder automatisch ausgeführt.
import { useEffect, useState } from "react";
import { History, Plus, Workflow } from "lucide-react";
import { Button, ConfirmDialog, EmptyState, PageHeader } from "../../components/ui";
import { errorText } from "../../lib/format";
import { useCommand } from "../../lib/store/command";
import { toast } from "../../lib/store/toasts";
import type { CommandAction } from "../../lib/types";
import { ActionCard } from "./ActionCard";
import { ActionEditor } from "./ActionEditor";
import { RunHistory } from "./RunHistory";
import { useLabelContext } from "./useLabelContext";
import "./command.css";
import { t } from "../../lib/i18n";

type Tab = "actions" | "history";

export function CommandPage() {
  const { actions, loaded, init, remove } = useCommand();
  const ctx = useLabelContext();
  const [tab, setTab] = useState<Tab>("actions");
  const [editing, setEditing] = useState<CommandAction | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [deleting, setDeleting] = useState<CommandAction | null>(null);
  const [presetGameId, setPresetGameId] = useState<number | null>(null);

  useEffect(() => {
    void init();
  }, [init]);

  // Aufruf aus dem Spielprofil oder Widget: #/command?edit=<id> bzw. ?new=1
  useEffect(() => {
    const query = new URLSearchParams(window.location.hash.split("?")[1] ?? "");
    const editId = Number(query.get("edit"));
    if (editId && loaded) {
      const target = actions.find((a) => a.id === editId);
      if (target) {
        setEditing(target);
        setEditorOpen(true);
      }
    } else if (query.get("new") === "1") {
      setEditing(null);
      setPresetGameId(Number(query.get("game")) || null);
      setEditorOpen(true);
    }
    // Nur einmal pro Aufruf auswerten
    if ([...query.keys()].length > 0 && loaded) window.history.replaceState(null, "", "#/command");
  }, [loaded, actions]);

  const openEditor = (a: CommandAction | null) => {
    setPresetGameId(null);
    setEditing(a);
    setEditorOpen(true);
  };

  return (
    <>
      <PageHeader
        eyebrow={t("Modul")}
        title="COMMAND"
        description={t("Eigene Aktionen aus mehreren Schritten – per Klick oder automatisch beim Spielstart und Spielende.")}
        actions={
          <Button icon={<Plus />} onClick={() => openEditor(null)}>
            {t("Neue Aktion")}</Button>
        }
      />

      <div className="dc-segmented dc-cmd-tabs" role="tablist" aria-label={t("Ansicht")}>
        <button role="tab" aria-selected={tab === "actions"} className={tab === "actions" ? "is-active" : undefined} onClick={() => setTab("actions")}>
          <Workflow /> {t("Aktionen ({count})", { count: actions.length })}
        </button>
        <button role="tab" aria-selected={tab === "history"} className={tab === "history" ? "is-active" : undefined} onClick={() => setTab("history")}>
          <History /> {t("Verlauf")}</button>
      </div>

      {tab === "history" ? (
        <RunHistory />
      ) : actions.length === 0 ? (
        loaded && (
          <EmptyState
            icon={<Workflow />}
            title={t("Noch keine Aktionen")}
            text={t("Eine Aktion bündelt mehrere Schritte, zum Beispiel: Discord öffnen, Riot Client starten, 10 Sekunden warten, VALORANT starten und einen Timer auf 2 Stunden stellen.")}
            action={
              <Button icon={<Plus />} onClick={() => openEditor(null)}>
                {t("Erste Aktion anlegen")}</Button>
            }
          />
        )
      ) : (
        <div className="dc-cmd-grid">
          {actions.map((a) => (
            <ActionCard key={a.id} action={a} ctx={ctx} onEdit={() => openEditor(a)} onDelete={() => setDeleting(a)} />
          ))}
        </div>
      )}

      <ActionEditor open={editorOpen} action={editing} ctx={ctx} presetGameId={presetGameId} onClose={() => setEditorOpen(false)} />

      <ConfirmDialog
        open={deleting !== null}
        title={t("Aktion löschen?")}
        message={deleting ? t("„{name}“ und ihre Auslöser werden gelöscht. Der Verlauf bleibt erhalten.", { name: deleting.name }) : ""}
        onConfirm={async () => {
          if (!deleting) return;
          try {
            await remove(deleting.id);
            toast.success(t("Aktion gelöscht"));
          } catch (e) {
            toast.error(errorText(e));
          }
          setDeleting(null);
        }}
        onClose={() => setDeleting(null)}
      />
    </>
  );
}
