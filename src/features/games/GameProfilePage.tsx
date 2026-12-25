// Game Profile – eigene Seite pro Spiel: Infos, Notizen, persönliche Einstellungen.
import { useEffect, useRef, useState } from "react";
import { CircleAlert } from "lucide-react";
import { launcherHint } from "./launcherHint";
import { Link, useNavigate, useParams } from "react-router-dom";
import { GameAutomationsCard } from "../command/GameAutomationsCard";
import { GameProjectsCard } from "../projects/GameProjectsCard";
import { GameMusicCard } from "../music/GameMusicCard";
import { GameModsCard } from "../mods/GameModsCard";
import { PartnerCard } from "./PartnerCard";
import { BacklogControls } from "./BacklogControls";
import { TrackingSwitch } from "./TrackingSwitch";
import { VariantsCard } from "./VariantsCard";
import { coverOf } from "./variants";
import { useModuleEnabled } from "../../lib/modules";
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Compass,
  FileText,
  FolderOpen,
  Info,
  ListTodo,
  NotebookPen,
  Pencil,
  Play,
  Plus,
  SlidersHorizontal,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { Button, Card, ConfirmDialog, EmptyState } from "../../components/ui";
import { api, coverUrl } from "../../lib/api";
import { errorText, formatDate, formatDateTime, formatPlaytime, formatRelative } from "../../lib/format";
import { useStats } from "../../lib/hooks/useStats";
import { useCatalog } from "../../lib/store/catalog";
import { useGame, useGames } from "../../lib/store/games";
import { toast } from "../../lib/store/toasts";
import { useRunningSince, useTracker } from "../../lib/store/tracker";
import { ManualSessionDialog } from "../statistics/ManualSessionDialog";
import { PlaytimeChart } from "../statistics/PlaytimeChart";
import { SessionHistory } from "../statistics/StatisticsPage";
import type { Game, GameSetting } from "../../lib/types";
import { GameCover } from "./GameCover";
import { GameFormDialog } from "./GameFormDialog";
import "./games.css";
import { t, tj } from "../../lib/i18n";

export function GameProfilePage() {
  const id = Number(useParams().id);
  const game = useGame(id);
  const loaded = useGames((s) => s.loaded);

  if (!loaded) return null;
  if (!game) {
    return (
      <EmptyState
        icon={<AlertTriangle />}
        title={t("Spiel nicht gefunden")}
        text={t("Dieses Spiel existiert nicht (mehr) in deiner Bibliothek.")}
        action={
          <Link to="/games">
            <Button variant="secondary" icon={<ArrowLeft />}>
              {t("Zur Bibliothek")}</Button>
          </Link>
        }
      />
    );
  }
  // key = id → beim Wechsel zwischen Spielen wird der komplette Zustand neu aufgebaut.
  return <Profile key={game.id} game={game} />;
}

