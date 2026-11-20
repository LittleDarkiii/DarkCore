import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { useToasts } from "../../lib/store/toasts";

const ICONS = { success: CheckCircle2, error: AlertTriangle, info: Info };

/** Zeigt die Meldungen aus dem Toast-Speicher unten rechts an. */
export function Toaster() {
  const { toasts, dismiss } = useToasts();
  return (
    <div className="dc-toaster" aria-live="polite">
      {toasts.map((t) => {
        const Icon = ICONS[t.kind];
        return (
          <div key={t.id} className={`dc-toast dc-toast--${t.kind}`}>
            <Icon className="dc-toast__icon" />
            <span>{t.message}</span>
            <button className="dc-iconbtn" aria-label="Schließen" onClick={() => dismiss(t.id)}>
              <X />
            </button>
          </div>
        );
      })}
    </div>
  );
}
