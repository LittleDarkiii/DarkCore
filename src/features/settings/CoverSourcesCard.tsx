// Einstellungen → Cover-Quellen: Steam, DARKCORE-Cover-Dienst (SteamGridDB) und optional eigener Schlüssel.
import { useState } from "react";
import { CheckCircle2, Eye, EyeOff, ImageDown, Loader2 } from "lucide-react";
import { Button, Card, Toggle } from "../../components/ui";
import { api, COVER_AUTO_SETTING, COVER_SERVICE_SETTING, isTauri, SGDB_KEY_SETTING } from "../../lib/api";
import { errorText } from "../../lib/format";
import { useSetting, useSettings } from "../../lib/store/settings";
import { toast } from "../../lib/store/toasts";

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
      toast.success("Eigener SteamGridDB-Schlüssel gespeichert");
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setChecking(false);
    }
  }

  async function remove() {
    await setSetting(SGDB_KEY_SETTING, "");
    toast.info("Eigener Schlüssel entfernt – DARKCORE nutzt wieder den Cover-Dienst");
  }

  const connected = Boolean(savedKey.trim());

  return (
    <Card title="Cover-Quellen" icon={<ImageDown />} className="dc-settings__wide">
      <div className="dc-sources">
        <div className="dc-source">
          <div className="dc-source__head">
            <span className="dc-source__name">Steam</span>
            <span className="dc-source__status is-on">
              <CheckCircle2 /> Immer aktiv
            </span>
          </div>
          <p className="dc-text-secondary">
            Installierte Steam-Spiele bekommen ihr Cover offline aus deiner Steam-Bibliothek. Die Online-Suche nutzt den
            Steam-Shop – kein Konto nötig.
          </p>
        </div>

        <div className="dc-source">
          <div className="dc-source__head">
            <span className="dc-source__name">SteamGridDB</span>
            {connected ? (
              <span className="dc-source__status is-on">
                <CheckCircle2 /> Eigener Schlüssel
              </span>
            ) : serviceOn ? (
              <span className="dc-source__status is-on">
                <CheckCircle2 /> Über DARKCORE
              </span>
            ) : (
              <span className="dc-source__status">Aus</span>
            )}
          </div>
          <p className="dc-text-secondary">
            Community-Datenbank mit Covern für fast alle Spiele, auch Valorant, League of Legends und Fortnite. DARKCORE fragt sie
            über den eigenen Cover-Dienst ab, du brauchst also <b>kein Konto und keinen Schlüssel</b>. Übertragen wird nur
            der Spielname.
          </p>
          <Toggle
            checked={serviceOn || connected}
            disabled={connected}
            onChange={(v) => void setSetting(COVER_SERVICE_SETTING, v ? "1" : "0")}
            label="SteamGridDB über den DARKCORE-Cover-Dienst nutzen"
          />

          {connected ? (
            <div className="dc-source__row">
              <span className="dc-source__masked">Eigener Schlüssel: ••••••••{savedKey.trim().slice(-4)}</span>
              <Button size="sm" variant="ghost" onClick={() => void remove()}>
                Entfernen
              </Button>
            </div>
          ) : !showOwn ? (
            <button type="button" className="dc-linkbtn" onClick={() => setShowOwn(true)}>
              Für Fortgeschrittene: eigenen SteamGridDB-Schlüssel verwenden
            </button>
          ) : (
            <>
              <ol className="dc-source__steps">
                <li>
                  Auf <b>steamgriddb.com</b> kostenlos anmelden (z. B. mit deinem Steam-Konto).
                </li>
                <li>
                  Profil → Einstellungen → <b>API</b> öffnen und den Schlüssel kopieren:
                  <code className="dc-source__url">https://www.steamgriddb.com/profile/preferences/api</code>
                </li>
                <li>Schlüssel hier einfügen und prüfen lassen. DARKCORE fragt SteamGridDB dann direkt.</li>
              </ol>
              <div className="dc-field__row">
                <input
                  className="dc-input dc-mono"
                  type={visible ? "text" : "password"}
                  placeholder="API-Schlüssel einfügen"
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
                  title={visible ? "Verbergen" : "Anzeigen"}
                  onClick={() => setVisible((v) => !v)}
                >
                  {visible ? <EyeOff /> : <Eye />}
                </button>
                <Button
                  icon={checking ? <Loader2 className="dc-spin" /> : undefined}
                  disabled={!key.trim() || checking || !isTauri()}
                  onClick={() => void checkAndSave()}
                >
                  Prüfen & speichern
                </Button>
              </div>
            </>
          )}
        </div>
      </div>

      <Toggle
        checked={autoOn}
        onChange={(v) => void setSetting(COVER_AUTO_SETTING, v ? "1" : "0")}
        label="Cover automatisch laden, wenn ein Spiel hinzugefügt wird"
      />
    </Card>
  );
}
