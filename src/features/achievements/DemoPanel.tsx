// Prüffeld für die Erfolge – nur in der Demo-Version (siehe src-tauri/src/demo_achievements.rs).
// Bewusst nur auf Deutsch und ohne t(): Nutzer der echten App sehen diese Ansicht nie.
import { useState } from "react";
import { Check, FlaskConical, Gamepad2, ListChecks, Play, RotateCcw, Sparkles, X } from "lucide-react";
import { Button, Card } from "../../components/ui";
import { api } from "../../lib/api";
import { errorText } from "../../lib/format";
import { useAchievements } from "../../lib/store/achievements";
import { useGames } from "../../lib/store/games";
import { toast } from "../../lib/store/toasts";
import { useTracker } from "../../lib/store/tracker";
import type { Achievement, DemoCheck } from "../../lib/types";

const SCENARIO_BUTTONS = [
  ["hours", "10 Std. in einem Spiel"],
  ["streak", "7 Tage in Folge"],
  ["games", "10 Spiele"],
  ["launchers", "3 Launcher"],
  ["completed", "Durchgespielt"],
  ["night", "Versteckt: Nacht"],
  ["comeback", "Versteckt: Comeback"],
  ["christmas", "Versteckt: Weihnachten"],
  ["newyear", "Versteckt: Silvester"],
  ["genres", "3 Genres"],
  ["long", "3 Std. am Stück"],
  ["perfect", "100 % geschafft"],
  ["halloween", "Versteckt: Halloween"],
  ["all", "160 Tage im Zeitraffer"],
  ["idle", "Nur laufen gelassen"],
] as const;

const MUSIC_BUTTONS = [
  ["music-artist", "12 Std. Sleep Token"],
  ["music-streak", "7 Tage Musik"],
  ["music-artists", "50 Künstler"],
  ["music-gaming", "25 Std. beim Zocken"],
  ["music-loop", "Dauerschleife"],
  ["music-night", "Versteckt: Nacht"],
  ["music-all", "260 Tage im Zeitraffer"],
] as const;

const GAME_SECS = 10;

const RP = { bronze: 10, silver: 25, gold: 60, diamond: 150, secret: 35 };

const sample = (id: string, name: string, description: string, category: Achievement["category"], tier: Achievement["tier"]): Achievement => ({
  id,
  group: "games",
  subject: null,
  art: null,
  name,
  description,
  category,
  tier,
  percent: 100,
  value: 0,
  target: 0,
  days: 0,
  daysTarget: 0,
  gameId: null,
  gameName: null,
  unlockedAt: new Date().toISOString(),
  seen: true,
  rp: RP[tier],
});
const SAMPLES = [
  sample("p1", "Eingespielt", "Beispiel für Bronze", "game", "bronze"),
  sample("p2", "Perfekte Woche", "Beispiel für Silber", "streak", "silver"),
  sample("p3", "Sammler", "Beispiel für Gold", "games", "gold"),
  sample("p4", "Legende", "Beispiel für Diamant", "total", "diamond"),
  sample("p5", "Uhrwerk", "Beispiel für Geheim", "hidden", "secret"),
];

const pause = (secs: number) => new Promise((r) => window.setTimeout(r, secs * 1000));

async function reload() {
  await useGames.getState().load();
  useTracker.getState().bump();
}

