import type { ReactNode } from "react";

interface PageHeaderProps {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}

/** Einheitlicher Seitenkopf: kleine Überzeile, großer Titel, optionale Aktionen rechts. */
export function PageHeader({ eyebrow, title, description, actions }: PageHeaderProps) {
  return (
    <header className="dc-pagehead">
      <div>
        {eyebrow && <span className="dc-eyebrow">{eyebrow}</span>}
        <h1 className="dc-pagehead__title">{title}</h1>
        {description && <p className="dc-pagehead__desc">{description}</p>}
      </div>
      {actions && <div className="dc-pagehead__actions">{actions}</div>}
    </header>
  );
}
