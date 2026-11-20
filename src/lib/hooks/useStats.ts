import { useEffect, useState } from "react";
import { api, isTauri } from "../api";
import { errorText } from "../format";
import { useTracker } from "../store/tracker";
import type { PlaySession, Stats } from "../types";

/** Lädt Statistiken (alle Spiele oder ein Spiel) und lädt neu, sobald sich Spielzeiten ändern. */
export function useStats(gameId?: number) {
  const revision = useTracker((s) => s.revision);
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isTauri()) return;
    let cancelled = false;
    api
      .getStats(gameId)
      .then((s) => !cancelled && (setStats(s), setError(null)))
      .catch((e) => !cancelled && setError(errorText(e)));
    return () => {
      cancelled = true;
    };
  }, [gameId, revision]);

  return { stats, error };
}

/** Lädt den Sitzungsverlauf (neueste zuerst). */
export function useSessions(gameId?: number, limit = 50) {
  const revision = useTracker((s) => s.revision);
  const [sessions, setSessions] = useState<PlaySession[] | null>(null);

  useEffect(() => {
    if (!isTauri()) return;
    let cancelled = false;
    api
      .listSessions(gameId, limit)
      .then((s) => !cancelled && setSessions(s))
      .catch(() => !cancelled && setSessions([]));
    return () => {
      cancelled = true;
    };
  }, [gameId, limit, revision]);

  return sessions;
}
