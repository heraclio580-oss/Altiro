// The first-workout email -- a Supabase Edge Function, run every hour by pg_cron.
//
// Many new users finished setting up their plan and never logged a workout. The app shows a "Your first
// workout" card when they open it; this reaches the ones who don't come back: an email a day after signing
// up (24 to 72 hours) to anyone whose account has no workout logged yet -- in their language (profiles.lang),
// with the easy ways in (today's workout, a quick walk tracked with GPS, or the 15-minute starter at home)
// and a button to open Altiro (profiles.first_workout_email_at). Then a shorter reminder every 3 days, up to
// MAX_REMINDERS of them, the last saying it's the last (profiles.reminder_emails_sent and
// last_reminder_email_at). They stop as soon as a workout is logged. "Unsubscribe" in every email (and the
// List-Unsubscribe header) turns them all off for good (profiles.email_opt_out) in one click.
//
// Called by the cron job with an x-cron-secret header (the same secret as workout-reminders), and by the
// unsubscribe link (GET ?u=<user id>&t=<signature>; the signature is made with that secret, so a link
// only ever unsubscribes its own account). "Verify JWT" must be OFF for this function (Edge Functions ->
// first-workout-email -> Settings): neither the cron job nor an email's link carries a user's token.
//
// Secrets (Supabase dashboard -> Edge Functions -> Secrets):
//   RESEND_API_KEY          from resend.com -> API Keys (the one feedback-alert uses)
//   REMINDERS_CRON_SECRET   already set for workout-reminders
//   FIRST_WORKOUT_FROM      optional; defaults to "Altiro <hello@getaltiro.app>" (getaltiro.app is verified in Resend)
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided automatically.

import { createClient } from "jsr:@supabase/supabase-js@2";

export const FUNCTION_URL = "https://ylzyqdeciysvufpffatu.supabase.co/functions/v1/first-workout-email";
const APP_URL = "https://getaltiro.app/";
const MIN_AGE_H = 24, MAX_AGE_H = 72, PER_RUN = 50;
// A reminder every 3 days after the email before it. The job runs hourly at the same minute, so a little under
// 72 hours, or a run a few seconds early would wait another hour.
export const REMINDER_EVERY_H = 71.5, MAX_REMINDERS = 4;

export type Candidate = { id: string; lang: string | null; created_at: string; total_workouts: number | null; badges: Record<string, unknown> | null; reminder_emails_sent?: number | null };
export type Db = {
  // Accounts made between `from` and `to`, not emailed yet and not unsubscribed.
  candidates(fromIso: string, toIso: string, limit: number): Promise<Candidate[]>;
  // Accounts sent the first email, not unsubscribed, with fewer than `max` reminders, and their last email
  // (the first one, or the last reminder) at or before `beforeIso`.
  reminderCandidates(beforeIso: string, max: number, limit: number): Promise<Candidate[]>;
  hasWorkout(userId: string): Promise<boolean>;
  emailFor(userId: string): Promise<string | null>;
  markEmailed(userId: string, atIso: string): Promise<void>;
  markReminded(userId: string, atIso: string, count: number): Promise<void>;
  // No more emails for this account (a workout logged, or no address): `first` also marks the first email done.
  stopEmails(userId: string, atIso: string, first: boolean): Promise<void>;
  optOut(userId: string): Promise<boolean>;
};
export type Deps = { db: Db; env(name: string): string | undefined; fetch(input: string, init: RequestInit): Promise<Response>; now(): number };

// ---------------- the unsubscribe link ----------------
const enc = new TextEncoder();
function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export async function linkToken(userId: string, secret: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", enc.encode(secret) as BufferSource, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode("unsubscribe:" + userId) as BufferSource))).slice(0, 32);
}
export async function unsubscribeUrl(userId: string, secret: string, lang?: string | null): Promise<string> {
  return `${FUNCTION_URL}?u=${encodeURIComponent(userId)}&t=${await linkToken(userId, secret)}${lang === "es" ? "&l=es" : ""}`;
}

