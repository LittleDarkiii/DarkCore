// Einstellungen: Allgemein, Start & Benachrichtigungen, Datenbank.
import { useCallback, useEffect, useState } from "react";
import { SoundPicker } from "./SoundPicker";
import { Bell, Database, FolderOpen, Loader2, Power, ShieldCheck, SlidersHorizontal, Wrench } from "lucide-react";
import { availableNavItems, HIDDEN_SETTING, parseHidden } from "../../app/navigation";
import { Button, Card, Field, Toggle } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { errorText, formatBytes } from "../../lib/format";
import { useSetting, useSettings } from "../../lib/store/settings";
import { toast } from "../../lib/store/toasts";
import { SEASON_AUTO_SETTING } from "../season/seasons";
import type { DbInfo } from "../../lib/types";
import { LANGUAGE_CHOICES, LANGUAGE_NAMES, LANGUAGE_SETTING, rememberLanguage, resolveLanguage, t } from "../../lib/i18n";

// ── Allgemein ────────────────────────────────────────────────

export function GeneralCard() {
  const savedName = useSetting("user.name");
  const startPage = useSetting("ui.startPage", "dashboard");
  const hidden = parseHidden(useSetting(HIDDEN_SETTING, "[]"));
  const set = useSettings((s) => s.set);
  const values = useSettings((s) => s.values);
  const [name, setName] = useState(savedName);
  useEffect(() => setName(savedName), [savedName]);
  const dirty = name.trim() !== savedName;
  const language = useSetting(LANGUAGE_SETTING, "system");
  const seasonAuto = useSetting(SEASON_AUTO_SETTING, "1") !== "0";

  async function changeLanguage(choice: string) {
    rememberLanguage(choice);
    await set(LANGUAGE_SETTING, choice);
    window.location.reload();
  }

  return (
    <Card title={t("Allgemein")} icon={<SlidersHorizontal />}>
      <Field label={t("Spielername")} hint={t("Wird auf dem Dashboard für die Begrüßung verwendet.")}>
        <div className="dc-field__row">
          <input
            className="dc-input"
            value={name}
            maxLength={32}
            placeholder={t("Wie soll DARKCORE dich nennen?")}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && dirty && void set("user.name", name.trim())}
          />
          <Button onClick={() => void set("user.name", name.trim()).then(() => toast.success(t("Name gespeichert")))} disabled={!dirty}>
            {t("Speichern")}</Button>
        </div>
      </Field>
      <Field label={t("Startseite")} hint={t("Diese Seite öffnet sich beim Start von DARKCORE.")}>
        <select className="dc-input" value={startPage} onChange={(e) => void set("ui.startPage", e.target.value)}>
          {availableNavItems(values).filter((n) => !hidden.includes(n.id)).map((n) => (
            <option key={n.id} value={n.id}>
              {n.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t("Sprache")} hint={t("Gilt für die ganze App und ihre Mitteilungen. DARKCORE lädt die Oberfläche dazu kurz neu.")}>
        <select className="dc-input" value={language} onChange={(e) => void changeLanguage(e.target.value)}>
          {LANGUAGE_CHOICES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.id === "system" ? t("Windows-Sprache ({language})", { language: LANGUAGE_NAMES[resolveLanguage("system", navigator.language)] }) : c.label}
            </option>
          ))}
        </select>
      </Field>
      <Toggle checked={seasonAuto} onChange={(v) => void set(SEASON_AUTO_SETTING, v ? "1" : "0")} label={t("Saison-Modi automatisch")} />
      <p className="dc-text-secondary dc-settings__note">
        {t("DARKCORE schmückt sich zu Weihnachten, Silvester, Ostern und Halloween von selbst und danach wieder ab. Deine Akzentfarbe bleibt gespeichert.")}
      </p>
    </Card>
  );
}

// ── Start & Benachrichtigungen ───────────────────────────────

