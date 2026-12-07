// Mausrad-Regel für verschachtelte Scrollbereiche (z. B. Mitteilungsverlauf, Schriftliste, Notizen):
// Ein innerer Bereich scrollt erst, nachdem man hineingeklickt (oder per Tastatur hineingesprungen) ist.
// Vorher scrollt das Mausrad die Seite weiter – so muss man lange Listen nicht erst ganz durchscrollen.
//
// „Seiten-Scroller“ sind der Hauptbereich, der Inhalt eines Dialogs und die Seitenleiste; dort scrollt es wie immer.
import { t } from "./i18n";

const ROOT_CLASSES = ["dc-main", "dc-modal__body", "dc-sidebar__scroll"];

export interface ScrollChecks<T> {
  parent: (el: T) => T | null;
  isRoot: (el: T) => boolean;
  canScroll: (el: T) => boolean;
}

/** Vom Ziel nach oben: erster innerer Scrollbereich und der Seiten-Scroller, in dem er liegt. */
export function findScrollers<T>(start: T | null, c: ScrollChecks<T>): { inner: T | null; root: T | null } {
  let inner: T | null = null;
  for (let el = start; el; el = c.parent(el)) {
    if (c.isRoot(el)) return { inner, root: el };
    if (!inner && c.canScroll(el)) inner = el;
  }
  return { inner, root: null };
}

const domChecks: ScrollChecks<HTMLElement> = {
  parent: (el) => el.parentElement,
  isRoot: (el) => ROOT_CLASSES.some((c) => el.classList.contains(c)),
  canScroll: (el) => {
    if (el.scrollHeight <= el.clientHeight + 1) return false;
    const oy = getComputedStyle(el).overflowY;
    return oy === "auto" || oy === "scroll";
  },
};

/** Mausrad-Strecke in Pixeln (Zeilen- und Seitenmodus umrechnen). */
export function wheelPixels(deltaY: number, deltaMode: number, pageHeight: number): number {
  if (deltaMode === 1) return deltaY * 40;
  if (deltaMode === 2) return deltaY * pageHeight;
  return deltaY;
}

let active: HTMLElement | null = null;
const hinted = new WeakMap<HTMLElement, number>();

function showHint(inner: HTMLElement) {
  const now = Date.now();
  if (now - (hinted.get(inner) ?? 0) < 6000) return;
  hinted.set(inner, now);
  const r = inner.getBoundingClientRect();
  const tip = document.createElement("div");
  tip.className = "dc-scrollhint";
  tip.textContent = t("Zum Scrollen hineinklicken");
  tip.style.left = `${r.left + r.width / 2}px`;
  tip.style.top = `${Math.min(r.bottom, window.innerHeight) - 36}px`;
  document.body.appendChild(tip);
  window.setTimeout(() => tip.classList.add("is-out"), 1400);
  window.setTimeout(() => tip.remove(), 1800);
}

function activate(target: EventTarget | null) {
  active = target instanceof HTMLElement ? findScrollers(target, domChecks).inner : null;
}

function onWheel(e: WheelEvent) {
  if (e.ctrlKey || e.deltaY === 0 || !(e.target instanceof HTMLElement)) return;
  const { inner, root } = findScrollers(e.target, domChecks);
  if (!inner || !root) return; // kein verschachtelter Bereich → ganz normal scrollen
  if (active === inner && inner.isConnected) return; // angeklickt → der Bereich scrollt selbst
  e.preventDefault();
  root.scrollBy({ top: wheelPixels(e.deltaY, e.deltaMode, root.clientHeight) });
  showHint(inner);
}

/** Einmal beim Start einschalten (AppShell). Gibt eine Funktion zum Ausschalten zurück. */
export function installScrollGuard(): () => void {
  const down = (e: PointerEvent) => activate(e.target);
  const focus = (e: FocusEvent) => activate(e.target);
  document.addEventListener("wheel", onWheel, { capture: true, passive: false });
  document.addEventListener("pointerdown", down, true);
  document.addEventListener("focusin", focus, true);
  return () => {
    document.removeEventListener("wheel", onWheel, true);
    document.removeEventListener("pointerdown", down, true);
    document.removeEventListener("focusin", focus, true);
    active = null;
  };
}
