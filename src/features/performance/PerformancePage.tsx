// Performance Center – Hardware-Verläufe über Stunden und Tage + Leistung pro Spiel.
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Cpu, Gauge, History, Network, Thermometer, Trash2, Trophy } from "lucide-react";
import { ChartLegend, LineChart, niceBytes } from "../../components/charts";
import { Card, ConfirmDialog, EmptyState, PageHeader, Toggle } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { errorText, formatDate, formatPercent, formatPlaytime, formatRate, formatTemp } from "../../lib/format";
import { useGames } from "../../lib/store/games";
import { toast } from "../../lib/store/toasts";
import type { GamePerf, PerfHistory, PerfInfo, PerfRange } from "../../lib/types";
import "./performance.css";
import { LOCALE, t } from "../../lib/i18n";

const RANGES: { id: PerfRange; label: string }[] = [
  { id: "1h", label: t("1 Std.") },
  { id: "6h", label: t("6 Std.") },
  { id: "24h", label: t("24 Std.") },
  { id: "7d", label: t("7 Tage") },
  { id: "30d", label: t("30 Tage") },
  { id: "90d", label: t("90 Tage") },
  { id: "1y", label: t("1 Jahr") },
];

const timeFmt = new Intl.DateTimeFormat(LOCALE, { hour: "2-digit", minute: "2-digit" });
const dayTimeFmt = new Intl.DateTimeFormat(LOCALE, { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const dayFmt = new Intl.DateTimeFormat(LOCALE, { day: "2-digit", month: "2-digit" });

export function PerformancePage() {
  const [range, setRange] = useState<PerfRange>("24h");
  const [history, setHistory] = useState<PerfHistory | null>(null);
  const [games, setGames] = useState<GamePerf[]>([]);
  const [info, setInfo] = useState<PerfInfo | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const load = useCallback(async () => {
    if (!isTauri()) return;
    try {
      const [h, g, i] = await Promise.all([api.getPerfHistory(range), api.getPerfGames(), api.getPerfInfo()]);
      setHistory(h);
      setGames(g);
      setInfo(i);
    } catch (e) {
      toast.error(errorText(e));
    }
  }, [range]);

  useEffect(() => {
    void load();
    // Jede Minute kommt ein neuer Messpunkt dazu
    const item = window.setInterval(() => !document.hidden && void load(), 60_000);
    return () => window.clearInterval(item);
  }, [load]);

  async function setRecording(on: boolean) {
    try {
      await api.setPerfRecording(on);
      setInfo((i) => (i ? { ...i, recording: on } : i));
      toast.info(on ? t("Verlauf wird aufgezeichnet") : t("Aufzeichnung pausiert"));
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  async function clear() {
    try {
      await api.clearPerfHistory();
      toast.success(t("Verlauf gelöscht"));
      void load();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setConfirmClear(false);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow={t("System")}
        title={t("Performance")}
        description={t("Hardware-Verläufe über Stunden und Tage – und wie stark deine Spiele den PC fordern.")}
        actions={
          <Toggle
            checked={info?.recording ?? false}
            onChange={(v) => void setRecording(v)}
            label={t("Verlauf aufzeichnen")}
            disabled={!info}
          />
        }
      />

      {!isTauri() ? (
        <EmptyState icon={<Gauge />} title={t("Nur in der App verfügbar")} />
      ) : !history || !info ? null : (
        <>
          <div className="dc-perf__bar">
            <div className="dc-segmented" role="tablist" aria-label={t("Zeitraum")}>
              {RANGES.map((r) => (
                <button key={r.id} className={range === r.id ? "is-active" : undefined} onClick={() => setRange(r.id)}>
                  {r.label}
                </button>
              ))}
            </div>
            <span className="dc-perf__info">
              {info.oldest
                ? t("Aufgezeichnet seit {toISOString} · Minutenwerte {retentionDays} Tage, danach Stundenwerte {hourlyDays} Tage · 1 Messung alle 5 s", { toISOString: formatDate(new Date(info.oldest * 1000).toISOString()), retentionDays: info.retentionDays, hourlyDays: info.hourlyDays })
                : t("Noch keine Aufzeichnung")}
            </span>
          </div>

          {history.minutes === 0 ? (
            <div className="dc-perf__empty">
              <EmptyState
                icon={<History />}
                title={info.recording ? t("Aufzeichnung läuft") : t("Aufzeichnung ist pausiert")}
                text={
                  info.recording
                    ? t("Für diesen Zeitraum gibt es noch keine Werte. Der erste Messpunkt erscheint nach etwa einer Minute.")
                    : t("Schalte „Verlauf aufzeichnen“ oben ein, um Hardware-Verläufe zu sammeln.")
                }
              />
            </div>
          ) : (
            <Charts history={history} range={range} />
          )}

          <GameTable games={games} />

          {info.oldest && (
            <div className="dc-perf__footer">
              <button className="dc-perf__clear" onClick={() => setConfirmClear(true)}>
                <Trash2 /> {t("Verlauf löschen")}</button>
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        open={confirmClear}
        title={t("Verlauf löschen?")}
        message={t("Alle gespeicherten Hardware-Verläufe werden gelöscht. Spielzeiten und Statistiken bleiben erhalten.")}
        onConfirm={clear}
        onClose={() => setConfirmClear(false)}
      />
    </>
  );
}

function Charts({ history, range }: { history: PerfHistory; range: PerfRange }) {
  const p = history.points;
  const short = range === "1h" || range === "6h" || range === "24h";
  const label = (slot: number) => dayTimeFmt.format(new Date((p[slot]?.t ?? history.from) * 1000));
  const axisStart = short ? timeFmt.format(new Date(history.from * 1000)) : dayFmt.format(new Date(history.from * 1000));
  const common = { slots: p.length, axisStart, axisEnd: "jetzt", slotLabel: label };
  const hasCpuTemp = p.some((x) => x.cpuTemp != null);
  const hasGpuTemp = p.some((x) => x.gpuTemp != null);

  const avg = (vals: (number | null)[]) => {
    const v = vals.filter((x): x is number => x != null);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };

  return (
    <div className="dc-perf">
      <Card title={t("Auslastung")} icon={<Cpu />} className="dc-perf__wide">
        <ChartLegend
          items={[
            { label: "CPU", color: "var(--dc-chart-1)", value: `Ø ${formatPercent(avg(p.map((x) => x.cpu)))}` },
            { label: "GPU", color: "var(--dc-chart-2)", value: `Ø ${formatPercent(avg(p.map((x) => x.gpu)))}` },
          ]}
        />
        <LineChart
          ariaLabel={t("CPU- und GPU-Auslastung")}
          series={[
            { label: "CPU", color: "var(--dc-chart-1)", values: p.map((x) => x.cpu) },
            { label: "GPU", color: "var(--dc-chart-2)", values: p.map((x) => x.gpu) },
          ]}
          max={100}
          height={190}
          format={(v) => formatPercent(v)}
          {...common}
        />
      </Card>

      <Card title={t("Temperaturen")} icon={<Thermometer />}>
        {hasCpuTemp || hasGpuTemp ? (
          <>
            <ChartLegend
              items={[
                ...(hasCpuTemp ? [{ label: "CPU", color: "var(--dc-chart-1)", value: `max. ${formatTemp(Math.max(...p.map((x) => x.cpuTemp ?? 0)))}` }] : []),
                ...(hasGpuTemp ? [{ label: "GPU", color: "var(--dc-chart-2)", value: `max. ${formatTemp(Math.max(...p.map((x) => x.gpuTemp ?? 0)))}` }] : []),
              ]}
            />
            <LineChart
              ariaLabel={t("Temperaturen")}
              series={[
                ...(hasCpuTemp ? [{ label: "CPU", color: "var(--dc-chart-1)", values: p.map((x) => x.cpuTemp) }] : []),
                ...(hasGpuTemp ? [{ label: "GPU", color: "var(--dc-chart-2)", values: p.map((x) => x.gpuTemp) }] : []),
              ]}
              max={100}
              height={160}
              format={(v) => formatTemp(v)}
              {...common}
            />
            {!hasCpuTemp && (
              <p className="dc-perf__note">{t("CPU-Temperatur nur mit LibreHardwareMonitor verfügbar (siehe Einstellungen → CPU-Temperatur).")}</p>
            )}
          </>
        ) : (
          <EmptyState compact icon={<Thermometer />} title={t("Keine Temperaturwerte")} text={t("Weder CPU- noch GPU-Temperatur sind auf diesem System messbar.")} />
        )}
      </Card>

      <Card title={t("Arbeitsspeicher")} icon={<Gauge />}>
        <ChartLegend items={[{ label: t("RAM belegt"), color: "var(--dc-accent)", value: `Ø ${formatPercent(avg(p.map((x) => x.ram)))}` }]} />
        <LineChart
          ariaLabel={t("RAM-Belegung")}
          series={[{ label: "RAM", color: "var(--dc-accent)", values: p.map((x) => x.ram) }]}
          max={100}
          height={160}
          format={(v) => formatPercent(v)}
          {...common}
        />
      </Card>

      <Card title={t("Netzwerk")} icon={<Network />} className="dc-perf__wide">
        <ChartLegend
          items={[
            { label: t("Download"), color: "var(--dc-chart-1)", value: `Ø ${formatRate(avg(p.map((x) => x.netRx)))}` },
            { label: t("Upload"), color: "var(--dc-chart-2)", value: `Ø ${formatRate(avg(p.map((x) => x.netTx)))}` },
          ]}
        />
        <LineChart
          ariaLabel={t("Netzwerk")}
          series={[
            { label: t("Download"), color: "var(--dc-chart-1)", values: p.map((x) => x.netRx) },
            { label: t("Upload"), color: "var(--dc-chart-2)", values: p.map((x) => x.netTx) },
          ]}
          nice={niceBytes}
          height={160}
          format={formatRate}
          {...common}
        />
      </Card>
    </div>
  );
}

function GameTable({ games }: { games: GamePerf[] }) {
  const library = useGames((s) => s.games);
  return (
    <Card title={t("Leistung pro Spiel")} icon={<Trophy />} className="dc-perf__games">
      {games.length === 0 ? (
        <p className="dc-text-secondary">
          {t("Sobald du mit laufender Aufzeichnung spielst, siehst du hier, wie stark jedes Spiel CPU, GPU und RAM fordert.")}</p>
      ) : (
        <table className="dc-table">
          <thead>
            <tr>
              <th>{t("Spiel")}</th>
              <th>{t("Aufgezeichnet")}</th>
              <th>{t("Ø CPU")}</th>
              <th>{t("Ø GPU")}</th>
              <th>{t("GPU max.")}</th>
              <th>{t("Ø RAM")}</th>
              <th>{t("GPU-Temp. max.")}</th>
              <th>{t("CPU-Temp. max.")}</th>
            </tr>
          </thead>
          <tbody>
            {games.map((g) => (
              <tr key={g.gameId}>
                <td>
                  <Link to={`/games/${g.gameId}`}>{library.find((x) => x.id === g.gameId)?.name ?? t("Spiel")}</Link>
                </td>
                <td>{formatPlaytime(g.minutes * 60)}</td>
                <td className="dc-table__num">{formatPercent(g.cpuAvg)}</td>
                <td className="dc-table__num">{formatPercent(g.gpuAvg)}</td>
                <td className="dc-table__num">{formatPercent(g.gpuMax)}</td>
                <td className="dc-table__num">{formatPercent(g.ramAvg)}</td>
                <td className="dc-table__num">{formatTemp(g.gpuTempMax)}</td>
                <td className="dc-table__num">{formatTemp(g.cpuTempMax)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="dc-perf__note">{t("Vorbereitet für FPS-Messung: Bildraten können später in denselben Verlauf aufgenommen werden.")}</p>
    </Card>
  );
}
