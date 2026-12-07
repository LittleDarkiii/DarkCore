// Customization Studio → Dashboard: Kopfbereich (Begrüßung, Uhr, Datum) und Hintergrundbild.
import { useState } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { ImageUp, LayoutDashboard, X } from "lucide-react";
import { Button, Card, Field, Toggle } from "../../components/ui";
import { api, coverUrl, isTauri } from "../../lib/api";
import { errorText } from "../../lib/format";
import { useGames } from "../../lib/store/games";
import { useSettings } from "../../lib/store/settings";
import { toast } from "../../lib/store/toasts";
import { LOOK_KEYS, readLook, type GreetingMode } from "../dashboard/look";

const GREETINGS: { id: GreetingMode; label: string }[] = [
  { id: "auto", label: "Automatisch" },
  { id: "custom", label: "Eigener Text" },
  { id: "off", label: "Aus" },
];

export function DashboardLookCard() {
  const values = useSettings((s) => s.values);
  const set = useSettings((s) => s.set);
  const look = readLook(values);
  const games = useGames((s) => s.games).filter((g) => g.coverPath);
  const [text, setText] = useState(look.greetingText);
  const save = (k: string, v: string) => void set(k, v);
  const bgGame = look.background.kind === "game" ? look.background.gameId : null;

  async function pickImage() {
    const path = await openDialog({
      title: "Hintergrundbild wählen",
      multiple: false,
      filters: [{ name: "Bilder", extensions: ["png", "jpg", "jpeg", "webp", "gif"] }],
    });
    if (typeof path !== "string") return;
    try {
      const c = await api.importCover(path);
      save(LOOK_KEYS.bg, `file:${c.file}`);
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  return (
    <Card title="Dashboard-Kopf & Hintergrund" icon={<LayoutDashboard />} className="dc-dashlook">
      <div className="dc-dashlook__cols">
        <section>
          <h4 className="dc-fonts__title">Kopfbereich</h4>
          <div className="dc-togglelist">
            <Toggle checked={look.showHero} onChange={(v) => save(LOOK_KEYS.hero, v ? "1" : "0")} label="Kopfbereich anzeigen" />
          </div>
          <Field label="Begrüßung">
            <div className="dc-segmented" role="radiogroup" aria-label="Begrüßung">
              {GREETINGS.map((g) => (
                <button key={g.id} role="radio" aria-checked={look.greeting === g.id} className={look.greeting === g.id ? "is-active" : undefined} onClick={() => save(LOOK_KEYS.greeting, g.id)} disabled={!look.showHero}>
                  {g.label}
                </button>
              ))}
            </div>
          </Field>
          {look.greeting === "custom" && (
            <Field label="Eigener Text" hint="Höchstens 60 Zeichen">
              <input
                className="dc-input"
                value={text}
                maxLength={60}
                placeholder="z. B. Bereit für die nächste Runde?"
                onChange={(e) => setText(e.target.value)}
                onBlur={() => save(LOOK_KEYS.greetingText, text.trim())}
                onKeyDown={(e) => e.key === "Enter" && save(LOOK_KEYS.greetingText, text.trim())}
              />
            </Field>
          )}
          <div className="dc-togglelist">
            <Toggle checked={look.clock24} onChange={(v) => save(LOOK_KEYS.clock, v ? "24" : "12")} label="Uhr im 24-Stunden-Format" disabled={!look.showHero} />
            <Toggle checked={look.seconds} onChange={(v) => save(LOOK_KEYS.seconds, v ? "1" : "0")} label="Sekunden anzeigen" disabled={!look.showHero} />
            <Toggle checked={look.showDate} onChange={(v) => save(LOOK_KEYS.date, v ? "1" : "0")} label="Datum anzeigen" disabled={!look.showHero} />
          </div>
        </section>

        <section>
          <h4 className="dc-fonts__title">Hintergrundbild</h4>
          <Toggle
            checked={look.everywhere}
            onChange={(v) => save(LOOK_KEYS.bgEverywhere, v ? "1" : "0")}
            label="In allen Bereichen zeigen (sonst nur auf dem Dashboard)"
            disabled={look.background.kind === "none"}
          />
          <div className="dc-dashlook__bgrow">
            <Button variant="secondary" icon={<ImageUp />} onClick={() => void pickImage()} disabled={!isTauri()}>
              Eigenes Bild wählen
            </Button>
            {look.background.kind !== "none" && (
              <Button variant="ghost" icon={<X />} onClick={() => save(LOOK_KEYS.bg, "")}>
                Kein Hintergrund
              </Button>
            )}
          </div>
          {look.background.kind === "file" && <p className="dc-studio__hint">Eigenes Bild ist aktiv.</p>}
          {games.length > 0 && (
            <>
              <p className="dc-studio__hint">Oder das Cover eines Spiels:</p>
              <div className="dc-dashlook__covers">
                {games.slice(0, 24).map((g) => (
                  <button
                    key={g.id}
                    className={bgGame === g.id ? "is-active" : undefined}
                    title={g.name}
                    aria-label={`${g.name} als Hintergrund`}
                    aria-pressed={bgGame === g.id}
                    style={{ backgroundImage: `url("${coverUrl(g.coverPath!)}")` }}
                    onClick={() => save(LOOK_KEYS.bg, `game:${g.id}`)}
                  />
                ))}
              </div>
            </>
          )}
          <label className="dc-dashlook__slider">
            <span>Abdunkeln</span>
            <input type="range" min={0} max={90} step={5} value={look.dim} disabled={look.background.kind === "none"} onChange={(e) => save(LOOK_KEYS.bgDim, e.target.value)} />
            <b>{look.dim} %</b>
          </label>
          <label className="dc-dashlook__slider">
            <span>Unschärfe</span>
            <input type="range" min={0} max={20} step={1} value={look.blur} disabled={look.background.kind === "none"} onChange={(e) => save(LOOK_KEYS.bgBlur, e.target.value)} />
            <b>{look.blur} px</b>
          </label>
        </section>
      </div>
    </Card>
  );
}
