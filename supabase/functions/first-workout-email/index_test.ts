// Run with: ALTIRO_FIRST_EMAIL_TEST=1 deno test supabase/functions/first-workout-email/index_test.ts
// (tests/run-all.js runs it too when `deno` is installed.) The database and Resend are faked.
import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { buildEmail, buildReminder, buildThanks, buildWelcome, linkToken, makeHandler, MAX_REMINDERS, unsubscribeUrl, type Candidate, type Deps } from "./index.ts";

const NOW = Date.parse("2026-12-18T15:00:00Z");
const H = 3600_000;
const SECRET = "cron-secret";

function setup(opts: { resendStatus?: number; noKey?: boolean; address?: string } = {}) {
  // Accounts: one a day old with no workout (gets it), one in Spanish, one that logged a workout, one whose
  // profile counts a workout, one with the first-workout badge, one with no email.
  type Row = Candidate & { first_workout_email_at: string | null; email_opt_out: boolean; reminder_emails_sent: number; last_reminder_email_at: string | null; welcome_email_at: string | null; thank_you_due_at?: string | null; thank_you_email_at?: string | null };
  const profiles: Record<string, Row> = {};
  const add = (id: string, hoursAgo: number, more: Partial<Row> = {}) =>
    profiles[id] = { id, lang: "en", created_at: new Date(NOW - hoursAgo * H).toISOString(), total_workouts: 0, badges: null, first_workout_email_at: null, email_opt_out: false, reminder_emails_sent: 0, last_reminder_email_at: null, welcome_email_at: "2000-01-01T00:00:00+00:00", ...more } as Row;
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
  const confirmed: Record<string, string | null> = {}; // (an account not listed: confirmed when it was made)
  const signedIn: Record<string, string | null> = {}; // (not listed: when it was confirmed)
  const broken = { welcome: false, thanks: false };
  const active = new Set<string>();
  const deps: Deps = {
    db: {
      toWelcome: async (from, limit) => {
        if (broken.welcome) throw new Error("column profiles.welcome_email_at does not exist");
        return Object.values(profiles).filter((p) => p.created_at >= from && !p.welcome_email_at && !p.email_opt_out).slice(0, limit);
      },
      confirmedEmail: async (id) => {
        const at = id in confirmed ? confirmed[id] : profiles[id].created_at;
        return emails[id] ? { email: emails[id], confirmedAt: at, signedInAt: id in signedIn ? signedIn[id] : at } : null;
      },
      markWelcomed: async (id, at) => { profiles[id].welcome_email_at = at; },
      toThank: async (at, limit) => {
        if (broken.thanks) throw new Error("column profiles.thank_you_due_at does not exist");
        return Object.values(profiles).filter((p) => p.thank_you_due_at && p.thank_you_due_at <= at && !p.thank_you_email_at && !p.email_opt_out).slice(0, limit);
      },
      markThanked: async (id, at) => { profiles[id].thank_you_email_at = at; },
      dropThanks: async (id) => { profiles[id].thank_you_due_at = null; },
      workedOutSince: async (id) => active.has(id),
      welcomedSince: async (since) => Object.values(profiles).filter((p) => p.welcome_email_at && p.welcome_email_at >= since).map((p) => p.id),
      candidates: async (from, to, limit) => Object.values(profiles)
        .filter((p) => p.created_at >= from && p.created_at <= to && !p.first_workout_email_at && !p.email_opt_out).slice(0, limit),
      reminderCandidates: async (before, max, limit) => Object.values(profiles)
        .filter((p) => p.first_workout_email_at && !p.email_opt_out && p.reminder_emails_sent < max && (p.last_reminder_email_at || p.first_workout_email_at) <= before).slice(0, limit),
      hasWorkout: async (id) => withWorkout.has(id),
      markEmailed: async (id, at) => { profiles[id].first_workout_email_at = at; },
      markReminded: async (id, at, n) => { profiles[id].reminder_emails_sent = n; profiles[id].last_reminder_email_at = at; },
      stopEmails: async (id, at, first) => { profiles[id].reminder_emails_sent = MAX_REMINDERS; if (first) profiles[id].first_workout_email_at = at; },
      optOut: async (id) => { if (profiles[id]) profiles[id].email_opt_out = true; return true; },
    },
    env: (n) => ({ REMINDERS_CRON_SECRET: SECRET, RESEND_API_KEY: opts.noKey ? undefined : "re_test", MAILING_ADDRESS: opts.address } as Record<string, string | undefined>)[n],
    fetch: async (input, init) => {
      sent.push({ url: String(input), headers: init!.headers, body: JSON.parse(String(init!.body)) });
      return new Response(opts.resendStatus ? "bad" : '{"id":"email_1"}', { status: opts.resendStatus ?? 200 });
    },
    now: () => now,
  };
  const handler = makeHandler(deps);
  const run = (secret = SECRET) => handler(new Request("https://x.supabase.co/functions/v1/first-workout-email", { method: "POST", headers: { "x-cron-secret": secret } }));
  const later = (hours: number) => { now += hours * H; };
  // Someone who has just signed up (not welcomed yet).
  const join = (id: string, hoursAgo: number, more: Partial<Row> = {}) => { add(id, hoursAgo, { welcome_email_at: null, ...more }); emails[id] = `${id}@example.com`; };
  const to = (id: string) => sent.filter((s) => s.body.to[0] === `${id}@example.com`).map((s) => s.body.subject);
  return { profiles, sent, handler, run, later, withWorkout, join, to, confirmed, signedIn, broken, active, iso: (hoursAgo: number) => new Date(now - hoursAgo * H).toISOString() };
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

const HELLO = "Welcome to Altiro", FIRST = "Your Altiro plan is ready: start your first workout";

Deno.test("welcome: every new account, once, in its language", async () => {
  const { run, join, to, sent, later, profiles, withWorkout } = setup();
  join("g", 0.5);
  join("e", 0.5, { lang: "es" });
  join("w", 0.5); withWorkout.add("w"); // (a workout already logged: welcomed all the same)
  const res = await (await run()).json();
  assertEquals(res.welcomed, 3);
  assertEquals(to("g"), [HELLO]);
  assertEquals(to("e"), ["Te damos la bienvenida a Altiro"]);
  assertEquals(to("w"), [HELLO]);
  const m = sent.find((s) => s.body.to[0] === "g@example.com");
  assertEquals(m.body.from, "Altiro <hello@getaltiro.app>");
  assertEquals(m.body.reply_to, "support@getaltiro.app");
  assertEquals(m.headers["Idempotency-Key"], "welcome-g");
  assert(String(m.body.headers["List-Unsubscribe"]).startsWith("<https://"));
  assert(profiles["g"].welcome_email_at);
  for (let i = 0; i < 20; i++) { later(1); await run(); }
  assertEquals(to("g"), [HELLO], "once");
  // The accounts from before it existed: none.
  assertEquals(sent.filter((s) => /^(sam|ana|l|c|b)@/.test(s.body.to[0]) && /Welcome|bienvenida/.test(s.body.subject)).length, 0);
});

Deno.test("welcome: an email address not confirmed yet waits until it is", async () => {
  const { run, join, to, later, confirmed, iso } = setup();
  join("p", 0.5); confirmed["p"] = null;
  await run(); later(1); await run();
  assertEquals(to("p"), []);
  confirmed["p"] = iso(0.05); // three minutes ago
  await run();
  assertEquals(to("p"), [], "a moment for the app to save their language");
  later(1); await run();
  assertEquals(to("p"), [HELLO]);
});

Deno.test("welcome: only after the first sign-in", async () => {
  const { run, join, to, later, signedIn, iso } = setup();
  join("s", 0.5); signedIn["s"] = null; // (confirmed, not signed in)
  await run(); later(1); await run();
  assertEquals(to("s"), []);
  signedIn["s"] = iso(0.2);
  await run();
  assertEquals(to("s"), [HELLO]);
});

Deno.test("welcome: the first-workout email comes the day after it, never together", async () => {
  const { run, join, sent, later, confirmed, iso, profiles } = setup();
  const log: string[] = [];
  join("a", 0.5);
  join("late", 0.5); confirmed["late"] = null;
  for (let h = 0; h <= 110; h++) {
    if (h === 69) confirmed["late"] = iso(0.5);
    const before = sent.length; await run();
    for (const s of sent.slice(before)) if (/^(a|late)@/.test(s.body.to[0])) log.push(`${h} ${s.body.to[0].split("@")[0]} ${s.body.subject === HELLO ? "welcome" : s.body.subject === FIRST ? "first" : "reminder"}`);
    later(1);
  }
  assertEquals(log.filter((x) => x.includes(" a ")), ["0 a welcome", "24 a first", "96 a reminder"]);
  assertEquals(log.filter((x) => x.includes(" late ")), ["69 late welcome", "90 late first"]);
  assert(profiles["late"].welcome_email_at);
});

Deno.test("welcome: held back, the first-workout email isn't lost", async () => {
  const { run, join, to, later } = setup();
  join("b", 70);
  await run();
  assertEquals(to("b"), [HELLO]);
  for (let i = 0; i < 19; i++) { later(1); await run(); }
  assertEquals(to("b"), [HELLO]);
  later(1); await run(); later(1); await run();
  assertEquals(to("b"), [HELLO, FIRST]);
});

Deno.test("welcome: unsubscribed from it, no more emails", async () => {
  const { run, join, to, later, handler, sent } = setup();
  join("u", 0.5);
  await run();
  const link = String(sent.find((s) => s.body.to[0] === "u@example.com").body.headers["List-Unsubscribe"]).slice(1, -1);
  assertStringIncludes(await (await handler(new Request(link))).text(), "You're unsubscribed");
  for (let i = 0; i < 40; i++) { later(6); await run(); }
  assertEquals(to("u"), [HELLO]);
});

Deno.test("welcome: Resend failing, tried again next hour; its SQL not run yet, the other emails still go", async () => {
  const a = setup({ resendStatus: 500 });
  a.join("f", 0.5);
  assertEquals((await (await a.run()).json()).welcomeFailed, 1);
  assertEquals(a.profiles["f"].welcome_email_at, null);
  const b = setup();
  b.broken.welcome = true;
  const res = await (await b.run()).json();
  assertEquals([res.welcomed, res.sent], [0, 2]);
});

Deno.test("the welcome email itself, in both languages", () => {
  for (const [l, words] of [["en", ["Your first 7 days include everything", "Open Altiro", "Just reply to this email", "Unsubscribe"]], ["es", ["Tus primeros 7 días", "Abrir Altiro", "Responde a este correo", "Darte de baja"]]] as [string, string[]][]) {
    const e = buildWelcome(l, "https://unsub.example/x");
    for (const w of [...words, "https://unsub.example/x", "https://getaltiro.app/"]) { assertStringIncludes(e.text, w); assertStringIncludes(e.html, w); }
  }
});

Deno.test("an address never confirmed: no emails at all, and no reminders for one emailed before", async () => {
  const { run, join, to, later, confirmed, profiles, iso } = setup();
  join("typo", 0.5); confirmed["typo"] = null;
  join("old", 100, { first_workout_email_at: iso(76), welcome_email_at: "2000-01-01T00:00:00+00:00" }); confirmed["old"] = null;
  const first = await (await run()).json();
  assertEquals(first.waiting, 1);
  for (let i = 0; i < 60; i++) { later(6); await run(); }
  assertEquals([...to("typo"), ...to("old")], []);
  assertEquals(profiles["old"].reminder_emails_sent, MAX_REMINDERS, "not looked at again");
});

const THANKS = "Thank you for being part of Altiro", OLD = { welcome_email_at: "2000-01-01T00:00:00+00:00", first_workout_email_at: "2026-10-01T00:00:00Z", reminder_emails_sent: MAX_REMINDERS };

Deno.test("thank-you: nobody until they're given a time, then once each, in their language", async () => {
  const { run, join, to, later, profiles, iso, active, sent } = setup({ address: "PO Box 1, Town" });
  join("o1", 2000, OLD); join("o2", 2000, { ...OLD, lang: "es" }); join("o3", 2000, OLD);
  active.add("o3");
  await run();
  assertEquals([...to("o1"), ...to("o2"), ...to("o3")], []);
  for (const id of ["o1", "o2", "o3"]) profiles[id].thank_you_due_at = iso(-3);
  later(1); await run();
  assertEquals(to("o1"), [], "not before its time");
  later(3);
  assertEquals((await (await run()).json()).thanked, 3);
  for (let i = 0; i < 10; i++) { later(5); await run(); }
  assertEquals([to("o1"), to("o2"), to("o3")], [[THANKS], ["Gracias por ser parte de Altiro"], [THANKS]]);
  const body = (id: string) => sent.find((x) => x.body.to[0] === `${id}@example.com`).body;
  assertStringIncludes(body("o1").text, "Been a while?");
  assert(!body("o3").text.includes("Been a while?"), "trained lately: without it");
  assertStringIncludes(body("o1").html, "PO Box 1, Town");
  assert(String(body("o1").headers["List-Unsubscribe"]).startsWith("<https://"));
});

Deno.test("thank-you: not to an address never confirmed, nor to someone unsubscribed", async () => {
  const { run, join, to, confirmed, iso, profiles } = setup();
  join("x", 2000, { ...OLD, thank_you_due_at: iso(1) }); confirmed["x"] = null;
  join("y", 2000, { ...OLD, thank_you_due_at: iso(1), email_opt_out: true });
  await run();
  assertEquals([...to("x"), ...to("y")], []);
  assertEquals(profiles["x"].thank_you_due_at, null);
});

Deno.test("thank-you: failing, tried again next time; its SQL not run yet, the other emails still go", async () => {
  const a = setup({ resendStatus: 429 });
  a.join("z", 2000, { ...OLD, thank_you_due_at: a.iso(1) });
  assertEquals((await (await a.run()).json()).thanksFailed, 1);
  assert(!a.profiles["z"].thank_you_email_at);
  const b = setup();
  b.broken.thanks = true; b.join("n", 0.5);
  const res = await (await b.run()).json();
  assertEquals([res.thanked, res.welcomed, res.sent], [0, 1, 2]);
});

Deno.test("the thank-you email itself: no free-week line, in both languages", () => {
  for (const l of ["en", "es"]) {
    const e = buildThanks(l, "https://unsub.example/x");
    assert(!/7 days|7 días/.test(e.text + e.html));
    assertStringIncludes(e.html, "https://unsub.example/x");
    assertStringIncludes(e.html, l === "es" ? "Una caminata de 5 minutos" : "A 5-minute walk");
  }
});
