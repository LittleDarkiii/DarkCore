// Phase 1: Systemstatus-Ansicht. Prüft, ob Frontend ↔ Backend ↔ Datenbank zusammenarbeiten.
// Wird in Phase 2 durch App-Rahmen (Sidebar, Dashboard) ersetzt.
import { useEffect, useState } from "react";
import { api, isTauri } from "../lib/api";
import type { AppInfo, Settings } from "../lib/types";
import "./App.css";

type Status =
  | { kind: "loading" }
  | { kind: "ok"; info: AppInfo; settings: Settings }
  | { kind: "error"; message: string };

export function App() {
  const [status, setStatus] = useState<Status>({ kind: "loading" });
  const [name, setName] = useState("");
  const [saved, setSaved] = useState(false);

  async function load() {
    if (!isTauri()) {
      setStatus({ kind: "error", message: "Läuft im Browser – bitte über „npm run app“ starten." });
      return;
    }
    try {
      const [info, settings] = await Promise.all([api.appInfo(), api.getSettings()]);
      setStatus({ kind: "ok", info, settings });
      setName(settings["user.name"] ?? "");
    } catch (e) {
      setStatus({ kind: "error", message: String(e) });
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function saveName() {
    try {
      await api.setSetting("user.name", name.trim());
      setSaved(true);
      setTimeout(() => setSaved(false), 1500);
      void load();
    } catch (e) {
      setStatus({ kind: "error", message: String(e) });
    }
  }

  return (
    <main className="boot">
      <header className="boot__brand">
        <span className="boot__mark" aria-hidden />
        <h1>
          DARK<span>CORE</span>
        </h1>
        <p>Gaming Command Center · Systemprüfung</p>
      </header>

      {status.kind === "loading" && <p className="boot__muted">Verbinde mit Backend …</p>}

      {status.kind === "error" && (
        <div className="boot__card boot__card--error">
          <strong>Fehler</strong>
          <p>{status.message}</p>
        </div>
      )}

      {status.kind === "ok" && (
        <>
          <section className="boot__grid">
            <InfoCard label="Version" value={status.info.version} />
            <InfoCard label="Datenbank-Schema" value={`v${status.info.schemaVersion}`} />
            <InfoCard label="Plattform" value={status.info.platform} />
            <InfoCard label="Status" value="Bereit" accent />
          </section>

          <div className="boot__card">
            <span className="boot__label">Datenbank-Datei</span>
            <code className="boot__path">{status.info.dbPath}</code>
          </div>

          <div className="boot__card">
            <span className="boot__label">Test: Einstellung dauerhaft speichern</span>
            <div className="boot__row">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && void saveName()}
                placeholder="Dein Spielername"
                maxLength={32}
              />
              <button onClick={() => void saveName()}>{saved ? "Gespeichert ✓" : "Speichern"}</button>
            </div>
            <p className="boot__muted">
              Gespeicherter Wert: <b>{status.settings["user.name"] || "—"}</b> · Schließe die App und
              starte sie neu – der Name bleibt erhalten.
            </p>
          </div>
        </>
      )}
    </main>
  );
}

function InfoCard({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="boot__card">
      <span className="boot__label">{label}</span>
      <span className={accent ? "boot__value boot__value--accent" : "boot__value"}>{value}</span>
    </div>
  );
}
