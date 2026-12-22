// Empfehlungen des Entwicklers: Karte im Spielprofil, Dashboard-Widget, kleiner Link (Statistik, Launcher) und Einstellungen.
import { ExternalLink, ThumbsUp, X } from "lucide-react";
import { Button, Card, Toggle } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { errorText } from "../../lib/format";
import { t } from "../../lib/i18n";
import { useGames } from "../../lib/store/games";
import { useSettings } from "../../lib/store/settings";
import { toast } from "../../lib/store/toasts";
import type { Game } from "../../lib/types";
import { hiddenPartners, partnerFor, PARTNERS, partnersForLibrary, PARTNERS_HIDDEN, PARTNERS_SETTING, type Partner } from "./partners";

export const openPartner = (p: Partner) => {
  if (isTauri()) void api.openPartner(p.id).catch((e) => toast.error(errorText(e)));
};

function useHide() {
  const values = useSettings((s) => s.values);
  const set = useSettings((s) => s.set);
  return (p: Partner) => {
    void set(PARTNERS_HIDDEN, JSON.stringify([...hiddenPartners(values[PARTNERS_HIDDEN]), p.id]));
    toast.info(t("Ausgeblendet. Unter Einstellungen → Empfehlungen kannst du es wieder einschalten."));
  };
}

const NOTE = () => t("Empfehlung des DARKCORE-Entwicklers, ohne Bezahlung. Der Link ist ein Ref-Link: RadTrack zählt damit Besuche und Anmeldungen über DARKCORE.");

function PartnerBody({ partner }: { partner: Partner }) {
  return (
    <div className="dc-partner__body">
      <p>
        <b>{partner.name}</b> · {partner.text}
      </p>
      <Button size="sm" variant="secondary" icon={<ExternalLink />} disabled={!isTauri()} onClick={() => openPartner(partner)}>
        {t("{name} öffnen", { name: partner.name })}
      </Button>
    </div>
  );
}

/** Im Spielprofil passender Spiele */
export function PartnerCard({ game }: { game: Game }) {
  const values = useSettings((s) => s.values);
  const hide = useHide();
  const partner = partnerFor(game, values);
  if (!partner) return null;
  return (
    <Card
      title={t("Mehr zu deinen Matches")}
      icon={<ThumbsUp />}
      className="dc-profile-grid__wide dc-partner"
      action={
        <button className="dc-iconbtn" title={t("Ausblenden")} aria-label={t("Ausblenden")} onClick={() => hide(partner)}>
          <X />
        </button>
      }
    >
      <PartnerBody partner={partner} />
      <small className="dc-partner__note">{NOTE()}</small>
    </Card>
  );
}

/** Dashboard: nur sichtbar, wenn ein passendes Spiel in der Bibliothek ist */
export function PartnerWidget() {
  const values = useSettings((s) => s.values);
  const games = useGames((s) => s.games);
  const hide = useHide();
  const partners = partnersForLibrary(games, values);
  return (
    <div className="dc-partner dc-partner--widget">
      {partners.map((p) => (
        <div key={p.id} className="dc-partner__item">
          <PartnerBody partner={p} />
          <button className="dc-partner__hide" onClick={() => hide(p)}>
            {t("Ausblenden")}
          </button>
        </div>
      ))}
      <small className="dc-partner__note">{NOTE()}</small>
    </div>
  );
}

/** Kleiner Link neben einem Spiel oder Launcher, z. B. „Matches im Detail · RadTrack ↗“ */
export function PartnerLink({ partner }: { partner: Partner }) {
  return (
    <button className="dc-partner__link" title={t("Empfehlung: {name} öffnen", { name: partner.name })} onClick={() => openPartner(partner)}>
      {partner.short} · {partner.name}
      <ExternalLink />
    </button>
  );
}

/** Einstellungen → Empfehlungen */
export function PartnersSettingsCard() {
  const values = useSettings((s) => s.values);
  const set = useSettings((s) => s.set);
  const on = values[PARTNERS_SETTING] !== "0";
  const hidden = hiddenPartners(values[PARTNERS_HIDDEN]);
  return (
    <Card title={t("Empfehlungen")} icon={<ThumbsUp />}>
      <p className="dc-text-secondary">
        {t("Tools, die der DARKCORE-Entwickler selbst gut findet, ohne Bezahlung. Sie erscheinen nur, wenn ein passendes Spiel in deiner Bibliothek ist, und laden nichts aus dem Netz. Öffnest du einen Ref-Link, zählt der Anbieter Besuche und Anmeldungen über DARKCORE.")}
      </p>
      <Toggle
        checked={on}
        onChange={(v) => {
          void set(PARTNERS_SETTING, v ? "1" : "0");
          if (v) void set(PARTNERS_HIDDEN, "[]");
        }}
        label={t("Empfehlungen anzeigen")}
      />
      <ul className="dc-partner__list">
        {PARTNERS.map((p) => (
          <li key={p.id}>
            <span>
              <b>{p.name}</b> · {p.url}
              {hidden.includes(p.id) && <small> · {t("ausgeblendet")}</small>}
            </span>
            <Button size="sm" variant="ghost" icon={<ExternalLink />} disabled={!isTauri()} onClick={() => openPartner(p)}>
              {t("Öffnen")}
            </Button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
