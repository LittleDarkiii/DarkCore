// Kopfbereich des Dashboards: persönliche Begrüßung, Datum und Uhrzeit.
import { Link } from "react-router-dom";
import { useNow } from "../../lib/hooks/useNow";
import { useSetting } from "../../lib/store/settings";

const dateFmt = new Intl.DateTimeFormat("de-DE", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});
const timeFmt = new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit" });
const secFmt = new Intl.DateTimeFormat("de-DE", { second: "2-digit" });

function greetingFor(hour: number): string {
  if (hour >= 5 && hour < 11) return "Guten Morgen";
  if (hour >= 11 && hour < 17) return "Guten Tag";
  if (hour >= 17 && hour < 22) return "Guten Abend";
  return "Gute Nacht";
}

export function Hero() {
  const now = useNow(1000);
  const name = useSetting("user.name").trim();

  return (
    <section className="dc-hero">
      <div className="dc-hero__text">
        <span className="dc-eyebrow">Command Center</span>
        <h1 className="dc-hero__greeting">
          {greetingFor(now.getHours())},<br />
          <span>{name || "Spieler"}</span>
        </h1>
        {!name && (
          <Link to="/settings" className="dc-hero__hint">
            Namen festlegen →
          </Link>
        )}
      </div>

      <div className="dc-hero__clock" aria-live="off">
        <div className="dc-hero__time">
          {timeFmt.format(now)}
          <span className="dc-hero__sec">{secFmt.format(now).padStart(2, "0")}</span>
        </div>
        <div className="dc-hero__date">{dateFmt.format(now)}</div>
      </div>
    </section>
  );
}
