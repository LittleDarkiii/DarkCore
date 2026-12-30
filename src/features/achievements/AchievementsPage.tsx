// Erfolge: Gesamtfortschritt, nächste Erfolge, alle Badges und Verlauf.
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Award, History, Pin, RefreshCw, Search, ShieldCheck, Star, Target } from "lucide-react";
import { Button, Card, ConfirmDialog, EmptyState, Modal, PageHeader } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { errorText, formatDate, formatDateTime } from "../../lib/format";
import { t, tp } from "../../lib/i18n";
import { useAchievements } from "../../lib/store/achievements";
import { useGames } from "../../lib/store/games";
import { useSetting, useSettings } from "../../lib/store/settings";
import { toast } from "../../lib/store/toasts";
import type { Achievement, AchievementGroup, AchievementTier } from "../../lib/types";
import { isModuleEnabled } from "../../lib/modules";
import { AlbumArt } from "../music/MusicArt";
import { RankOverview } from "../ranks/RankOverview";
import { GOAL_KEYS } from "../statistics/goals";
import { AchievementBadge } from "./AchievementBadge";
import {
  amount,
  CATEGORIES,
  CATEGORY_LABEL,
  filterAchievements,
  GROUP_LABEL,
  SUBJECT_LABEL,
  MAX_PINS,
  MAX_SHOWCASE,
  parsePins,
  parseShowcase,
  PIN_SETTING,
  remaining,
  SHOWCASE_SETTING,
  type StatusFilter,
  TIER_LABEL,
  TIERS,
  togglePin,
  visibleAchievements,
  unlockedByDate,
  upcoming,
} from "./achievements";
import { MINI_ITEMS_SETTING, parseMiniItems } from "../mini/items";
import "../statistics/statistics.css";

const DemoPanel = lazy(() => import("./DemoPanel"));
const RankDemo = lazy(() => import("../ranks/RankDemo"));
const SeasonDemo = lazy(() => import("../season/SeasonDemo"));

type Tab = "rank" | AchievementGroup;