// ---------------- the email ----------------
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const WORDS = {
  en: {
    subject: "Your Altiro plan is ready: start your first workout",
    hi: "Hi,",
    p1: "Your plan is set up. The first workout is the hardest one to start, so here are a few easy ways in:",
    a: "Open Altiro and tap Start on today's workout.",
    b: "Rest day today? Take a quick walk, 5 minutes or more, anywhere. Track it in Altiro with Track with GPS, then Walk. It counts as your first workout.",
    c: "Rather stay in? Do the 15-minute starter at home: squats, push-ups, glute bridges and a plank, no equipment.",
    cta: "Open Altiro",
    sign: "See you on Day 1,\nThe Altiro team",
    foot: "You're getting this because you signed up for Altiro and haven't logged a workout yet.",
    unsub: "Unsubscribe",
  },
  es: {
    subject: "Tu plan de Altiro está listo: empieza tu primer entrenamiento",
    hi: "Hola,",
    p1: "Tu plan está listo. El primer entrenamiento es el más difícil de empezar, así que aquí tienes unas formas fáciles:",
    a: "Abre Altiro y toca Empezar en el entrenamiento de hoy.",
    b: "¿Hoy es día de descanso? Sal a caminar 5 minutos o más, por donde quieras. Regístralo en Altiro con Registrar con GPS, luego Caminata. Cuenta como tu primer entrenamiento.",
    c: "¿Prefieres quedarte en casa? Haz el inicio de 15 minutos: sentadillas, flexiones, puentes de glúteo y una plancha, sin equipo.",
    cta: "Abrir Altiro",
    sign: "Nos vemos en el Día 1,\nEl equipo de Altiro",
    foot: "Recibes este correo porque te registraste en Altiro y aún no has registrado un entrenamiento.",
    unsub: "Darte de baja",
  },
};

// The reminders, every 3 days after the first email: short, each one different, the last saying it's the last.
const REMINDERS = {
  en: [
    { subject: "Your Altiro plan is still waiting for you",
      p: ["It's been a few days since you set up your plan. One short workout is all it takes to get going.",
          "Open Altiro and tap Start on today's workout, take a walk of 5 minutes or more with Track with GPS, or do the 15-minute starter at home."] },
    { subject: "Start small: 5 minutes counts",
      p: ["The easiest first workout is a short one. A walk of 5 minutes or more, tracked in Altiro with Track with GPS, counts as your first workout.",
          "Once it's logged, your plan, streak and trophies start from there."] },
    { subject: "Today's workout is ready",
      p: ["Missed a few days? That's fine. There's nothing to catch up on.",
          "Open Altiro and tap Start on today's workout, or pick the 15-minute starter at home: squats, push-ups, glute bridges and a plank, no equipment."] },
    { subject: "Last reminder: your plan is ready when you are",
      p: ["This is the last reminder we'll send. Your plan stays ready whenever you want to start.",
          "When you do, open Altiro and tap Start on today's workout, or take a 5-minute walk with Track with GPS."] },
  ],
  es: [
    { subject: "Tu plan de Altiro te sigue esperando",
      p: ["Han pasado unos días desde que creaste tu plan. Un entrenamiento corto es todo lo que necesitas para empezar.",
          "Abre Altiro y toca Empezar en el entrenamiento de hoy, sal a caminar 5 minutos o más con Registrar con GPS, o haz el inicio de 15 minutos en casa."] },
    { subject: "Empieza poco a poco: 5 minutos cuentan",
      p: ["El primer entrenamiento más fácil es uno corto. Una caminata de 5 minutos o más, registrada en Altiro con Registrar con GPS, cuenta como tu primer entrenamiento.",
          "Una vez registrado, tu plan, tu racha y tus trofeos empiezan desde ahí."] },
    { subject: "Tu entrenamiento de hoy está listo",
      p: ["¿Te saltaste unos días? No pasa nada. No hay nada que recuperar.",
          "Abre Altiro y toca Empezar en el entrenamiento de hoy, o elige el inicio de 15 minutos en casa: sentadillas, flexiones, puentes de glúteo y una plancha, sin equipo."] },
    { subject: "Último recordatorio: tu plan está listo cuando tú lo estés",
      p: ["Este es el último recordatorio que te enviaremos. Tu plan sigue listo cuando quieras empezar.",
          "Cuando lo hagas, abre Altiro y toca Empezar en el entrenamiento de hoy, o sal a caminar 5 minutos con Registrar con GPS."] },
  ],
};
const REMINDER_SIGN = { en: "The Altiro team", es: "El equipo de Altiro" };
const P = `<p style="font-size:16px;line-height:1.5;margin:0 0 14px;">`;
function shell(w: typeof WORDS.en, body: string, sign: string, unsub: string) {
  return `<!doctype html><html><body style="margin:0;background:#0b0b0c;font-family:-apple-system,'Segoe UI',Arial,sans-serif;color:#f5f5f5;">
<div style="max-width:520px;margin:0 auto;padding:28px 22px;">
${body}
<p style="margin:0 0 26px;"><a href="${APP_URL}" style="display:inline-block;background:#da1419;color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:13px 26px;border-radius:999px;">${esc(w.cta)}</a></p>
<p style="font-size:15px;line-height:1.5;margin:0 0 30px;white-space:pre-line;color:#b4b4b8;">${esc(sign)}</p>
<p style="font-size:12px;line-height:1.5;color:#8a8a8e;margin:0;">${esc(w.foot)} <a href="${esc(unsub)}" style="color:#8a8a8e;">${esc(w.unsub)}</a></p>
</div></body></html>`;
}
export function buildEmail(lang: string | null, unsub: string) {
  const w = WORDS[lang === "es" ? "es" : "en"];
  const text = [w.hi, "", w.p1, "", `1. ${w.a}`, `2. ${w.b}`, `3. ${w.c}`, "", `${w.cta}: ${APP_URL}`, "", w.sign, "", "--", w.foot, `${w.unsub}: ${unsub}`].join("\n");
  const html = shell(w, `${P}${esc(w.hi)}</p>
${P}${esc(w.p1)}</p>
<ol style="font-size:16px;line-height:1.5;margin:0 0 22px;padding-left:22px;"><li style="margin-bottom:8px;">${esc(w.a)}</li><li style="margin-bottom:8px;">${esc(w.b)}</li><li>${esc(w.c)}</li></ol>`, w.sign, unsub);
  return { subject: w.subject, text, html };
}
// Reminder n (1 to MAX_REMINDERS).
export function buildReminder(lang: string | null, n: number, unsub: string) {
  const l = lang === "es" ? "es" : "en", w = WORDS[l], r = REMINDERS[l][Math.min(Math.max(n, 1), REMINDERS[l].length) - 1];
  const text = [w.hi, "", ...r.p.flatMap((x) => [x, ""]), `${w.cta}: ${APP_URL}`, "", REMINDER_SIGN[l], "", "--", w.foot, `${w.unsub}: ${unsub}`].join("\n");
  const html = shell(w, `${P}${esc(w.hi)}</p>
${r.p.map((x) => `${P}${esc(x)}</p>`).join("\n")}
<div style="height:8px;"></div>`, REMINDER_SIGN[l], unsub);
  return { subject: r.subject, text, html };
}

