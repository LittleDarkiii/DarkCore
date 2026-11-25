// PC Monitor → Prozesse: was gerade läuft, mit CPU- und RAM-Verbrauch – und Beenden wie im Task-Manager.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Info, ListTree, Loader2, Lock, Search, X } from "lucide-react";
import { ConfirmDialog, EmptyState, PageHeader, Toggle } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { errorText, formatBytes } from "../../lib/format";
import { toast } from "../../lib/store/toasts";
import type { ProcessInfo } from "../../lib/types";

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
    const t = window.setInterval(() => void load(), POLL_MS);
    return () => window.clearInterval(t);
  }, [load]);

  async function endProcess(r: Row) {
    try {
      const rep = await api.killProcesses(r.pids, r.name);
      if (rep.killed) toast.success(`${r.name} beendet${rep.killed > 1 ? ` (${rep.killed} Prozesse)` : ""}`);
      if (rep.denied)
        toast.error(`${rep.denied} × ${r.name} konnte nicht beendet werden – der Prozess läuft vermutlich mit Administratorrechten.`);
      if (!rep.killed && !rep.denied) toast.info(`${r.name} läuft bereits nicht mehr.`);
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
    () => (list ?? []).reduce((t, p) => ({ cpu: t.cpu + p.cpu, memory: t.memory + p.memory }), { cpu: 0, memory: 0 }),
    [list],
  );

  return (
    <>
      <PageHeader
        eyebrow="System"
        title="PC Monitor"
        description={description}
        actions={
          list && (
            <span className="dc-live">
              <span className="dc-live__dot" /> Live · 2 s
            </span>
          )
        }
      />
      {tabs}

      {!isTauri() ? (
        <EmptyState icon={<ListTree />} title="Nur in der App verfügbar" text="Prozesse können nur in DARKCORE selbst angezeigt werden." />
      ) : error ? (
        <EmptyState icon={<ListTree />} title="Prozesse nicht lesbar" text={error} />
      ) : !list ? (
        <div className="dc-monitor__starting">
          <Loader2 className="dc-spin" /> Prozesse werden gelesen …
        </div>
      ) : (
        <div className="dc-procs">
          <div className="dc-procs__bar">
            <label className="dc-procs__search">
              <Search />
              <input className="dc-input" placeholder="Prozess suchen …" value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
            <div className="dc-segmented" role="tablist" aria-label="Sortieren nach">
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
            <Toggle checked={grouped} onChange={setGrouped} label="Gleichnamige zusammenfassen" />
            <span className="dc-procs__total">
              {list.length} Prozesse · CPU {totals.cpu.toFixed(0)} % · RAM {formatBytes(totals.memory)}
            </span>
          </div>

          <div className="dc-procs__table" role="table" aria-label="Laufende Prozesse">
            <div className="dc-procs__row is-head" role="row">
              <span role="columnheader">Name</span>
              <span role="columnheader">CPU</span>
              <span role="columnheader">RAM</span>
              <span role="columnheader">{grouped ? "Anzahl / PID" : "PID"}</span>
              <span role="columnheader" aria-label="Aktion" />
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
                    <span className="dc-procs__lock" title="Windows-Kernprozess oder DARKCORE selbst – kann nicht beendet werden">
                      <Lock />
                    </span>
                  ) : (
                    <button
                      className="dc-iconbtn"
                      title={r.count > 1 ? `Alle ${r.count} beenden` : "Beenden"}
                      aria-label={`${r.name} beenden`}
                      onClick={() => setEnding(r)}
                    >
                      <X />
                    </button>
                  )}
                </span>
              </div>
            ))}
          </div>
          {rows.length > MAX_ROWS && <p className="dc-procs__more">Angezeigt werden die ersten {MAX_ROWS} von {rows.length}.</p>}

          <p className="dc-procs__note">
            <Info /> Mit dem X beendest du einen Prozess – wie „Task beenden“ im Task-Manager. Windows-Kernprozesse (Schloss) sind
            gesperrt. Die erste Messung zeigt noch 0 % CPU – nach 2 Sekunden stimmen die Werte.
          </p>
        </div>
      )}

      <ConfirmDialog
        open={ending !== null}
        title={ending && ending.count > 1 ? `${ending.count} Prozesse beenden?` : "Prozess beenden?"}
        message={
          ending
            ? `„${ending.name}“${ending.count > 1 ? ` (alle ${ending.count} Prozesse)` : ""} wird sofort beendet. Nicht gespeicherte Daten in diesem Programm gehen verloren.${
                ending.name.toLowerCase() === "explorer.exe" ? " Taskleiste und Desktop verschwinden kurz und starten danach meist von selbst neu." : ""
              }`
            : ""
        }
        confirmLabel="Beenden"
        onConfirm={async () => {
          if (ending) await endProcess(ending);
        }}
        onClose={() => setEnding(null)}
      />
    </>
  );
}
