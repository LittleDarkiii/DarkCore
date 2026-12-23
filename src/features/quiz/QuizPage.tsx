// Quiz: Spiele-Quiz mit festen Fragen und persönliche Quiz aus deinen eigenen Daten.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Blocks, Crosshair, Gamepad2, Headphones, Play, Tent, TreePine, Trophy, UserRound, type LucideIcon } from "lucide-react";
import { Button, PageHeader, Toggle } from "../../components/ui";
import { api, coverUrl, isTauri } from "../../lib/api";
import { errorText } from "../../lib/format";
import { t, tp } from "../../lib/i18n";
import { useModuleEnabled } from "../../lib/modules";
import { useGames } from "../../lib/store/games";
import { useSetting, useSettings } from "../../lib/store/settings";
import { useSpecial } from "../season/useSeason";
import { toast } from "../../lib/store/toasts";
import type { QuizState } from "../../lib/types";
import { BANK, questionsOf, type GameQuizId } from "./bank";
import { bankRound, mixedRound, type Prepared, type Question } from "./engine";
import { loadGaming, loadMusic } from "./load";
import { MIN_PERSONAL } from "./personal";
import { QuizPic } from "./QuizArt";
import { QuizRound } from "./QuizRound";
import "./quiz.css";

export type QuizId = GameQuizId | "music" | "personal";
const TIMER_SETTING = "quiz.timer";

const GAME_QUIZZES: { id: GameQuizId; title: string; icon: LucideIcon; matches: string[] }[] = [
  { id: "minecraft", title: "Minecraft", icon: Blocks, matches: ["minecraft"] },
  { id: "valorant", title: "VALORANT", icon: Crosshair, matches: ["valorant"] },
  { id: "fortnite", title: "Fortnite", icon: Tent, matches: ["fortnite"] },
  { id: "gaming", title: t("Gaming allgemein"), icon: Gamepad2, matches: [] },
];

/** Motiv auf der Kachel, wenn es kein eigenes Cover gibt */
const TILE_ART: Record<QuizId, string> = { minecraft: "b:grass", valorant: "i:Crosshair:r", fortnite: "i:Cloud:b", gaming: "i:Joystick:r", christmas: "i:TreePine:g", music: "i:Music:p", personal: "i:Trophy:y" };

interface Running {
  id: QuizId;
  title: string;
  questions: Prepared[];
}

