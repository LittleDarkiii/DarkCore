// Einstellungen → Cover-Quellen: Steam, DARKCORE-Cover-Dienst (SteamGridDB) und optional eigener Schlüssel.
import { useState } from "react";
import { CheckCircle2, Eye, EyeOff, ImageDown, Loader2 } from "lucide-react";
import { Button, Card, Toggle } from "../../components/ui";
import { api, COVER_AUTO_SETTING, COVER_SERVICE_SETTING, isTauri, SGDB_KEY_SETTING } from "../../lib/api";
import { errorText } from "../../lib/format";
import { useSetting, useSettings } from "../../lib/store/settings";
import { toast } from "../../lib/store/toasts";
import { t, tj } from "../../lib/i18n";

export function CoverSourcesCard() {
  const savedKey = useSetting(SGDB_KEY_SETTING);
  const setSetting = useSettings((s) => s.set);
  const [key, setKey] = useState("");
  const [visible, setVisible] = useState(false);
  const [checking, setChecking] = useState(false);
  const [showOwn, setShowOwn] = useState(false);
  const serviceOn = useSetting(COVER_SERVICE_SETTING, "1") !== "0";
  const autoOn = useSetting(COVER_AUTO_SETTING, "1") !== "0";

  async function checkAndSave() {
    const value = key.trim();
    if (!value) return;
    setChecking(true);
    try {
      await api.testSgdbKey(value);
      await setSetting(SGDB_KEY_SETTING, value);
      setKey("");
      toast.success(t("Eigener SteamGridDB-Schlüssel gespeichert"));
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setChecking(false);
    }
  }

  async function remove() {
    await setSetting(SGDB_KEY_SETTING, "");
    toast.info(t("Eigener Schlüssel entfernt – DARKCORE nutzt wieder den Cover-Dienst"));
  }

  const connected = Boolean(savedKey.trim());

  return (
    <Card title={t("Cover-Quellen")} icon={<ImageDown />} className="dc-settings__wide">
      <div className="dc-sources">
        <div className="dc-source">
          <div className="dc-source__head">
            <span className="dc-source__name">{t("Steam")}</span>
            <span className="dc-source__status is-on">
              <CheckCircle2 /> {t("Immer aktiv")}</span>
          </div>
          <p className="dc-text-secondary">
            {t("Installierte Steam-Spiele bekommen ihr Cover offline aus deiner Steam-Bibliothek. Die Online-Suche nutzt den Steam-Shop – kein Konto nötig.")}</p>
        </div>

        <div className="dc-source">
          <div className="dc-source__head">
            <span className="dc-source__name">{t("SteamGridDB")}</span>
            {connected ? (
              <span className="dc-source__status is-on">
                <CheckCircle2 /> {t("Eigener Schlüssel")}</span>
            ) : serviceOn ? (
              <span className="dc-source__status is-on">
                <CheckCircle2 /> {t("Über DARKCORE")}</span>
            ) : (
              <span className="dc-source__status">{t("Aus")}</span>
            )}
          </div>
          <p className="dc-text-secondary">
            {tj("Community-Datenbank mit Covern für fast alle Spiele, auch Valorant, League of Legends und Fortnite. DARKCORE fragt sie über den eigenen Cover-Dienst ab, du brauchst also <b>kein Konto und keinen Schlüssel</b>. Übertragen wird nur der Spielname.")}</p>
          <Toggle
            checked={serviceOn || connected}
            disabled={connected}
            onChange={(v) => void setSetting(COVER_SERVICE_SETTING, v ? "1" : "0")}
            label={t("SteamGridDB über den DARKCORE-Cover-Dienst nutzen")}
          />

          {connected ? (
            <div className="dc-source__row">
              <span className="dc-source__masked">{t("Eigener Schlüssel: ••••••••{value}", { value: savedKey.trim().slice(-4) })}</span>
              <Button size="sm" variant="ghost" onClick={() => void remove()}>
                {t("Entfernen")}</Button>
            </div>
          ) : !showOwn ? (
            <button type="button" className="dc-linkbtn" onClick={() => setShowOwn(true)}>
              {t("Für Fortgeschrittene: eigenen SteamGridDB-Schlüssel verwenden")}</button>
          ) : (
            <>
              <ol className="dc-source__steps">
                <li>
                  {tj("Auf <b>steamgriddb.com</b> kostenlos anmelden (z. B. mit deinem Steam-Konto).")}</li>
                <li>
                  {t("Profil → Einstellungen →")}{" "}<b>API</b> {t("öffnen und den Schlüssel kopieren:")}<code className="dc-source__url">https://www.steamgriddb.com/profile/preferences/api</code>
                </li>
                <li>{t("Schlüssel hier einfügen und prüfen lassen. DARKCORE fragt SteamGridDB dann direkt.")}</li>
              </ol>
              <div className="dc-field__row">
                <input
                  className="dc-input dc-mono"
                  type={visible ? "text" : "password"}
                  placeholder={t("API-Schlüssel einfügen")}
                  autoComplete="off"
                  spellCheck={false}
                  value={key}
                  maxLength={200}
                  onChange={(e) => setKey(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && void checkAndSave()}
                />
                <button
                  type="button"
                  className="dc-iconbtn dc-iconbtn--boxed"
                  title={visible ? t("Verbergen") : t("Anzeigen")}
                  onClick={() => setVisible((v) => !v)}
                >
                  {visible ? <EyeOff /> : <Eye />}
                </button>
                <Button
                  icon={checking ? <Loader2 className="dc-spin" /> : undefined}
                  disabled={!key.trim() || checking || !isTauri()}
                  onClick={() => void checkAndSave()}
                >
                  {t("Prüfen & speichern")}</Button>
              </div>
            </>
          )}
        </div>
      </div>

      <Toggle
        checked={autoOn}
        onChange={(v) => void setSetting(COVER_AUTO_SETTING, v ? "1" : "0")}
        label={t("Cover automatisch laden, wenn ein Spiel hinzugefügt wird")}
      />
    </Card>
  );
}
