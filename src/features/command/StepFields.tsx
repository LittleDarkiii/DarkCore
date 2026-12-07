// COMMAND: Eingabefelder für einen einzelnen Schritt (je nach Art des Schritts).
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { AlertTriangle, FolderSearch, ShieldCheck } from "lucide-react";
import { Button, Field } from "../../components/ui";
import { isTauri } from "../../lib/api";
import type { CommandStep, ScriptApproval } from "../../lib/types";
import { isScriptPath, type LabelContext } from "./meta";
import { t } from "../../lib/i18n";

interface Props {
  step: CommandStep;
  onChange: (step: CommandStep) => void;
  ctx: LabelContext;
  /** Gespeicherter Freigabe-Stand (nur bei Skripten) */
  approval: ScriptApproval | undefined;
  /** Id der Aktion, die gerade bearbeitet wird (darf sich nicht selbst aufrufen) */
  selfId: number | null;
}

const num = (v: string): number => Number.parseInt(v, 10) || 0;

export function StepFields({ step, onChange, ctx, approval, selfId }: Props) {
  switch (step.type) {
    case "launchGame":
      return (
        <Field label={t("Spiel")}>
          <select className="dc-input" value={step.gameId || ""} onChange={(e) => onChange({ ...step, gameId: num(e.target.value) })}>
            <option value="">{t("Spiel wählen …")}</option>
            {[...ctx.games]
              .sort((a, b) => a.name.localeCompare(b.name, "de"))
              .map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
          </select>
        </Field>
      );

    case "launchLauncher": {
      const installed = ctx.launchers.filter((l) => l.installed);
      return (
        <Field label={t("Launcher")} hint={installed.length === 0 ? t("Es wurde kein installierter Launcher gefunden.") : undefined}>
          <select className="dc-input" value={step.launcherId} onChange={(e) => onChange({ ...step, launcherId: e.target.value })}>
            <option value="">{t("Launcher wählen …")}</option>
            {installed.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </Field>
      );
    }

    case "openShortcut":
      return (
        <Field label={t("Schnellzugriff")} hint={ctx.shortcuts.length === 0 ? t("Lege zuerst unter Quick Tools einen Schnellzugriff an.") : undefined}>
          <select className="dc-input" value={step.shortcutId || ""} onChange={(e) => onChange({ ...step, shortcutId: num(e.target.value) })}>
            <option value="">{t("Schnellzugriff wählen …")}</option>
            {ctx.shortcuts.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
      );

    case "startProgram": {
      const script = isScriptPath(step.path);
      const browse = async () => {
        const path = await openDialog({
          title: t("Programm, Verknüpfung oder Skript wählen"),
          multiple: false,
          filters: [
            { name: t("Programme & Verknüpfungen"), extensions: ["exe", "lnk", "url"] },
            { name: t("Skripte (nur mit Freigabe)"), extensions: ["ps1", "bat", "cmd"] },
          ],
        });
        // Neue Datei → alte Freigabe gilt nicht mehr
        if (typeof path === "string") onChange({ ...step, path, approvedHash: null, approve: false });
      };
      return (
        <>
          <Field label={t("Datei")}>
            <div className="dc-cmd-row">
              <input
                className="dc-input"
                value={step.path}
                placeholder={t("C:\\Programme\\…\\programm.exe")}
                onChange={(e) => onChange({ ...step, path: e.target.value, approvedHash: null, approve: false })}
              />
              <Button variant="secondary" icon={<FolderSearch />} onClick={() => void browse()} disabled={!isTauri()}>
                {t("Durchsuchen")}</Button>
            </div>
          </Field>
          <Field label={t("Startparameter")} hint={t("Optional, z. B. -fullscreen")}>
            <input className="dc-input" value={step.args} maxLength={500} onChange={(e) => onChange({ ...step, args: e.target.value })} />
          </Field>
          {script && <ScriptApprovalBox step={step} approval={approval} onChange={onChange} />}
        </>
      );
    }

    case "openUrl":
      return (
        <Field label={t("Link")} hint={t("Webseiten (https://) und Launcher-Links wie steam:// oder discord://")}>
          <input className="dc-input" value={step.url} maxLength={1000} onChange={(e) => onChange({ ...step, url: e.target.value })} />
        </Field>
      );

    case "openFolder": {
      const browse = async () => {
        const path = await openDialog({ title: t("Ordner wählen"), directory: true, multiple: false });
        if (typeof path === "string") onChange({ ...step, path });
      };
      return (
        <Field label={t("Ordner")}>
          <div className="dc-cmd-row">
            <input className="dc-input" value={step.path} onChange={(e) => onChange({ ...step, path: e.target.value })} />
            <Button variant="secondary" icon={<FolderSearch />} onClick={() => void browse()} disabled={!isTauri()}>
              {t("Durchsuchen")}</Button>
          </div>
        </Field>
      );
    }

    case "startTimer":
      return (
        <div className="dc-cmd-row dc-cmd-row--split">
          <Field label={t("Name")} hint={t("Optional, z. B. „Pause machen“")}>
            <input className="dc-input" value={step.label} maxLength={60} onChange={(e) => onChange({ ...step, label: e.target.value })} />
          </Field>
          <Field label={t("Minuten")}>
            <input
              className="dc-input"
              type="number"
              min={1}
              max={1440}
              value={step.minutes}
              onChange={(e) => onChange({ ...step, minutes: num(e.target.value) })}
            />
          </Field>
        </div>
      );

    case "notify":
      return (
        <>
          <Field label={t("Titel")}>
            <input className="dc-input" value={step.title} maxLength={80} onChange={(e) => onChange({ ...step, title: e.target.value })} />
          </Field>
          <Field label={t("Text")} hint={t("Optional")}>
            <input className="dc-input" value={step.message} maxLength={300} onChange={(e) => onChange({ ...step, message: e.target.value })} />
          </Field>
        </>
      );

    case "wait":
      return (
        <Field label={t("Sekunden")} hint={t("1 bis 600 Sekunden. Erst danach geht es mit dem nächsten Schritt weiter.")}>
          <input
            className="dc-input"
            type="number"
            min={1}
            max={600}
            value={step.seconds}
            onChange={(e) => onChange({ ...step, seconds: num(e.target.value) })}
          />
        </Field>
      );

    case "openProject":
      return (
        <Field
          label={t("Projekt")}
          hint={ctx.projects.length === 0 ? t("Lege zuerst unter Projekte ein Projekt an.") : t("Öffnet alle Ordner und Links des Projekts.")}
        >
          <select className="dc-input" value={step.projectId || ""} onChange={(e) => onChange({ ...step, projectId: num(e.target.value) })}>
            <option value="">{t("Projekt wählen …")}</option>
            {ctx.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
      );

    case "runAction": {
      const others = ctx.actions.filter((a) => a.id !== selfId);
      return (
        <Field label={t("Aktion")} hint={others.length === 0 ? t("Es gibt noch keine andere Aktion.") : t("Höchstens 3 Ebenen tief; Schleifen werden verhindert.")}>
          <select className="dc-input" value={step.actionId || ""} onChange={(e) => onChange({ ...step, actionId: num(e.target.value) })}>
            <option value="">{t("Aktion wählen …")}</option>
            {others.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </Field>
      );
    }
  }
}

/** Skripte laufen nur nach ausdrücklicher Freigabe. Ändert sich das Skript, ist eine neue Freigabe nötig. */
function ScriptApprovalBox({
  step,
  approval,
  onChange,
}: {
  step: Extract<CommandStep, { type: "startProgram" }>;
  approval: ScriptApproval | undefined;
  onChange: (s: CommandStep) => void;
}) {
  // Gespeicherte, gültige Freigabe (und seitdem nicht die Datei gewechselt)
  const stillApproved = approval === "approved" && !!step.approvedHash;
  if (stillApproved && !step.approve) {
    return (
      <div className="dc-cmd-script is-ok">
        <ShieldCheck />
        <div>
          <b>{t("Skript freigegeben")}</b>
          <span>{t("Ändert sich der Inhalt des Skripts, führt COMMAND es erst nach einer neuen Freigabe wieder aus.")}</span>
        </div>
      </div>
    );
  }
  return (
    <div className="dc-cmd-script">
      <AlertTriangle />
      <div>
        <b>{approval === "changed" && step.approvedHash ? t("Skript wurde verändert – neue Freigabe nötig") : t("Skript braucht deine Freigabe")}</b>
        <span>
          {t("Ein Skript kann alles tun, was du selbst an deinem PC tun kannst. Gib nur Skripte frei, die du selbst geschrieben oder geprüft hast. Es läuft unsichtbar, ohne Administratorrechte, höchstens 10 Minuten.")}</span>
        <label className="dc-cmd-check">
          <input type="checkbox" checked={!!step.approve} onChange={(e) => onChange({ ...step, approve: e.target.checked })} />
          {t("Ich habe dieses Skript geprüft und erlaube DARKCORE, es auszuführen.")}</label>
      </div>
    </div>
  );
}
