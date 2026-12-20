// Run with: ALTIRO_FIRST_EMAIL_TEST=1 deno test supabase/functions/first-workout-email/index_test.ts
// (tests/run-all.js runs it too when `deno` is installed.) The database and Resend are faked.
import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { buildEmail, buildReminder, linkToken, makeHandler, MAX_REMINDERS, unsubscribeUrl, type Candidate, type Deps } from "./index.ts";

const NOW = Date.parse("2026-12-18T15:00:00Z");
const H = 3600_000;
const SECRET = "cron-secret";

function setup(opts: { resendStatus?: number; noKey?: boolean } = {}) {
  // Accounts: one a day old with no workout (gets it), one in Spanish, one that logged a workout, one whose
  // profile counts a workout, one with the first-workout badge, one with no email.
  type Row = Candidate & { first_workout_email_at: string | null; email_opt_out: boolean; reminder_emails_sent: number; last_reminder_email_at: string | null };
  const profiles: Record<string, Row> = {};
  const add = (id: string, hoursAgo: number, more: Partial<Candidate> = {}) =>
    profiles[id] = { id, lang: "en", created_at: new Date(NOW - hoursAgo * H).toISOString(), total_workouts: 0, badges: null, first_workout_email_at: null, email_opt_out: false, reminder_emails_sent: 0, last_reminder_email_at: null, ...more } as Row;
  add("new-en", 26);
  add("new-es", 30, { lang: "es" });
  add("logged", 28);
  add("counted", 28, { total_workouts: 1 });
  add("badged", 28, { badges: { first_workout: "2026-12-17" } });
  add("no-email", 28);
  add("too-new", 5);
  add("almost-a-day", 23);
  add("too-old", 200);
  const withWorkout = new Set(["logged"]);
  const emails: Record<string, string> = { "new-en": "sam@example.com", "new-es": "ana@example.com", logged: "l@example.com", counted: "c@example.com", badged: "b@example.com" };
  const sent: any[] = [];
  let now = NOW;
  const deps: Deps = {
    db: {
      candidates: async (from, to, limit) => Object.values(profiles)
        .filter((p) => p.created_at >= from && p.created_at <= to && !p.first_workout_email_at && !p.email_opt_out).slice(0, limit),
      reminderCandidates: async (before, max, limit) => Object.values(profiles)
        .filter((p) => p.first_workout_email_at && !p.email_opt_out && p.reminder_emails_sent < max && (p.last_reminder_email_at || p.first_workout_email_at) <= before).slice(0, limit),
      hasWorkout: async (id) => withWorkout.has(id),
      emailFor: async (id) => emails[id] || null,
      markEmailed: async (id, at) => { profiles[id].first_workout_email_at = at; },
      markReminded: async (id, at, n) => { profiles[id].reminder_emails_sent = n; profiles[id].last_reminder_email_at = at; },
      stopEmails: async (id, at, first) => { profiles[id].reminder_emails_sent = MAX_REMINDERS; if (first) profiles[id].first_workout_email_at = at; },
      optOut: async (id) => { if (profiles[id]) profiles[id].email_opt_out = true; return true; },
    },
    env: (n) => ({ REMINDERS_CRON_SECRET: SECRET, RESEND_API_KEY: opts.noKey ? undefined : "re_test" } as Record<string, string | undefined>)[n],
    fetch: async (input, init) => {
      sent.push({ url: String(input), headers: init!.headers, body: JSON.parse(String(init!.body)) });
      return new Response(opts.resendStatus ? "bad" : '{"id":"email_1"}', { status: opts.resendStatus ?? 200 });
    },
    now: () => now,
  };
  const handler = makeHandler(deps);
  const run = (secret = SECRET) => handler(new Request("https://x.supabase.co/functions/v1/first-workout-email", { method: "POST", headers: { "x-cron-secret": secret } }));
  const later = (hours: number) => { now += hours * H; };
  return { profiles, sent, handler, run, later, withWorkout };
}

Deno.test("only the cron job can send", async () => {
  const { run, sent } = setup();
  assertEquals((await run("wrong")).status, 403);
  assertEquals(sent.length, 0);
});

Deno.test("a day after signing up, no workout yet: one email each, in their language", async () => {
  const { run, sent, profiles } = setup();
  const res = await (await run()).json();
  assertEquals(res.sent, 2);
  assertEquals(sent.map((s) => s.body.to[0]).sort(), ["ana@example.com", "sam@example.com"]);
  const en = sent.find((s) => s.body.to[0] === "sam@example.com").body, es = sent.find((s) => s.body.to[0] === "ana@example.com").body;
  assertEquals(en.subject, "Your Altiro plan is ready: start your first workout");
  assertEquals(es.subject, "Tu plan de Altiro está listo: empieza tu primer entrenamiento");
  assertStringIncludes(en.text, "2. Rest day today? Take a quick walk, 5 minutes or more");
  assertStringIncludes(en.text, "3. Rather stay in? Do the 15-minute starter at home");
  assertStringIncludes(es.text, "Sal a caminar 5 minutos o más");
  assertStringIncludes(en.html, "https://getaltiro.app/");
  assertEquals(en.from, "Altiro <hello@getaltiro.app>");
  assertEquals(en.reply_to, "support@getaltiro.app");
  assert(String(en.headers["List-Unsubscribe"]).startsWith("<https://"), "a one-click unsubscribe header");
  assertStringIncludes(es.text, "Darte de baja");
  // Logged a workout, counted one, has the badge, or no email address: no email -- and not asked again.
  for (const id of ["logged", "counted", "badged", "no-email"]) assert(profiles[id].first_workout_email_at, id + " marked");
  // Too new (under a day) or too old: not yet / never.
  assertEquals(profiles["too-new"].first_workout_email_at, null);
  assertEquals(profiles["almost-a-day"].first_workout_email_at, null);
  assertEquals(profiles["too-old"].first_workout_email_at, null);
});

