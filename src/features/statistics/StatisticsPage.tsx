// Gaming Statistics – alles lokal berechnet aus deinen Spielsitzungen.
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  BarChart3,
  CalendarDays,
  Clock,
  Flame,
  History,
  Info,
  PenLine,
  Plus,
  Trash2,
  Trophy,
} from "lucide-react";
import { Meter } from "../../components/charts";
import { Button, Card, ConfirmDialog, EmptyState, PageHeader, Toggle } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { errorText, formatDate, formatDateTime, formatDayLabel, formatPlaytime } from "../../lib/format";
import { groupByDay, timeSpan } from "./range";
import { useSessions, useStats } from "../../lib/hooks/useStats";
import { useGames } from "../../lib/store/games";
import { toast } from "../../lib/store/toasts";
import { useTracker } from "../../lib/store/tracker";
import type { PlaySession, Stats } from "../../lib/types";
import { GameCover } from "../games/GameCover";
import { PartnerLink } from "../games/PartnerCard";
import { partnerFor } from "../games/partners";
import { useSettings } from "../../lib/store/settings";
import { ManualSessionDialog } from "./ManualSessionDialog";
import { PlaytimeChart } from "./PlaytimeChart";
import { RunningNow } from "./RunningNow";
import { GoalsCard } from "./GoalsCard";
import { SuspectHint } from "./SuspectHint";
import { GameRecapBanner } from "./recap/GameRecap";
import "./statistics.css";
import { t, tj, tp } from "../../lib/i18n";

export function StatisticsPage() {
  const { stats, error } = useStats();
  const tracker = useTracker();
  const [adding, setAdding] = useState(false);

  return (
    <>
      <PageHeader
        eyebrow={t("Übersicht")}
        title={t("Statistiken")}
        description={t("Deine Spielzeit – automatisch erfasst oder von Hand eingetragen. Alles bleibt lokal auf deinem PC.")}
        actions={
          <>
            <Toggle
              checked={tracker.status.enabled}
              onChange={(v) => void tracker.setEnabled(v)}
              label={t("Automatisch erfassen")}
              disabled={!isTauri()}
            />
            <Button icon={<Plus />} onClick={() => setAdding(true)}>
              {t("Spielzeit eintragen")}</Button>
          </>
        }
      />

      <GameRecapBanner />
      <TrackingInfo />
      <RunningNow />

      {!isTauri() ? (
        <EmptyState icon={<BarChart3 />} title={t("Nur in der App verfügbar")} />
      ) : error ? (
        <EmptyState icon={<BarChart3 />} title={t("Statistiken konnten nicht geladen werden")} text={error} />
      ) : !stats ? null : stats.sessionCount === 0 ? (
        <div className="dc-stats__empty">
          <EmptyState
            icon={<BarChart3 />}
            title={t("Noch keine Spielzeit erfasst")}
            text={
              tracker.status.enabled
                ? t("Starte ein Spiel aus deiner Bibliothek – DARKCORE erfasst die Spielzeit automatisch. Oder trage vergangene Sitzungen von Hand ein.")
                : t("Die automatische Erfassung ist aus. Schalte sie oben ein oder trage Sitzungen von Hand ein.")
            }
            action={
              <Button size="sm" variant="secondary" icon={<Plus />} onClick={() => setAdding(true)}>
                {t("Spielzeit eintragen")}</Button>
            }
          />
        </div>
      ) : (
        <StatsContent stats={stats} />
      )}

      <ManualSessionDialog open={adding} onClose={() => setAdding(false)} />
    </>
  );
}

/** Hinweis für Spiele, die nicht automatisch erkannt werden können. */
function TrackingInfo() {
  const { status } = useTracker();
  const games = useGames((s) => s.games);
  const missing = games.filter((g) => status.untrackable.includes(g.id));
  if (!status.enabled || !missing.length) return null;
  return (
    <p className="dc-stats__hint">
      <Info />
      <span>
        {tj("Nicht automatisch erfassbar: <b>{value}</b>. Trage unter „Bearbeiten“ den Installationsordner oder den Prozessnamen ein.", { value: missing.map((g) => g.name).join(", ") })}</span>
    </p>
  );
}