export default function DemoPanel() {
  const [results, setResults] = useState<DemoCheck[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const preview = (list: Achievement[]) => useAchievements.setState({ preview: list });

  const guard = (action: () => Promise<void>) => async () => {
    setBusy(true);
    try {
      await action();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const run = (id: string) =>
    guard(async () => {
      const names = await api.demoRun(id);
      setNote(names.length ? `Freigeschaltet: ${names.join(", ")}` : "Kein Erfolg freigeschaltet – so soll es beim Laufenlassen sein.");
      await reload();
    });

  // Wie ein echtes Spiel: Erfolg entsteht währenddessen, Mitteilung und Animation kommen erst danach
  const playGame = guard(async () => {
    const fake = (on: boolean) =>
      useTracker.setState((s) => ({ status: { ...s.status, running: on ? [{ gameId: 0, startedAt: new Date().toISOString() }] : [] } }));
    fake(true);
    try {
      setNote(`„Spiel“ läuft ${GAME_SECS} Sekunden. Jetzt darf hier nichts aufploppen, nur der Mini-Modus leuchtet kurz auf.`);
      await api.demoRun("streak");
      await reload();
      await pause(GAME_SECS);
      await api.demoGameEnded();
    } finally {
      fake(false);
    }
    setNote("„Spiel“ beendet: Jetzt kommen eine Windows-Mitteilung und die Animationen.");
  });

  const failed = results?.filter((r) => !r.ok).length ?? 0;
  return (
    <Card title="Erfolge testen (nur Demo)" icon={<FlaskConical />}>
      <div className="dc-achdemo">
        <section>
          <h4>1. Rechnet alles richtig?</h4>
          <p>Prüft alle Szenarien mit der echten Berechnung, ohne die Demo-Daten zu ändern.</p>
          <Button size="sm" icon={<ListChecks />} disabled={busy} onClick={() => void guard(async () => setResults(await api.demoCheck()))()}>
            Alles prüfen
          </Button>
          {results && (
            <>
              <b className={failed ? "is-bad" : "is-ok"}>{failed ? `${failed} von ${results.length} fehlgeschlagen` : `Alle ${results.length} Prüfungen bestanden`}</b>
              <ul>
                {results.map((r) => (
                  <li key={r.id} className={r.ok ? "is-ok" : "is-bad"}>
                    {r.ok ? <Check /> : <X />}
                    <span>
                      {r.title}
                      <small>
                        {r.unlocked.length > 6 ? `${r.unlocked.length} Erfolge` : r.unlocked.join(", ") || "kein Erfolg"}
                        {!r.ok && ` – erwartet: ${r.expected.join(", ") || "kein Erfolg"}`}
                      </small>
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        <section>
          <h4>2. Animation ansehen</h4>
          <div className="dc-achdemo__row">
            {SAMPLES.map((s) => (
              <Button key={s.id} size="sm" variant="secondary" icon={<Sparkles />} onClick={() => preview([s])}>
                {s.description!.replace("Beispiel für ", "")}
              </Button>
            ))}
            <Button size="sm" variant="secondary" icon={<Sparkles />} onClick={() => preview(SAMPLES)}>
              Mehrere auf einmal
            </Button>
          </div>
        </section>

        <section>
          <h4>3. Wirklich freischalten</h4>
          <p>Ersetzt die Spiele der Demo durch das Szenario. Danach siehst du Badges, Fortschritt, Verlauf und Dashboard dazu.</p>
          <div className="dc-achdemo__row">
            {SCENARIO_BUTTONS.map(([id, label]) => (
              <Button key={id} size="sm" variant="secondary" icon={<Play />} disabled={busy} onClick={() => void run(id)()}>
                {label}
              </Button>
            ))}
          </div>
        </section>

        <section>
          <h4>3b. Musik-Erfolge freischalten</h4>
          <p>Ersetzt die Musik der Demo durch das Szenario. Danach oben auf der Seite auf „Musik“ umschalten.</p>
          <div className="dc-achdemo__row">
            {MUSIC_BUTTONS.map(([id, label]) => (
              <Button key={id} size="sm" variant="secondary" icon={<Play />} disabled={busy} onClick={() => void run(id)()}>
                {label}
              </Button>
            ))}
          </div>
        </section>

        <section>
          <h4>4. Stört es im Spiel?</h4>
          <p>Öffne vorher den Mini-Modus, dann siehst du auch das Aufleuchten.</p>
          <div className="dc-achdemo__row">
            <Button size="sm" variant="secondary" icon={<Gamepad2 />} disabled={busy} onClick={() => void playGame()}>
              Spiel simulieren ({GAME_SECS} Sek.)
            </Button>
            <Button
              size="sm"
              variant="ghost"
              icon={<RotateCcw />}
              disabled={busy}
              onClick={() =>
                void guard(async () => {
                  await api.demoRestore();
                  await reload();
                  setNote("Beispieldaten sind wieder da.");
                })()
              }
            >
              Beispieldaten zurückholen
            </Button>
          </div>
        </section>
        {note && <p role="status">{note}</p>}
      </div>
    </Card>
  );
}
