// Game Profile – eigene Seite pro Spiel: Infos, Notizen, persönliche Einstellungen.
import { useEffect, useRef, useState } from "react";
import { CircleAlert } from "lucide-react";
import { launcherHint } from "./launcherHint";
import { Link, useNavigate, useParams } from "react-router-dom";
import { GameAutomationsCard } from "../command/GameAutomationsCard";
import { GameProjectsCard } from "../projects/GameProjectsCard";
import { GameMusicCard } from "../music/GameMusicCard";
import { useModuleEnabled } from "../../lib/modules";
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  FileText,
  FolderOpen,
  Info,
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

export function GameProfilePage() {
  const id = Number(useParams().id);
  const game = useGame(id);
  const loaded = useGames((s) => s.loaded);

  if (!loaded) return null;
  if (!game) {
    return (
      <EmptyState
        icon={<AlertTriangle />}
        title="Spiel nicht gefunden"
        text="Dieses Spiel existiert nicht (mehr) in deiner Bibliothek."
        action={
          <Link to="/games">
            <Button variant="secondary" icon={<ArrowLeft />}>
              Zur Bibliothek
            </Button>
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
  const { launch, toggleFavorite, remove } = useGames();
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [addingTime, setAddingTime] = useState(false);
  const { stats } = useStats(game.id);
  const runningSince = useRunningSince(game.id);
  const untrackable = useTracker((s) => s.status.untrackable.includes(game.id));
  const commandOn = useModuleEnabled("command");
  const musicOn = useModuleEnabled("music");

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
      toast.success(`${game.name} wurde entfernt`);
      navigate("/games");
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  return (
    <>
      <Link to="/games" className="dc-backlink">
        <ArrowLeft /> My Games
      </Link>

      <section className="dc-profile-hero">
        {game.coverPath && (
          <div className="dc-profile-hero__bg" style={{ backgroundImage: `url("${coverUrl(game.coverPath)}")` }} />
        )}
        <GameCover name={game.name} coverPath={game.coverPath} className="dc-profile-hero__cover" />

        <div className="dc-profile-hero__main">
          <span className="dc-eyebrow">
            Game Profile
            {runningSince && <span className="dc-runbadge">Läuft gerade</span>}
          </span>
          <h1 className="dc-profile-hero__title">{game.name}</h1>
          <div className="dc-profile-hero__chips">
            {game.categories.map((c) => (
              <span key={c} className="dc-chip">
                {c}
              </span>
            ))}
          </div>
          <div className="dc-profile-hero__meta">
            <span>
              Zuletzt gestartet: <b>{formatRelative(game.lastPlayedAt)}</b>
            </span>
            <span>
              Hinzugefügt: <b>{formatDate(game.createdAt)}</b>
            </span>
          </div>

          <div className="dc-profile-hero__actions">
            <Button icon={<Play />} disabled={!game.exeExists} onClick={() => void launch(game.id)}>
              Spielen
            </Button>
            <Button
              variant="secondary"
              icon={<Star className={game.favorite ? "dc-star-on" : undefined} />}
              onClick={() => void toggleFavorite(game.id)}
            >
              {game.favorite ? "Favorit" : "Favorisieren"}
            </Button>
            <Button variant="secondary" icon={<Pencil />} onClick={() => setEditing(true)}>
              Bearbeiten
            </Button>
            <Button variant="ghost" icon={<FolderOpen />} onClick={() => void openFolder()}>
              Ordner
            </Button>
            <Button variant="ghost" icon={<Trash2 />} onClick={() => setConfirmDelete(true)}>
              Löschen
            </Button>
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
                ? "Die hinterlegte Datei wurde nicht gefunden – bitte unter „Bearbeiten“ neu auswählen."
                : "Noch keine ausführbare Datei hinterlegt – unter „Bearbeiten“ auswählen."}
            </p>
          )}
        </div>
      </section>

      <div className="dc-profile-grid">
        <Card title="Beschreibung" icon={<FileText />} className="dc-profile-grid__wide">
          {game.description ? (
            <p className="dc-profile__desc">{game.description}</p>
          ) : (
            <p className="dc-text-secondary">Keine Beschreibung. Über „Bearbeiten“ kannst du eine hinzufügen.</p>
          )}
        </Card>

        <Card title="Details" icon={<Info />}>
          <dl className="dc-kv">
            <dt>Installationspfad</dt>
            <dd className="dc-mono">{game.installPath || "—"}</dd>
            <dt>Ausführbare Datei</dt>
            <dd className="dc-mono">{game.exePath || "—"}</dd>
            <dt>Startparameter</dt>
            <dd className="dc-mono">{game.launchArgs || "—"}</dd>
            <dt>Letzter Start</dt>
            <dd>{formatDateTime(game.lastPlayedAt)}</dd>
            <dt>Spielzeit</dt>
            <dd>{stats ? formatPlaytime(stats.totalSecs) : "—"}</dd>
            <dt>Spielzeit-Erfassung</dt>
            <dd className={untrackable ? "dc-warn-text" : undefined}>
              {untrackable ? "Nicht möglich – Installationsordner oder Prozessname fehlt" : "Automatisch"}
            </dd>
          </dl>
        </Card>

        <NotesCard game={game} />
        <SettingsCard gameId={game.id} />
        <GameProjectsCard game={game} />
        {commandOn && <GameAutomationsCard game={game} untrackable={untrackable} />}
        {musicOn && <GameMusicCard game={game} />}

        <Card
          title="Statistiken"
          icon={<BarChart3 />}
          className="dc-profile-grid__wide"
          action={
            <Button size="sm" variant="secondary" icon={<Plus />} onClick={() => setAddingTime(true)}>
              Spielzeit eintragen
            </Button>
          }
        >
          {!stats || stats.sessionCount === 0 ? (
            <EmptyState
              compact
              icon={<BarChart3 />}
              title="Noch keine Spielzeit"
              text={
                untrackable
                  ? "Dieses Spiel kann nicht automatisch erfasst werden. Trage unter „Bearbeiten“ den Installationsordner ein – oder Spielzeit von Hand."
                  : "Starte das Spiel – die Spielzeit wird automatisch erfasst."
              }
            />
          ) : (
            <div className="dc-gamestats">
              <div className="dc-gamestats__numbers">
                <div>
                  <span>Gesamt</span>
                  <b>{formatPlaytime(stats.totalSecs)}</b>
                </div>
                <div>
                  <span>Sitzungen</span>
                  <b>{stats.sessionCount}</b>
                </div>
                <div>
                  <span>Ø Sitzung</span>
                  <b>{formatPlaytime(stats.avgSessionSecs)}</b>
                </div>
                <div>
                  <span>Längste Sitzung</span>
                  <b>{stats.longestSession ? formatPlaytime(stats.longestSession.durationSecs) : "—"}</b>
                </div>
                <div>
                  <span>Diese Woche</span>
                  <b>{formatPlaytime(stats.weekSecs)}</b>
                </div>
                <div>
                  <span>Spieltage</span>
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
        title="Spiel entfernen?"
        message={
          stats && stats.totalSecs > 0
            ? `„${game.name}“ wird mit Notizen, Einstellungen und der erfassten Spielzeit (${formatPlaytime(stats.totalSecs)}) aus DARKCORE entfernt. Die Spielzeit lässt sich danach nur über ein Backup zurückholen. Das Spiel selbst bleibt auf deinem PC installiert.`
            : `„${game.name}“ wird mit Notizen und Einstellungen aus DARKCORE entfernt. Das Spiel selbst bleibt auf deinem PC installiert.`
        }
        confirmLabel="Entfernen"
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

  const label = { idle: "", saving: "Speichert …", saved: "Gespeichert", error: "Fehler beim Speichern" }[status];

  return (
    <Card title="Notizen" icon={<NotebookPen />} action={<span className="dc-savestate">{label}</span>}>
      <textarea
        className="dc-input dc-notes"
        placeholder="Taktiken, Crosshair-Codes, Erinnerungen … (wird automatisch gespeichert)"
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
      toast.success("Einstellungen gespeichert");
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  return (
    <Card
      title="Persönliche Einstellungen"
      icon={<SlidersHorizontal />}
      action={
        dirty && (
          <Button size="sm" onClick={() => void save()}>
            Speichern
          </Button>
        )
      }
    >
      {!loading && rows.length === 0 && (
        <p className="dc-text-secondary dc-settings-hint">
          Halte deine Spieleinstellungen fest – z. B. Sensitivität, DPI, Auflösung oder Keybinds.
        </p>
      )}
      <div className="dc-kvedit">
        {rows.map((row, i) => (
          <div key={i} className="dc-kvedit__row">
            <input
              className="dc-input"
              placeholder="Name (z. B. Sensitivität)"
              value={row.key}
              maxLength={60}
              onChange={(e) => update(i, { key: e.target.value })}
            />
            <input
              className="dc-input"
              placeholder="Wert"
              value={row.value}
              maxLength={500}
              onChange={(e) => update(i, { value: e.target.value })}
            />
            <button
              className="dc-iconbtn"
              title="Entfernen"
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
        Einstellung hinzufügen
      </Button>
    </Card>
  );
}
