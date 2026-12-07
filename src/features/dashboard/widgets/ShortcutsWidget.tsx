import { useEffect, useState } from "react";
import { AppWindow, FolderOpen, Globe, MessageCircle, Zap } from "lucide-react";
import { EmptyState } from "../../../components/ui";
import { api, isTauri } from "../../../lib/api";
import { errorText } from "../../../lib/format";
import { toast } from "../../../lib/store/toasts";
import type { Shortcut } from "../../../lib/types";
import { t } from "../../../lib/i18n";

const ICONS = { folder: FolderOpen, program: AppWindow, url: Globe };

/** Eigene Schnellzugriffe (Ordner, Programme, Links) direkt auf dem Dashboard. */
export function ShortcutsWidget() {
  const [items, setItems] = useState<Shortcut[] | null>(null);

  useEffect(() => {
    if (!isTauri()) return;
    api.listShortcuts().then(setItems).catch(() => setItems([]));
  }, []);

  if (!items) return null;
  if (!items.length) {
    return <EmptyState compact icon={<Zap />} title={t("Keine Schnellzugriffe")} text={t("Lege sie in den Quick Tools an – z. B. Discord oder deinen Clips-Ordner.")} />;
  }

  return (
    <div className="dc-quick">
      {items.slice(0, 6).map((s) => {
        const Icon = s.target.toLowerCase().startsWith("discord://") ? MessageCircle : ICONS[s.kind];
        return (
          <button
            key={s.id}
            className="dc-quick__tile"
            title={s.target}
            onClick={() => api.openShortcut(s.id).catch((e) => toast.error(errorText(e)))}
          >
            <Icon className="dc-quick__icon" />
            <span>{s.name}</span>
          </button>
        );
      })}
    </div>
  );
}
