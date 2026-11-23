// Einstellungen → Module: zuschaltbare Erweiterungen (COMMAND, Systemwächter) ein- und ausschalten.
// Ausgeschaltete Module haben keinen Menüpunkt und keinen Hintergrund-Dienst.
import { useState } from "react";
import { Boxes, CheckCircle2, Circle } from "lucide-react";
import { Card, Toggle } from "../../components/ui";
import { isTauri } from "../../lib/api";
import { errorText } from "../../lib/format";
import { MODULES, setModuleEnabled, useModuleEnabled, type ModuleInfo } from "../../lib/modules";
import { toast } from "../../lib/store/toasts";

export function ModulesCard() {
  return (
    <Card title="Module" icon={<Boxes />} className="dc-settings__wide">
      <p className="dc-muted">
        Zusätzliche Funktionen, die du nur bei Bedarf einschaltest. Ausgeschaltete Module erscheinen nicht im Menü und
        laufen nicht im Hintergrund. Deine Einstellungen darin bleiben erhalten.
      </p>
      <div className="dc-modules">
        {MODULES.map((m) => (
          <ModuleTile key={m.id} module={m} />
        ))}
      </div>
    </Card>
  );
}

function ModuleTile({ module: m }: { module: ModuleInfo }) {
  const enabled = useModuleEnabled(m.id);
  const [busy, setBusy] = useState(false);

  const toggle = async (on: boolean) => {
    setBusy(true);
    try {
      await setModuleEnabled(m.id, on);
      toast.success(on ? `${m.name} ist eingeschaltet` : `${m.name} ist ausgeschaltet`);
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className={enabled ? "dc-module is-on" : "dc-module"}>
      <header className="dc-module__head">
        <span className="dc-module__icon">
          <m.icon />
        </span>
        <div className="dc-module__title">
          <h4>{m.name}</h4>
          <span>{m.tagline}</span>
        </div>
        <Toggle checked={enabled} onChange={(v) => void toggle(v)} label={`${m.name} einschalten`} hideLabel disabled={busy || !isTauri()} />
      </header>
      <ul className="dc-module__features">
        {m.features.map((f) => (
          <li key={f}>{f}</li>
        ))}
      </ul>
      <p className="dc-module__status">
        {enabled ? <CheckCircle2 /> : <Circle />}
        {enabled ? `Aktiv · ${m.background}` : "Aus · läuft nicht im Hintergrund"}
      </p>
    </article>
  );
}
