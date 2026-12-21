// Command Palette (Strg+K): schnell zu Bereichen, Spielen, Projekten, Schnellzugriffen und Aktionen.
// Pfeiltasten wählen, Enter führt aus, Strg+Enter die zweite Aktion (z. B. Spiel starten), Esc schließt.
import { openPartner } from "../games/PartnerCard";
import { partnersForLibrary } from "../games/partners";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { Search } from "lucide-react";
import { create } from "zustand";
import { availableNavItems } from "../../app/navigation";
import { api, isTauri } from "../../lib/api";
import { errorText } from "../../lib/format";
import { t } from "../../lib/i18n";
import { isModuleEnabled } from "../../lib/modules";
import { useCommand } from "../../lib/store/command";
import { useGames } from "../../lib/store/games";
import { useMini } from "../../lib/store/mini";
import { useProjects } from "../../lib/store/projects";
import { useSettings } from "../../lib/store/settings";
import { toast } from "../../lib/store/toasts";
import { useTracker } from "../../lib/store/tracker";
import { useUpdates } from "../../lib/store/updates";
import type { Shortcut } from "../../lib/types";
import { search, type PaletteGroup, type PaletteItem } from "./search";
import { gameLabel } from "../games/variants";
import "./palette.css";

export const usePalette = create<{ open: boolean; setOpen: (open: boolean) => void }>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));

const GROUP_LABEL: Record<PaletteGroup, string> = {
  actions: t("Aktionen"),
  pages: t("Bereiche"),
  games: t("Spiele"),
  projects: t("Projekte"),
  shortcuts: t("Schnellzugriffe"),
  command: "COMMAND",
};

/** Strg+K (oder Strg+P) öffnet/schließt die Palette – in AppShell einmal einbinden. */
export function CommandPalette() {
  const { open, setOpen } = usePalette();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === "k" || e.key === "K" || e.key === "p" || e.key === "P")) {
        e.preventDefault();
        setOpen(!usePalette.getState().open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setOpen]);

  return open ? <Palette onClose={() => setOpen(false)} /> : null;
}

