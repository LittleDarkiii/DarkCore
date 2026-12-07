// COMMAND: Aktion anlegen oder bearbeiten – Name, Symbol, Beschreibung, Schritte, Verhalten bei Fehlern.
import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Button, Field, Modal } from "../../components/ui";
import { errorText } from "../../lib/format";
import { useCommand } from "../../lib/store/command";
import { toast } from "../../lib/store/toasts";
import type { CommandAction, CommandStep, CommandTriggerInput, OnError, ScriptApproval } from "../../lib/types";
import { ACTION_ICONS, STEP_TYPES, stepInfo, stepLabel, type LabelContext } from "./meta";
import { StepFields } from "./StepFields";
import { newTrigger, TriggerEditor } from "./TriggerEditor";
import { t } from "../../lib/i18n";

const MAX_STEPS = 25;

interface DraftStep {
  key: number;
  step: CommandStep;
  /** Freigabe-Stand beim Öffnen (wandert beim Umsortieren mit) */
  approval: ScriptApproval | undefined;
}

let nextKey = 1;
const draft = (step: CommandStep, approval?: ScriptApproval): DraftStep => ({ key: nextKey++, step, approval });

interface Props {
  open: boolean;
  /** null = neue Aktion */
  action: CommandAction | null;
  /** Vorschlag für neue Aktionen, z. B. aus einem Spielprofil: Auslöser für dieses Spiel */
  presetGameId?: number | null;
  ctx: LabelContext;
  onClose: () => void;
}