function StatsContent({ stats }: { stats: Stats }) {
  return (
    <div className="dc-stats">
      <SuspectHint stats={stats} />
      <div className="dc-stats__tiles">
        <Tile label={t("Gesamt")} value={formatPlaytime(stats.totalSecs)} sub={t("{sessionCount} Sitzungen an {daysPlayed} Tagen", { sessionCount: stats.sessionCount, daysPlayed: stats.daysPlayed })} />
        <Tile label={t("Heute")} value={formatPlaytime(stats.todaySecs)} />
        <Tile label={t("Diese Woche")} value={formatPlaytime(stats.weekSecs)} />
        <Tile label={t("Dieser Monat")} value={formatPlaytime(stats.monthSecs)} />
      </div>

      <Card title={t("Spielzeit-Verlauf")} icon={<CalendarDays />} className="dc-stats__wide">
        <PlaytimeChart stats={stats} details />
      </Card>

      <GoalsCard stats={stats} />
      <TopGames stats={stats} />
      <Records stats={stats} />
      <SessionHistory />
    </div>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="dc-tile">
      <span className="dc-tile__label">{label}</span>
      <span className="dc-tile__value">{value}</span>
      {sub && <span className="dc-tile__sub">{sub}</span>}
    </div>
  );
}

// ── Meistgespielt ────────────────────────────────────────────

