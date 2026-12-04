import { useMemo } from "react";
import { Card, ErrorBoundary } from "../../components/ui";
import { useSetting, useSettings } from "../../lib/store/settings";
import { DashBackground } from "./DashBackground";
import { Hero } from "./Hero";
import { readLook } from "./look";
import { LAYOUT_SETTING_KEY, parseLayout } from "./layout";
import { isWidgetAvailable, resolveOptions, widgetById } from "./widgets/registry";
import "./dashboard.css";

export function DashboardPage() {
  const raw = useSetting(LAYOUT_SETTING_KEY);
  const layout = useMemo(() => parseLayout(raw), [raw]);
  const values = useSettings((s) => s.values);
  const look = readLook(values);

  return (
    <>
      <DashBackground look={look} />
      <Hero />
      <div className="dc-widgets">
        {layout.widgets
          .filter((w) => w.enabled && isWidgetAvailable(w.id, values))
          .map((entry) => {
            const def = widgetById.get(entry.id)!;
            const Widget = def.component;
            return (
              <div key={def.id} className="dc-widget" data-span={entry.span}>
                <Card title={def.title} icon={def.icon}>
                  {/* Ein fehlerhaftes Widget darf das restliche Dashboard nicht mitreißen. */}
                  <ErrorBoundary area={def.title}>
                    <Widget options={resolveOptions(def, entry.options)} />
                  </ErrorBoundary>
                </Card>
              </div>
            );
          })}
      </div>
    </>
  );
}
