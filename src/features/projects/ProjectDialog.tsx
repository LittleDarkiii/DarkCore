// Project Manager: Projekt anlegen oder bearbeiten.
import { useEffect, useMemo, useState } from "react";
import { Check, Search } from "lucide-react";
import { Button, Field, Modal } from "../../components/ui";
import { api } from "../../lib/api";
import { errorText } from "../../lib/format";
import { useGames } from "../../lib/store/games";
import { toast } from "../../lib/store/toasts";
import type { Project, ProjectKind, ProjectStatus } from "../../lib/types";
import { KIND_INFO, PROJECT_COLORS, STATUS_INFO, STATUSES } from "./meta";

interface Props {
  open: boolean;
  /** null = neues Projekt */
  project: Project | null;
  /** Vorauswahl für neue Projekte (z. B. aus einem Spielprofil) */
  presetGameId?: number | null;
  onClose: () => void;
  onSaved: (p: Project) => void;
}

export function ProjectDialog({ open, project, presetGameId, onClose, onSaved }: Props) {
  const games = useGames((s) => s.games);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<ProjectKind>("modding");
  const [status, setStatus] = useState<ProjectStatus>("active");
  const [color, setColor] = useState(PROJECT_COLORS[0]);
  const [description, setDescription] = useState("");
  const [gameIds, setGameIds] = useState<number[]>([]);
  const [deadline, setDeadline] = useState("");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(project?.name ?? "");
    setKind(project?.kind ?? "modding");
    setStatus(project?.status ?? "active");
    setColor(project?.color ?? PROJECT_COLORS[0]);
    setDescription(project?.description ?? "");
    setGameIds(project?.gameIds ?? (presetGameId ? [presetGameId] : []));
    setDeadline(project?.deadline ?? "");
    setQuery("");
  }, [open, project, presetGameId]);

  const shownGames = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...games]
      .filter((g) => !q || g.name.toLowerCase().includes(q))
      .sort((a, b) => Number(gameIds.includes(b.id)) - Number(gameIds.includes(a.id)) || a.name.localeCompare(b.name, "de"));
  }, [games, query, gameIds]);

  const toggleGame = (id: number) => setGameIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  async function submit() {
    setBusy(true);
    try {
      const input = { name, kind, status, color, description, gameIds, deadline: deadline || null };
      const saved = project ? await api.projectUpdate(project.id, input) : await api.projectCreate(input);
      toast.success(project ? "Projekt gespeichert" : "Projekt angelegt");
      onSaved(saved);
      onClose();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      title={project ? "Projekt bearbeiten" : "Neues Projekt"}
      onClose={onClose}
      width={640}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Abbrechen
          </Button>
          <Button onClick={() => void submit()} disabled={busy || !name.trim()}>
            Speichern
          </Button>
        </>
      }
    >
      <div className="dc-prj-form">
        <Field label="Name" required>
          <input className="dc-input" value={name} maxLength={80} placeholder="z. B. Skyrim-Texturenpaket" onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Art">
          <select className="dc-input" value={kind} onChange={(e) => setKind(e.target.value as ProjectKind)}>
            {(Object.keys(KIND_INFO) as ProjectKind[]).map((k) => (
              <option key={k} value={k}>
                {KIND_INFO[k].label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Status" hint={STATUS_INFO[status].hint}>
          <div className="dc-prj-statuspick" role="radiogroup" aria-label="Status">
            {STATUSES.map((s) => {
              const Icon = STATUS_INFO[s].icon;
              return (
                <button key={s} type="button" role="radio" aria-checked={status === s} className={`is-st-${s}`} onClick={() => setStatus(s)}>
                  <Icon aria-hidden />
                  {STATUS_INFO[s].label}
                </button>
              );
            })}
          </div>
        </Field>
        <Field label="Deadline" hint="Optional – bis wann soll das Projekt fertig sein?">
          <div className="dc-prj-deadlinefield">
            <input className="dc-input" type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
            {deadline && (
              <Button variant="ghost" size="sm" onClick={() => setDeadline("")}>
                Entfernen
              </Button>
            )}
          </div>
        </Field>
        <Field label="Farbe">
          <div className="dc-prj-colors" role="radiogroup" aria-label="Farbe">
            {PROJECT_COLORS.map((c) => (
              <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={c} style={{ background: c }} onClick={() => setColor(c)}>
                {color === c && <Check />}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Beschreibung" hint="Optional – worum geht es?">
          <textarea className="dc-input dc-prj-desc" value={description} maxLength={500} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <Field label={`Spiele (${gameIds.length})`} hint="Das Projekt erscheint im Profil dieser Spiele.">
          <div className="dc-prj-games">
            <label className="dc-prj-games__search">
              <Search />
              <input className="dc-input" placeholder="Spiel suchen …" value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
            <div className="dc-prj-games__list">
              {shownGames.length === 0 && <span className="dc-muted">Keine Spiele gefunden.</span>}
              {shownGames.map((g) => (
                <button key={g.id} type="button" className={gameIds.includes(g.id) ? "is-on" : undefined} onClick={() => toggleGame(g.id)}>
                  {gameIds.includes(g.id) && <Check />}
                  {g.name}
                </button>
              ))}
            </div>
          </div>
        </Field>
      </div>
    </Modal>
  );
}