// No workout yet: none counted on the profile, no first-workout badge, and none in the logs.
async function stillNoWorkout(deps: Deps, c: Candidate): Promise<boolean> {
  if ((c.total_workouts || 0) > 0) return false;
  if (c.badges && typeof c.badges === "object" && "first_workout" in c.badges) return false;
  return !(await deps.db.hasWorkout(c.id));
}

const PAGES = {
  en: { okT: "You're unsubscribed", okB: "You won't get emails like this from Altiro again. Your account and your plan are unchanged.",
    badT: "This link doesn't work", badB: "It may have been copied only in part. Open the whole link from the email." },
  es: { okT: "Te diste de baja", okB: "No volverás a recibir correos como este de Altiro. Tu cuenta y tu plan siguen igual.",
    badT: "Este enlace no funciona", badB: "Puede que se haya copiado solo en parte. Abre el enlace completo desde el correo." },
};
const page = (title: string, body: string, lang = "en") => new Response(`<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title></head>
<body style="margin:0;background:#0b0b0c;color:#f5f5f5;font-family:-apple-system,'Segoe UI',Arial,sans-serif;"><div style="max-width:460px;margin:0 auto;padding:60px 22px;text-align:center;">
<h1 style="font-size:22px;margin:0 0 12px;">${esc(title)}</h1><p style="color:#b4b4b8;line-height:1.5;margin:0 0 24px;">${esc(body)}</p>
<a href="${APP_URL}" style="color:#ff5257;">getaltiro.app</a></div></body></html>`, { headers: { "Content-Type": "text/html; charset=utf-8" } });