export function ActionEditor({ open, action, ctx, onClose, presetGameId }: Props) {
  const save = useCommand((s) => s.save);
  const [name, setName] = useState("");
  const [icon, setIcon] = useState("zap");
  const [description, setDescription] = useState("");
  const [onError, setOnError] = useState<OnError>("stop");
  const [steps, setSteps] = useState<DraftStep[]>([]);
  const [triggers, setTriggers] = useState<CommandTriggerInput[]>([]);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);

  // Beim Öffnen mit den Werten der Aktion (oder leer) füllen
  useEffect(() => {
    if (!open) return;
    setName(action?.name ?? "");
    setIcon(action?.icon ?? "zap");
    setDescription(action?.description ?? "");
    setOnError(action?.onError ?? "stop");
    setSteps(action ? action.steps.map((s, i) => draft(s, action.scriptApprovals[i])) : []);
    setTriggers(
      action
        ? action.triggers.map(({ event, scope, gameId, category, minMinutes, enabled }) => ({ event, scope, gameId, category, minMinutes, enabled }))
        : presetGameId
          ? [{ ...newTrigger("gameStart"), gameId: presetGameId }]
          : [],
    );
    setPicking(!action);
  }, [open, action, presetGameId]);

  const full = steps.length >= MAX_STEPS;
  const labelCtx = useMemo(() => ctx, [ctx]);

  const update = (key: number, step: CommandStep) => setSteps((list) => list.map((d) => (d.key === key ? { ...d, step } : d)));
  const remove = (key: number) => setSteps((list) => list.filter((d) => d.key !== key));
  const move = (index: number, dir: -1 | 1) =>
    setSteps((list) => {
      const target = index + dir;
      if (target < 0 || target >= list.length) return list;
      const copy = [...list];
      [copy[index], copy[target]] = [copy[target], copy[index]];
      return copy;
    });
  const add = (create: () => CommandStep) => {
    if (full) return;
    setSteps((list) => [...list, draft(create())]);
    setPicking(false);
  };

  async function submit() {
    setBusy(true);
    try {
      await save(action?.id ?? null, {
        name,
        icon,
        description,
        onError,
        enabled: action?.enabled ?? true,
        steps: steps.map((d) => d.step),
      }, triggers);
      toast.success(action ? t("Aktion gespeichert") : t("Aktion angelegt"));
      onClose();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      title={action ? t("Aktion bearbeiten") : t("Neue Aktion")}
      onClose={onClose}
      width={760}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("Abbrechen")}</Button>
          <Button onClick={() => void submit()} disabled={busy || !name.trim() || steps.length === 0}>
            {t("Speichern")}</Button>
        </>
      }
    >
      <div className="dc-cmd-editor">
        <div className="dc-cmd-row dc-cmd-row--split">
          <Field label={t("Name")} required>
            <input className="dc-input" value={name} maxLength={60} placeholder={t("z. B. Gaming starten")} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label={t("Symbol")}>
            <div className="dc-cmd-icons" role="radiogroup" aria-label={t("Symbol")}>
              {Object.entries(ACTION_ICONS).map(([id, Icon]) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={icon === id}
                  aria-label={id}
                  className={icon === id ? "is-active" : undefined}
                  onClick={() => setIcon(id)}
                >
                  <Icon />
                </button>
              ))}
            </div>
          </Field>
        </div>
        <Field label={t("Beschreibung")} hint={t("Optional – wofür ist diese Aktion?")}>
          <input className="dc-input" value={description} maxLength={300} onChange={(e) => setDescription(e.target.value)} />
        </Field>

        <div className="dc-cmd-steps">
          <div className="dc-cmd-steps__head">
            <h4>
              {t("Schritte")}{" "}<span>{steps.length} / {MAX_STEPS}</span>
            </h4>
            <span className="dc-muted">{t("Werden nacheinander ausgeführt – der nächste beginnt erst, wenn der vorige fertig ist.")}</span>
          </div>

          {steps.map((d, i) => {
            const info = stepInfo(d.step.type);
            return (
              <div key={d.key} className="dc-cmd-step">
                <div className="dc-cmd-step__head">
                  <span className="dc-cmd-step__num">{i + 1}</span>
                  <info.icon className="dc-cmd-step__icon" />
                  <span className="dc-cmd-step__title">{stepLabel(d.step, labelCtx)}</span>
                  <button className="dc-iconbtn" title={t("Nach oben")} onClick={() => move(i, -1)} disabled={i === 0}>
                    <ArrowUp />
                  </button>
                  <button className="dc-iconbtn" title={t("Nach unten")} onClick={() => move(i, 1)} disabled={i === steps.length - 1}>
                    <ArrowDown />
                  </button>
                  <button className="dc-iconbtn" title={t("Schritt entfernen")} onClick={() => remove(d.key)}>
                    <Trash2 />
                  </button>
                </div>
                <div className="dc-cmd-step__body">
                  <StepFields step={d.step} onChange={(s) => update(d.key, s)} ctx={labelCtx} approval={d.approval} selfId={action?.id ?? null} />
                </div>
              </div>
            );
          })}

          {picking ? (
            <div className="dc-cmd-picker">
              {STEP_TYPES.map((item) => (
                <button key={item.type} type="button" className="dc-cmd-picker__item" onClick={() => add(item.create)} disabled={full}>
                  <item.icon />
                  <b>{item.label}</b>
                  <span>{item.hint}</span>
                </button>
              ))}
            </div>
          ) : (
            <Button variant="secondary" icon={<Plus />} onClick={() => setPicking(true)} disabled={full}>
              {full ? t("Höchstens {MAXSTEPS} Schritte", { MAXSTEPS: MAX_STEPS }) : t("Schritt hinzufügen")}
            </Button>
          )}
        </div>

        <TriggerEditor triggers={triggers} games={ctx.games} onChange={setTriggers} />

        <Field label={t("Wenn ein Schritt fehlschlägt")}>
          <div className="dc-segmented" role="radiogroup" aria-label={t("Verhalten bei Fehlern")}>
            <button role="radio" aria-checked={onError === "stop"} className={onError === "stop" ? "is-active" : undefined} onClick={() => setOnError("stop")}>
              {t("Aktion abbrechen")}</button>
            <button
              role="radio"
              aria-checked={onError === "continue"}
              className={onError === "continue" ? "is-active" : undefined}
              onClick={() => setOnError("continue")}
            >
              {t("Mit nächstem Schritt weitermachen")}</button>
          </div>
        </Field>
      </div>
    </Modal>
  );
}
