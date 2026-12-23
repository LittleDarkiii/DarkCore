// Weihnachtsgeschenk: ein einziger gespeicherter Wert.
/** Jahr, in dem die Box zuletzt geöffnet wurde. Leer = noch nie, dann ist auch das Hintergrundbild noch gesperrt. */
export const GIFT_SETTING = "gift.christmas";

/** Jedes Jahr liegt eine neue Box da; das Hintergrundbild bleibt ab dem ersten Öffnen freigeschaltet. */
export const isOpened = (saved: string, now: Date) => saved === String(now.getFullYear());
