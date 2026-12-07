import { useId, useState, type KeyboardEvent } from "react";
import { X } from "lucide-react";
import { t } from "../../lib/i18n";

interface TagInputProps {
  value: string[];
  onChange: (tags: string[]) => void;
  suggestions?: string[];
  placeholder?: string;
  max?: number;
}

/** Mehrere Begriffe (z. B. Kategorien) eingeben. Enter oder Komma fügt hinzu, Backspace entfernt. */
export function TagInput({ value, onChange, suggestions = [], placeholder, max = 10 }: TagInputProps) {
  const [text, setText] = useState("");
  const listId = useId();

  /** Fügt einen oder mehrere (durch Komma getrennte) Begriffe hinzu. */
  const add = (raw: string) => {
    const next = [...value];
    for (const part of raw.split(",")) {
      const tag = part.trim();
      if (!tag || next.length >= max) continue;
      if (next.some((t) => t.toLowerCase() === tag.toLowerCase())) continue;
      next.push(tag);
    }
    if (next.length !== value.length) onChange(next);
    setText("");
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      add(text);
    } else if (e.key === "Backspace" && !text && value.length) {
      onChange(value.slice(0, -1));
    }
  };

  const open = suggestions.filter((s) => !value.some((v) => v.toLowerCase() === s.toLowerCase()));

  return (
    <div className="dc-tags">
      {value.map((tag) => (
        <span key={tag} className="dc-tag">
          {tag}
          <button type="button" aria-label={t("{tag} entfernen", { tag })} onClick={() => onChange(value.filter((t) => t !== tag))}>
            <X />
          </button>
        </span>
      ))}
      <input
        className="dc-tags__input"
        value={text}
        list={listId}
        maxLength={40}
        placeholder={value.length ? "" : placeholder}
        onChange={(e) => {
          const v = e.target.value;
          // Auswahl aus der Vorschlagsliste oder eingefügter Text mit Komma → direkt übernehmen
          if (open.includes(v) || v.includes(",")) add(v);
          else setText(v);
        }}
        onKeyDown={onKey}
        onBlur={() => add(text)}
      />
      <datalist id={listId}>
        {open.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
    </div>
  );
}
