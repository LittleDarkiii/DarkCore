// Formular „Spiel hinzufügen“ / „Spiel bearbeiten“.
import { useEffect, useState } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { FileSearch, FolderOpen, ImagePlus, Trash2, Wand2 } from "lucide-react";
import { Button, Field, Modal, TagInput } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { errorText } from "../../lib/format";
import { useGames } from "../../lib/store/games";
import { toast } from "../../lib/store/toasts";
import type { Game, GameInput } from "../../lib/types";
import { CoverSearchDialog } from "./CoverSearchDialog";
import { GameCover } from "./GameCover";
import { t } from "../../lib/i18n";

interface GameFormDialogProps {
  open: boolean;
  /** Vorhandenes Spiel = Bearbeiten, sonst Hinzufügen. */
  game?: Game;
  onClose: () => void;
  onSaved?: (game: Game) => void;
}

const EMPTY: GameInput = {
  name: "",
  description: "",
  coverFile: null,
  exePath: "",
  launchArgs: "",
  installPath: "",
  processName: "",
  favorite: false,
  categories: [],
};

function toInput(game?: Game): GameInput {
  if (!game) return { ...EMPTY };
  const { name, description, coverFile, exePath, launchArgs, installPath, processName, favorite, categories } = game;
  return { name, description, coverFile, exePath, launchArgs, installPath, processName, favorite, categories };
}

/** „C:\Games\Valorant\VALORANT.exe“ → Ordner + Name ohne Endung */
function splitPath(path: string) {
  const idx = Math.max(path.lastIndexOf("\\"), path.lastIndexOf("/"));
  const file = path.slice(idx + 1);
  return { dir: idx > 0 ? path.slice(0, idx) : "", stem: file.replace(/\.[^.]+$/, "") };
}