export function AchievementsPage() {
  const list = useAchievements((s) => s.list);
  const [openId, setOpenId] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [params, setParams] = useSearchParams();
  const values = useSettings((s) => s.values);
  const music = isModuleEnabled(values, "music");
  const tabs: Tab[] = music ? ["rank", "games", "music", "app"] : ["rank", "games", "app"];
  const tab = tabs.find((x) => x === params.get("tab")) ?? "rank";
  const visible = useMemo(() => list && visibleAchievements(list, values), [list, values]);
  const [demo, setDemo] = useState(import.meta.env.DEV && !isTauri());
  useEffect(() => {
    if (isTauri()) api.appInfo().then((i) => setDemo(i.demo)).catch(() => undefined);
  }, []);
  const open = list?.find((a) => a.id === openId) ?? null;

  const recompute = async () => {
    try {
      await useAchievements.getState().recompute();
      toast.success(t("Erfolge neu berechnet"));
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setAsking(false);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow={t("Übersicht")}
        title={t("Erfolge")}
        description={
          {
            rank: t("Jeder Erfolg bringt Rangpunkte. Dein Weg führt von IRON bis CORE."),
            games: t("Aus allen Launchern zusammen, berechnet aus deinen erfassten Spielsitzungen – auch rückwirkend."),
            music: t("Aus allen Playern zusammen, berechnet aus deiner gehörten Musik – auch rückwirkend."),
            app: t("Für alles, was du mit DARKCORE machst."),
          }[tab]
        }
        actions={
          <>
            <div className="dc-segmented" role="radiogroup" aria-label={t("Bereich")}>
              {tabs.map((g) => (
                <button key={g} type="button" role="radio" aria-checked={tab === g} className={tab === g ? "is-active" : undefined} onClick={() => setParams({ tab: g }, { replace: true })}>
                  {g === "rank" ? t("Rang") : GROUP_LABEL[g]}
                </button>
              ))}
            </div>
            <Button variant="secondary" icon={<RefreshCw />} disabled={!isTauri()} onClick={() => setAsking(true)}>
            {t("Neu berechnen")}
          </Button>
          </>
        }
      />
      {demo && (
        <Suspense fallback={null}>
          {tab === "rank" ? (
            <RankDemo />
          ) : (
            <>
              <SeasonDemo />
              <DemoPanel />
            </>
          )}
        </Suspense>
      )}
      {visible ? (
        tab === "rank" ? (
          <RankOverview list={visible} />
        ) : (
          <Content key={tab} group={tab} list={visible.filter((a) => a.group === tab)} onOpen={setOpenId} />
        )
      ) : (
        !isTauri() && <EmptyState icon={<Award />} title={t("Nur in der App verfügbar")} />
      )}
      {open && <Detail a={open} onClose={() => setOpenId(null)} />}
      <ConfirmDialog
        open={asking}
        title={t("Erfolge neu berechnen?")}
        message={t(
          "Sinnvoll nach einer Fehlerfassung. Erfolge, die sich mit den vorhandenen Sitzungen nicht mehr belegen lassen, fallen weg – auch solche aus gelöschten Spielen. Rangpunkte und Rang bleiben dir.",
        )}
        confirmLabel={t("Neu berechnen")}
        onConfirm={recompute}
        onClose={() => setAsking(false)}
      />
    </>
  );
}

/** Favoriten für den Mini-Modus an- und abpinnen */
function usePins() {
  const pins = parsePins(useSetting(PIN_SETTING));
  const toggle = (a: Achievement) => {
    const { values, set } = useSettings.getState();
    const visible = visibleAchievements(useAchievements.getState().list ?? [], values).map((x) => x.id);
    const next = togglePin(parsePins(values[PIN_SETTING]), a.id, visible);
    if (!next) {
      toast.info(t("Du hast schon {n} Favoriten angepinnt. Nimm zuerst einen anderen ab.", { n: MAX_PINS }));
      return;
    }
    void set(PIN_SETTING, JSON.stringify(next));
    if (next.length === 1 && next.includes(a.id) && !parseMiniItems(values[MINI_ITEMS_SETTING]).includes("showcase")) {
      toast.info(t("Angepinnt. Einschalten kannst du die Erfolgs-Vitrine in den Einstellungen unter „Mini-Modus“."));
    }
  };
  return { pins, toggle };
}

function Content({ group, list, onOpen }: { group: AchievementGroup; list: Achievement[]; onOpen: (id: string) => void }) {
  // Mit einer Spielzeit-Grenze keine Anreize zum Weiterspielen zeigen
  const limit = useSetting(GOAL_KEYS.kind) === "limit";
  const done = unlockedByDate(list);
  const percent = Math.round((done.length / list.length) * 100);
  const next = limit ? [] : upcoming(list, 3);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [tier, setTier] = useState<AchievementTier | "">("");
  const { pins, toggle } = usePins();
  const found = filterAchievements(list, query, status, tier);

  return (
    <div className="dc-ach">
      <div className="dc-ach__summary">
        <div className="dc-tile">
          <span className="dc-tile__label">{t("Freigeschaltet")}</span>
          <span className="dc-tile__value">
            {done.length} / {list.length}
          </span>
          <span className="dc-ach__bar" role="progressbar" aria-label={t("Gesamtfortschritt")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
            <span style={{ width: `${percent}%` }} />
          </span>
        </div>
        <div className="dc-tile">
          <span className="dc-tile__label">{t("Gesamtfortschritt")}</span>
          <span className="dc-tile__value">{percent} %</span>
        </div>
        <div className="dc-tile">
          <span className="dc-tile__label">{t("Zuletzt freigeschaltet")}</span>
          <span className="dc-tile__value is-text">{done[0]?.name ?? "—"}</span>
          {done[0] && <span className="dc-tile__sub">{formatDate(done[0].unlockedAt)}</span>}
        </div>
      </div>

      {next.length > 0 && (
        <Card title={t("Nächste Erfolge")} icon={<Target />}>
          <div className="dc-ach__next">
            {next.map((a) => (
              <button key={a.id} onClick={() => onOpen(a.id)}>
                <AchievementBadge id={a.id} category={a.category} tier={a.tier} size={44} />
                <span>
                  <b>{a.name}</b>
                  <small>{remaining(a)}</small>
                  <span className="dc-ach__bar" aria-hidden>
                    <span style={{ width: `${a.percent}%` }} />
                  </span>
                </span>
              </button>
            ))}
          </div>
        </Card>
      )}

      <Card title={t("Alle Erfolge")} icon={<Award />}>
        <div className="dc-ach__filter">
          <label className="dc-ach__search">
            <Search aria-hidden />
            <input className="dc-input" type="search" value={query} placeholder={t("Erfolge suchen …")} aria-label={t("Erfolge suchen …")} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <select className="dc-input dc-toolbar__select" aria-label={t("Status")} value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)}>
            <option value="all">{t("Alle anzeigen")}</option>
            <option value="open">{t("Noch offen")}</option>
            <option value="done">{t("Freigeschaltet")}</option>
          </select>
          <select className="dc-input dc-toolbar__select" aria-label={t("Seltenheit")} value={tier} onChange={(e) => setTier(e.target.value as AchievementTier | "")}>
            <option value="">{t("Alle Seltenheiten")}</option>
            {TIERS.map((x) => (
              <option key={x} value={x}>
                {TIER_LABEL[x]}
              </option>
            ))}
          </select>
        </div>
        {!found.length && <p className="dc-text-secondary">{t("Kein Erfolg passt zu deiner Auswahl.")}</p>}
        {CATEGORIES[group].filter((c) => found.some((a) => a.category === c)).map((c) => (
          <section key={c} className="dc-ach__group">
            <h4>{CATEGORY_LABEL[c]}</h4>
            <div className="dc-ach__grid">
              {found
                .filter((a) => a.category === c)
                .map((a) => (
                  <div key={a.id} className="dc-ach__cell">
                    <button className={`dc-ach__item is-${a.tier}${a.unlockedAt ? " is-unlocked" : ""}`} disabled={!a.name} onClick={() => onOpen(a.id)}>
                      <AchievementBadge id={a.id} category={a.category} tier={a.tier} locked={!a.unlockedAt} />
                      <b>{a.name ?? "???"}</b>
                      <small>{a.unlockedAt ? formatDate(a.unlockedAt) : a.name ? `${a.percent} %` : t("Versteckt")}</small>
                      <span className="dc-ach__rp">{a.rp} RP</span>
                    </button>
                    {a.name && (
                      <button
                        className={`dc-ach__pin${pins.includes(a.id) ? " is-on" : ""}`}
                        aria-pressed={pins.includes(a.id)}
                        aria-label={t("{name} im Mini-Modus anpinnen", { name: a.name })}
                        title={pins.includes(a.id) ? t("Nicht mehr im Mini-Modus zeigen") : t("Im Mini-Modus anpinnen")}
                        onClick={() => toggle(a)}
                      >
                        <Pin fill={pins.includes(a.id) ? "currentColor" : "none"} />
                      </button>
                    )}
                  </div>
                ))}
            </div>
          </section>
        ))}
      </Card>

      <Card title={t("Verlauf")} icon={<History />}>
        {done.length ? (
          <ol className="dc-ach__history">
            {done.map((a) => (
              <li key={a.id}>
                <button onClick={() => onOpen(a.id)}>
                  <AchievementBadge id={a.id} category={a.category} tier={a.tier} size={32} />
                  <span>
                    <b>{a.name}</b>
                    <small>{a.description}</small>
                  </span>
                  <time>{formatDateTime(a.unlockedAt)}</time>
                </button>
              </li>
            ))}
          </ol>
        ) : (
          <p className="dc-text-secondary">
            {group === "music"
              ? t("Noch keine Musik-Erfolge – hör einfach Musik, DARKCORE zählt mit.")
              : group === "app"
                ? t("Noch keine DARKCORE-Erfolge – schau dich einfach ein wenig um.")
                : t("Noch keine Erfolge – spiel ein Spiel aus deiner Bibliothek, DARKCORE zählt mit.")}
          </p>
        )}
      </Card>

      <p className="dc-ach__rules">
        <ShieldCheck />
        <span>
          {group === "music" ? t(
            "Musik zählt auch im Hintergrund. Gegen Dauerschleifen zählen höchstens 10 Stunden pro Tag und je Song höchstens 10 Wiedergaben am Tag. Ein Künstler zählt ab 10 Minuten, ein Musiktag ab 15 Minuten.",
          ) : group === "app" ? t(
            "Welchen Bereich du an einem Tag geöffnet hast, bleibt auf deinem PC und zählt nur bei sichtbarem Fenster. Quizrunden, Aufgaben und Aktionen zählen je Tag nur bis zu einer Obergrenze, damit sich nichts erzwingen lässt.",
          ) : t(
            "Gezählt wird nur aktive Spielzeit: Das Spiel ist im Vordergrund und du hast in den letzten Minuten etwas bedient (gespeichert wird nur die Dauer). Ältere Sitzungen ohne diese Messung zählen mit ihrer Dauer. Höchstens 8 Stunden pro Tag, Sitzungen ab 15 Minuten. Von Hand eingetragene Zeit zählt nicht. Deshalb können die Werte von den Statistiken abweichen.",
          )}
        </span>
      </p>
    </div>
  );
}