export function makeHandler(deps: Deps) {
  return async (req: Request): Promise<Response> => {
    const secret = deps.env("REMINDERS_CRON_SECRET");
    if (!secret) return Response.json({ error: "not_configured" }, { status: 500 });
    const url = new URL(req.url);
    // The unsubscribe link (a GET from an email; or the one-click POST mail apps make from List-Unsubscribe).
    if (url.searchParams.has("u")) {
      const u = url.searchParams.get("u") || "", t = url.searchParams.get("t") || "", lang = url.searchParams.get("l") === "es" ? "es" : "en", w = PAGES[lang];
      if (!u || t !== await linkToken(u, secret)) return page(w.badT, w.badB, lang);
      await deps.db.optOut(u);
      return page(w.okT, w.okB, lang);
    }
    if (req.headers.get("x-cron-secret") !== secret) return Response.json({ error: "forbidden" }, { status: 403 });
    const apiKey = deps.env("RESEND_API_KEY");
    if (!apiKey) return Response.json({ error: "not_configured" }, { status: 500 });
    const now = deps.now();
    const from = new Date(now - MAX_AGE_H * 3600_000).toISOString(), to = new Date(now - MIN_AGE_H * 3600_000).toISOString();
    const nowIso = new Date(now).toISOString();
    const firsts = await deps.db.candidates(from, to, PER_RUN);
    const reminders = await deps.db.reminderCandidates(new Date(now - REMINDER_EVERY_H * 3600_000).toISOString(), MAX_REMINDERS, PER_RUN);
    const list = [...firsts.map((c) => ({ c, n: 0 })), ...reminders.map((c) => ({ c, n: (c.reminder_emails_sent || 0) + 1 }))];
    let sent = 0, skipped = 0, failed = 0, reminded = 0;
    for (const { c, n } of list) {
      try {
        if (!(await stillNoWorkout(deps, c))) { await deps.db.stopEmails(c.id, nowIso, n === 0); skipped++; continue; }
        const addr = await deps.db.emailFor(c.id);
        if (!addr) { await deps.db.stopEmails(c.id, nowIso, n === 0); skipped++; continue; }
        const unsub = await unsubscribeUrl(c.id, secret, c.lang);
        const email = n === 0 ? buildEmail(c.lang, unsub) : buildReminder(c.lang, n, unsub);
        const res = await deps.fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            from: deps.env("FIRST_WORKOUT_FROM") || "Altiro <hello@getaltiro.app>",
            to: [addr], reply_to: "support@getaltiro.app",
            subject: email.subject, text: email.text, html: email.html,
            headers: { "List-Unsubscribe": `<${unsub}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
          }),
        });
        if (!res.ok) { failed++; console.log(JSON.stringify({ email_failed: res.status, text: (await res.text()).slice(0, 200) })); continue; }
        if (n === 0) { await deps.db.markEmailed(c.id, nowIso); sent++; }
        else { await deps.db.markReminded(c.id, nowIso, n); reminded++; }
      } catch (e) {
        failed++;
        console.log(JSON.stringify({ email_error: String((e as Error).message || e) }));
      }
    }
    return Response.json({ candidates: list.length, sent, reminded, skipped, failed });
  };
}

function supabaseDb(): Db {
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const check = ({ error }: { error: unknown }) => { if (error) throw error; };
  return {
    async candidates(fromIso, toIso, limit) {
      const { data, error } = await admin.from("profiles").select("id, lang, created_at, total_workouts, badges")
        .gte("created_at", fromIso).lte("created_at", toIso).is("first_workout_email_at", null).not("email_opt_out", "is", true)
        .order("created_at", { ascending: true }).limit(limit);
      if (error) throw error;
      return data || [];
    },
    async reminderCandidates(beforeIso, max, limit) {
      const { data, error } = await admin.from("profiles").select("id, lang, created_at, total_workouts, badges, reminder_emails_sent")
        .not("first_workout_email_at", "is", null).not("email_opt_out", "is", true).lt("reminder_emails_sent", max)
        .or(`last_reminder_email_at.lte.${beforeIso},and(last_reminder_email_at.is.null,first_workout_email_at.lte.${beforeIso})`)
        .order("first_workout_email_at", { ascending: true }).limit(limit);
      if (error) throw error;
      return data || [];
    },
    async hasWorkout(userId) {
      const logs = await admin.from("workout_logs").select("id", { count: "exact", head: true }).eq("user_id", userId).or("completed_override.eq.true,performance.not.is.null");
      if (logs.error) throw logs.error;
      if ((logs.count || 0) > 0) return true;
      const entries = await admin.from("manual_entries").select("id", { count: "exact", head: true }).eq("user_id", userId);
      if (entries.error) throw entries.error;
      return (entries.count || 0) > 0;
    },
    async emailFor(userId) {
      const { data, error } = await admin.auth.admin.getUserById(userId);
      if (error) return null;
      return data && data.user && data.user.email || null;
    },
    async markEmailed(userId, atIso) { check(await admin.from("profiles").update({ first_workout_email_at: atIso }).eq("id", userId)); },
    async markReminded(userId, atIso, count) { check(await admin.from("profiles").update({ reminder_emails_sent: count, last_reminder_email_at: atIso }).eq("id", userId)); },
    async stopEmails(userId, atIso, first) {
      check(await admin.from("profiles").update({ reminder_emails_sent: MAX_REMINDERS, ...(first ? { first_workout_email_at: atIso } : {}) }).eq("id", userId));
    },
    async optOut(userId) { const r = await admin.from("profiles").update({ email_opt_out: true }).eq("id", userId); check(r); return true; },
  };
}

if (!Deno.env.get("ALTIRO_FIRST_EMAIL_TEST")) {
  Deno.serve(makeHandler({ db: supabaseDb(), env: (name) => Deno.env.get(name), fetch: (input, init) => fetch(input, init), now: () => Date.now() }));
}
