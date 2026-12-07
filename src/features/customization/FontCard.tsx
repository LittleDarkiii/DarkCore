// Customization Studio → Schriftart: mitgelieferte Schriftstile, Windows-Schriften oder eine eigene Schriftdatei.
import { useEffect, useMemo, useState } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { Check, FileUp, RotateCcw, Search, Trash2, Type } from "lucide-react";
import { Button, Card, ConfirmDialog } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { cssFamily, DEFAULT_FONT, FONT_PRESETS, FONT_SETTING, parseFont } from "../../lib/fonts";
import { errorText, formatBytes } from "../../lib/format";
import { useSetting, useSettings } from "../../lib/store/settings";
import { toast } from "../../lib/store/toasts";
import type { CustomFont } from "../../lib/types";
import { t, tj } from "../../lib/i18n";

const MAX_LISTED = 60;

export function FontCard() {
  const value = useSetting(FONT_SETTING, DEFAULT_FONT);
  const set = useSettings((s) => s.set);
  const choice = parseFont(value);
  const [system, setSystem] = useState<string[]>([]);
  const [custom, setCustom] = useState<CustomFont[]>([]);
  const [query, setQuery] = useState("");
  const [removing, setRemoving] = useState<CustomFont | null>(null);

  useEffect(() => {
    if (!isTauri()) return;
    api.listSystemFonts().then(setSystem).catch(() => undefined);
    api.listCustomFonts().then(setCustom).catch(() => undefined);
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (q ? system.filter((f) => f.toLowerCase().includes(q)) : system).slice(0, MAX_LISTED);
  }, [system, query]);

  const choose = (v: string) => void set(FONT_SETTING, v);

  async function importFile() {
    const path = await openDialog({
      title: t("Schriftdatei wählen"),
      multiple: false,
      filters: [{ name: t("Schriftarten"), extensions: ["ttf", "otf", "woff", "woff2"] }],
    });
    if (typeof path !== "string") return;
    try {
      const file = await api.importFont(path);
      setCustom(await api.listCustomFonts());
      choose(`custom:${file}`);
      toast.success(t("Schrift „{file}“ übernommen", { file }));
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  async function remove(f: CustomFont) {
    try {
      await api.deleteCustomFont(f.file);
      setCustom(await api.listCustomFonts());
      if (choice.kind === "custom" && choice.file === f.file) choose(DEFAULT_FONT);
      setRemoving(null);
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  const current =
    choice.kind === "preset" ? `Schriftstil „${choice.preset.name}“` : choice.kind === "system" ? `Windows-Schrift „${choice.family}“` : `Eigene Schrift „${choice.file}“`;

  return (
    <Card
      title={t("Schriftart")}
      icon={<Type />}
      className="dc-fonts"
      action={
        value !== DEFAULT_FONT && (
          <Button size="sm" variant="ghost" icon={<RotateCcw />} onClick={() => choose(DEFAULT_FONT)}>
            {t("Standard")}</Button>
        )
      }
    >
      <p className="dc-studio__hint">
        {tj("Aktiv: <b>{current}</b>. Schriftstile kommen mit DARKCORE mit und funktionieren offline; eine Windows- oder eigene Schrift gilt für Überschriften und Text.", { current })}</p>

      <h4 className="dc-fonts__title">{t("Schriftstile")}</h4>
      <div className="dc-fonts__presets" role="radiogroup" aria-label={t("Schriftstile")}>
        {FONT_PRESETS.map((p) => {
          const active = choice.kind === "preset" && choice.preset.id === p.id;
          return (
            <button key={p.id} role="radio" aria-checked={active} className={active ? "dc-fontpreset is-active" : "dc-fontpreset"} onClick={() => choose(`preset:${p.id}`)}>
              <span className="dc-fontpreset__sample" style={{ fontFamily: p.display }}>
                DARKCORE 1234
              </span>
              <span className="dc-fontpreset__text" style={{ fontFamily: p.ui }}>
                {t("Spielzeit, Statistiken und mehr")}</span>
              <span className="dc-fontpreset__name">
                {active && <Check />}
                {p.name}
              </span>
              <small>{p.description}</small>
            </button>
          );
        })}
      </div>

      <div className="dc-fonts__cols">
        <section>
          <h4 className="dc-fonts__title">{tj("Windows-Schriften {value}", { value: system.length > 0 && <span>{system.length}</span> })}</h4>
          <label className="dc-fonts__search">
            <Search />
            <input className="dc-input" placeholder={t("Schrift suchen, z. B. Bahnschrift")} value={query} onChange={(e) => setQuery(e.target.value)} disabled={!isTauri()} />
          </label>
          <ul className="dc-fonts__list" aria-label={t("Windows-Schriften")}>
            {filtered.map((f) => {
              const active = choice.kind === "system" && choice.family === f;
              return (
                <li key={f}>
                  <button className={active ? "is-active" : undefined} onClick={() => choose(`system:${f}`)} style={{ fontFamily: cssFamily(f) }} title={f}>
                    {active && <Check />}
                    {f}
                  </button>
                </li>
              );
            })}
            {isTauri() && filtered.length === 0 && <li className="dc-fonts__empty">{t("Keine passende Schrift gefunden")}</li>}
            {!isTauri() && <li className="dc-fonts__empty">{t("Nur in der DARKCORE-App verfügbar")}</li>}
          </ul>
          {system.length > MAX_LISTED && !query && <p className="dc-studio__hint">{t("Die ersten {MAXLISTED} – tippe oben, um weitere zu finden.", { MAXLISTED: MAX_LISTED })}</p>}
        </section>

        <section>
          <h4 className="dc-fonts__title">{t("Eigene Schrift")}</h4>
          <p className="dc-studio__hint">{t("TTF, OTF, WOFF oder WOFF2 (bis 15 MB). Die Datei wird nur für DARKCORE gespeichert, nicht in Windows installiert.")}</p>
          <Button variant="secondary" icon={<FileUp />} onClick={() => void importFile()} disabled={!isTauri()}>
            {t("Schriftdatei wählen")}</Button>
          {custom.length > 0 && (
            <ul className="dc-fonts__custom">
              {custom.map((f) => {
                const active = choice.kind === "custom" && choice.file === f.file;
                return (
                  <li key={f.file} className={active ? "is-active" : undefined}>
                    <span title={f.file}>
                      {active && <Check />}
                      {f.file}
                      <small>{formatBytes(f.size)}</small>
                    </span>
                    <Button size="sm" variant="secondary" disabled={active} onClick={() => choose(`custom:${f.file}`)}>
                      {active ? t("Aktiv") : t("Verwenden")}
                    </Button>
                    <button className="dc-iconbtn" title={t("Entfernen")} onClick={() => setRemoving(f)}>
                      <Trash2 />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={removing !== null}
        title={t("Schrift entfernen?")}
        message={removing ? t("„{file}“ wird aus DARKCORE entfernt.", { file: removing.file }) : ""}
        onConfirm={async () => {
          if (removing) await remove(removing);
        }}
        onClose={() => setRemoving(null)}
      />
    </Card>
  );
}
