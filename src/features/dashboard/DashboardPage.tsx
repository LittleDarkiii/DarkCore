import { useMemo } from "react";
import { Card, ErrorBoundary } from "../../components/ui";
import { useSetting, useSettings } from "../../lib/store/settings";
import { Hero } from "./Hero";
import { LAYOUT_SETTING_KEY, parseLayout } from "./layout";
import { useGames } from "../../lib/store/games";
import { isWidgetAvailable, resolveOptions, widgetById } from "./widgets/registry";
import { ChristmasGift } from "../season/ChristmasGift";
import { useSpecial } from "../season/useSeason";
import "./dashboard.css";

export function DashboardPage() {
  const raw = useSetting(LAYOUT_SETTING_KEY);
  const layout = useMemo(() => parseLayout(raw), [raw]);
  const values = useSettings((s) => s.values);
  const games = useGames((s) => s.games);
  const special = useSpecial();

  return (
    <>
      <Hero />
      {special === "christmas" && <ChristmasGift />}
      <div className="dc-widgets">
        {layout.widgets
          .filter((w) => w.enabled && isWidgetAvailable(w.id, values) && (widgetById.get(w.id)!.visible?.(values, games) ?? true))
          .map((entry) => {
            const def = widgetById.get(entry.id)!;
            const Widget = def.component;
            const festive = special ? def.festive?.[special] : undefined;
            return (
              <div key={def.id} className="dc-widget" data-span={entry.span} data-festive={festive ? special : undefined}>
                <Card title={festive?.title ?? def.title} icon={festive?.icon ?? def.icon}>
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