export function QuizPage() {
  const games = useGames((s) => s.games);
  const musicOn = useModuleEnabled("music");
  const timer = useSetting(TIMER_SETTING, "0") === "1";
  const set = useSettings((s) => s.set);
  const [state, setState] = useState<QuizState>({ best: [], seen: {} });
  const [personal, setPersonal] = useState<{ music: Question[]; personal: Question[] } | null>(null);
  // Eine laufende Runde bleibt offen, auch wenn das Special um Mitternacht endet
  const [running, setRunning] = useState<Running | null>(null);
  const special = useSpecial();

  const reload = useCallback(async () => {
    if (!isTauri()) return;
    try {
      setState(await api.quizState());
    } catch (e) {
      toast.error(errorText(e));
    }
  }, []);

  // Persönliche Fragen bei jedem Öffnen neu aus den aktuellen Daten
  const loadPersonal = useCallback(async () => {
    const [music, own] = await Promise.all([musicOn ? loadMusic() : [], loadGaming(games)]);
    setPersonal({ music, personal: own });
  }, [musicOn, games]);

  useEffect(() => void reload(), [reload]);
  useEffect(() => void loadPersonal(), [loadPersonal]);

  // Quiz zu Spielen aus der Bibliothek zuerst
  const sorted = useMemo(() => {
    const owned = (q: (typeof GAME_QUIZZES)[number]) => games.some((g) => q.matches.some((m) => g.name.toLowerCase().includes(m)));
    return [...GAME_QUIZZES].sort((a, b) => Number(owned(b)) - Number(owned(a)));
  }, [games]);

  /** Cover aus deiner Bibliothek oder Musik; ohne passendes Bild null */
  const coverOf = (id: QuizId): string | null => {
    const matches = GAME_QUIZZES.find((q) => q.id === id)?.matches ?? [];
    if (id === "music" || id === "personal") {
      const pic = personal?.[id].find((q) => q.kind === "cover")?.pic;
      return pic?.kind === "file" ? pic.file : null;
    }
    return games.find((g) => g.coverPath && matches.some((m) => g.name.toLowerCase().includes(m)))?.coverPath ?? null;
  };

  const start = (id: QuizId, title: string) => {
    const questions = id === "music" || id === "personal" ? mixedRound(personal?.[id] ?? [], state.seen) : bankRound(questionsOf(id), state.seen);
    setRunning({ id, title, questions });
  };

  const markSeen = useCallback((id: string) => {
    if (isTauri()) void api.quizSeen(id).catch((e) => toast.error(errorText(e)));
  }, []);

  const finish = async (score: number) => {
    if (!running || !isTauri()) return;
    try {
      await api.quizFinish(running.id, score, running.questions.length);
      await reload();
    } catch (e) {
      toast.error(errorText(e));
    }
  };

  if (running) {
    const best = state.best.find((b) => b.quiz === running.id);
    return (
      <QuizRound
        key={running.questions.map((q) => q.id).join()}
        title={running.title}
        questions={running.questions}
        timer={timer}
        best={best ? { score: best.best, total: best.total } : null}
        cover={coverOf(running.id)}
        onSeen={markSeen}
        onFinish={finish}
        onAgain={() => start(running.id, running.title)}
        onExit={() => {
          setRunning(null);
          void reload();
        }}
      />
    );
  }

  const tile = (id: QuizId, title: string, Icon: LucideIcon, text: string, missing: string | null) => {
    const best = state.best.find((b) => b.quiz === id);
    const cover = coverOf(id);
    return (
      <article key={id} className="dc-quiztile">
        <span className="dc-quiztile__banner">
          {cover ? <img src={coverUrl(cover)} alt="" draggable={false} /> : <QuizPic pic={{ kind: "motif", spec: TILE_ART[id] }} size="scene" />}
          <span className="dc-quiztile__icon">
            <Icon />
          </span>
        </span>
        <h3>{title}</h3>
        <p>{missing ?? text}</p>
        <div className="dc-quiztile__foot">
          <Button size="sm" icon={<Play />} disabled={!!missing} onClick={() => start(id, title)}>
            {t("Starten")}
          </Button>
          {best && (
            <span title={tp(best.runs, "{n} Runde gespielt", "{n} Runden gespielt")}>
              <Trophy /> {best.best} / {best.total}
            </span>
          )}
        </div>
      </article>
    );
  };

  const count = (list: Question[] | undefined) => list?.length ?? 0;
  const musicMissing = !musicOn
    ? t("Schalte dafür das Modul Musik ein (Einstellungen → Module).")
    : !personal
      ? t("Fragen werden vorbereitet …")
      : count(personal.music) < MIN_PERSONAL
        ? t("Noch zu wenig Musik. Hör mindestens vier verschiedene Künstler und ein paar Songs mehr.")
        : null;
  const personalMissing = !personal
    ? t("Fragen werden vorbereitet …")
    : count(personal.personal) < MIN_PERSONAL
      ? t("Noch zu wenig Daten. Spiel ein paar Spiele aus deiner Bibliothek.")
      : null;

  return (
    <>
      <PageHeader
        eyebrow={t("Bibliothek")}
        title={t("Quiz")}
        description={t("Zehn Fragen pro Runde, über Spiele oder über dich selbst.")}
        actions={<Toggle checked={timer} onChange={(v) => void set(TIMER_SETTING, v ? "1" : "0")} label={t("15 Sekunden pro Frage")} />}
      />
      {special === "christmas" && (
        <>
          <h2 className="dc-quiz__heading">{t("Weihnachts-Special")}</h2>
          <div className="dc-quiz__grid">
            {tile("christmas", t("Weihnachts-Quiz"), TreePine, t("Fragen rund um Weihnachten und Gaming. Nur bis zum 26. Dezember."), null)}
          </div>
        </>
      )}
      <h2 className="dc-quiz__heading">{t("Über dich")}</h2>
      <div className="dc-quiz__grid">
        {tile("personal", t("Dein Gaming"), UserRound, t("Spielzeit, Sitzungen und Erfolge. Jedes Mal neu aus deinen Daten."), personalMissing)}
        {tile("music", t("Deine Musik"), Headphones, t("Künstler, Songs und unscharfe Album-Cover aus deinem Verlauf."), musicMissing)}
      </div>
      <h2 className="dc-quiz__heading">{t("Über Spiele")}</h2>
      <div className="dc-quiz__grid">
        {sorted.map((q) => tile(q.id, q.title, q.icon, t("{n} Fragen im Katalog", { n: BANK[q.id].length }), null))}
      </div>
      <p className="dc-quiz__note">
        {t("Inoffizielle Fan-Quiz. Die Spielnamen gehören ihren jeweiligen Inhabern, DARKCORE steht in keiner Verbindung zu ihnen. Persönliche Fragen entstehen auf deinem PC.")}
      </p>
    </>
  );
}
