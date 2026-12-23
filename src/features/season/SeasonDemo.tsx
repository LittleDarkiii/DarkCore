// Vorschau der Saison-Modi – nur in der Demo-Version (Entwickler-Zubehör auf der Seite „Erfolge“).
// Bewusst nur auf Deutsch und ohne t(): Nutzer der echten App sehen diese Ansicht nie.
import { CalendarDays, Gift, Sparkles } from "lucide-react";
import { Button, Card } from "../../components/ui";
import { useSetting, useSettings } from "../../lib/store/settings";
import { LOOK_KEYS } from "../dashboard/look";
import { GIFT_SETTING } from "./gift";
import { SEASON_PREVIEW_SETTING, SEASONS, SPECIAL_SUFFIX, type SeasonId } from "./seasons";

const NAMES: Record<SeasonId, string> = { christmas: "Weihnachten", newyear: "Silvester", easter: "Ostern", halloween: "Halloween" };
const CHOICES = [["off", "Aus"], ...SEASONS.map((s) => [s.id, NAMES[s.id]] as const), ["", "Automatisch (nach Datum)"]] as const;

const XMAS = `christmas${SPECIAL_SUFFIX}`;

const day = new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "numeric", month: "numeric", year: "numeric" });

/** Nächster Zeitraum ab heute – aus derselben Berechnung, die auch umschaltet */
function nextRange(range: (year: number) => { start: Date; end: Date }, now: Date) {
  const year = now.getFullYear();
  const { start, end } = [year - 1, year, year + 1].map(range).find((r) => r.end > now)!;
  const last = new Date(end.getFullYear(), end.getMonth(), end.getDate() - 1);
  return `${day.format(start)} bis ${day.format(last)}`;
}

export default function SeasonDemo() {
  const preview = useSetting(SEASON_PREVIEW_SETTING, "");
  const set = useSettings((s) => s.set);
  const opened = useSetting(GIFT_SETTING, "");
  const background = useSetting(LOOK_KEYS.bg, "");
  const now = new Date();
  // Alles wie vor dem ersten Öffnen: Box zu, Hintergrundbild wieder gesperrt
  const wrapAgain = async () => {
    await set(GIFT_SETTING, "");
    if (background === "special:christmas") await set(LOOK_KEYS.bg, "");
  };
  return (
    <Card title="Saison-Modi ansehen (nur Demo)" icon={<Sparkles />}>
      <div className="dc-achdemo">
        <p>Gilt sofort auf allen Seiten und im Mini-Modus und bleibt eingestellt, bis du etwas anderes wählst.</p>
        <div className="dc-achdemo__row">
          {CHOICES.map(([id, label]) => (
            <Button
              key={id}
              size="sm"
              variant={preview === id ? "primary" : "secondary"}
              aria-pressed={preview === id}
              icon={id === "" ? <CalendarDays /> : undefined}
              onClick={() => void set(SEASON_PREVIEW_SETTING, id)}
            >
              {label}
            </Button>
          ))}
        </div>
        <section>
          <h4>Weihnachts-Special (24. bis 26.12.)</h4>
          <p>Geschenkbox oben im Dashboard, Weihnachts-Quiz im Quiz und das Roulette als „Was spiele ich an Weihnachten?“. Die versteckten Erfolge testest du weiter unten bei „Wirklich freischalten“.</p>
          <div className="dc-achdemo__row">
            <Button size="sm" variant={preview === XMAS ? "primary" : "secondary"} aria-pressed={preview === XMAS} icon={<Gift />} onClick={() => void set(SEASON_PREVIEW_SETTING, XMAS)}>
              Weihnachts-Special
            </Button>
            <Button size="sm" variant="secondary" disabled={!opened} onClick={() => void wrapAgain()}>
              Geschenk wieder einpacken
            </Button>
          </div>
        </section>
        <section>
          <h4>Nächste Termine</h4>
          {SEASONS.map((s) => (
            <p key={s.id}>
              {NAMES[s.id]}: {nextRange(s.range, now)}
            </p>
          ))}
        </section>
      </div>
    </Card>
  );
}
