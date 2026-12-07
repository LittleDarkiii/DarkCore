// PC Monitor → Prozesse: was gerade läuft, mit CPU- und RAM-Verbrauch – und Beenden wie im Task-Manager.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Info, ListTree, Loader2, Lock, Search, X } from "lucide-react";
import { ConfirmDialog, EmptyState, PageHeader, Toggle } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { errorText, formatBytes } from "../../lib/format";
import { toast } from "../../lib/store/toasts";
import type { ProcessInfo } from "../../lib/types";
import { t } from "../../lib/i18n";

const POLL_MS = 2000;
const MAX_ROWS = 100;

type SortKey = "cpu" | "memory" | "name";

interface Row {
  key: string;
  name: string;
  cpu: number;
  memory: number;
  count: number;
  pid: number | null;
  exe: string | null;
  /** Alle PIDs dieser Zeile (zusammengefasst: alle gleichnamigen) */
  pids: number[];
  protected: boolean;
}

/** Gleichnamige Prozesse (z. B. viele Browser-Prozesse) zu einer Zeile zusammenfassen. */
export function groupProcesses(list: ProcessInfo[], grouped: boolean): Row[] {
  if (!grouped) {
    return list.map((p) => ({ key: String(p.pid), name: p.name, cpu: p.cpu, memory: p.memory, count: 1, pid: p.pid, exe: p.exe, pids: [p.pid], protected: p.protected }));
  }
  const map = new Map<string, Row>();
  for (const p of list) {
    const key = p.name.toLowerCase();
    const row = map.get(key);
    if (row) {
      row.cpu += p.cpu;
      row.memory += p.memory;
      row.count += 1;
      row.pid = null;
      row.exe = row.exe ?? p.exe;
      row.pids.push(p.pid);
      row.protected = row.protected || p.protected;
    } else {
      map.set(key, { key, name: p.name, cpu: p.cpu, memory: p.memory, count: 1, pid: p.pid, exe: p.exe, pids: [p.pid], protected: p.protected });
    }
  }
  return [...map.values()];
}

