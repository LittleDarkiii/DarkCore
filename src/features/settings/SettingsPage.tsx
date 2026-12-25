// Einstellungen – alle allgemeinen Optionen, Datensicherung, Datenbank und App-Infos.
import { PartnersSettingsCard } from "../games/PartnerCard";
import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { PageHeader } from "../../components/ui";
import { TemperatureCard } from "./TemperatureCard";
import { BackupCard } from "./BackupCard";
import { CoverSourcesCard } from "./CoverSourcesCard";
import { ModulesCard } from "./ModulesCard";
import { NotificationHistory } from "./NotificationHistory";
import "../watchdog/watchdog.css";
import { FeedbackCard } from "./FeedbackCard";
import { DatabaseCard, GeneralCard, StartupCard } from "./SystemCards";
import { ScanCard } from "./ScanCard";
import { TrackingCard } from "./TrackingCard";
import { UpdateCard } from "./UpdateCard";
import { WindowCard } from "./WindowCard";
import "../launchers/launchers.css";
import "./settings.css";
import { t } from "../../lib/i18n";

const SECTIONS = [
  { id: "set-general", label: t("Allgemein") },
  { id: "set-window", label: t("Mini-Modus") },
  { id: "set-modules", label: t("Module") },
  { id: "set-notify", label: t("Mitteilungen") },
  { id: "set-data", label: t("Spiele & Cover") },
  { id: "set-backup", label: t("Datensicherung") },
  { id: "set-system", label: t("Datenbank & Updates") },
  { id: "set-feedback", label: t("Feedback") },
  { id: "set-partners", label: t("Empfehlungen") },
];

export function SettingsPage() {
  const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

  // Direkt zu einem Bereich, z. B. aus einer Mitteilung: /settings?to=set-data
  const to = useSearchParams()[0].get("to");
  useEffect(() => {
    if (!to) return;
    const id = window.setTimeout(() => jump(to), 150);
    return () => window.clearTimeout(id);
  }, [to]);

  return (
    <>
      <PageHeader eyebrow={t("System")} title={t("Einstellungen")} description={t("Alles an einem Ort – Änderungen werden sofort gespeichert.")} />

      <nav className="dc-settings__nav" aria-label={t("Bereiche")}>
        {SECTIONS.map((s) => (
          <button key={s.id} className="dc-filterbtn" onClick={() => jump(s.id)}>
            {s.label}
          </button>
        ))}
      </nav>

      <div className="dc-settings">
        <div id="set-general" className="dc-settings__anchor" />
        <GeneralCard />
        <StartupCard />
        <div id="set-window" className="dc-settings__anchor" />
        <WindowCard className="dc-settings__wide" />
        <div id="set-modules" className="dc-settings__anchor" />
        <ModulesCard />
        <TemperatureCard />
        <div id="set-notify" className="dc-settings__anchor" />
        <NotificationHistory className="dc-settings__wide" />
        <div id="set-data" className="dc-settings__anchor" />
        <ScanCard />
        <TrackingCard />
        <CoverSourcesCard />
        <div id="set-backup" className="dc-settings__anchor" />
        <BackupCard />
        <div id="set-system" className="dc-settings__anchor" />
        <DatabaseCard />
        <UpdateCard />
        <div id="set-feedback" className="dc-settings__anchor" />
        <FeedbackCard className="dc-settings__wide" />
        <div id="set-partners" className="dc-settings__anchor" />
        <PartnersSettingsCard />
      </div>
    </>
  );
}
