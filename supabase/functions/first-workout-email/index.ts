// The welcome email and the first-workout emails -- a Supabase Edge Function, run every 10 minutes by pg_cron.
//
// The welcome email: to every new account, once, soon after its first sign-in (profiles.welcome_email_at), in their
// language. With an email and password that's after confirming the address, so it never comes with the
// confirmation email. (Accounts from before it existed are marked by supabase/welcome-email.sql.)
//
// The thank-you email: once, to the accounts from before the welcome email. Nobody gets it until
// supabase/thank-you-email.sql gives them a time (profiles.thank_you_due_at, some each day); sent, it's
// thank_you_email_at.
//
// Many new users finished setting up their plan and never logged a workout. The app shows a "Your first
// workout" card when they open it; this reaches the ones who don't come back: an email a day after signing
// up (24 hours, or the day after the welcome email) to anyone whose account has no workout logged yet, once their
// address is confirmed -- in their language (profiles.lang), with the easy ways in (today's workout, a quick walk tracked with GPS, or the 15-minute starter at home)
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
//   MAILING_ADDRESS         optional; a postal address (a PO box) for the foot of the thank-you email
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided automatically.

import { createClient } from "jsr:@supabase/supabase-js@2";

export const FUNCTION_URL = "https://ylzyqdeciysvufpffatu.supabase.co/functions/v1/first-workout-email";
const APP_URL = "https://getaltiro.app/";
// (The first-workout email waits until the day after the welcome one, which comes up to 72 hours in for an email
// confirmed late: hence 96.)
const MIN_AGE_H = 24, MAX_AGE_H = 96, PER_RUN = 200;
const WELCOME_MAX_AGE_H = 72, WELCOME_PER_RUN = 200;
// Signed in at least this long ago: time for the app to save their language with their account.
const SIGNED_IN_FOR_MS = 5 * 60_000;
export const AFTER_WELCOME_H = 20;
const THANKS_PER_RUN = 20, ACTIVE_DAYS = 14;
// A reminder every 3 days after the email before it. (A little under 72 hours, so it stays at about the same time of day.)
export const REMINDER_EVERY_H = 71.5, MAX_REMINDERS = 4;