export function GameFormDialog({ open, game, onClose, onSaved }: GameFormDialogProps) {
  const { create, update } = useGames();
  const [form, setForm] = useState<GameInput>(() => toInput(game));
  const [coverPath, setCoverPath] = useState<string | null>(game?.coverPath ?? null);
  const [categorySuggestions, setCategorySuggestions] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [searchingCover, setSearchingCover] = useState(false);

  // Beim Öffnen Formular zurücksetzen und Kategorie-Vorschläge laden.
  useEffect(() => {
    if (!open) return;
    setForm(toInput(game));
    setCoverPath(game?.coverPath ?? null);
    if (isTauri()) {
      api
        .listCategories()
        .then((cats) => setCategorySuggestions(cats.map((c) => c.name)))
        .catch(() => setCategorySuggestions([]));
    }
  }, [open, game]);

  const patch = (p: Partial<GameInput>) => setForm((f) => ({ ...f, ...p }));

  async function pickExe() {
    const path = await openDialog({
      title: t("Ausführbare Datei wählen"),
      multiple: false,
      filters: [{ name: t("Programme & Verknüpfungen"), extensions: ["exe", "lnk", "url", "bat"] }],
    });
    if (typeof path !== "string") return;
    const { dir, stem } = splitPath(path);
    // Bei Verknüpfungen (.lnk/.url) ist der Ordner meist der Desktop – kein sinnvoller Installationspfad.
    const isExe = path.toLowerCase().endsWith(".exe");
    setForm((f) => ({
      ...f,
      exePath: path,
      // Praktische Vorschläge, falls noch leer
      name: f.name || stem,
      installPath: f.installPath || (isExe ? dir : ""),
    }));

    // Installiertes Steam-Spiel? Dann Cover direkt aus dem lokalen Steam-Cache übernehmen (offline).
    if (!form.coverFile) {
      try {
        const cover = await api.detectCover(path);
        if (cover) {
          patch({ coverFile: cover.file });
          setCoverPath(cover.path);
          toast.info(t("Cover aus deiner Steam-Bibliothek übernommen"));
        }
      } catch {
        // Kein Cover gefunden – kein Problem, Nutzer kann manuell wählen.
      }
    }
  }

  async function pickFolder() {
    const path = await openDialog({ title: t("Installationsordner wählen"), directory: true, multiple: false });
    if (typeof path === "string") patch({ installPath: path });
  }

  async function pickCover() {
    const path = await openDialog({
      title: t("Cover-Bild wählen"),
      multiple: false,
      filters: [{ name: t("Bilder"), extensions: ["png", "jpg", "jpeg", "webp", "gif"] }],
    });
    if (typeof path !== "string") return;
    try {
      const cover = await api.importCover(path);
      patch({ coverFile: cover.file });
      setCoverPath(cover.path);
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  async function save() {
    if (!form.name.trim()) {
      toast.error(t("Bitte einen Spielnamen eingeben"));
      return;
    }
    setSaving(true);
    try {
      const saved = game ? await update(game.id, form) : await create(form);
      toast.success(game ? t("Änderungen gespeichert") : t("{name} hinzugefügt", { name: saved.name }));
      onSaved?.(saved);
      onClose();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      title={game ? t("Spiel bearbeiten") : t("Spiel hinzufügen")}
      onClose={onClose}
      width={760}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("Abbrechen")}</Button>
          <Button onClick={() => void save()} disabled={saving}>
            {game ? t("Speichern") : t("Hinzufügen")}
          </Button>
        </>
      }
    >
      <form
        className="dc-gameform"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="dc-gameform__cover">
          <GameCover name={form.name} coverPath={coverPath} />
          <Button
            size="sm"
            className="dc-gameform__autocover"
            icon={<Wand2 />}
            disabled={!form.name.trim() && !form.exePath}
            onClick={() => setSearchingCover(true)}
          >
            {t("Automatisch suchen")}</Button>
          <div className="dc-gameform__coveractions">
            <Button size="sm" variant="secondary" icon={<ImagePlus />} onClick={() => void pickCover()}>
              {coverPath ? t("Eigenes Bild") : t("Cover wählen")}
            </Button>
            {coverPath && (
              <button
                type="button"
                className="dc-iconbtn"
                title={t("Cover entfernen")}
                onClick={() => {
                  patch({ coverFile: null });
                  setCoverPath(null);
                }}
              >
                <Trash2 />
              </button>
            )}
          </div>
        </div>

        <div className="dc-gameform__fields">
          <Field label={t("Spielname")} required>
            <input
              className="dc-input"
              autoFocus
              value={form.name}
              maxLength={120}
              onChange={(e) => patch({ name: e.target.value })}
            />
          </Field>

          <Field label={t("Ausführbare Datei")} hint={t("EXE, Verknüpfung (.lnk/.url) oder Skript. Wird beim Klick auf „Spielen“ gestartet.")}>
            <div className="dc-field__row">
              <input
                className="dc-input"
                value={form.exePath}
                placeholder={t("C:\\Spiele\\MeinSpiel\\Spiel.exe")}
                onChange={(e) => patch({ exePath: e.target.value })}
              />
              <Button variant="secondary" icon={<FileSearch />} onClick={() => void pickExe()}>
                {t("Durchsuchen")}</Button>
            </div>
          </Field>

          <div className="dc-gameform__row">
            <Field label={t("Installationspfad")}>
              <div className="dc-field__row">
                <input
                  className="dc-input"
                  value={form.installPath}
                  onChange={(e) => patch({ installPath: e.target.value })}
                />
                <button type="button" className="dc-iconbtn dc-iconbtn--boxed" title={t("Ordner wählen")} onClick={() => void pickFolder()}>
                  <FolderOpen />
                </button>
              </div>
            </Field>
            <Field label={t("Startparameter")} hint={t("Optional, z. B. -windowed")}>
              <input
                className="dc-input"
                value={form.launchArgs}
                maxLength={500}
                onChange={(e) => patch({ launchArgs: e.target.value })}
              />
            </Field>
          </div>

          <Field
            label={t("Prozessname (optional)")}
            hint={t("Für die Spielzeit-Erfassung. Normalerweise nicht nötig: DARKCORE erkennt jedes Programm aus dem Installationsordner. Nur angeben, wenn das Spiel woanders liegt – z. B. VALORANT-Win64-Shipping.exe (siehe Task-Manager → Details).")}
          >
            <input
              className="dc-input"
              value={form.processName}
              maxLength={120}
              placeholder={t("z. B. Spiel-Win64-Shipping.exe")}
              onChange={(e) => patch({ processName: e.target.value })}
            />
          </Field>

          <Field label={t("Kategorien")} hint={t("Enter oder Komma zum Hinzufügen – z. B. Shooter, Koop, Competitive")}>
            <TagInput
              value={form.categories}
              onChange={(categories) => patch({ categories })}
              suggestions={categorySuggestions}
              placeholder={t("Kategorie eingeben …")}
            />
          </Field>

          <Field label={t("Beschreibung")}>
            <textarea
              className="dc-input"
              rows={3}
              maxLength={5000}
              value={form.description}
              onChange={(e) => patch({ description: e.target.value })}
            />
          </Field>

          <label className="dc-check">
            <input type="checkbox" checked={form.favorite} onChange={(e) => patch({ favorite: e.target.checked })} />
            {t("Als Favorit markieren")}</label>
        </div>
      </form>

      <CoverSearchDialog
        open={searchingCover}
        initialQuery={form.name}
        exePath={form.exePath}
        onClose={() => setSearchingCover(false)}
        onPick={(cover) => {
          patch({ coverFile: cover.file });
          setCoverPath(cover.path);
        }}
      />
    </Modal>
  );
}
