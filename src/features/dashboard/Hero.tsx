// Kopfbereich des Dashboards: Begrüßung, Datum und Uhrzeit – im Customization Studio anpassbar.
import { useEffect } from "react";
import { Link } from "react-router-dom";
import { useCoreAwake, useCoreShape, useRank } from "../../lib/store/rank";
import { CoreReactor } from "../ranks/CoreReactor";
import { CORE_DASHBOARD_SETTING } from "../ranks/coreSettings";
import { useNow } from "../../lib/hooks/useNow";
import { useSetting, useSettings } from "../../lib/store/settings";
import { greetingFor, readLook } from "./look";
import { LOCALE, t } from "../../lib/i18n";

const dateFmt = new Intl.DateTimeFormat(LOCALE, {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});
const time24 = new Intl.DateTimeFormat(LOCALE, { hour: "2-digit", minute: "2-digit" });
const time12 = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", hour12: true });
const secFmt = new Intl.DateTimeFormat(LOCALE, { second: "2-digit" });

export function Hero() {
  const look = readLook(useSettings((s) => s.values));
  const now = useNow(look.seconds ? 1000 : 15_000);
  const name = useSetting("user.name").trim();

  const awake = useCoreAwake();
  const core = useSetting(CORE_DASHBOARD_SETTING, "1") !== "0" && awake;
  const shape = useCoreShape();
  useEffect(() => {
    if (core) void useRank.getState().loadCore();
  }, [core]);

  if (!look.showHero) return null;

  // 12-Stunden-Format: „9:41“ und „PM“ getrennt anzeigen
  const parts = look.clock24 ? null : time12.formatToParts(now);
  const clock = look.clock24 ? time24.format(now) : parts!.filter((p) => p.type !== "dayPeriod").map((p) => p.value).join("").trim();
  const period = parts?.find((p) => p.type === "dayPeriod")?.value;

  return (
    <section className={look.greeting === "off" ? "dc-hero is-clockonly" : "dc-hero"}>
      {look.greeting !== "off" && (
        <div className="dc-hero__text">
          <span className="dc-eyebrow">{t("Command Center")}</span>
          {look.greeting === "custom" && look.greetingText.trim() ? (
            <h1 className="dc-hero__greeting">
              <span>{look.greetingText.trim()}</span>
            </h1>
          ) : (
            <h1 className="dc-hero__greeting">
              {greetingFor(now.getHours())},<br />
              <span>{name || t("Spieler")}</span>
            </h1>
          )}
          {!name && look.greeting === "auto" && (
            <Link to="/settings" className="dc-hero__hint">
              {t("Namen festlegen →")}</Link>
          )}
        </div>
      )}

      {core && (
        <Link to="/achievements?tab=rank&core" className="dc-hero__core" title={t("Dein Kern")} aria-label={t("Dein Kern")}>
          <CoreReactor shape={shape} size={168} />
        </Link>
      )}

      <div className="dc-hero__clock" aria-live="off">
        <div className="dc-hero__time">
          {clock}
          {look.seconds && <span className="dc-hero__sec">{secFmt.format(now).padStart(2, "0")}</span>}
          {period && <span className="dc-hero__period">{period}</span>}
        </div>
        {look.showDate && <div className="dc-hero__date">{dateFmt.format(now)}</div>}
      </div>
    </section>
  );
}