function Palette({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [shortcuts, setShortcuts] = useState<Shortcut[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);

  const values = useSettings((s) => s.values);
  const games = useGames((s) => s.games);
  const projects = useProjects((s) => s.projects);
  const actions = useCommand((s) => s.actions);
  const tracking = useTracker((s) => s.status.enabled);
  const miniOpen = useMini((s) => s.open);
  const commandOn = isModuleEnabled(values, "command");

  // Daten nachladen, die nicht jede Seite schon geladen hat
  useEffect(() => {
    input.current?.focus();
    if (!isTauri()) return;
    if (!useProjects.getState().loaded) void useProjects.getState().load();
    if (commandOn && !useCommand.getState().loaded) void useCommand.getState().load();
    void useMini.getState().init();
    api.listShortcuts().then(setShortcuts).catch(() => setShortcuts([]));
  }, [commandOn]);

  const items = useMemo<PaletteItem[]>(() => {
    const go = (path: string) => () => navigate(path);
    const act = (fn: () => Promise<unknown>, ok?: string) => () =>
      void fn()
        .then(() => ok && toast.success(ok))
        .catch((e) => toast.error(errorText(e)));
    const out: PaletteItem[] = [
      {
        id: "a:mini",
        group: "actions",
        label: miniOpen ? t("Mini-Modus schließen") : t("Mini-Modus öffnen"),
        keywords: ["mini", "overlay", "fenster", "window"],
        run: () => void useMini.getState().toggle(),
      },
      {
        id: "a:tracking",
        group: "actions",
        label: tracking ? t("Spielzeit-Erfassung ausschalten") : t("Spielzeit-Erfassung einschalten"),
        keywords: ["tracker", "spielzeit", "playtime"],
        run: () => void useTracker.getState().setEnabled(!tracking),
      },
      {
        id: "a:backup",
        group: "actions",
        label: t("Backup jetzt erstellen"),
        keywords: ["sicherung", "backup"],
        run: act(() => api.createBackup("manual"), t("Backup erstellt")),
      },
      {
        id: "a:update",
        group: "actions",
        label: t("Nach Updates suchen"),
        keywords: ["update", "version"],
        run: () => {
          navigate("/settings");
          void useUpdates.getState().checkNow();
        },
      },
      {
        id: "a:feedback",
        group: "actions",
        label: t("Feedback senden"),
        keywords: ["feedback", "wunsch", "fehler", "bug"],
        run: () => {
          navigate("/settings");
          window.setTimeout(() => document.getElementById("set-feedback")?.scrollIntoView({ behavior: "smooth" }), 150);
        },
      },
      {
        id: "a:background",
        group: "actions",
        label: t("DARKCORE in den Hintergrund"),
        keywords: ["tray", "ausblenden", "hide", "minimieren"],
        run: () => void import("@tauri-apps/api/window").then(({ getCurrentWindow }) => getCurrentWindow().close()),
      },
    ];
    for (const p of partnersForLibrary(games, values)) {
      out.push({
        id: `a:partner-${p.id}`,
        group: "actions",
        label: t("{name} öffnen", { name: p.name }),
        hint: t("Empfehlung"),
        keywords: ["empfehlung", "valorant", "league", "lol", "tracker", p.short],
        run: () => openPartner(p),
      });
    }
    for (const n of availableNavItems(values)) {
      out.push({ id: `p:${n.id}`, group: "pages", label: n.label, hint: t("Öffnen"), keywords: [n.id, n.summary], run: go(n.path) });
    }
    out.push({ id: "p:backlog", group: "pages", label: t("Backlog"), hint: t("Öffnen"), keywords: ["backlog", "durchgespielt"], run: go("/games?view=backlog") });
    for (const g of games) {
      out.push({
        id: `g:${g.id}`,
        group: "games",
        label: gameLabel(g, games),
        hint: t("Profil öffnen"),
        keywords: g.categories,
        run: go(`/games/${g.id}`),
        alt: { label: t("Starten"), run: () => void useGames.getState().launch(g.id) },
      });
    }
    for (const p of projects) {
      if (p.archived) continue;
      out.push({ id: `pr:${p.id}`, group: "projects", label: p.name, hint: t("Öffnen"), run: go(`/projects/${p.id}`) });
    }
    for (const s of shortcuts) {
      out.push({ id: `s:${s.id}`, group: "shortcuts", label: s.name, hint: t("Öffnen"), keywords: [s.target], run: act(() => api.openShortcut(s.id)) });
    }
    if (commandOn) {
      for (const a of actions.filter((x) => x.enabled)) {
        out.push({
          id: `c:${a.id}`,
          group: "command",
          label: a.name,
          hint: t("Ausführen"),
          keywords: [a.description],
          run: () => void useCommand.getState().run(a.id),
        });
      }
    }
    return out;
  }, [values, games, projects, shortcuts, actions, commandOn, tracking, miniOpen, navigate]);

  const results = useMemo(() => search(items, query), [items, query]);
  const current = Math.min(active, Math.max(0, results.length - 1));

  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-index="${current}"]`)?.scrollIntoView({ block: "nearest" });
  }, [current]);

  const execute = (item: PaletteItem | undefined, alt = false) => {
    if (!item) return;
    onClose();
    if (alt && item.alt) item.alt.run();
    else item.run();
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => (results.length ? (Math.min(i, results.length - 1) + 1) % results.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (results.length ? (Math.min(i, results.length - 1) - 1 + results.length) % results.length : 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      execute(results[current], e.ctrlKey || e.metaKey);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    }
  };

  let lastGroup: PaletteGroup | null = null;

  return createPortal(
    <div className="dc-palette" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dc-palette__panel" role="dialog" aria-modal aria-label={t("Befehlspalette")} onKeyDown={onKey}>
        <div className="dc-palette__search">
          <Search />
          <input
            ref={input}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("Suchen: Spiele, Bereiche, Aktionen …")}
            aria-label={t("Suchen")}
            aria-controls="dc-palette-list"
            aria-activedescendant={results[current] ? `dc-pal-${current}` : undefined}
            spellCheck={false}
          />
          <kbd>Esc</kbd>
        </div>
        <ul className="dc-palette__list" id="dc-palette-list" role="listbox" ref={list}>
          {results.length === 0 && <li className="dc-palette__empty">{t("Nichts gefunden")}</li>}
          {results.map((item, i) => {
            const head = item.group !== lastGroup && !query.trim() ? GROUP_LABEL[item.group] : null;
            lastGroup = item.group;
            return (
              <li key={item.id} role="presentation">
                {head && <div className="dc-palette__group">{head}</div>}
                <div
                  id={`dc-pal-${i}`}
                  data-index={i}
                  role="option"
                  aria-selected={i === current}
                  className={i === current ? "dc-palette__item is-active" : "dc-palette__item"}
                  onMouseMove={() => i !== current && setActive(i)}
                  onClick={() => execute(item)}
                >
                  <span className="dc-palette__label">{item.label}</span>
                  {query.trim() && <span className="dc-palette__tag">{GROUP_LABEL[item.group]}</span>}
                  {item.alt && (
                    <button
                      className="dc-palette__alt"
                      tabIndex={-1}
                      onClick={(e) => {
                        e.stopPropagation();
                        execute(item, true);
                      }}
                    >
                      {item.alt.label}
                    </button>
                  )}
                  {item.hint && i === current && <span className="dc-palette__hint">{item.hint} ↵</span>}
                </div>
              </li>
            );
          })}
        </ul>
        <footer className="dc-palette__foot">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> {t("auswählen")}
          </span>
          <span>
            <kbd>↵</kbd> {t("öffnen")}
          </span>
          <span>
            <kbd>Strg</kbd>+<kbd>↵</kbd> {t("Spiel starten")}
          </span>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