function Detail({ a, onClose }: { a: Achievement; onClose: () => void }) {
  const games = useGames((s) => s.games);
  const raw = useSettings((s) => s.values[SHOWCASE_SETTING]);
  const set = useSettings((s) => s.set);
  const limit = useSetting(GOAL_KEYS.kind) === "limit";
  const { pins, toggle: togglePinned } = usePins();
  const pinned = pins.includes(a.id);
  const chosen = parseShowcase(raw);
  const isChosen = chosen.includes(a.id);
  const game = games.find((g) => g.id === a.gameId);
  const gameName = game?.name ?? a.gameName;
  const done = a.unlockedAt != null;

  const toggle = () => {
    if (!isChosen && chosen.length >= MAX_SHOWCASE) {
      toast.info(t("Im Dashboard ist Platz für {n} Lieblings-Erfolge. Entferne zuerst einen anderen.", { n: MAX_SHOWCASE }));
      return;
    }
    void set(SHOWCASE_SETTING, JSON.stringify(isChosen ? chosen.filter((id) => id !== a.id) : [...chosen, a.id]));
  };

  return (
    <Modal open title={a.name ?? "???"} onClose={onClose} width={460}>
      <div className="dc-ach__detail">
        <span className="dc-ach__detailbadge">
          <AchievementBadge id={a.id} category={a.category} tier={a.tier} locked={!done} size={96} />
          {a.art && <AlbumArt file={a.art} size={64} />}
        </span>
        <span className={`dc-ach__tier is-${a.tier}`}>
          {TIER_LABEL[a.tier]} · {a.rp} RP
        </span>
        <p>{a.description}</p>
        <dl>
          <dt>{t("Dein Stand")}</dt>
          <dd>{a.value >= a.target ? amount(a, a.value) : `${amount(a, a.value)} / ${amount(a, a.target)}`}</dd>
          {a.daysTarget > 0 && (
            <>
              <dt>{t("Spieltage")}</dt>
              <dd>{a.days >= a.daysTarget ? a.days : `${a.days} / ${a.daysTarget}`}</dd>
            </>
          )}
          {a.subject && (
            <>
              <dt>{SUBJECT_LABEL[a.category] ?? t("Am meisten")}</dt>
              <dd>{a.subject}</dd>
            </>
          )}
          {a.group === "games" && gameName && (
            <>
              <dt>{t("Spiel")}</dt>
              <dd>{game ? <Link to={`/games/${game.id}`}>{gameName}</Link> : gameName}</dd>
            </>
          )}
          {done && (
            <>
              <dt>{t("Freigeschaltet")}</dt>
              <dd>{formatDateTime(a.unlockedAt)}</dd>
            </>
          )}
        </dl>
        {!done && (
          <>
            <span className="dc-ach__bar" aria-hidden>
              <span style={{ width: `${a.percent}%` }} />
            </span>
            {!limit && <small>{remaining(a)}</small>}
          </>
        )}
        {a.name && (
          <Button size="sm" variant="secondary" icon={<Pin fill={pinned ? "currentColor" : "none"} />} onClick={() => togglePinned(a)}>
            {pinned ? t("Nicht mehr im Mini-Modus zeigen") : t("Im Mini-Modus anpinnen")}
          </Button>
        )}
        {done && (
          <Button size="sm" variant="secondary" icon={<Star fill={isChosen ? "currentColor" : "none"} />} onClick={toggle}>
            {isChosen ? t("Aus dem Dashboard entfernen") : t("Im Dashboard zeigen")}
          </Button>
        )}
        {done && <small>{tp(chosen.length, "{n} Lieblings-Erfolg ausgewählt", "{n} Lieblings-Erfolge ausgewählt")}</small>}
      </div>
    </Modal>
  );
}
