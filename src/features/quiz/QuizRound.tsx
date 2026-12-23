// Eine Quiz-Runde: Frage, vier Antworten (Maus oder Tasten 1–4), Auflösung und Ergebnis.
import { useCallback, useEffect, useRef, useState } from "react";
import { save as saveDialog } from "@tauri-apps/plugin-dialog";
import { ArrowRight, Check, ClipboardCopy, Download, RotateCcw, X } from "lucide-react";
import { Button, Card, PageHeader } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { errorText } from "../../lib/format";
import { t } from "../../lib/i18n";
import { toast } from "../../lib/store/toasts";
import { TIME_LIMIT_SECS, type Prepared } from "./engine";
import { QuizPic } from "./QuizArt";
import { renderQuizResult } from "./resultImage";

interface Props {
  title: string;
  questions: Prepared[];
  timer: boolean;
  /** Rekord vor dieser Runde */
  best: { score: number; total: number } | null;
  /** Eigenes Cover als Hintergrund für das geteilte Bild */
  cover: string | null;
  /** Frage beantwortet: ab jetzt gilt sie als gesehen, auch wenn die Runde abgebrochen wird */
  onSeen: (id: string) => void;
  onFinish: (score: number) => Promise<void>;
  onAgain: () => void;
  onExit: () => void;
}

export function verdict(score: number, total: number): string {
  const p = score / total;
  if (p === 1) return t("Perfekte Runde!");
  if (p >= 0.8) return t("Stark!");
  if (p >= 0.5) return t("Gut gemacht!");
  return t("Nächstes Mal klappt es besser.");
}