function Profile({ game }: { game: Game }) {
  const navigate = useNavigate();
  const { launch, toggleFavorite, remove, games } = useGames();
  const parent = game.parentId != null ? games.find((g) => g.id === game.parentId) : undefined;
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [addingTime, setAddingTime] = useState(false);
  const { stats } = useStats(game.id);
  const runningSince = useRunningSince(game.id);
  const untrackable = useTracker((s) => s.status.untrackable.includes(game.id));
  const commandOn = useModuleEnabled("command");
  const musicOn = useModuleEnabled("music");
  const modsOn = useModuleEnabled("mods");
  const discoveryOn = useModuleEnabled("discovery");
  // Eintrag in der gemeinsamen Datenbank → Shop-Angaben, Bewertung, ähnliche Spiele
  const { entries, loaded: catalogLoaded, load: loadCatalog } = useCatalog();
  useEffect(() => {
    if (discoveryOn && !catalogLoaded) void loadCatalog();
  }, [discoveryOn, catalogLoaded, loadCatalog]);
  const known = discoveryOn ? entries.find((e) => e.gameIds.includes(game.id)) : undefined;

  async function openFolder() {
    try {
      await api.openGameFolder(game.id);
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  async function deleteGame() {
    try {
      await remove(game.id);
      toast.success(t("{name} wurde entfernt", { name: game.name }));
      navigate("/games");
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  return (
    <>
      <Link to="/games" className="dc-backlink">
        <ArrowLeft /> {t("My Games")}</Link>

      <section className="dc-profile-hero">
        {game.coverPath && (
          <div className="dc-profile-hero__bg" style={{ backgroundImage: `url("${coverUrl(game.coverPath)}")` }} />
        )}
        <GameCover name={game.name} coverPath={coverOf(game, games)} className="dc-profile-hero__cover" />

        <div className="dc-profile-hero__main">
          <span className="dc-eyebrow">
            {tj("Game Profile{value}", { value: runningSince && <span className="dc-runbadge">{t("Läuft gerade")}</span> })}
          </span>
          <h1 className="dc-profile-hero__title">{game.name}</h1>
          {parent && (
            <Link to={`/games/${parent.id}`} className="dc-variant__of">
              {t("Variante von {name}", { name: parent.name })}
            </Link>
          )}
          <div className="dc-profile-hero__chips">
            {game.categories.map((c) => (
              <span key={c} className="dc-chip">
                {c}
              </span>
            ))}
          </div>
          <div className="dc-profile-hero__meta">
            <span>
              {tj("Zuletzt gestartet: <b>{lastPlayedAt}</b>", { lastPlayedAt: formatRelative(game.lastPlayedAt) })}
            </span>
            <span>
              {tj("Hinzugefügt: <b>{createdAt}</b>", { createdAt: formatDate(game.createdAt) })}
            </span>
          </div>

          <div className="dc-profile-hero__actions">
            <Button icon={<Play />} disabled={!game.exeExists} onClick={() => void launch(game.id)}>
              {t("Spielen")}</Button>
            <Button
              variant="secondary"
              icon={<Star className={game.favorite ? "dc-star-on" : undefined} />}
              onClick={() => void toggleFavorite(game.id)}
            >
              {game.favorite ? t("Favorit") : t("Favorisieren")}
            </Button>
            <Button variant="secondary" icon={<Pencil />} onClick={() => setEditing(true)}>
              {t("Bearbeiten")}</Button>
            {known && (
              <Button variant="ghost" icon={<Compass />} onClick={() => navigate(`/discover/game/c${known.id}`)}>
                {t("Shop-Infos")}</Button>
            )}
            <Button variant="ghost" icon={<FolderOpen />} onClick={() => void openFolder()}>
              {t("Ordner")}</Button>
            <Button variant="ghost" icon={<Trash2 />} onClick={() => setConfirmDelete(true)}>
              {t("Löschen")}</Button>
          </div>
          {game.exeExists && launcherHint(game) && (
            <p className="dc-profile-hero__warn dc-profile-hero__launcher">
              <CircleAlert />
              {launcherHint(game)!.text}
            </p>
          )}
          {!game.exeExists && (
            <p className="dc-profile-hero__warn">
              <AlertTriangle />
              {game.exePath
                ? t("Die hinterlegte Datei wurde nicht gefunden – bitte unter „Bearbeiten“ neu auswählen.")
                : t("Noch keine ausführbare Datei hinterlegt – unter „Bearbeiten“ auswählen.")}
            </p>
          )}
        </div>
      </section>

      <div className="dc-profile-grid">
        <Card title={t("Beschreibung")} icon={<FileText />} className="dc-profile-grid__wide">
          {game.description ? (
            <p className="dc-profile__desc">{game.description}</p>
          ) : (
            <p className="dc-text-secondary">{t("Keine Beschreibung. Über „Bearbeiten“ kannst du eine hinzufügen.")}</p>
          )}
        </Card>

        <Card title={t("Details")} icon={<Info />}>
          <dl className="dc-kv">
            <dt>{t("Installationspfad")}</dt>
            <dd className="dc-mono">{game.installPath || "—"}</dd>
            <dt>{t("Ausführbare Datei")}</dt>
            <dd className="dc-mono">{game.exePath || "—"}</dd>
            <dt>{t("Startparameter")}</dt>
            <dd className="dc-mono">{game.launchArgs || "—"}</dd>
            <dt>{t("Letzter Start")}</dt>
            <dd>{formatDateTime(game.lastPlayedAt)}</dd>
            <dt>{t("Spielzeit")}</dt>
            <dd>{stats ? formatPlaytime(stats.totalSecs) : "—"}</dd>
            <dt>{t("Spielzeit-Erfassung")}</dt>
            <dd className={game.track && untrackable ? "dc-warn-text" : undefined}>
              {!game.track
                ? t("Ausgeschaltet")
                : untrackable
                  ? t("Nicht möglich – Installationsordner oder Prozessname fehlt")
                  : t("Automatisch")}
            </dd>
          </dl>
          <div className="dc-profile__track">
            <TrackingSwitch game={game} totalSecs={stats?.totalSecs ?? 0} />
            {!game.track && <p className="dc-text-secondary">{t("Für Programme, die keine Spiele sind (z. B. Wallpaper Engine). Starten kannst du sie trotzdem aus DARKCORE.")}</p>}
          </div>
        </Card>

        <VariantsCard game={game} stats={stats} />
        <PartnerCard game={game} />

        <Card title={t("Backlog")} icon={<ListTodo />} className="dc-profile-grid__wide">
          <BacklogControls game={game} />
          {!game.backlogStatus && <p className="dc-text-secondary dc-backlogctl__hint">{t("Nicht im Backlog. Wähle einen Status, um Fortschritt zu verfolgen.")}</p>}
        </Card>

        <NotesCard game={game} />
        <SettingsCard gameId={game.id} />
        <GameProjectsCard game={game} />
        {commandOn && <GameAutomationsCard game={game} untrackable={untrackable} />}
        {modsOn && <GameModsCard game={game} />}
        {musicOn && <GameMusicCard game={game} />}

        <Card
          title={t("Statistiken")}
          icon={<BarChart3 />}
          className="dc-profile-grid__wide"
          action={
            <Button size="sm" variant="secondary" icon={<Plus />} onClick={() => setAddingTime(true)}>
              {t("Spielzeit eintragen")}</Button>
          }
        >
          {!stats || stats.sessionCount === 0 ? (
            <EmptyState
              compact
              icon={<BarChart3 />}
              title={t("Noch keine Spielzeit")}
              text={
                untrackable
                  ? t("Dieses Spiel kann nicht automatisch erfasst werden. Trage unter „Bearbeiten“ den Installationsordner ein – oder Spielzeit von Hand.")
                  : t("Starte das Spiel – die Spielzeit wird automatisch erfasst.")
              }
            />
          ) : (
            <div className="dc-gamestats">
              <div className="dc-gamestats__numbers">
                <div>
                  <span>{t("Gesamt")}</span>
                  <b>{formatPlaytime(stats.totalSecs)}</b>
                </div>
                <div>
                  <span>{t("Sitzungen")}</span>
                  <b>{stats.sessionCount}</b>
                </div>
                <div>
                  <span>{t("Ø Sitzung")}</span>
                  <b>{formatPlaytime(stats.avgSessionSecs)}</b>
                </div>
                <div>
                  <span>{t("Längste Sitzung")}</span>
                  <b>{stats.longestSession ? formatPlaytime(stats.longestSession.durationSecs) : "—"}</b>
                </div>
                <div>
                  <span>{t("Diese Woche")}</span>
                  <b>{formatPlaytime(stats.weekSecs)}</b>
                </div>
                <div>
                  <span>{t("Spieltage")}</span>
                  <b>{stats.daysPlayed}</b>
                </div>
              </div>
              <PlaytimeChart stats={stats} height={180} />
            </div>
          )}
        </Card>

        {stats && stats.sessionCount > 0 && <SessionHistory gameId={game.id} limit={20} />}
      </div>

      <ManualSessionDialog open={addingTime} gameId={game.id} onClose={() => setAddingTime(false)} />

      <GameFormDialog open={editing} game={game} onClose={() => setEditing(false)} />
      <ConfirmDialog
        open={confirmDelete}
        title={t("Spiel entfernen?")}
        message={
          stats && stats.totalSecs > 0
            ? t("„{name}“ wird mit Notizen, Einstellungen und der erfassten Spielzeit ({totalSecs}) aus DARKCORE entfernt. Die Spielzeit lässt sich danach nur über ein Backup zurückholen. Das Spiel selbst bleibt auf deinem PC installiert.", { name: game.name, totalSecs: formatPlaytime(stats.totalSecs) })
            : t("„{name}“ wird mit Notizen und Einstellungen aus DARKCORE entfernt. Das Spiel selbst bleibt auf deinem PC installiert.", { name: game.name })
        }
        confirmLabel={t("Entfernen")}
        onConfirm={deleteGame}
        onClose={() => setConfirmDelete(false)}
      />
    </>
  );
}

// ── Notizen (speichern automatisch) ───────────────────────────

function NotesCard({ game }: { game: Game }) {
  const setNotes = useGames((s) => s.setNotes);
  const [text, setText] = useState(game.notes);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef(text);
  latest.current = text;

  const save = async (value: string) => {
    setStatus("saving");
    try {
      await setNotes(game.id, value);
      setStatus("saved");
    } catch (e) {
      setStatus("error");
      toast.error(errorText(e));
    }
  };

  // Beim Verlassen der Seite noch nicht gespeicherte Änderungen sichern.
  useEffect(() => {
    return () => {
      if (timer.current) {
        window.clearTimeout(timer.current);
        void setNotes(game.id, latest.current).catch(() => undefined);
      }
    };
  }, [game.id, setNotes]);

  const onChange = (value: string) => {
    setText(value);
    setStatus("idle");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = undefined;
      void save(value);
    }, 700);
  };

  const label = { idle: "", saving: t("Speichert …"), saved: t("Gespeichert"), error: t("Fehler beim Speichern") }[status];

  return (
    <Card title={t("Notizen")} icon={<NotebookPen />} action={<span className="dc-savestate">{label}</span>}>
      <textarea
        className="dc-input dc-notes"
        placeholder={t("Taktiken, Crosshair-Codes, Erinnerungen … (wird automatisch gespeichert)")}
        value={text}
        maxLength={20000}
        onChange={(e) => onChange(e.target.value)}
      />
    </Card>
  );
}

// ── Persönliche Einstellungen ────────────────────────────────

function SettingsCard({ gameId }: { gameId: number }) {
  const [rows, setRows] = useState<GameSetting[]>([]);
  const [saved, setSaved] = useState<GameSetting[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .getGameSettings(gameId)
      .then((s) => {
        setRows(s);
        setSaved(s);
      })
      .catch((e) => toast.error(errorText(e)))
      .finally(() => setLoading(false));
  }, [gameId]);

  const dirty = JSON.stringify(rows) !== JSON.stringify(saved);
  const update = (i: number, p: Partial<GameSetting>) =>
    setRows((r) => r.map((row, idx) => (idx === i ? { ...row, ...p } : row)));

  async function save() {
    const clean = rows.filter((r) => r.key.trim());
    try {
      await api.setGameSettings(gameId, clean);
      const normalized = clean.map((r) => ({ key: r.key.trim(), value: r.value.trim() }));
      setRows(normalized);
      setSaved(normalized);
      toast.success(t("Einstellungen gespeichert"));
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  return (
    <Card
      title={t("Persönliche Einstellungen")}
      icon={<SlidersHorizontal />}
      action={
        dirty && (
          <Button size="sm" onClick={() => void save()}>
            {t("Speichern")}</Button>
        )
      }
    >
      {!loading && rows.length === 0 && (
        <p className="dc-text-secondary dc-settings-hint">
          {t("Halte deine Spieleinstellungen fest – z. B. Sensitivität, DPI, Auflösung oder Keybinds.")}</p>
      )}
      <div className="dc-kvedit">
        {rows.map((row, i) => (
          <div key={i} className="dc-kvedit__row">
            <input
              className="dc-input"
              placeholder={t("Name (z. B. Sensitivität)")}
              value={row.key}
              maxLength={60}
              onChange={(e) => update(i, { key: e.target.value })}
            />
            <input
              className="dc-input"
              placeholder={t("Wert")}
              value={row.value}
              maxLength={500}
              onChange={(e) => update(i, { value: e.target.value })}
            />
            <button
              className="dc-iconbtn"
              title={t("Entfernen")}
              onClick={() => setRows((r) => r.filter((_, idx) => idx !== i))}
            >
              <X />
            </button>
          </div>
        ))}
      </div>
      <Button
        size="sm"
        variant="ghost"
        icon={<Plus />}
        disabled={rows.length >= 50}
        onClick={() => setRows((r) => [...r, { key: "", value: "" }])}
      >
        {t("Einstellung hinzufügen")}</Button>
    </Card>
  );
}
