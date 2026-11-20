// Ehrliche Ansicht für Bereiche, die in einer späteren Phase gebaut werden.
// Zeigt, was geplant ist – keine Fake-Funktionen, keine Beispielwerte.
import { Check } from "lucide-react";
import type { NavItem } from "../../app/navigation";
import { Card, PageHeader } from "../../components/ui";
import "./coming-soon.css";

export function ComingSoonPage({ item }: { item: NavItem }) {
  return (
    <>
      <PageHeader eyebrow={`In Entwicklung · Phase ${item.phase}`} title={item.label} description={item.summary} />

      <div className="dc-soon">
        <div className="dc-soon__hero">
          <item.icon className="dc-soon__icon" />
          <span className="dc-soon__phase">P{item.phase}</span>
        </div>

        <Card title="Geplante Funktionen">
          <ul className="dc-soon__list">
            {item.planned.map((feature) => (
              <li key={feature}>
                <Check />
                {feature}
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
