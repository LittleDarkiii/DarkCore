import type { ReactNode } from "react";

interface CardProps {
  title?: string;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** Grundbaustein für alle Inhaltsflächen (Widgets, Infoboxen, Formulare). */
export function Card({ title, icon, action, className, children }: CardProps) {
  return (
    <section className={["dc-card", className].filter(Boolean).join(" ")}>
      {(title || action) && (
        <header className="dc-card__head">
          {icon && <span className="dc-card__icon">{icon}</span>}
          {title && <h3 className="dc-card__title">{title}</h3>}
          {action && <div className="dc-card__action">{action}</div>}
        </header>
      )}
      <div className="dc-card__body">{children}</div>
    </section>
  );
}
