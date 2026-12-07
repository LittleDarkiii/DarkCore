// Quick Tools – praktische Helfer für zwischendurch.
import { PageHeader } from "../../components/ui";
import { CalculatorTool } from "./CalculatorTool";
import { NotesTool } from "./NotesTool";
import { ScreenshotsTool } from "./ScreenshotsTool";
import { ShortcutsTool } from "./ShortcutsTool";
import { TimerTool } from "./TimerTool";
import "./tools.css";
import { t } from "../../lib/i18n";

export function ToolsPage() {
  return (
    <>
      <PageHeader eyebrow={t("Werkzeuge")} title={t("Quick Tools")} description={t("Timer, Rechner, Notizen, Screenshots und deine Schnellzugriffe.")} />
      <div className="dc-tools">
        <TimerTool />
        <CalculatorTool />
        <ShortcutsTool />
        <NotesTool />
        <ScreenshotsTool />
      </div>
    </>
  );
}
