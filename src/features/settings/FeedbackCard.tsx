// Feedback: Feature-Wunsch, Fehlerbericht oder sonstiges Feedback direkt aus DARKCORE an die Website schicken.
// Übertragen werden nur Kategorie, Text, die freiwillige Kontaktangabe, DARKCORE-Version und Sprache.
import { CheckCircle2, MessageCircle, MessageSquarePlus, Send } from "lucide-react";
import { useRef, useState } from "react";
import { Button, Card, Field } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { errorText } from "../../lib/format";
import { t } from "../../lib/i18n";
import { toast } from "../../lib/store/toasts";
import type { FeedbackCategory } from "../../lib/types";

export const FEEDBACK_LIMITS = { messageMin: 10, messageMax: 2000, contactMax: 120 };

const CATEGORIES: { id: FeedbackCategory; label: string; placeholder: string }[] = [
  { id: "feature", label: t("Feature-Wunsch"), placeholder: t("Was würdest du dir in DARKCORE wünschen?") },
  { id: "bug", label: t("Fehlerbericht"), placeholder: t("Was ist passiert, und was hättest du erwartet? Wenn möglich: Wie lässt es sich wiederholen?") },
  { id: "other", label: t("Sonstiges"), placeholder: t("Lob, Kritik, Fragen – alles, was du loswerden möchtest.") },
];

export function FeedbackCard({ className }: { className?: string }) {
  const [category, setCategory] = useState<FeedbackCategory>("feature");
  const [message, setMessage] = useState("");
  const [contact, setContact] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const openedAt = useRef(Date.now());

  const length = message.trim().length;
  const tooShort = length < FEEDBACK_LIMITS.messageMin;
  const current = CATEGORIES.find((c) => c.id === category)!;

  async function send() {
    setError(null);
    if (tooShort) {
      setError(t("Bitte schreib mindestens {min} Zeichen.", { min: FEEDBACK_LIMITS.messageMin }));
      return;
    }
    if (!isTauri()) {
      setError(t("Senden geht nur in der App."));
      return;
    }
    setBusy(true);
    try {
      await api.sendFeedback({ category, message, contact, website: honeypot, elapsedMs: Date.now() - openedAt.current });
      setSent(true);
      setMessage("");
      setContact("");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  function openDiscord() {
    if (isTauri()) void api.openDiscord().catch((e) => toast.error(errorText(e)));
  }

  function again() {
    setSent(false);
    setError(null);
    openedAt.current = Date.now();
  }

  return (
    <Card title={t("Feedback & Wünsche")} icon={<MessageSquarePlus />} className={className}>
      {sent ? (
        <div className="dc-feedback__done" role="status">
          <CheckCircle2 aria-hidden />
          <div>
            <b>{t("Danke! Deine Nachricht ist angekommen.")}</b>
            <p>{t("Jede Nachricht wird gelesen. Hast du einen Kontakt angegeben, kann es eine Rückfrage geben.")}</p>
          </div>
          <Button size="sm" variant="ghost" onClick={again}>
            {t("Weitere Nachricht schreiben")}
          </Button>
        </div>
      ) : (
        <form
          className="dc-feedback"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <p className="dc-feedback__lead">{t("Du hast eine Idee, einen Fehler gefunden oder willst einfach etwas loswerden? Schreib es hier – die Nachricht geht direkt an den Entwickler.")}</p>

          <div className="dc-segmented dc-feedback__cats" role="radiogroup" aria-label={t("Kategorie")}>
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                role="radio"
                aria-checked={category === c.id}
                className={category === c.id ? "is-active" : undefined}
                onClick={() => setCategory(c.id)}
              >
                {c.label}
              </button>
            ))}
          </div>

          <Field label={t("Nachricht")} required>
            <textarea
              className="dc-input dc-feedback__text"
              value={message}
              maxLength={FEEDBACK_LIMITS.messageMax}
              placeholder={current.placeholder}
              onChange={(e) => setMessage(e.target.value)}
              rows={6}
            />
            <span className={`dc-feedback__count${message.length >= FEEDBACK_LIMITS.messageMax ? " is-full" : ""}`} aria-live="polite">
              {message.length} / {FEEDBACK_LIMITS.messageMax}
            </span>
          </Field>

          <Field label={t("Kontakt für Rückfragen (optional)")} hint={t("E-Mail-Adresse oder Discord-Name – nur, wenn du eine Antwort möchtest.")}>
            <input
              className="dc-input"
              value={contact}
              maxLength={FEEDBACK_LIMITS.contactMax}
              placeholder={t("z. B. name@example.com")}
              onChange={(e) => setContact(e.target.value)}
              autoComplete="off"
            />
          </Field>

          {/* Spam-Schutz: unsichtbares Feld, das nur Bots ausfüllen */}
          <input
            className="dc-feedback__hp"
            tabIndex={-1}
            aria-hidden="true"
            autoComplete="off"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
          />

          {error && (
            <p className="dc-feedback__error" role="alert">
              {error}
            </p>
          )}

          <div className="dc-feedback__foot">
            <Button type="submit" icon={<Send />} disabled={busy || tooShort}>
              {busy ? t("Wird gesendet …") : t("Abschicken")}
            </Button>
            <small>{t("Gesendet werden nur Kategorie, Text, dein Kontakt (falls angegeben), die DARKCORE-Version und die Sprache – keine Systemdaten.")}</small>
          </div>
        </form>
      )}
      {/* Außerhalb des Formulars: bleibt auch nach dem Abschicken sichtbar */}
      <div className="dc-feedback__discord">
        <p>{t("Du willst mitreden oder hast eine Frage? Auf dem DARKCORE-Discord erreichst du den Entwickler und andere Nutzer.")}</p>
        <Button size="sm" variant="secondary" icon={<MessageCircle />} disabled={!isTauri()} onClick={openDiscord}>
          {t("{name} öffnen", { name: "Discord" })}
        </Button>
      </div>
    </Card>
  );
}
