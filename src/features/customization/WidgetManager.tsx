// Widgets verwalten: Reihenfolge per Ziehen, ein-/ausblenden, Größe wählen – mit Live-Vorschau.
import { useMemo, useState } from "react";
import { Fragment } from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff, GripVertical, LayoutGrid, RotateCcw, Settings2 } from "lucide-react";
import { Toggle } from "../../components/ui";
import { Button, Card } from "../../components/ui";
import { useSetting, useSettings } from "../../lib/store/settings";
import { toast } from "../../lib/store/toasts";
import {
  defaultLayout,
  LAYOUT_SETTING_KEY,
  moveWidget,
  parseLayout,
  serializeLayout,
  updateWidget,
  type DashboardLayout,
} from "../dashboard/layout";
import { isWidgetAvailable, resolveOptions, SPAN_LABEL, widgetById } from "../dashboard/widgets/registry";
import { t } from "../../lib/i18n";

export function useDashboardLayout() {
  const raw = useSetting(LAYOUT_SETTING_KEY);
  const set = useSettings((s) => s.set);
  const layout = useMemo(() => parseLayout(raw), [raw]);
  const save = (l: DashboardLayout) => void set(LAYOUT_SETTING_KEY, serializeLayout(l));
  return { layout, save };
}

export function WidgetManager() {
  const { layout, save } = useDashboardLayout();
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  const [openOptions, setOpenOptions] = useState<string | null>(null);

  const values = useSettings((s) => s.values);
  const visibleCount = layout.widgets.filter((w) => w.enabled && isWidgetAvailable(w.id, values)).length;
  // Verschieben per Pfeil: nur über sichtbare Einträge springen (Widgets ausgeschalteter Module zählen nicht)
  const shown = layout.widgets.map((w, i) => (isWidgetAvailable(w.id, values) ? i : -1)).filter((i) => i >= 0);
  const firstIndex = shown[0];
  const lastIndex = shown[shown.length - 1];
  const prevIndex = (i: number) => shown[Math.max(0, shown.indexOf(i) - 1)];
  const nextIndex = (i: number) => shown[Math.min(shown.length - 1, shown.indexOf(i) + 1)];

  return (
    <Card
      title={t("Dashboard-Widgets")}
      icon={<LayoutGrid />}
      className="dc-studio__wide"
      action={
        <Button
          size="sm"
          variant="ghost"
          icon={<RotateCcw />}
          onClick={() => {
            save(defaultLayout());
            toast.info(t("Standard-Layout wiederhergestellt"));
          }}
        >
          {t("Zurücksetzen")}</Button>
      }
    >
      <p className="dc-studio__hint">
        {t("Ziehe Widgets am Griff oder mit den Pfeilen in die gewünschte Reihenfolge, blende sie ein oder aus und wähle ihre Breite. Änderungen wirken sofort auf dem Dashboard.")}</p>

      <div className="dc-studio__widgets">
        <ul className="dc-wlist">
          {layout.widgets.map((w, i) => {
            const def = widgetById.get(w.id)!;
            // Widgets ausgeschalteter Module ausblenden (Position im Layout bleibt erhalten)
            if (!isWidgetAvailable(w.id, values)) return null;
            const opts = resolveOptions(def, w.options);
            const setOpt = (key: string, value: string) => save(updateWidget(layout, w.id, { options: { ...opts, [key]: value } }));
            return (
              <Fragment key={w.id}>
              <li
                className={[
                  "dc-wlist__item",
                  !w.enabled && "is-off",
                  dragIndex === i && "is-dragging",
                  overIndex === i && dragIndex !== i && "is-over",
                ]
                  .filter(Boolean)
                  .join(" ")}
                draggable
                onDragStart={(e) => {
                  setDragIndex(i);
                  e.dataTransfer.setData("text/plain", w.id);
                  e.dataTransfer.effectAllowed = "move";
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setOverIndex(i);
                }}
                onDragEnd={() => {
                  setDragIndex(null);
                  setOverIndex(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragIndex != null && dragIndex !== i) save(moveWidget(layout, dragIndex, i));
                  setDragIndex(null);
                  setOverIndex(null);
                }}
              >
                <span className="dc-wlist__grip" title={t("Ziehen zum Verschieben")}>
                  <GripVertical />
                </span>
                <span className="dc-wlist__icon">{def.icon}</span>
                <div className="dc-wlist__text">
                  <b>{def.title}</b>
                  <span>{def.description}</span>
                </div>
                <span className="dc-wlist__order">
                  <button className="dc-iconbtn" title={t("Nach oben")} disabled={i === firstIndex} onClick={() => save(moveWidget(layout, i, prevIndex(i)))}>
                    <ArrowUp />
                  </button>
                  <button className="dc-iconbtn" title={t("Nach unten")} disabled={i === lastIndex} onClick={() => save(moveWidget(layout, i, nextIndex(i)))}>
                    <ArrowDown />
                  </button>
                </span>
                <div className="dc-segmented dc-wlist__size" aria-label={t("Breite")}>
                  {def.allowedSpans.map((s) => (
                    <button
                      key={s}
                      className={w.span === s ? "is-active" : undefined}
                      disabled={!w.enabled}
                      onClick={() => save(updateWidget(layout, w.id, { span: s }))}
                      title={t("Breite {s}/12", { s })}
                    >
                      {SPAN_LABEL[s]}
                    </button>
                  ))}
                </div>
                {def.options?.length ? (
                  <button
                    className={openOptions === w.id ? "dc-iconbtn is-active" : "dc-iconbtn"}
                    title={t("Einstellungen")}
                    aria-expanded={openOptions === w.id}
                    aria-label={t("{title}: Einstellungen", { title: def.title })}
                    onClick={() => setOpenOptions((o) => (o === w.id ? null : w.id))}
                  >
                    <Settings2 />
                  </button>
                ) : (
                  <span className="dc-wlist__noopts" />
                )}
                <button
                  className="dc-iconbtn"
                  title={w.enabled ? t("Ausblenden") : t("Einblenden")}
                  disabled={w.enabled && visibleCount === 1}
                  onClick={() => save(updateWidget(layout, w.id, { enabled: !w.enabled }))}
                >
                  {w.enabled ? <Eye /> : <EyeOff />}
                </button>
              </li>
              {openOptions === w.id && def.options && (
                <li className="dc-wlist__opts">
                  {def.options.map((o) =>
                    o.toggle ? (
                      <Toggle key={o.key} checked={opts[o.key] === "1"} onChange={(v) => setOpt(o.key, v ? "1" : "0")} label={o.label} />
                    ) : (
                      <label key={o.key} className="dc-wlist__opt">
                        <span>{o.label}</span>
                        <div className="dc-segmented">
                          {o.choices!.map((c) => (
                            <button key={c.value} className={opts[o.key] === c.value ? "is-active" : undefined} onClick={() => setOpt(o.key, c.value)}>
                              {c.label}
                            </button>
                          ))}
                        </div>
                      </label>
                    ),
                  )}
                </li>
              )}
              </Fragment>
            );
          })}
        </ul>

        <div className="dc-preview" aria-label={t("Vorschau")}>
          <span className="dc-preview__label">{t("Vorschau")}</span>
          <div className="dc-preview__hero" />
          <div className="dc-preview__grid">
            {layout.widgets
              .filter((w) => w.enabled && isWidgetAvailable(w.id, values))
              .map((w) => (
                <div key={w.id} className="dc-preview__cell" style={{ gridColumn: `span ${w.span}` }}>
                  {widgetById.get(w.id)!.title}
                </div>
              ))}
          </div>
        </div>
      </div>
    </Card>
  );
}
