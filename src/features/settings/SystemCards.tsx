// Einstellungen: Allgemein, Start & Benachrichtigungen, Datenbank, Über & Updates.
import { useCallback, useEffect, useState } from "react";
import { Bell, Database, FolderOpen, Info, Loader2, Power, ShieldCheck, SlidersHorizontal, Sparkles, Wrench } from "lucide-react";
import { HIDDEN_SETTING, NAV_ITEMS, parseHidden } from "../../app/navigation";
import { Button, Card, Field, Toggle } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { errorText, formatBytes } from "../../lib/format";
import { useSetting, useSettings } from "../../lib/store/settings";
import { toast } from "../../lib/store/toasts";
import type { AppInfo, DbInfo } from "../../lib/types";

// ── Allgemein ────────────────────────────────────────────────

export function GeneralCard() {
  const savedName = useSetting("user.name");
  const startPage = useSetting("ui.startPage", "dashboard");
  const hidden = parseHidden(useSetting(HIDDEN_SETTING, "[]"));
  const set = useSettings((s) => s.set);
  const [name, setName] = useState(savedName);
  useEffect(() => setName(savedName), [savedName]);
  const dirty = name.trim() !== savedName;

  return (
    <Card title="Allgemein" icon={<SlidersHorizontal />}>
      <Field label="Spielername" hint="Wird auf dem Dashboard für die Begrüßung verwendet.">
        <div className="dc-field__row">
          <input
            className="dc-input"
            value={name}
            maxLength={32}
            placeholder="Wie soll DARKCORE dich nennen?"
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && dirty && void set("user.name", name.trim())}
          />
          <Button onClick={() => void set("user.name", name.trim()).then(() => toast.success("Name gespeichert"))} disabled={!dirty}>
            Speichern
          </Button>
        </div>
      </Field>
      <Field label="Startseite" hint="Diese Seite öffnet sich beim Start von DARKCORE.">
        <select className="dc-input" value={startPage} onChange={(e) => void set("ui.startPage", e.target.value)}>
          {NAV_ITEMS.filter((n) => !hidden.includes(n.id)).map((n) => (
            <option key={n.id} value={n.id}>
              {n.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Sprache" hint="DARKCORE ist derzeit auf Deutsch. Weitere Sprachen sind für spätere Versionen vorgesehen.">
        <select className="dc-input" value="de" disabled>
          <option value="de">Deutsch</option>
        </select>
      </Field>
    </Card>
  );
}

// ── Start & Benachrichtigungen ───────────────────────────────

export function StartupCard() {
  const [autostart, setAutostart] = useState<boolean | null>(null);
  const minimized = useSetting("startup.minimized", "1") !== "0";
  const notifyTimer = useSetting("notify.timer", "1") !== "0";
  const notifySession = useSetting("notify.session", "1") !== "0";
  const set = useSettings((s) => s.set);

  useEffect(() => {
    if (isTauri()) api.getAutostart().then(setAutostart).catch(() => setAutostart(false));
  }, []);

  async function toggleAutostart(on: boolean) {
    try {
      setAutostart(await api.setAutostart(on));
      toast.success(on ? "DARKCORE startet jetzt mit Windows" : "Autostart ausgeschaltet");
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  return (
    <Card title="Start & Benachrichtigungen" icon={<Power />}>
      <div className="dc-togglelist">
        <Toggle checked={autostart ?? false} onChange={(v) => void toggleAutostart(v)} label="Mit Windows starten" disabled={autostart == null} />
        <Toggle
          checked={minimized}
          onChange={(v) => void set("startup.minimized", v ? "1" : "0")}
          label="Beim Autostart minimiert starten"
          disabled={!autostart}
        />
      </div>
      <div className="dc-settings__sub">
        <Bell /> Benachrichtigungen
      </div>
      <div className="dc-togglelist">
        <Toggle checked={notifyTimer} onChange={(v) => void set("notify.timer", v ? "1" : "0")} label="Wenn ein Gaming-Timer abläuft" />
        <Toggle checked={notifySession} onChange={(v) => void set("notify.session", v ? "1" : "0")} label="Nach einer Spielsitzung (mit gespielter Zeit)" />
      </div>
      <Button
        size="sm"
        variant="secondary"
        icon={<Bell />}
        disabled={!isTauri()}
        onClick={() => void api.testNotification().catch((e) => toast.error(errorText(e)))}
      >
        Test-Benachrichtigung senden
      </Button>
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
      toast.success(`Datenbank optimiert: ${formatBytes(r.before)} → ${formatBytes(r.after)}`);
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
      if (r === "ok") toast.success("Datenbank geprüft: alles in Ordnung");
      else toast.error(`Probleme gefunden: ${r.slice(0, 200)}`);
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card title="Datenbank" icon={<Database />}>
      {info ? (
        <>
          <dl className="dc-kv">
            <dt>Größe</dt>
            <dd>
              {formatBytes(info.sizeBytes)} + {formatBytes(info.coversBytes)} Cover ({info.covers})
            </dd>
            <dt>Inhalt</dt>
            <dd>
              {info.games} Spiele · {info.sessions} Sitzungen · {info.perfMinutes} Messminuten · {info.notes} Notizen ·{" "}
              {info.shortcuts} Schnellzugriffe
            </dd>
            <dt>Schema</dt>
            <dd>Version {info.schemaVersion}</dd>
          </dl>
          <code className="dc-code">{info.path}</code>
        </>
      ) : (
        <p className="dc-muted">{isTauri() ? "Lade …" : "Nur in der App verfügbar."}</p>
      )}
      <div className="dc-row-gap dc-settings__left">
        <Button size="sm" variant="secondary" icon={busy === "check" ? <Loader2 className="dc-spin" /> : <ShieldCheck />} onClick={() => void check()} disabled={!info || busy != null}>
          Prüfen
        </Button>
        <Button size="sm" variant="secondary" icon={busy === "optimize" ? <Loader2 className="dc-spin" /> : <Wrench />} onClick={() => void optimize()} disabled={!info || busy != null}>
          Optimieren
        </Button>
        <Button size="sm" variant="ghost" icon={<FolderOpen />} onClick={() => void api.openDataFolder().catch((e) => toast.error(errorText(e)))} disabled={!info}>
          Ordner öffnen
        </Button>
      </div>
    </Card>
  );
}

// ── Über & Updates ───────────────────────────────────────────

export function AboutCard() {
  const [info, setInfo] = useState<AppInfo | null>(null);
  useEffect(() => {
    if (isTauri()) api.appInfo().then(setInfo).catch(() => undefined);
  }, []);

  return (
    <Card title="Über DARKCORE & Updates" icon={<Info />}>
      <dl className="dc-kv">
        <dt>Version</dt>
        <dd>{info?.version ?? "—"}</dd>
        <dt>Plattform</dt>
        <dd>{info?.platform ?? "—"}</dd>
        <dt>Datenschutz</dt>
        <dd>Alle Daten bleiben lokal. Kein Konto, keine Telemetrie.</dd>
      </dl>
      <div className="dc-update">
        <Sparkles />
        <p>
          <b>Updates</b> werden mit der ersten veröffentlichten Version eingerichtet: DARKCORE prüft dann beim Start auf
          neue Versionen, zeigt dir die Neuerungen und installiert sie erst nach deiner Zustimmung. Jedes Update ist
          digital signiert. Deine Daten bleiben bei Updates erhalten.
        </p>
      </div>
    </Card>
  );
}