function TopGames({ stats }: { stats: Stats }) {
  const games = useGames((s) => s.games);
  const values = useSettings((s) => s.values);
  const top = stats.perGame.slice(0, 6);
  const max = top[0]?.secs ?? 1;
  return (
    <Card title={t("Meistgespielt")} icon={<Trophy />}>
      <ol className="dc-topgames">
        {top.map((item, i) => {
          const game = games.find((g) => g.id === item.gameId);
          const share = stats.totalSecs ? Math.round((item.secs / stats.totalSecs) * 100) : 0;
          return (
            <li key={item.gameId}>
              <span className="dc-topgames__rank">{i + 1}</span>
              <GameCover name={game?.name ?? "?"} coverPath={game?.coverPath ?? null} className="dc-topgames__cover" />
              <div className="dc-topgames__main">
                <Link to={`/games/${item.gameId}`} className="dc-topgames__name">
                  {game?.name ?? t("Entferntes Spiel")}
                </Link>
                <Meter size="sm" percent={(item.secs / max) * 100} warnAt={101} />
                <span className="dc-topgames__meta">
                  {t("{sessions} Sitzungen · {share} % deiner Spielzeit", { sessions: item.sessions, share })}
                  {game && partnerFor(game, values) && <PartnerLink partner={partnerFor(game, values)!} />}
                </span>
              </div>
              <span className="dc-topgames__time">{formatPlaytime(item.secs)}</span>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

// ── Rekorde ──────────────────────────────────────────────────

function Records({ stats }: { stats: Stats }) {
  const games = useGames((s) => s.games);
  const longestGame = games.find((g) => g.id === stats.longestSession?.gameId);
  return (
    <Card title={t("Persönliche Rekorde")} icon={<Flame />}>
      <div className="dc-records">
        <Record
          label={t("Längste Sitzung")}
          value={stats.longestSession ? formatPlaytime(stats.longestSession.durationSecs) : "—"}
          sub={stats.longestSession ? `${longestGame?.name ?? t("Spiel")} · ${formatDate(stats.longestSession.startedAt)}` : undefined}
        />
        <Record
          label={t("Bester Tag")}
          value={stats.bestDay ? formatPlaytime(stats.bestDay.secs) : "—"}
          sub={stats.bestDay ? formatDayLabel(stats.bestDay.date) : undefined}
        />
        <Record label={t("Längste Serie")} value={tp(stats.longestStreak, "{n} Tag", "{n} Tage")} sub={t("in Folge gespielt")} />
        <Record
          label={t("Aktuelle Serie")}
          value={tp(stats.currentStreak, "{n} Tag", "{n} Tage")}
          sub={stats.currentStreak ? t("weiter so!") : t("heute spielen, um eine zu starten")}
        />
        <Record label={t("Ø Sitzung")} value={formatPlaytime(stats.avgSessionSecs)} />
        <Record label={t("Spieltage")} value={String(stats.daysPlayed)} />
      </div>
    </Card>
  );
}

function Record({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="dc-record">
      <span className="dc-record__label">{label}</span>
      <span className="dc-record__value">{value}</span>
      {sub && <span className="dc-record__sub">{sub}</span>}
    </div>
  );
}

// ── Verlauf ──────────────────────────────────────────────────

export function SessionHistory({ gameId, limit = 30 }: { gameId?: number; limit?: number }) {
  const [shown, setShown] = useState(limit);
  const sessions = useSessions(gameId, shown);
  const games = useGames((s) => s.games);
  const bump = useTracker((s) => s.bump);
  const [toDelete, setToDelete] = useState<PlaySession | null>(null);
  const groups = useMemo(() => groupByDay(sessions ?? []), [sessions]);

  async function remove() {
    if (!toDelete) return;
    try {
      await api.deleteSession(toDelete.id);
      toast.success(t("Sitzung gelöscht"));
      bump();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setToDelete(null);
    }
  }

  return (
    <Card title={t("Gaming-Historie")} icon={<History />} className="dc-stats__wide">
      {!sessions?.length ? (
        <p className="dc-text-secondary">{t("Noch keine Sitzungen.")}</p>
      ) : (
        <>
          <div className="dc-history">
            {groups.map((g) => (
              <section key={g.day} className="dc-history__day">
                <header className="dc-history__dayhead">
                  <h4>{g.label}</h4>
                  <span>
                    {formatPlaytime(g.totalSecs)} · {tp(g.sessions.length, "{n} Sitzung", "{n} Sitzungen")}
                  </span>
                </header>
                <ul>
                  {g.sessions.map((s) => {
                    const game = games.find((x) => x.id === s.gameId);
                    return (
                      <li key={s.id} className="dc-history__row">
                        {!gameId && (
                          <span className="dc-history__cover">
                            <GameCover name={s.gameName} coverPath={game?.coverPath ?? null} />
                          </span>
                        )}
                        <span className="dc-history__main">
                          {!gameId && <Link to={`/games/${s.gameId}`}>{s.gameName}</Link>}
                          <small>
                            {timeSpan(s.startedAt, s.durationSecs)}
                            {s.note && <> · {s.note}</>}
                          </small>
                        </span>
                        <span className={s.source === "tracked" ? "dc-history__src" : "dc-history__src is-manual"} title={s.source === "tracked" ? t("Automatisch erfasst") : t("Von Hand eingetragen")}>
                          {s.source === "tracked" ? <Clock /> : <PenLine />}
                          {s.source === "tracked" ? t("Automatisch") : t("Manuell")}
                        </span>
                        <b className="dc-history__dur">{formatPlaytime(s.durationSecs)}</b>
                        <button className="dc-iconbtn" title={t("Sitzung löschen")} aria-label={t("Sitzung {gameName} löschen", { gameName: s.gameName })} onClick={() => setToDelete(s)}>
                          <Trash2 />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
          {sessions.length >= shown && (
            <div className="dc-history__more">
              <Button size="sm" variant="secondary" onClick={() => setShown((n) => n + 50)}>
                {t("Ältere Sitzungen anzeigen")}</Button>
            </div>
          )}
        </>
      )}
      <ConfirmDialog
        open={toDelete != null}
        title={t("Sitzung löschen?")}
        message={
          toDelete
            ? t("{gameName} · {startedAt} · {durationSecs} wird aus deiner Statistik entfernt.", { gameName: toDelete.gameName, startedAt: formatDateTime(toDelete.startedAt), durationSecs: formatPlaytime(toDelete.durationSecs) })
            : ""
        }
        onConfirm={remove}
        onClose={() => setToDelete(null)}
      />
    </Card>
  );
}
