import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { useToasts } from "../../lib/store/toasts";
import { t } from "../../lib/i18n";

const ICONS = { success: CheckCircle2, error: AlertTriangle, info: Info };

/** Zeigt die Meldungen aus dem Toast-Speicher unten rechts an. */
export function Toaster() {
  const { toasts, dismiss } = useToasts();
  return (
    <div className="dc-toaster" aria-live="polite">
      {toasts.map((item) => {
        const Icon = ICONS[item.kind];
        return (
          <div key={item.id} className={`dc-toast dc-toast--${item.kind}`}>
            <Icon className="dc-toast__icon" />
            <span>{item.message}</span>
            <button className="dc-iconbtn" aria-label={t("Schließen")} onClick={() => dismiss(item.id)}>
              <X />
            </button>
          </div>
        );
      })}
    </div>
  );
}
