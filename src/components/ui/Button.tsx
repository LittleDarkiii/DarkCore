import type { ButtonHTMLAttributes, ReactNode } from "react";

type Variant = "primary" | "secondary" | "ghost";
type Size = "sm" | "md";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  icon?: ReactNode;
}

/** Standard-Button. `primary` = rote Hauptaktion, `secondary` = Rahmen, `ghost` = nur Text. */
export function Button({ variant = "primary", size = "md", icon, children, className, ...rest }: ButtonProps) {
  const cls = ["dc-btn", `dc-btn--${variant}`, `dc-btn--${size}`, className].filter(Boolean).join(" ");
  return (
    <button type="button" className={cls} {...rest}>
      {icon && <span className="dc-btn__icon">{icon}</span>}
      {children && <span>{children}</span>}
    </button>
  );
}