export function QuizRound({ title, questions, timer, best, cover, onSeen, onFinish, onAgain, onExit }: Props) {
  const [index, setIndex] = useState(0);
  /** Gegebene Antworten; null = Zeit abgelaufen */
  const [given, setGiven] = useState<(string | null)[]>([]);
  const [previousBest] = useState(best);
  const finished = useRef(false);
  const q = questions[index];
  const answered = given.length > index;
  const done = index >= questions.length;
  const score = given.filter((a, i) => a === questions[i]!.right).length;

  const answer = useCallback((value: string | null) => setGiven((g) => (g.length > index ? g : [...g, value])), [index]);
  const next = useCallback(() => setIndex((i) => i + 1), []);

  const seenId = answered ? q?.id : undefined;
  useEffect(() => {
    if (seenId) onSeen(seenId);
  }, [seenId, onSeen]);

  useEffect(() => {
    if (!done || finished.current) return;
    finished.current = true;
    void onFinish(score);
  }, [done, score, onFinish]);

  useEffect(() => {
    if (!timer || !q || answered) return;
    const id = window.setTimeout(() => answer(null), TIME_LIMIT_SECS * 1000);
    return () => window.clearTimeout(id);
  }, [timer, q, answered, answer]);

  useEffect(() => {
    if (!q) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      // Nicht reagieren, solange ein Dialog oder die Suche offen ist
      if (document.querySelector(".dc-modal, .dc-palette") || (e.target as HTMLElement | null)?.closest?.("input, textarea, select")) return;
      const n = Number(e.key);
      if (!answered && n >= 1 && n <= q.answers.length) {
        e.preventDefault();
        answer(q.answers[n - 1]!);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [q, answered, answer]);

  if (done) return <Result title={title} questions={questions} given={given} score={score} best={previousBest} cover={cover} onAgain={onAgain} onExit={onExit} />;

  const picked = given[index];
  return (
    <>
      <PageHeader
        eyebrow={t("Quiz")}
        title={title}
        actions={
          <Button variant="ghost" icon={<X />} onClick={onExit}>
            {t("Abbrechen")}
          </Button>
        }
      />
      <Card className="dc-quizround">
        <div className="dc-quizround__top">
          <span>{t("Frage {n} von {total}", { n: index + 1, total: questions.length })}</span>
          <span>{t("{n} richtig", { n: score })}</span>
        </div>
        <span className="dc-quizround__bar" aria-hidden>
          <span style={{ width: `${((index + (answered ? 1 : 0)) / questions.length) * 100}%` }} />
        </span>
        {timer && (
          <span className="dc-quizround__time" aria-hidden>
            <span key={index} style={{ animationDuration: `${TIME_LIMIT_SECS}s`, animationPlayState: answered ? "paused" : "running" }} />
          </span>
        )}
        {q!.pic && <QuizPic key={q!.id} pic={q!.pic} size="scene" hidden={q!.hidePic && !answered} />}
        <h2>{q!.text}</h2>
        <div className="dc-quizround__answers">
          {q!.answers.map((a, i) => {
            const state = !answered ? "" : a === q!.right ? " is-right" : a === picked ? " is-wrong" : " is-dim";
            return (
              <button key={a} className={`dc-quizanswer${state}`} disabled={answered} onClick={() => answer(a)}>
                <kbd>{i + 1}</kbd>
                {q!.answerPics?.[a] && <QuizPic pic={q!.answerPics[a]} size="thumb" />}
                <span>{a}</span>
                {answered && a === q!.right && <Check aria-label={t("Richtig")} />}
                {answered && a === picked && a !== q!.right && <X aria-label={t("Falsch")} />}
              </button>
            );
          })}
        </div>
        <div className="dc-quizround__foot" role="status">
          {answered && (
            <>
              <p>
                <b>{picked === q!.right ? t("Richtig!") : picked === null ? t("Zeit abgelaufen.") : t("Leider falsch.")}</b> {q!.why}
              </p>
              <Button icon={<ArrowRight />} autoFocus onClick={next}>
                {index + 1 < questions.length ? t("Weiter") : t("Zum Ergebnis")}
              </Button>
            </>
          )}
        </div>
      </Card>
    </>
  );
}

function Result({ title, questions, given, score, best, cover, onAgain, onExit }: { title: string; questions: Prepared[]; given: (string | null)[]; score: number; best: Props["best"]; cover: string | null; onAgain: () => void; onExit: () => void }) {
  const [busy, setBusy] = useState(false);
  const total = questions.length;
  const wrong = questions.flatMap((q, i) => (given[i] === q.right ? [] : [{ q, answer: given[i] ?? null }]));
  // Erst ab der zweiten Runde gibt es etwas zu überbieten
  const record = !!best && score / total > best.score / best.total;

  const share = async (how: "file" | "clipboard") => {
    setBusy(true);
    try {
      const blob = await renderQuizResult(title, score, total, verdict(score, total), cover);
      if (how === "clipboard") {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        toast.success(t("Bild in die Zwischenablage kopiert – z. B. in Discord einfügen"));
        return;
      }
      const path = await saveDialog({ title: t("Quiz-Ergebnis speichern"), defaultPath: "DARKCORE-Quiz.png", filters: [{ name: "PNG", extensions: ["png"] }] });
      if (!path) return;
      await api.savePng(path, Array.from(new Uint8Array(await blob.arrayBuffer())));
      toast.success(t("Bild gespeichert"));
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader eyebrow={t("Quiz")} title={title} />
      <Card className="dc-quizround">
        <div className="dc-quizresult">
          <strong>
            {score} / {total}
          </strong>
          <h2>{verdict(score, total)}</h2>
          <p>{record ? t("Neuer Rekord!") : best ? t("Dein Rekord: {score} von {total}", { score: best.score, total: best.total }) : ""}</p>
          <div className="dc-row-gap">
            <Button icon={<RotateCcw />} onClick={onAgain}>
              {t("Neue Runde")}
            </Button>
            <Button variant="secondary" icon={<Download />} disabled={busy || !isTauri()} onClick={() => void share("file")}>
              {t("Als Bild speichern")}
            </Button>
            <Button variant="secondary" icon={<ClipboardCopy />} disabled={busy} onClick={() => void share("clipboard")}>
              {t("In Zwischenablage")}
            </Button>
            <Button variant="ghost" onClick={onExit}>
              {t("Zur Übersicht")}
            </Button>
          </div>
        </div>
        {wrong.length > 0 && (
          <div className="dc-quizresult__wrong">
            <h3>{t("Zum Nachlesen")}</h3>
            <ul>
              {wrong.map(({ q, answer }) => (
                <li key={q.id}>
                  {(q.answerPics?.[q.right] ?? q.pic) && <QuizPic pic={(q.answerPics?.[q.right] ?? q.pic)!} size="thumb" />}
                  <div>
                    <span>{q.text}</span>
                    <b>{q.right}</b>
                    <small>
                      {answer ? t("Deine Antwort: {answer}", { answer }) : t("Zeit abgelaufen.")} · {q.why}
                    </small>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>
    </>
  );
}
