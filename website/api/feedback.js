// POST /api/feedback → Feature-Wunsch, Fehlerbericht oder Feedback aus der DARKCORE-App per E-Mail zustellen.
// Antworten (JSON): 200 { ok: true } · 400 { error: "invalid" | "length" } · 413 · 429 { error: "rate" }
//                   503 { error: "unavailable" } (nicht eingerichtet) · 502 { error: "delivery" }
import { buildEmail, contactEmail, createRateLimiter, LIMITS, validateFeedback } from "./_lib/feedback.js";

const allow = createRateLimiter();
const json = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
  });

export async function POST(request) {
  // Werte bereinigen (beim Eintragen über die Kommandozeile kann ein Zeilenende mitkommen)
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const to = process.env.FEEDBACK_TO?.trim();
  if (!apiKey || !to) return json(503, { error: "unavailable" });

  if (!(request.headers.get("content-type") ?? "").includes("application/json")) return json(400, { error: "invalid" });
  const raw = await request.text();
  if (raw.length > LIMITS.bodyMax) return json(413, { error: "length" });

  let input;
  try {
    input = JSON.parse(raw);
  } catch {
    return json(400, { error: "invalid" });
  }
  const result = validateFeedback(input);
  // Spam bekommt dieselbe Antwort wie Erfolg – es wird nur nichts verschickt
  if (!result.ok) return result.spam ? json(200, { ok: true }) : json(400, { error: result.error });

  const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim();
  if (!allow(ip)) return json(429, { error: "rate" });

  const { subject, text } = buildEmail(result.data);
  const replyTo = contactEmail(result.data.contact);
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.FEEDBACK_FROM?.trim() || "DARKCORE Feedback <onboarding@resend.dev>",
        to: [to],
        subject,
        text,
        ...(replyTo ? { reply_to: replyTo } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      console.error("feedback: Zustellung fehlgeschlagen", res.status);
      return json(502, { error: "delivery" });
    }
    return json(200, { ok: true });
  } catch (e) {
    console.error("feedback:", e instanceof Error ? e.message : e);
    return json(502, { error: "delivery" });
  }
}

export function GET() {
  return json(405, { error: "method" });
}
