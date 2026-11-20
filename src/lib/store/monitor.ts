// Live-Hardwarewerte. Abgefragt wird nur, solange mindestens eine Ansicht zusieht
// (Monitor-Seite oder Dashboard-Widget) UND das Fenster sichtbar ist.
import { useEffect } from "react";
import { create } from "zustand";
import { api, isTauri } from "../api";
import { errorText } from "../format";
import type { Snapshot } from "../types";

/** Länge des Verlaufs in Messpunkten (1 pro Sekunde) */
export const HISTORY_LENGTH = 60;
const POLL_MS = 1000;

interface MonitorState {
  latest: Snapshot | null;
  history: Snapshot[];
  error: string | null;
  subscribers: number;
}

export const useMonitorStore = create<MonitorState>(() => ({
  latest: null,
  history: [],
  error: null,
  subscribers: 0,
}));

let timer: number | undefined;

async function poll() {
  if (document.hidden) return; // minimiert → nichts abfragen
  try {
    const snap = await api.monitorSnapshot();
    if (!snap) return; // Messung startet gerade
    const { history } = useMonitorStore.getState();
    // Gleicher Messpunkt zweimal abgefragt? Dann nicht doppelt speichern.
    if (history.length && history[history.length - 1]!.timestamp === snap.timestamp) return;
    useMonitorStore.setState({
      latest: snap,
      history: [...history, snap].slice(-HISTORY_LENGTH),
      error: null,
    });
  } catch (e) {
    useMonitorStore.setState({ error: errorText(e) });
  }
}

function subscribe(): () => void {
  const state = useMonitorStore.getState();
  useMonitorStore.setState({ subscribers: state.subscribers + 1 });
  if (state.subscribers === 0 && isTauri()) {
    void poll();
    timer = window.setInterval(() => void poll(), POLL_MS);
  }
  return () => {
    const n = useMonitorStore.getState().subscribers - 1;
    useMonitorStore.setState({ subscribers: n });
    if (n === 0) {
      window.clearInterval(timer);
      // Verlauf verwerfen: nach einer Pause wäre er lückenhaft und irreführend.
      useMonitorStore.setState({ latest: null, history: [] });
    }
  };
}

/** In einer Komponente aufrufen, die Live-Werte anzeigt. */
export function useMonitor() {
  useEffect(() => subscribe(), []);
  return useMonitorStore();
}
