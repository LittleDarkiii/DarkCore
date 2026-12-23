// Erfolge: Gesamtfortschritt, nächste Erfolge, alle Badges und Verlauf.
import { lazy, Suspense, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Award, History, RefreshCw, ShieldCheck, Star, Target } from "lucide-react";
import { Button, Card, ConfirmDialog, EmptyState, Modal, PageHeader } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { errorText, formatDate, formatDateTime } from "../../lib/format";
import { t, tp } from "../../lib/i18n";
import { useAchievements } from "../../lib/store/achievements";
import { useGames } from "../../lib/store/games";
import { useSetting, useSettings } from "../../lib/store/settings";
import { toast } from "../../lib/store/toasts";
import type { Achievement, AchievementGroup } from "../../lib/types";
import { isModuleEnabled } from "../../lib/modules";
import { AlbumArt } from "../music/MusicArt";
import { GOAL_KEYS } from "../statistics/goals";
import { AchievementBadge } from "./AchievementBadge";
import {
  amount,
  CATEGORIES,
  CATEGORY_LABEL,
  GROUP_LABEL,
  SUBJECT_LABEL,
  MAX_SHOWCASE,
  parseShowcase,
  remaining,
  SHOWCASE_SETTING,
  TIER_LABEL,
  unlockedByDate,
  upcoming,
} from "./achievements";
import "../statistics/statistics.css";

const DemoPanel = lazy(() => import("./DemoPanel"));
const SeasonDemo = lazy(() => import("../season/SeasonDemo"));

export function AchievementsPage() {
  const list = useAchievements((s) => s.list);
  const [openId, setOpenId] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [group, setGroup] = useState<AchievementGroup>("games");
  const music = useSettings((s) => isModuleEnabled(s.values, "music"));
  const shownGroup: AchievementGroup = music ? group : "games";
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
          shownGroup === "music"
            ? t("Aus allen Playern zusammen, berechnet aus deiner gehörten Musik – auch rückwirkend.")
            : t("Aus allen Launchern zusammen, berechnet aus deinen erfassten Spielsitzungen – auch rückwirkend.")
        }
        actions={
          <>
            {music && (
              <div className="dc-segmented" role="radiogroup" aria-label={t("Bereich")}>
                {(["games", "music"] as const).map((g) => (
                  <button key={g} type="button" role="radio" aria-checked={shownGroup === g} className={shownGroup === g ? "is-active" : undefined} onClick={() => setGroup(g)}>
                    {GROUP_LABEL[g]}
                  </button>
                ))}
              </div>
            )}
            <Button variant="secondary" icon={<RefreshCw />} disabled={!isTauri()} onClick={() => setAsking(true)}>
            {t("Neu berechnen")}
          </Button>
          </>
        }
      />
      {demo && (
        <Suspense fallback={null}>
          <SeasonDemo />
          <DemoPanel />
        </Suspense>
      )}
      {list ? <Content key={shownGroup} group={shownGroup} list={list.filter((a) => a.group === shownGroup)} onOpen={setOpenId} /> : !isTauri() && <EmptyState icon={<Award />} title={t("Nur in der App verfügbar")} />}
      {open && <Detail a={open} onClose={() => setOpenId(null)} />}
      <ConfirmDialog
        open={asking}
        title={t("Erfolge neu berechnen?")}
        message={t(
          "Sinnvoll nach einer Fehlerfassung. Erfolge, die sich mit den vorhandenen Sitzungen nicht mehr belegen lassen, fallen weg – auch solche aus gelöschten Spielen.",
        )}
        confirmLabel={t("Neu berechnen")}
        onConfirm={recompute}
        onClose={() => setAsking(false)}
      />
    </>
  );
}

function Content({ group, list, onOpen }: { group: AchievementGroup; list: Achievement[]; onOpen: (id: string) => void }) {
  // Mit einer Spielzeit-Grenze keine Anreize zum Weiterspielen zeigen
  const limit = useSetting(GOAL_KEYS.kind) === "limit";
  const done = unlockedByDate(list);
  const percent = Math.round((done.length / list.length) * 100);
  const next = limit ? [] : upcoming(list, 3);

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
        {CATEGORIES[group].map((c) => (
          <section key={c} className="dc-ach__group">
            <h4>{CATEGORY_LABEL[c]}</h4>
            <div className="dc-ach__grid">
              {list
                .filter((a) => a.category === c)
                .map((a) => (
                  <button key={a.id} className={a.unlockedAt ? "dc-ach__item is-unlocked" : "dc-ach__item"} disabled={!a.name} onClick={() => onOpen(a.id)}>
                    <AchievementBadge id={a.id} category={a.category} tier={a.tier} locked={!a.unlockedAt} />
                    <b>{a.name ?? "???"}</b>
                    <small>{a.unlockedAt ? formatDate(a.unlockedAt) : a.name ? `${a.percent} %` : t("Versteckt")}</small>
                  </button>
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
              : t("Noch keine Erfolge – spiel ein Spiel aus deiner Bibliothek, DARKCORE zählt mit.")}
          </p>
        )}
      </Card>

      <p className="dc-ach__rules">
        <ShieldCheck />
        <span>
          {group === "music" ? t(
            "Musik zählt auch im Hintergrund. Gegen Dauerschleifen zählen höchstens 10 Stunden pro Tag und je Song höchstens 10 Wiedergaben am Tag. Ein Künstler zählt ab 10 Minuten, ein Musiktag ab 15 Minuten.",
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
        <span className="dc-ach__tier">{TIER_LABEL[a.tier]}</span>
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
