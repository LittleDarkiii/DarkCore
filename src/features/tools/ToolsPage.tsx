// Quick Tools – praktische Helfer für zwischendurch.
import { PageHeader } from "../../components/ui";
import { CalculatorTool } from "./CalculatorTool";
import { NotesTool } from "./NotesTool";
import { ScreenshotsTool } from "./ScreenshotsTool";
import { ShortcutsTool } from "./ShortcutsTool";
import { TimerTool } from "./TimerTool";
import "./tools.css";

export function ToolsPage() {
  return (
    <>
      <PageHeader eyebrow="Werkzeuge" title="Quick Tools" description="Timer, Rechner, Notizen, Screenshots und deine Schnellzugriffe." />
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
