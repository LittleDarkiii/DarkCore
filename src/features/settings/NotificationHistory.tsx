// Mitteilungsverlauf: alle Windows-Mitteilungen von DARKCORE (Systemwächter, Timer, Sitzungen, COMMAND).
// Wird in den Einstellungen (alle) und im Systemwächter (nur Warnungen) verwendet.
import { useCallback, useEffect, useState } from "react";
import { BellRing, ChevronRight, Clock3, Flame, Trash2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button, Card, ConfirmDialog, EmptyState } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { errorText, formatDateTime } from "../../lib/format";
import { toast } from "../../lib/store/toasts";
import type { NotificationEntry } from "../../lib/types";
import { t } from "../../lib/i18n";

export const CATEGORY_TEXT: Record<string, string> = {
  watchdog: t("Systemwächter"),
  timer: t("Timer"),
  session: t("Spielsitzung"),
  command: "COMMAND",
  app: "DARKCORE",
  music: t("Musik"),
  scan: t("Spieleerkennung"),
  discovery: "Game Discovery",
  mods: "Mods",
};

const FILTERS: { id: string | null; label: string }[] = [
  { id: null, label: t("Alle") },
  { id: "watchdog", label: t("Systemwächter") },
  { id: "timer", label: t("Timer") },
  { id: "session", label: t("Sitzungen") },
  { id: "command", label: "COMMAND" },
  { id: "scan", label: t("Spieleerkennung") },
  { id: "discovery", label: "Discovery" },
  { id: "mods", label: "Mods" },
];

interface Props {
  /** Nur diese Kategorie zeigen (ohne Filterleiste) */
  category?: string;
  title?: string;
  limit?: number;
  className?: string;
}

export function NotificationHistory({ category, title = t("Mitteilungsverlauf"), limit = 100, className }: Props) {
  const navigate = useNavigate();
  const [filter, setFilter] = useState<string | null>(category ?? null);
  const [items, setItems] = useState<NotificationEntry[] | null>(null);
  const [confirm, setConfirm] = useState(false);

  const load = useCallback(async () => {
    if (!isTauri()) return setItems([]);
    try {
      setItems(await api.listNotifications(filter ?? undefined, limit));
    } catch (e) {
      toast.error(errorText(e));
    }
  }, [filter, limit]);

  useEffect(() => {
    void load();
    // Neue Mitteilungen erscheinen ohne Neuladen der Seite
    const item = window.setInterval(() => !document.hidden && void load(), 30_000);
    return () => window.clearInterval(item);
  }, [load]);

  return (
    <Card
      title={title}
      icon={<BellRing />}
      className={className}
      action={
        !category && items && items.length > 0 ? (
          <Button variant="ghost" size="sm" icon={<Trash2 />} onClick={() => setConfirm(true)}>
            {t("Leeren")}</Button>
        ) : undefined
      }
    >
      {!category && (
        <div className="dc-segmented dc-ntf__filter" role="tablist" aria-label={t("Kategorie")}>
          {FILTERS.map((f) => (
            <button key={f.label} role="tab" aria-selected={filter === f.id} className={filter === f.id ? "is-active" : undefined} onClick={() => setFilter(f.id)}>
              {f.label}
            </button>
          ))}
        </div>
      )}
      {items && items.length === 0 ? (
        <EmptyState compact icon={<BellRing />} title={t("Keine Mitteilungen")} text={t("Hier erscheinen alle Mitteilungen von DARKCORE – die letzten 500 werden aufbewahrt.")} />
      ) : (
        <ul className="dc-ntf">
          {(items ?? []).map((n) => (
            <li key={n.id} className={n.priority === "critical" ? "is-critical" : undefined}>
              <div className="dc-ntf__head">
                <b>{n.title}</b>
                <span>{formatDateTime(n.createdAt)}</span>
              </div>
              {n.body && <p>{n.body}</p>}
              <div className="dc-ntf__tags">
                {!category && <span className="dc-chip">{CATEGORY_TEXT[n.category] ?? n.category}</span>}
                {n.route && (
                  <button className="dc-ntf__open" onClick={() => navigate(n.route!)}>
                    {t("Öffnen")} <ChevronRight />
                  </button>
                )}
                {n.priority === "critical" && (
                  <span className="dc-ntf__tag is-critical">
                    <Flame /> {t("Sofort gezeigt (kritisch)")}</span>
                )}
                {n.deferred && (
                  <span className="dc-ntf__tag">
                    <Clock3 /> {t("Nach dem Spiel gezeigt")}</span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={confirm}
        title={t("Mitteilungsverlauf leeren?")}
        message={t("Alle gespeicherten Mitteilungen werden gelöscht.")}
        confirmLabel={t("Leeren")}
        onConfirm={async () => {
          await api.clearNotifications();
          setConfirm(false);
          await load();
        }}
        onClose={() => setConfirm(false)}
      />
    </Card>
  );
}
