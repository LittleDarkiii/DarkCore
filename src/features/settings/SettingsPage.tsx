// Einstellungen – Phase 2: Profil (Name) + App-Informationen.
// Weitere Bereiche (Autostart, Backup, Sprache …) folgen in Phase 8.
import { useEffect, useState } from "react";
import { Database, Info, User } from "lucide-react";
import { Button, Card, PageHeader } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { useSetting, useSettings } from "../../lib/store/settings";
import type { AppInfo } from "../../lib/types";
import { CoverSourcesCard } from "./CoverSourcesCard";
import { TrackingCard } from "./TrackingCard";
import "./settings.css";

export function SettingsPage() {
  const savedName = useSetting("user.name");
  const setSetting = useSettings((s) => s.set);
  const [name, setName] = useState(savedName);
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [infoError, setInfoError] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);

  useEffect(() => {
    if (!isTauri()) return;
    api.appInfo().then(setInfo).catch((e) => setInfoError(String(e)));
  }, []);

  async function save() {
    await setSetting("user.name", name.trim());
    setJustSaved(true);
    setTimeout(() => setJustSaved(false), 1500);
  }

  const dirty = name.trim() !== savedName;

  return (
    <>
      <PageHeader eyebrow="System" title="Einstellungen" description="Profil und App-Informationen. Weitere Optionen folgen in Phase 8." />

      <div className="dc-settings">
        <Card title="Profil" icon={<User />}>
          <label className="dc-field">
            <span className="dc-field__label">Spielername</span>
            <div className="dc-field__row">
              <input
                className="dc-input"
                value={name}
                maxLength={32}
                placeholder="Wie soll DARKCORE dich nennen?"
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && dirty && void save()}
              />
              <Button onClick={() => void save()} disabled={!dirty && !justSaved}>
                {justSaved ? "Gespeichert" : "Speichern"}
              </Button>
            </div>
            <span className="dc-field__hint">Wird auf dem Dashboard für die Begrüßung verwendet.</span>
          </label>
        </Card>

        <Card title="Über DARKCORE" icon={<Info />}>
          {info ? (
            <dl className="dc-kv">
              <dt>Version</dt>
              <dd>{info.version}</dd>
              <dt>Plattform</dt>
              <dd>{info.platform}</dd>
              <dt>Datenbank-Schema</dt>
              <dd>v{info.schemaVersion}</dd>
            </dl>
          ) : (
            <p className="dc-muted">{infoError ?? (isTauri() ? "Lade …" : "Nur in der App verfügbar.")}</p>
          )}
        </Card>

        <TrackingCard />
        <CoverSourcesCard />

        <Card title="Datenspeicher" icon={<Database />} className="dc-settings__wide">
          <p className="dc-muted">Alle Daten liegen ausschließlich lokal auf deinem PC:</p>
          <code className="dc-code">{info?.dbPath ?? "—"}</code>
        </Card>
      </div>
    </>
  );
}