export type Candidate = { id: string; lang: string | null; created_at: string; total_workouts: number | null; badges: Record<string, unknown> | null; reminder_emails_sent?: number | null };
export type NewAccount = { id: string; lang: string | null };
export type Db = {
  // Accounts made since `fromIso`, not welcomed yet and not unsubscribed.
  toWelcome(fromIso: string, limit: number): Promise<NewAccount[]>;
  // Their address, when it was confirmed and when they last signed in (null: not yet); null when the account has no address.
  confirmedEmail(userId: string): Promise<{ email: string; confirmedAt: string | null; signedInAt: string | null } | null>;
  markWelcomed(userId: string, atIso: string): Promise<void>;
  // Accounts whose time for the thank-you email has come, not sent it yet and not unsubscribed.
  toThank(nowIso: string, limit: number): Promise<NewAccount[]>;
  markThanked(userId: string, atIso: string): Promise<void>;
  // No thank-you email for this account after all.
  dropThanks(userId: string): Promise<void>;
  workedOutSince(userId: string, sinceIso: string): Promise<boolean>;
  // The accounts welcomed since `sinceIso`.
  welcomedSince(sinceIso: string): Promise<string[]>;
  // Accounts made between `from` and `to`, not emailed yet and not unsubscribed.
  candidates(fromIso: string, toIso: string, limit: number): Promise<Candidate[]>;
  // Accounts sent the first email, not unsubscribed, with fewer than `max` reminders, and their last email
  // (the first one, or the last reminder) at or before `beforeIso`.
  reminderCandidates(beforeIso: string, max: number, limit: number): Promise<Candidate[]>;
  hasWorkout(userId: string): Promise<boolean>;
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
const WELCOME = {
  en: {
    subject: "Welcome to Altiro",
    title: "Welcome to Altiro",
    p1: "Thank you for choosing us to help you reach your goals, whether that's lifting, running or both. We're here to help you stay active and motivated.",
    p2: "Three things to know as you start:",
    tips: [
      ["Your first 7 days include everything", "No card needed. After that, logging, GPS tracking and your own workouts stay free."],
      ["Your plan can change with you", "Move a workout, swap an exercise, or change your days anytime."],
      ["Take classes or play a sport?", "Add them and your plan works around them."],
    ],
    cta: "Open Altiro",
    ask: "Questions or ideas? Just reply to this email. We read every message.",
    sign: "The Altiro team",
    foot: "You're getting this because you signed up for Altiro.",
    unsub: "Unsubscribe",
    motto: "YOUR PACE, YOUR PLAN.",
  },
  es: {
    subject: "Te damos la bienvenida a Altiro",
    title: "Te damos la bienvenida a Altiro",
    p1: "Gracias por elegirnos para ayudarte a alcanzar tus metas, ya sea en las pesas, corriendo o en ambas cosas. Estamos aquí para que sigas en movimiento y con motivación.",
    p2: "Tres cosas que conviene saber al empezar:",
    tips: [
      ["Tus primeros 7 días lo incluyen todo", "Sin tarjeta. Después, el registro, el GPS y tus propios entrenamientos siguen gratis."],
      ["Tu plan puede cambiar contigo", "Mueve un entrenamiento, cambia un ejercicio o cambia tus días cuando quieras."],
      ["¿Vas a clases o practicas un deporte?", "Añádelos y tu plan se organiza alrededor de ellos."],
    ],
    cta: "Abrir Altiro",
    ask: "¿Preguntas o ideas? Responde a este correo. Leemos todos los mensajes.",
    sign: "El equipo de Altiro",
    foot: "Recibes este correo porque te registraste en Altiro.",
    unsub: "Darte de baja",
    motto: "TU RITMO, TU PLAN.",
  },
};
const THANKS = {
  en: { ...WELCOME.en,
    subject: "Thank you for being part of Altiro",
    title: "Thank you for choosing Altiro",
    p1: "You've been with us since the early days, and we never properly welcomed you. Whether your goal is lifting, running or both, we're here to help you stay active and motivated.",
    p2: "Here's what's new:",
    tips: [
      ["Plan your own workouts", "Build them set by set, then copy or move them to any day."],
      ["Classes and sports", "Add yours and see them right next to your other workouts."],
      ["Your week", "See a recap of your training every Sunday."],
    ],
    nudge: "Been a while? There's nothing to catch up on. A 5-minute walk is a great way to start again.",
    ask: "Is something missing, or not working for you? Just reply. We read every message.",
    foot: "You're getting this because you have an Altiro account.",
  },
  es: { ...WELCOME.es,
    subject: "Gracias por ser parte de Altiro",
    title: "Gracias por elegir Altiro",
    p1: "Nos acompañas desde el principio y nunca te dimos la bienvenida como se debe. Ya sea que tu meta sea levantar pesas, correr o ambas cosas, estamos aquí para que sigas en movimiento y con motivación.",
    p2: "Esto es lo nuevo:",
    tips: [
      ["Planifica tus propios entrenamientos", "Créalos serie por serie y cópialos o muévelos a cualquier día."],
      ["Clases y deportes", "Añade los tuyos y aparecerán junto a tus otros entrenamientos."],
      ["Tu semana", "Mira un resumen de tu entrenamiento cada domingo."],
    ],
    nudge: "¿Hace tiempo que no entrenas? No hay nada que recuperar. Una caminata de 5 minutos es una buena forma de volver a empezar.",
    ask: "¿Falta algo, o algo no te funciona? Responde a este correo. Leemos todos los mensajes.",
    foot: "Recibes este correo porque tienes una cuenta en Altiro.",
  },
};
export const buildWelcome = (lang: string | null, unsub: string) => card(lang === "es" ? "es" : "en", WELCOME[lang === "es" ? "es" : "en"], unsub);
// `active`: they've trained lately, so without the line for those who haven't.
export function buildThanks(lang: string | null, unsub: string, active = false, address = "") {
  const l = lang === "es" ? "es" : "en";
  return card(l, THANKS[l], unsub, active ? "" : THANKS[l].nudge, address);
}
// The same look as the confirmation email (supabase/email-templates/confirm-signup.html).
function card(l: "en" | "es", w: typeof WELCOME.en, unsub: string, nudge = "", address = "") {
  const F = "font-family:Arial,Helvetica,sans-serif;";
  const text = [w.title, "", w.p1, "", w.p2, "", ...w.tips.map(([a, b], i) => `${i + 1}. ${a}${/[?]$/.test(a) ? "" : "."} ${b}`), "", ...(nudge ? [nudge, ""] : []), `${w.cta}: ${APP_URL}`, "", w.ask, "", w.sign, "", "--", w.foot, `${w.unsub}: ${unsub}`, ...(address ? [address] : [])].join("\n");
  const tip = ([a, b]: string[], i: number) => `<tr><td valign="top" width="28" style="padding:0 0 16px;${F}font-size:16px;line-height:1.5;font-weight:bold;color:#DA1419;">${i + 1}</td>
<td valign="top" style="padding:0 0 16px;${F}font-size:15px;line-height:1.55;color:#3d3d42;"><b style="color:#0B0B0C;">${esc(a)}</b><br>${esc(b)}</td></tr>`;
  const html = `<!doctype html><html lang="${l}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(w.subject)}</title></head><body style="margin:0;padding:0;background:#f2f2f0;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f2f2f0;"><tr><td align="center" style="padding:28px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;background:#ffffff;border-radius:16px;overflow:hidden;">
<tr><td align="center" style="background:#0B0B0C;padding:26px 24px 20px;">
<img src="${APP_URL}icons/icon-192.png" width="64" height="64" alt="Altiro" style="display:block;border:0;border-radius:14px;">
<div style="${F}font-size:13px;font-weight:bold;letter-spacing:4px;color:#ffffff;margin-top:12px;">ALTIRO</div>
<div style="${F}font-size:11px;letter-spacing:2px;color:#ff5257;margin-top:4px;">${esc(w.motto)}</div>
</td></tr>
<tr><td style="padding:30px 30px 28px;${F}color:#3d3d42;">
<h1 style="margin:0 0 12px;font-size:22px;line-height:1.25;color:#0B0B0C;">${esc(w.title)}</h1>
<p style="margin:0 0 16px;font-size:15px;line-height:1.55;">${esc(w.p1)}</p>
<p style="margin:0 0 16px;font-size:15px;line-height:1.55;">${esc(w.p2)}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${w.tips.map(tip).join("\n")}</table>${nudge ? `
<p style="margin:0 0 16px;font-size:15px;line-height:1.55;">${esc(nudge)}</p>` : ""}
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px;"><tr><td align="center" bgcolor="#DA1419" style="border-radius:999px;">
<a href="${APP_URL}" target="_blank" style="display:inline-block;padding:14px 30px;${F}font-size:15px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:999px;">${esc(w.cta)}</a>
</td></tr></table>
<p style="margin:0 0 16px;font-size:15px;line-height:1.55;">${esc(w.ask)}</p>
<p style="margin:0;font-size:15px;line-height:1.55;">${esc(w.sign)}</p>
</td></tr>
<tr><td align="center" style="background:#f7f7f5;padding:16px 24px;${F}font-size:12px;line-height:1.5;color:#6e6e73;">${esc(w.foot)} <a href="${esc(unsub)}" style="color:#6e6e73;">${esc(w.unsub)}</a>${address ? `<br>${esc(address)}` : ""}</td></tr>
</table></td></tr></table></body></html>`;
  return { subject: w.subject, text, html };
}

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
    const send = (addr: string, email: { subject: string; text: string; html: string }, unsub: string, more: Record<string, string> = {}) =>
      deps.fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", ...more },
        body: JSON.stringify({
          from: deps.env("FIRST_WORKOUT_FROM") || "Altiro <hello@getaltiro.app>",
          to: [addr], reply_to: "support@getaltiro.app",
          subject: email.subject, text: email.text, html: email.html,
          headers: { "List-Unsubscribe": `<${unsub}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
        }),
      });

    // The welcome email. (On its own: if anything goes wrong here, the first-workout emails still go out.)
    let welcomed = 0, notSignedIn = 0, welcomeFailed = 0;
    const justWelcomed = new Set<string>();
    try {
      for (const a of await deps.db.toWelcome(new Date(now - WELCOME_MAX_AGE_H * 3600_000).toISOString(), WELCOME_PER_RUN)) {
        try {
          const to = await deps.db.confirmedEmail(a.id);
          if (!to || !to.confirmedAt || !to.signedInAt || Date.parse(to.signedInAt) > now - SIGNED_IN_FOR_MS) { notSignedIn++; continue; } // (looked at again next time)
          const unsub = await unsubscribeUrl(a.id, secret, a.lang);
          // (The key: were it sent but not marked, Resend wouldn't send it again.)
          const res = await send(to.email, buildWelcome(a.lang, unsub), unsub, { "Idempotency-Key": `welcome-${a.id}` });
          if (!res.ok) { welcomeFailed++; console.log(JSON.stringify({ welcome_failed: res.status, text: (await res.text()).slice(0, 200) })); continue; }
          justWelcomed.add(a.id);
          await deps.db.markWelcomed(a.id, nowIso);
          welcomed++;
        } catch (e) { welcomeFailed++; console.log(JSON.stringify({ welcome_error: String((e as Error).message || e) })); }
      }
      for (const id of await deps.db.welcomedSince(new Date(now - AFTER_WELCOME_H * 3600_000).toISOString())) justWelcomed.add(id);
    } catch (e) { welcomeFailed++; console.log(JSON.stringify({ welcome_error: String((e as Error).message || e) })); }

    // The thank-you email, to those whose time has come. (On its own too.)
    let thanked = 0, thanksFailed = 0;
    try {
      for (const a of await deps.db.toThank(nowIso, THANKS_PER_RUN)) {
        try {
          const to = await deps.db.confirmedEmail(a.id);
          if (!to || !to.confirmedAt) { await deps.db.dropThanks(a.id); continue; }
          const unsub = await unsubscribeUrl(a.id, secret, a.lang);
          const active = await deps.db.workedOutSince(a.id, new Date(now - ACTIVE_DAYS * 24 * 3600_000).toISOString());
          const res = await send(to.email, buildThanks(a.lang, unsub, active, (deps.env("MAILING_ADDRESS") || "").trim()), unsub, { "Idempotency-Key": `thanks-${a.id}` });
          if (!res.ok) { thanksFailed++; console.log(JSON.stringify({ thanks_failed: res.status, text: (await res.text()).slice(0, 200) })); continue; }
          await deps.db.markThanked(a.id, nowIso);
          thanked++;
        } catch (e) { thanksFailed++; console.log(JSON.stringify({ thanks_error: String((e as Error).message || e) })); }
      }
    } catch (e) { thanksFailed++; console.log(JSON.stringify({ thanks_error: String((e as Error).message || e) })); }

    // (Just welcomed: the first-workout email waits for a later run.)
    const firsts = (await deps.db.candidates(from, to, PER_RUN)).filter((c) => !justWelcomed.has(c.id));
    const reminders = await deps.db.reminderCandidates(new Date(now - REMINDER_EVERY_H * 3600_000).toISOString(), MAX_REMINDERS, PER_RUN);
    const list = [...firsts.map((c) => ({ c, n: 0 })), ...reminders.map((c) => ({ c, n: (c.reminder_emails_sent || 0) + 1 }))];
    let sent = 0, skipped = 0, failed = 0, reminded = 0, waiting = 0;
    for (const { c, n } of list) {
      try {
        if (!(await stillNoWorkout(deps, c))) { await deps.db.stopEmails(c.id, nowIso, n === 0); skipped++; continue; }
        const who = await deps.db.confirmedEmail(c.id), addr = who && who.email;
        if (!addr) { await deps.db.stopEmails(c.id, nowIso, n === 0); skipped++; continue; }
        // Only to a confirmed address (a mistyped one is somebody else's). The first email waits for it, up to
        // MAX_AGE_H; an account already sent one, from when it didn't wait, gets no reminders.
        if (!who.confirmedAt) { if (n > 0) await deps.db.stopEmails(c.id, nowIso, false); waiting++; continue; }
        const unsub = await unsubscribeUrl(c.id, secret, c.lang);
        const email = n === 0 ? buildEmail(c.lang, unsub) : buildReminder(c.lang, n, unsub);
        const res = await send(addr, email, unsub);
        if (!res.ok) { failed++; console.log(JSON.stringify({ email_failed: res.status, text: (await res.text()).slice(0, 200) })); continue; }
        if (n === 0) { await deps.db.markEmailed(c.id, nowIso); sent++; }
        else { await deps.db.markReminded(c.id, nowIso, n); reminded++; }
      } catch (e) {
        failed++;
        console.log(JSON.stringify({ email_error: String((e as Error).message || e) }));
      }
    }
    return Response.json({ welcomed, notSignedIn, welcomeFailed, thanked, thanksFailed, candidates: list.length, sent, reminded, skipped, waiting, failed });
  };
}

function supabaseDb(): Db {
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const check = ({ error }: { error: unknown }) => { if (error) throw error; };
  return {
    async toWelcome(fromIso, limit) {
      const { data, error } = await admin.from("profiles").select("id, lang")
        .gte("created_at", fromIso).is("welcome_email_at", null).not("email_opt_out", "is", true)
        .order("created_at", { ascending: false }).limit(limit);
      if (error) throw error;
      return data || [];
    },
    async confirmedEmail(userId) {
      const { data, error } = await admin.auth.admin.getUserById(userId);
      if (error) throw error;
      const u = data && data.user;
      return u && u.email ? { email: u.email, confirmedAt: u.email_confirmed_at || null, signedInAt: u.last_sign_in_at || null } : null;
    },
    async markWelcomed(userId, atIso) { check(await admin.from("profiles").update({ welcome_email_at: atIso }).eq("id", userId)); },
    async toThank(nowIso, limit) {
      const { data, error } = await admin.from("profiles").select("id, lang")
        .lte("thank_you_due_at", nowIso).is("thank_you_email_at", null).not("email_opt_out", "is", true)
        .order("thank_you_due_at", { ascending: true }).limit(limit);
      if (error) throw error;
      return data || [];
    },
    async markThanked(userId, atIso) { check(await admin.from("profiles").update({ thank_you_email_at: atIso }).eq("id", userId)); },
    async dropThanks(userId) { check(await admin.from("profiles").update({ thank_you_due_at: null }).eq("id", userId)); },
    async workedOutSince(userId, sinceIso) {
      const day = sinceIso.slice(0, 10), head = { count: "exact" as const, head: true };
      const found = await Promise.all([
        admin.from("workout_logs").select("id", head).eq("user_id", userId).gte("log_date", day).or("completed_override.eq.true,performance.not.is.null"),
        admin.from("planned_workouts").select("id", head).eq("user_id", userId).gte("log_date", day).eq("completed", true),
        admin.from("manual_entries").select("id", head).eq("user_id", userId).gte("created_at", sinceIso),
      ]);
      for (const f of found) if (f.error) throw f.error;
      return found.some((f) => (f.count || 0) > 0);
    },
    async welcomedSince(sinceIso) {
      const { data, error } = await admin.from("profiles").select("id").gte("welcome_email_at", sinceIso);
      if (error) throw error;
      return (data || []).map((r: { id: string }) => r.id);
    },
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