export function StartupCard() {
  const [autostart, setAutostart] = useState<boolean | null>(null);
  const minimized = useSetting("startup.minimized", "1") !== "0";
  const notifyTimer = useSetting("notify.timer", "1") !== "0";
  const notifySession = useSetting("notify.session", "1") !== "0";
  const notifyAchievements = useSetting("notify.achievements", "1") !== "0";
  const set = useSettings((s) => s.set);

  useEffect(() => {
    if (isTauri()) api.getAutostart().then(setAutostart).catch(() => setAutostart(false));
  }, []);

  async function toggleAutostart(on: boolean) {
    try {
      setAutostart(await api.setAutostart(on));
      toast.success(on ? t("DARKCORE startet jetzt mit Windows") : t("Autostart ausgeschaltet"));
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  return (
    <Card title={t("Start & Benachrichtigungen")} icon={<Power />}>
      <div className="dc-togglelist">
        <Toggle checked={autostart ?? false} onChange={(v) => void toggleAutostart(v)} label={t("Mit Windows starten")} disabled={autostart == null} />
        <Toggle
          checked={minimized}
          onChange={(v) => void set("startup.minimized", v ? "1" : "0")}
          label={t("Beim Autostart minimiert starten")}
          disabled={!autostart}
        />
      </div>
      <div className="dc-settings__sub">
        <Bell /> {t("Benachrichtigungen")}</div>
      <div className="dc-togglelist">
        <Toggle checked={notifyTimer} onChange={(v) => void set("notify.timer", v ? "1" : "0")} label={t("Wenn ein Gaming-Timer abläuft")} />
        <Toggle checked={notifySession} onChange={(v) => void set("notify.session", v ? "1" : "0")} label={t("Nach einer Spielsitzung (mit gespielter Zeit)")} />
        <Toggle checked={notifyAchievements} onChange={(v) => void set("notify.achievements", v ? "1" : "0")} label={t("Bei neuen Erfolgen (erst nach dem Spiel)")} />
      </div>
      <div className="dc-settings__sub">
        <Bell /> {t("Mitteilungston")}</div>
      <SoundPicker />
      <Button
        size="sm"
        variant="secondary"
        icon={<Bell />}
        disabled={!isTauri()}
        onClick={() => void api.testNotification().catch((e) => toast.error(errorText(e)))}
      >
        {t("Test-Benachrichtigung senden")}</Button>
    </Card>
  );
}

// ── Datenbank ────────────────────────────────────────────────

export function DatabaseCard() {
  const [info, setInfo] = useState<DbInfo | null>(null);
  const [busy, setBusy] = useState<"optimize" | "check" | null>(null);

  const load = useCallback(async () => {
    if (!isTauri()) return;
    try {
      setInfo(await api.dbInfo());
    } catch (e) {
      toast.error(errorText(e));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function optimize() {
    setBusy("optimize");
    try {
      const r = await api.dbOptimize();
      toast.success(t("Datenbank optimiert: {before} → {after}", { before: formatBytes(r.before), after: formatBytes(r.after) }));
      void load();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(null);
    }
  }

  async function check() {
    setBusy("check");
    try {
      const r = await api.dbIntegrity();
      if (r === "ok") toast.success(t("Datenbank geprüft: alles in Ordnung"));
      else toast.error(t("Probleme gefunden: {value}", { value: r.slice(0, 200) }));
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card title={t("Datenbank")} icon={<Database />}>
      {info ? (
        <>
          <dl className="dc-kv">
            <dt>{t("Größe")}</dt>
            <dd>
              {t("{sizeBytes} + {coversBytes} Cover ({covers})", { sizeBytes: formatBytes(info.sizeBytes), coversBytes: formatBytes(info.coversBytes), covers: info.covers })}</dd>
            <dt>{t("Inhalt")}</dt>
            <dd>
              {t("{games} Spiele · {sessions} Sitzungen · {perfMinutes} Messminuten · {notes} Notizen · {shortcuts} Schnellzugriffe", { games: info.games, sessions: info.sessions, perfMinutes: info.perfMinutes, notes: info.notes, shortcuts: info.shortcuts })}</dd>
            <dt>{t("Schema")}</dt>
            <dd>{t("Version {schemaVersion}", { schemaVersion: info.schemaVersion })}</dd>
          </dl>
          <code className="dc-code">{info.path}</code>
        </>
      ) : (
        <p className="dc-muted">{isTauri() ? t("Lade …") : t("Nur in der App verfügbar.")}</p>
      )}
      <div className="dc-row-gap dc-settings__left">
        <Button size="sm" variant="secondary" icon={busy === "check" ? <Loader2 className="dc-spin" /> : <ShieldCheck />} onClick={() => void check()} disabled={!info || busy != null}>
          {t("Prüfen")}</Button>
        <Button size="sm" variant="secondary" icon={busy === "optimize" ? <Loader2 className="dc-spin" /> : <Wrench />} onClick={() => void optimize()} disabled={!info || busy != null}>
          {t("Optimieren")}</Button>
        <Button size="sm" variant="ghost" icon={<FolderOpen />} onClick={() => void api.openDataFolder().catch((e) => toast.error(errorText(e)))} disabled={!info}>
          {t("Ordner öffnen")}</Button>
      </div>
    </Card>
  );
}
