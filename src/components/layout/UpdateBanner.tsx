// Hinweis-Leiste oben im Inhalt, wenn eine neue Version gefunden wurde.
import { Download, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button } from "../ui";
import { useUpdates } from "../../lib/store/updates";
import { t, tj } from "../../lib/i18n";

export function UpdateBanner() {
  const status = useUpdates((s) => s.status);
  const update = useUpdates((s) => s.update);
  const dismissed = useUpdates((s) => s.dismissed);
  const dismiss = useUpdates((s) => s.dismiss);
  const navigate = useNavigate();
  if (status !== "available" || !update || dismissed) return null;

  function show() {
    dismiss();
    navigate("/settings");
    setTimeout(() => document.getElementById("set-system")?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
  }

  return (
    <div className="dc-banner dc-banner--update" role="status">
      <Download />
      <span>
        {tj("<b>DARKCORE {version}</b> ist verfügbar.", { version: update.version })}</span>
      <Button size="sm" onClick={show}>
        {t("Ansehen")}</Button>
      <button type="button" className="dc-banner__close" aria-label={t("Hinweis ausblenden")} onClick={dismiss}>
        <X />
      </button>
    </div>
  );
}