Deno.test("never twice", async () => {
  const { run, sent } = setup();
  await run();
  await run();
  assertEquals(sent.length, 2);
});

Deno.test("Resend failing: tried again next hour", async () => {
  const { run, profiles } = setup({ resendStatus: 500 });
  const res = await (await run()).json();
  assertEquals(res.sent, 0);
  assertEquals(res.failed, 2);
  assertEquals(profiles["new-en"].first_workout_email_at, null);
});

Deno.test("the unsubscribe link: turns it off for that account only, with a page in its language", async () => {
  const { handler, profiles, run, sent } = setup();
  const url = await unsubscribeUrl("new-es", SECRET, "es");
  const page = await handler(new Request(url));
  assertStringIncludes(await page.text(), "Te diste de baja");
  assertEquals(profiles["new-es"].email_opt_out, true);
  assertEquals(profiles["new-en"].email_opt_out, false);
  // A link for one account, with another account's id put in, does nothing.
  const forged = url.replace("u=new-es", "u=new-en");
  assertStringIncludes(await (await handler(new Request(forged))).text(), "no funciona");
  assertEquals(profiles["new-en"].email_opt_out, false);
  // Unsubscribed: not emailed.
  await run();
  assertEquals(sent.map((s) => s.body.to[0]), ["sam@example.com"]);
});

Deno.test("the email itself: both ways in, the button, and the way out", () => {
  const e = buildEmail("en", "https://unsub.example/x");
  assertStringIncludes(e.html, "Open Altiro");
  assertStringIncludes(e.html, "https://unsub.example/x");
  assertStringIncludes(e.text, "tap Start on today's workout");
  assertStringIncludes(e.text, "Unsubscribe: https://unsub.example/x");
});

Deno.test("the link's signature is the account's own", async () => {
  assert((await linkToken("a", SECRET)) !== (await linkToken("b", SECRET)));
  assert((await linkToken("a", SECRET)) !== (await linkToken("a", "other")));
});

Deno.test("a reminder every 3 days after the first email, each one different, the last saying so, then no more", async () => {
  const { run, sent, later, profiles } = setup();
  await run();
  assertEquals(sent.length, 2, "the first emails");
  const subjects: string[] = [];
  for (let day = 1; day <= 20; day++) {
    for (let h = 0; h < 24; h++) { later(1); const before = sent.length; await run(); for (const s of sent.slice(before)) if (s.body.to[0] === "sam@example.com") subjects.push(`${day}:${s.body.subject}`); }
  }
  // Day 3, 6, 9 and 12 after the first email, then nothing.
  assertEquals(subjects.map((s) => s.split(":")[0]), ["3", "6", "9", "12"]);
  assertEquals(new Set(subjects.map((s) => s.split(":")[1])).size, 4, "each one different");
  assert(subjects[3].includes("Last reminder"), subjects[3]);
  assertEquals(profiles["new-en"].reminder_emails_sent, MAX_REMINDERS);
  // The Spanish account gets them in Spanish, with the way out.
  const es = sent.filter((s) => s.body.to[0] === "ana@example.com");
  assertEquals(es.length, 1 + MAX_REMINDERS);
  assertStringIncludes(es[4].body.subject, "Último recordatorio");
  for (const e of es) { assertStringIncludes(e.body.text, "Darte de baja: https://"); assert(String(e.body.headers["List-Unsubscribe"]).startsWith("<https://")); }
});

Deno.test("reminders stop once a workout is logged", async () => {
  const { run, sent, later, withWorkout, profiles } = setup();
  await run();
  later(72); await run();
  assertEquals(sent.filter((s) => s.body.to[0] === "sam@example.com").length, 2, "the first email and one reminder");
  withWorkout.add("new-en");
  for (let i = 0; i < 12; i++) { later(24); await run(); }
  assertEquals(sent.filter((s) => s.body.to[0] === "sam@example.com").length, 2);
  assertEquals(profiles["new-en"].reminder_emails_sent, MAX_REMINDERS, "not looked at again");
});

Deno.test("unsubscribing stops the reminders", async () => {
  const { run, sent, later, handler } = setup();
  await run();
  await handler(new Request(await unsubscribeUrl("new-en", SECRET)));
  for (let i = 0; i < 15; i++) { later(24); await run(); }
  assertEquals(sent.filter((s) => s.body.to[0] === "sam@example.com").length, 1, "only the first email");
});

Deno.test("Resend failing on a reminder: tried again next hour", async () => {
  const { run, profiles } = setup({ resendStatus: 500 });
  for (const id of Object.keys(profiles)) profiles[id].first_workout_email_at = id === "new-en" ? new Date(NOW - 72 * H).toISOString() : "2026-12-01T00:00:00Z";
  for (const id of Object.keys(profiles)) if (id !== "new-en") profiles[id].reminder_emails_sent = MAX_REMINDERS;
  const res = await (await run()).json();
  assertEquals(res.failed, 1);
  assertEquals(profiles["new-en"].reminder_emails_sent, 0);
  assertEquals(profiles["new-en"].last_reminder_email_at, null);
});

Deno.test("the reminder email: the button and the way out", () => {
  const e = buildReminder("en", 1, "https://unsub.example/x");
  assertStringIncludes(e.html, "Open Altiro");
  assertStringIncludes(e.html, "https://getaltiro.app/");
  assertStringIncludes(e.text, "Unsubscribe: https://unsub.example/x");
  assertStringIncludes(e.text, "haven't logged a workout yet");
});