export function ProcessesView({ tabs, description }: { tabs: ReactNode; description: string }) {
  const [list, setList] = useState<ProcessInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("cpu");
  const [grouped, setGrouped] = useState(true);
  const [ending, setEnding] = useState<Row | null>(null);

  const load = useCallback(async () => {
    if (document.hidden) return;
    try {
      setList(await api.listProcesses());
      setError(null);
    } catch (e) {
      setError(errorText(e));
    }
  }, []);

  // Nur abfragen, solange dieser Reiter offen und das Fenster sichtbar ist
  useEffect(() => {
    if (!isTauri()) return;
    void load();
    const task = window.setInterval(() => void load(), POLL_MS);
    return () => window.clearInterval(task);
  }, [load]);

  async function endProcess(r: Row) {
    try {
      const rep = await api.killProcesses(r.pids, r.name);
      if (rep.killed) toast.success(t("{name} beendet{value}", { name: r.name, value: rep.killed > 1 ? t(" ({killed} Prozesse)", { killed: rep.killed }) : "" }));
      if (rep.denied)
        toast.error(t("{denied} × {name} konnte nicht beendet werden – der Prozess läuft vermutlich mit Administratorrechten.", { denied: rep.denied, name: r.name }));
      if (!rep.killed && !rep.denied) toast.info(t("{name} läuft bereits nicht mehr.", { name: r.name }));
      setEnding(null);
      void load();
    } catch (e) {
      toast.error(errorText(e));
      setEnding(null);
    }
  }

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const all = groupProcesses(list ?? [], grouped).filter((r) => !q || r.name.toLowerCase().includes(q));
    all.sort((a, b) => (sort === "name" ? a.name.localeCompare(b.name, "de") : sort === "memory" ? b.memory - a.memory : b.cpu - a.cpu || b.memory - a.memory));
    return all;
  }, [list, grouped, query, sort]);

  const totals = useMemo(
    () => (list ?? []).reduce((task, p) => ({ cpu: task.cpu + p.cpu, memory: task.memory + p.memory }), { cpu: 0, memory: 0 }),
    [list],
  );

  return (
    <>
      <PageHeader
        eyebrow={t("System")}
        title={t("PC Monitor")}
        description={description}
        actions={
          list && (
            <span className="dc-live">
              <span className="dc-live__dot" /> {t("Live · 2 s")}</span>
          )
        }
      />
      {tabs}

      {!isTauri() ? (
        <EmptyState icon={<ListTree />} title={t("Nur in der App verfügbar")} text={t("Prozesse können nur in DARKCORE selbst angezeigt werden.")} />
      ) : error ? (
        <EmptyState icon={<ListTree />} title={t("Prozesse nicht lesbar")} text={error} />
      ) : !list ? (
        <div className="dc-monitor__starting">
          <Loader2 className="dc-spin" /> {t("Prozesse werden gelesen …")}</div>
      ) : (
        <div className="dc-procs">
          <div className="dc-procs__bar">
            <label className="dc-procs__search">
              <Search />
              <input className="dc-input" placeholder={t("Prozess suchen …")} value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
            <div className="dc-segmented" role="tablist" aria-label={t("Sortieren nach")}>
              {(
                [
                  ["cpu", "CPU"],
                  ["memory", "RAM"],
                  ["name", "Name"],
                ] as [SortKey, string][]
              ).map(([id, label]) => (
                <button key={id} role="tab" aria-selected={sort === id} className={sort === id ? "is-active" : undefined} onClick={() => setSort(id)}>
                  {label}
                </button>
              ))}
            </div>
            <Toggle checked={grouped} onChange={setGrouped} label={t("Gleichnamige zusammenfassen")} />
            <span className="dc-procs__total">
              {t("{length} Prozesse · CPU {value} % · RAM {memory}", { length: list.length, value: totals.cpu.toFixed(0), memory: formatBytes(totals.memory) })}
            </span>
          </div>

          <div className="dc-procs__table" role="table" aria-label={t("Laufende Prozesse")}>
            <div className="dc-procs__row is-head" role="row">
              <span role="columnheader">{t("Name")}</span>
              <span role="columnheader">CPU</span>
              <span role="columnheader">RAM</span>
              <span role="columnheader">{grouped ? t("Anzahl / PID") : "PID"}</span>
              <span role="columnheader" aria-label={t("Aktion")} />
            </div>
            {rows.slice(0, MAX_ROWS).map((r) => (
              <div key={r.key} className="dc-procs__row" role="row" title={r.exe ?? undefined}>
                <span role="cell" className="dc-procs__name">
                  {r.name}
                </span>
                <span role="cell" className="dc-procs__cpu">
                  <i style={{ width: `${Math.min(100, r.cpu)}%` }} />
                  <b>{r.cpu.toFixed(1)} %</b>
                </span>
                <span role="cell">{formatBytes(r.memory)}</span>
                <span role="cell" className="dc-procs__pid">
                  {r.count > 1 ? `${r.count} ×` : r.pid}
                </span>
                <span role="cell" className="dc-procs__act">
                  {r.protected ? (
                    <span className="dc-procs__lock" title={t("Windows-Kernprozess oder DARKCORE selbst – kann nicht beendet werden")}>
                      <Lock />
                    </span>
                  ) : (
                    <button
                      className="dc-iconbtn"
                      title={r.count > 1 ? t("Alle {count} beenden", { count: r.count }) : t("Beenden")}
                      aria-label={t("{name} beenden", { name: r.name })}
                      onClick={() => setEnding(r)}
                    >
                      <X />
                    </button>
                  )}
                </span>
              </div>
            ))}
          </div>
          {rows.length > MAX_ROWS && <p className="dc-procs__more">{t("Angezeigt werden die ersten {MAXROWS} von {length}.", { MAXROWS: MAX_ROWS, length: rows.length })}</p>}

          <p className="dc-procs__note">
            <Info /> {t("Mit dem X beendest du einen Prozess – wie „Task beenden“ im Task-Manager. Windows-Kernprozesse (Schloss) sind gesperrt. Die erste Messung zeigt noch 0 % CPU – nach 2 Sekunden stimmen die Werte.")}</p>
        </div>
      )}

      <ConfirmDialog
        open={ending !== null}
        title={ending && ending.count > 1 ? t("{count} Prozesse beenden?", { count: ending.count }) : t("Prozess beenden?")}
        message={
          ending
            ? t("„{name}“{value} wird sofort beendet. Nicht gespeicherte Daten in diesem Programm gehen verloren.{value2}", { name: ending.name, value: ending.count > 1 ? ` (alle ${ending.count} Prozesse)` : "", value2: ending.name.toLowerCase() === "explorer.exe" ? " Taskleiste und Desktop verschwinden kurz und starten danach meist von selbst neu." : "" })
            : ""
        }
        confirmLabel={t("Beenden")}
        onConfirm={async () => {
          if (ending) await endProcess(ending);
        }}
        onClose={() => setEnding(null)}
      />
    </>
  );
}
