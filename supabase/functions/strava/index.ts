// Strava connection for Altiro -- a Supabase Edge Function.
//
// Why this runs server-side at all: exchanging Strava's sign-in code for tokens (and refreshing them
// later) needs the Strava app's client SECRET, which must never ship inside the web app. The browser
// only ever calls this function (as the signed-in user); tokens live in strava_connections, which has
// no RLS policies, so only this function (service role) can read them.
//
// This function only COLLECTS runs: `sync` pulls recent runs from Strava into strava_activities. The
// app itself then files each new one onto the right day (matching it to that day's planned run),
// using the same logging code as everything else -- see importStravaActivities() in www/index.html.
//
// Actions (POST JSON body {action, ...}, called with the user's Supabase session):
//   authorize_url {redirect_uri}  -> {url}   Strava's "Authorize Altiro" page for this app
//   connect {code, scope}         -> {connected, athlete_name}   finish sign-in, then sync
//   sync                          -> {connected, athlete_name, fetched}, or {connected:false, spots_open}
//   disconnect                    -> {connected:false, spots_open}
//
// Strava caps how many athletes an app can connect (10 until Strava reviews it). spots_open says whether
// there's room for one more, so the app hides its Connect button while there isn't, and authorize_url
// answers {error:"athlete_limit"} then too. The cap is the STRAVA_ATHLETE_LIMIT secret (10 if unset):
// raise it when Strava raises Altiro's limit, and the button comes back with no app update.
//
// "Verify JWT" (Edge Functions -> strava -> Settings) can be on or off. The app sends the user's token in
// an x-altiro-user header and the project's anon key in Authorization -- see invokeFunction() in
// www/index.html -- because Supabase's built-in gateway check rejects user tokens signed with the newer
// JWT signing keys (a 401 before the function even runs) but accepts the anon key. The function checks
// the user's token itself, through Supabase Auth, which understands every key.
//
// Strava also tells Altiro about new runs as they arrive (its webhook), so they're waiting in
// strava_activities before the app is even opened -- see handleWebhook() below:
//   GET  ?hub.mode=subscribe&hub.verify_token=...&hub.challenge=...  Strava checking this URL
//   POST {object_type, aspect_type, object_id, owner_id, ...}         an activity was created/changed/deleted
//   GET  ?setup=webhook&key=<STRAVA_WEBHOOK_TOKEN>                    one-time: subscribe Altiro to the webhook
// For those, "Verify JWT" must be OFF for this function (Strava sends no Supabase token).
//
// Secrets (Supabase dashboard -> Edge Functions -> Secrets): STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET, and
// STRAVA_WEBHOOK_TOKEN (any long random string; it proves a webhook request came from our own setup).
// Optional: STRAVA_ATHLETE_LIMIT (see above).
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided automatically.

import { createClient } from "jsr:@supabase/supabase-js@2";

const STRAVA = "https://www.strava.com";
const RUN_TYPES = ["Run", "TrailRun", "VirtualRun"];
// Walks, hikes and bike rides come in too -- for an app that asks for them (it sends `kinds` with a sync,
// kept on the connection as import_kinds). An app from before doesn't know them, and would file a hike
// as a run, so without that only runs come in. So do gym cardio machines (a stair climber, an elliptical,
// a rowing machine) -- again only for an app that asks for them -- and swims, for an app that knows swims.
const OTHER_KINDS: Record<string, string> = {
  Walk: "walk", Hike: "hike",
  Ride: "ride", VirtualRide: "ride", EBikeRide: "ride", GravelRide: "ride", MountainBikeRide: "ride", EMountainBikeRide: "ride",
  StairStepper: "stairs", Elliptical: "elliptical", Rowing: "rower", VirtualRow: "rower",
  Swim: "swim",
};
const KINDS = ["run", "walk", "hike", "ride", "stairs", "elliptical", "rower", "swim"];
const DAY_SEC = 24 * 60 * 60;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-altiro-user",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

type Connection = {
  user_id: string;
  athlete_id: number;
  athlete_name: string | null;
  access_token: string;
  refresh_token: string;
  expires_at: string;
  scope: string | null;
  last_synced_at: string | null;
  import_kinds?: string[] | null;
};

export type Db = {
  userIdFromJwt(jwt: string): Promise<string | null>;
  getConnection(userId: string): Promise<Connection | null>;
  getConnectionByAthlete(athleteId: number): Promise<Connection | null>;
  saveConnection(row: Partial<Connection> & { user_id: string }): Promise<void>;
  deleteConnection(userId: string): Promise<void>;
  countConnections(): Promise<number>;
  // Inserts only activities not already stored, so a run the app has already filed (applied_at set)
  // is never reset to "new" and imported twice.
  insertNewActivities(rows: Record<string, unknown>[]): Promise<void>;
  // Of these runs, the ones whose best efforts are already stored (null while the database doesn't have
  // that column yet: then none are fetched).
  idsWithBests?(ids: number[]): Promise<Set<number> | null>;
  idsWithProfiles?(ids: number[]): Promise<Set<number> | null>;
  deleteUnappliedActivities(userId: string): Promise<void>;
  deleteUnappliedActivity(activityId: number): Promise<void>;
};

export type Deps = {
  db: Db;
  env: (name: string) => string | undefined;
  fetch: typeof fetch;
  now: () => number; // ms
  // Runs work after the response has been sent (Strava wants its webhook answered within 2 seconds).
  waitUntil?: (p: Promise<unknown>) => void;
};

function json(body: unknown, status = 200) {
  // Every outcome is also written to the function's Logs, so a failed connection has an answer there.
  console.log(JSON.stringify({ status, ...(body as Record<string, unknown>) }));
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}

async function stravaToken(deps: Deps, params: Record<string, string>) {
  const res = await deps.fetch(`${STRAVA}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: deps.env("STRAVA_CLIENT_ID"),
      client_secret: deps.env("STRAVA_CLIENT_SECRET"),
      ...params,
    }),
  });
  if (!res.ok) {
    // Strava allows an app only so many connected athletes (10 on its Standard tier until it approves
    // more), and says so when one more tries to connect.
    const text = await res.text().catch(() => "");
    if (res.status === 403 && /limit of connected athletes/i.test(text)) throw new Error("strava_athlete_limit");
    throw new Error(`strava_token_${res.status}`);
  }
  return await res.json();
}

// A connection's access token only lasts ~6 hours -- swap it for a fresh one shortly before it expires.
async function freshConnection(deps: Deps, conn: Connection): Promise<Connection> {
  if (new Date(conn.expires_at).getTime() - deps.now() > 60_000) return conn;
  const t = await stravaToken(deps, { grant_type: "refresh_token", refresh_token: conn.refresh_token });
  const updated = {
    ...conn,
    access_token: t.access_token,
    refresh_token: t.refresh_token,
    expires_at: new Date(t.expires_at * 1000).toISOString(),
  };
  await deps.db.saveConnection(updated);
  return updated;
}

// deno-lint-ignore no-explicit-any
const isRun = (a: any) => RUN_TYPES.includes(a.sport_type || a.type);
// deno-lint-ignore no-explicit-any
const kindOf = (a: any): string | null => isRun(a) ? "run" : OTHER_KINDS[a.sport_type || a.type] || null;
// Whether this activity is one the athlete's app takes in: runs always, the rest when it asked for them.
// deno-lint-ignore no-explicit-any
function wanted(conn: Connection, a: any) {
  const k = kindOf(a);
  return k === "run" || (!!k && Array.isArray(conn.import_kinds) && conn.import_kinds.includes(k));
}
// deno-lint-ignore no-explicit-any
function runRow(a: any, userId: string) {
  return {
    id: a.id,
    user_id: userId,
    name: a.name,
    sport_type: a.sport_type || a.type,
    start_date: a.start_date,
    // Strava's start_date_local is the wall-clock time where the run happened (it's labelled "Z"
    // but isn't UTC) -- its date part is the calendar day the run belongs on.
    local_date: String(a.start_date_local).slice(0, 10),
    distance_m: a.distance,
    moving_time_s: a.moving_time,
    elapsed_time_s: a.elapsed_time,
    // The watch's own climb (a barometer, for most running watches), in metres -- steadier than terrain
    // data checked along the phone's route, which smooths away the small rises.
    elev_gain_m: typeof a.total_elevation_gain === "number" ? a.total_elevation_gain : null,
    // Strava's own fastest stretches of the run (a run's full details only -- the list of runs leaves them
    // out): the app counts them for its best efforts instead of the run's average pace.
    ...(Array.isArray(a.best_efforts) ? { best_efforts: bestEfforts(a.best_efforts) } : {}),
    // Its route (Google's encoded polyline: the full one from an activity's own details, the summary one
    // from the list) -- the app draws it when the phone's own route covers only part of the way.
    ...(routeOf(a) ? { route_polyline: routeOf(a) } : {}),
  };
}
// deno-lint-ignore no-explicit-any
export function routeOf(a: any): string | null {
  const m = a && a.map;
  const r = m && (m.polyline || m.summary_polyline);
  return typeof r === "string" && r.length > 0 ? r : null;
}
// Strava's best efforts, as the app's own keys: {"1mi": 539, "5k": 1780, ...} -- seconds, for 1 mile, 5K,
// 10K, half marathon and marathon. {} when it has none (a run too short, or without GPS).
const BEST_KEYS: Record<string, string> = { "1mile": "1mi", "5k": "5k", "10k": "10k", "halfmarathon": "half", "marathon": "full" };
// deno-lint-ignore no-explicit-any
export function bestEfforts(list: any[]): Record<string, number> {
  const out: Record<string, number> = {};
  list.forEach((e) => {
    const k = BEST_KEYS[String(e && e.name || "").toLowerCase().replace(/[\s-]+/g, "")];
    const sec = Number(e && (e.elapsed_time ?? e.moving_time));
    if (k && sec > 0 && (!out[k] || sec < out[k])) out[k] = Math.round(sec);
  });
  return out;
}
// The list of runs leaves best efforts out: a few runs at a time, each one's full details are fetched for
// them (once -- a run whose best efforts are stored isn't asked for again).
const DETAIL_FETCHES_PER_SYNC = 8;
// deno-lint-ignore no-explicit-any
async function addBestEfforts(deps: Deps, conn: Connection, runs: any[]) {
  if (!runs.length || !deps.db.idsWithBests) return;
  let have: Set<number> | null = null;
  try { have = await deps.db.idsWithBests(runs.map((r) => Number(r.id))); } catch { have = null; }
  if (!have) return;
  const todo = runs.filter((r) => !have!.has(Number(r.id))).slice(0, DETAIL_FETCHES_PER_SYNC);
  for (const r of todo) {
    try {
      const res = await deps.fetch(`${STRAVA}/api/v3/activities/${encodeURIComponent(String(r.id))}`, {
        headers: { Authorization: `Bearer ${conn.access_token}` },
      });
      if (!res.ok) { if (res.status === 429) break; continue; }
      const a = await res.json();
      r.best_efforts = bestEfforts(Array.isArray(a.best_efforts) ? a.best_efforts : []);
    } catch { /* the next sync tries again */ }
  }
}

// The watch's height along the way (its barometer, from Strava's altitude stream): {d: metres along,
// a: metres high, loss: metres descended} -- at most 150 points, enough for a smooth line; the descent
// is counted on the whole stream, only once it has dropped 3 m from the last counted level (so the
// barometer's flutter on the flat doesn't add up). null without both streams.
export function elevProfile(dist: number[], alt: number[]): { d: number[]; a: number[]; loss: number } | null {
  const n = Math.min(Array.isArray(dist) ? dist.length : 0, Array.isArray(alt) ? alt.length : 0);
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const d = Number(dist[i]), a = Number(alt[i]);
    if (isFinite(d) && isFinite(a)) pts.push([d, a]);
  }
  if (pts.length < 2) return null;
  let loss = 0, level = pts[0][1];
  pts.forEach(([, a]) => {
    if (a > level) level = a;
    else if (level - a >= 3) { loss += level - a; level = a; }
  });
  // (The highest and lowest points always stay in, so its High and Low are the watch's.)
  let hi = 0, lo = 0;
  pts.forEach(([, a], i) => { if (a > pts[hi][1]) hi = i; if (a < pts[lo][1]) lo = i; });
  const every = Math.ceil(pts.length / 148);
  const keep = pts.filter((_, i) => i % every === 0 || i === pts.length - 1 || i === hi || i === lo);
  return { d: keep.map((x) => Math.round(x[0])), a: keep.map((x) => Math.round(x[1] * 10) / 10), loss: Math.round(loss * 10) / 10 };
}
// A few at a time, for activities with a route (outdoors), each one's altitude stream is fetched once (one
// whose height line is stored isn't asked for again).
const PROFILE_FETCHES_PER_SYNC = 6;
// deno-lint-ignore no-explicit-any
async function fetchProfile(deps: Deps, conn: Connection, id: unknown): Promise<any | "limit" | null> {
  const res = await deps.fetch(`${STRAVA}/api/v3/activities/${encodeURIComponent(String(id))}/streams?keys=altitude,distance&key_by_type=true`, {
    headers: { Authorization: `Bearer ${conn.access_token}` },
  });
  if (!res.ok) return res.status === 429 ? "limit" : null;
  const st = await res.json();
  return elevProfile(st && st.distance && st.distance.data, st && st.altitude && st.altitude.data);
}
// deno-lint-ignore no-explicit-any
async function addElevProfiles(deps: Deps, conn: Connection, rows: any[]) {
  const withRoute = rows.filter((r) => r.route_polyline);
  if (!withRoute.length || !deps.db.idsWithProfiles) return;
  let have: Set<number> | null = null;
  try { have = await deps.db.idsWithProfiles(withRoute.map((r) => Number(r.id))); } catch { have = null; }
  if (!have) return;
  const todo = withRoute.filter((r) => !have!.has(Number(r.id))).slice(0, PROFILE_FETCHES_PER_SYNC);
  for (const r of todo) {
    try {
      const prof = await fetchProfile(deps, conn, r.id);
      if (prof === "limit") break;
      if (prof) r.elev_profile = prof;
    } catch { /* the next sync tries again */ }
  }
}

// ---------------- Strava's webhook: new runs arrive on their own ----------------
// deno-lint-ignore no-explicit-any
async function handleWebhookEvent(deps: Deps, ev: any) {
  const conn0 = ev.owner_id ? await deps.db.getConnectionByAthlete(Number(ev.owner_id)) : null;
  if (!conn0) return { handled: false, reason: "unknown_athlete" };
  // The athlete removed Altiro from their Strava settings.
  if (ev.object_type === "athlete") {
    if (ev.updates && String(ev.updates.authorized) === "false") {
      await deps.db.deleteConnection(conn0.user_id);
      await deps.db.deleteUnappliedActivities(conn0.user_id);
      return { handled: true, deauthorized: true };
    }
    return { handled: false };
  }
  if (ev.object_type !== "activity") return { handled: false };
  if (ev.aspect_type === "delete") {
    await deps.db.deleteUnappliedActivity(Number(ev.object_id));
    return { handled: true, deleted: ev.object_id };
  }
  // create, or an update (a run's type or privacy can change after upload): fetch it and keep it if it's a run.
  let conn: Connection;
  try { conn = await freshConnection(deps, conn0); } catch { return { handled: false, reason: "token" }; }
  const res = await deps.fetch(`${STRAVA}/api/v3/activities/${encodeURIComponent(String(ev.object_id))}`, {
    headers: { Authorization: `Bearer ${conn.access_token}` },
  });
  if (!res.ok) return { handled: false, reason: `strava_activity_${res.status}` };
  const a = await res.json();
  if (!wanted(conn, a)) return { handled: true, run: false };
  const row = runRow(a, conn.user_id);
  await addElevProfiles(deps, conn, [row]);
  await deps.db.insertNewActivities([row]);
  return { handled: true, run: isRun(a), kind: kindOf(a), id: a.id };
}
// One-time setup, from a browser: subscribes Altiro to Strava's webhook with this function as the address.
async function subscribeWebhook(deps: Deps) {
  const callback = `${String(deps.env("SUPABASE_URL") || "").replace(/\/$/, "")}/functions/v1/strava`;
  const form = new URLSearchParams({
    client_id: deps.env("STRAVA_CLIENT_ID")!,
    client_secret: deps.env("STRAVA_CLIENT_SECRET")!,
    callback_url: callback,
    verify_token: deps.env("STRAVA_WEBHOOK_TOKEN")!,
  });
  const res = await deps.fetch(`${STRAVA}/api/v3/push_subscriptions`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form.toString(),
  });
  const text = await res.text();
  if (res.ok) return json({ subscribed: true, callback, strava: JSON.parse(text || "{}") });
  // Only one subscription per Strava app: if there already is one, show it.
  const list = await deps.fetch(`${STRAVA}/api/v3/push_subscriptions?client_id=${encodeURIComponent(deps.env("STRAVA_CLIENT_ID")!)}&client_secret=${encodeURIComponent(deps.env("STRAVA_CLIENT_SECRET")!)}`);
  const existing = list.ok ? await list.json() : null;
  return json({ subscribed: Array.isArray(existing) && existing.length > 0, callback, existing, strava_error: text.slice(0, 300) }, Array.isArray(existing) && existing.length ? 200 : 502);
}

// Pulls recent runs into strava_activities. Looks back a week on every sync (a run can reach Strava
// hours after it happened, once the watch syncs), or further if the app hasn't synced in longer than
// that -- capped at 60 days.
async function syncRuns(deps: Deps, userId: string, kinds?: unknown) {
  const stored0 = await deps.db.getConnection(userId);
  if (!stored0) return { connected: false };
  // (The kinds this app takes in -- see OTHER_KINDS -- kept for the webhook too.)
  const asked = Array.isArray(kinds) ? KINDS.filter((k) => (kinds as unknown[]).includes(k)) : null;
  const stored = asked ? { ...stored0, import_kinds: asked } : stored0;
  let conn: Connection;
  try {
    conn = await freshConnection(deps, stored);
  } catch (e) {
    // A refresh the user revoked from Strava's own settings fails with 400/401 -- the connection is gone.
    if (String(e).includes("strava_token_4")) {
      await deps.db.deleteConnection(userId);
      return { connected: false };
    }
    throw e;
  }
  const nowSec = Math.floor(deps.now() / 1000);
  const lastSec = conn.last_synced_at ? Math.floor(new Date(conn.last_synced_at).getTime() / 1000) : nowSec;
  const after = Math.max(nowSec - 60 * DAY_SEC, Math.min(nowSec - 7 * DAY_SEC, lastSec - 2 * DAY_SEC));

  const res = await deps.fetch(`${STRAVA}/api/v3/athlete/activities?after=${after}&per_page=100`, {
    headers: { Authorization: `Bearer ${conn.access_token}` },
  });
  if (res.status === 401) {
    await deps.db.deleteConnection(userId);
    return { connected: false };
  }
  if (!res.ok) throw new Error(`strava_activities_${res.status}`);
  const activities = await res.json();
  const runs = (Array.isArray(activities) ? activities : [])
    .filter((a) => wanted(conn, a))
    .map((a) => runRow(a, userId));
  // (Best efforts are a run's.)
  await addBestEfforts(deps, conn, runs.filter((r) => RUN_TYPES.includes(String(r.sport_type))));
  await addElevProfiles(deps, conn, runs);
  if (runs.length) await deps.db.insertNewActivities(runs);
  await deps.db.saveConnection({ ...conn, last_synced_at: new Date(deps.now()).toISOString() });
  return { connected: true, athlete_name: conn.athlete_name, fetched: runs.length };
}

// Whether Strava has room for one more athlete. If the count can't be read, says yes: connecting then
// still ends kindly if Strava itself is full.
async function spotsOpen(deps: Deps) {
  const limit = Number(deps.env("STRAVA_ATHLETE_LIMIT")) || 10;
  try {
    return (await deps.db.countConnections()) < limit;
  } catch (e) {
    console.log(JSON.stringify({ count_error: String((e as Error).message || e) }));
    return true;
  }
}

async function withSpots(deps: Deps, result: Record<string, unknown>) {
  return result.connected ? result : { ...result, spots_open: await spotsOpen(deps) };
}

export function makeHandler(deps: Deps) {
  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
    if (!deps.env("STRAVA_CLIENT_ID") || !deps.env("STRAVA_CLIENT_SECRET")) {
      return json({ error: "not_configured" }, 500);
    }
    const url = new URL(req.url);
    const hookToken = deps.env("STRAVA_WEBHOOK_TOKEN");
    if (req.method === "GET") {
      // Strava checking the webhook address when it's subscribed.
      if (url.searchParams.get("hub.mode") === "subscribe") {
        if (!hookToken || url.searchParams.get("hub.verify_token") !== hookToken) return json({ error: "forbidden" }, 403);
        return new Response(JSON.stringify({ "hub.challenge": url.searchParams.get("hub.challenge") }), { headers: { "Content-Type": "application/json" } });
      }
      if (url.searchParams.get("setup") === "webhook") {
        if (!hookToken || url.searchParams.get("key") !== hookToken) return json({ error: "forbidden" }, 403);
        return await subscribeWebhook(deps);
      }
      return json({ error: "method_not_allowed" }, 405);
    }
    if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    // A webhook event from Strava: answered right away, handled after.
    if (!req.headers.get("x-altiro-user")) {
      let peek: Record<string, unknown> | null = null;
      try { peek = await req.clone().json(); } catch { /* not JSON */ }
      if (peek && "object_type" in peek && "owner_id" in peek && "aspect_type" in peek) {
        const work = handleWebhookEvent(deps, peek)
          .then((r) => console.log(JSON.stringify({ webhook: peek, ...r })))
          .catch((e) => console.log(JSON.stringify({ webhook_error: String((e as Error).message || e) })));
        if (deps.waitUntil) deps.waitUntil(work); else await work;
        return json({ received: true });
      }
    }
    // The app sends the user's token in x-altiro-user (Authorization then carries the anon key, which gets
    // past Supabase's "Verify JWT" gateway whether it's on or off); plain Authorization also works.
    const jwt = req.headers.get("x-altiro-user") || (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const userId = jwt ? await deps.db.userIdFromJwt(jwt) : null;
    if (!userId) return json({ error: "not_signed_in", detail: jwt ? "token rejected by Supabase Auth" : "no Authorization header" }, 401);

    let body: Record<string, string> = {};
    try { body = await req.json(); } catch { /* empty body */ }

    try {
      switch (body.action) {
        case "authorize_url": {
          if (!body.redirect_uri) return json({ error: "missing_redirect_uri" }, 400);
          if (!(await deps.db.getConnection(userId)) && !(await spotsOpen(deps))) return json({ error: "athlete_limit" }, 403);
          const q = new URLSearchParams({
            client_id: deps.env("STRAVA_CLIENT_ID")!,
            response_type: "code",
            redirect_uri: body.redirect_uri,
            approval_prompt: "auto",
            // activity:read_all, not just activity:read -- Garmin uploads are often "Only You" on
            // Strava, and those are left out without it.
            scope: "read,activity:read_all",
          });
          return json({ url: `${STRAVA}/oauth/authorize?${q}` });
        }
        case "connect": {
          if (!body.code) return json({ error: "missing_code" }, 400);
          // The athlete can untick "View data about your activities" on Strava's consent page --
          // without it there's nothing to import, so say so instead of connecting uselessly.
          if (body.scope && !/activity:read/.test(body.scope)) return json({ error: "missing_activity_scope" }, 400);
          let t;
          try {
            t = await stravaToken(deps, { grant_type: "authorization_code", code: body.code });
          } catch (e) {
            // Altiro's Strava connections are all taken: the app says so kindly (and nothing is saved).
            if (String((e as Error).message) === "strava_athlete_limit") return json({ error: "athlete_limit" }, 403);
            throw e;
          }
          const athlete = t.athlete || {};
          await deps.db.saveConnection({
            user_id: userId,
            athlete_id: athlete.id,
            athlete_name: [athlete.firstname, athlete.lastname].filter(Boolean).join(" ") || null,
            access_token: t.access_token,
            refresh_token: t.refresh_token,
            expires_at: new Date(t.expires_at * 1000).toISOString(),
            scope: body.scope || null,
            last_synced_at: null,
          });
          return json(await withSpots(deps, await syncRuns(deps, userId, (body as Record<string, unknown>).kinds)));
        }
        case "sync":
          return json(await withSpots(deps, await syncRuns(deps, userId, (body as Record<string, unknown>).kinds)));
        case "disconnect": {
          const conn = await deps.db.getConnection(userId);
          if (conn) {
            // Best-effort: also revoke Altiro's access on Strava's side.
            try {
              await deps.fetch(`${STRAVA}/oauth/deauthorize`, {
                method: "POST",
                headers: { Authorization: `Bearer ${conn.access_token}` },
              });
            } catch { /* still disconnect locally */ }
            await deps.db.deleteConnection(userId);
            await deps.db.deleteUnappliedActivities(userId);
          }
          return json(await withSpots(deps, { connected: false }));
        }
        default:
          return json({ error: "unknown_action" }, 400);
      }
    } catch (e) {
      return json({ error: String((e as Error).message || e) }, 502);
    }
  };
}

function supabaseDb(): Db {
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const check = ({ error }: { error: unknown }) => { if (error) throw error; };
  return {
    async userIdFromJwt(jwt) {
      const { data, error } = await admin.auth.getUser(jwt);
      if (error) console.log(JSON.stringify({ auth_error: error.message }));
      return data?.user?.id ?? null;
    },
    async getConnectionByAthlete(athleteId) {
      const { data, error } = await admin.from("strava_connections").select("*").eq("athlete_id", athleteId).limit(1).maybeSingle();
      if (error) throw error;
      return data;
    },
    async getConnection(userId) {
      const { data, error } = await admin.from("strava_connections").select("*").eq("user_id", userId).maybeSingle();
      if (error) throw error;
      return data;
    },
    async saveConnection(row) {
      const res = await admin.from("strava_connections").upsert(row, { onConflict: "user_id" });
      // (Saved without import_kinds while the database doesn't have that column yet.)
      if (res.error && "import_kinds" in row && /import_kinds/.test(res.error.message || "")) {
        const { import_kinds: _k, ...rest } = row;
        check(await admin.from("strava_connections").upsert(rest, { onConflict: "user_id" }));
        return;
      }
      check(res);
    },
    async deleteConnection(userId) {
      check(await admin.from("strava_connections").delete().eq("user_id", userId));
    },
    async countConnections() {
      const { count, error } = await admin.from("strava_connections").select("user_id", { count: "exact", head: true });
      if (error) throw error;
      return count ?? 0;
    },
    async insertNewActivities(rows) {
      // (Best efforts go in on their own below, so runs still come in while the database doesn't have
      // that column yet.)
      const plain = rows.map((r) => { const { best_efforts: _b, route_polyline: _r, elev_profile: _e, ...rest } = r; return rest; });
      check(await admin.from("strava_activities").upsert(plain, { onConflict: "id", ignoreDuplicates: true }));
      const bests = rows.filter((r) => r.best_efforts != null).map((r) => ({ id: r.id, user_id: r.user_id, local_date: r.local_date, best_efforts: r.best_efforts }));
      if (bests.length) {
        const { error } = await admin.from("strava_activities").upsert(bests, { onConflict: "id" });
        if (error) console.log(JSON.stringify({ best_efforts_error: error.message }));
      }
      // Runs stored before their climb was kept get it now (only that column -- applied_at, and anything
      // else the app relies on, stays as it was).
      const climbs = rows.filter((r) => r.elev_gain_m != null).map((r) => ({ id: r.id, user_id: r.user_id, local_date: r.local_date, elev_gain_m: r.elev_gain_m }));
      if (climbs.length) check(await admin.from("strava_activities").upsert(climbs, { onConflict: "id" }));
      // Routes on their own too (and onto ones stored before routes were kept): while the database doesn't
      // have that column yet, everything else still comes in.
      const routes = rows.filter((r) => r.route_polyline).map((r) => ({ id: r.id, user_id: r.user_id, local_date: r.local_date, route_polyline: r.route_polyline }));
      if (routes.length) {
        const { error } = await admin.from("strava_activities").upsert(routes, { onConflict: "id" });
        if (error) console.log(JSON.stringify({ route_error: error.message }));
      }
      const profiles = rows.filter((r) => r.elev_profile).map((r) => ({ id: r.id, user_id: r.user_id, local_date: r.local_date, elev_profile: r.elev_profile }));
      if (profiles.length) {
        const { error } = await admin.from("strava_activities").upsert(profiles, { onConflict: "id" });
        if (error) console.log(JSON.stringify({ elev_profile_error: error.message }));
      }
    },
    async idsWithProfiles(ids) {
      if (!ids.length) return new Set();
      const { data, error } = await admin.from("strava_activities").select("id").in("id", ids).not("elev_profile", "is", null);
      if (error) return null; // (no elev_profile column yet)
      return new Set((data || []).map((r: { id: number }) => Number(r.id)));
    },
    async idsWithBests(ids) {
      if (!ids.length) return new Set();
      const { data, error } = await admin.from("strava_activities").select("id").in("id", ids).not("best_efforts", "is", null);
      if (error) return null; // (no best_efforts column yet)
      return new Set((data || []).map((r: { id: number }) => Number(r.id)));
    },
    async deleteUnappliedActivities(userId) {
      check(await admin.from("strava_activities").delete().eq("user_id", userId).is("applied_at", null));
    },
    async deleteUnappliedActivity(activityId) {
      check(await admin.from("strava_activities").delete().eq("id", activityId).is("applied_at", null));
    },
  };
}

if (!Deno.env.get("ALTIRO_STRAVA_TEST")) {
  Deno.serve(makeHandler({
    db: supabaseDb(),
    env: (name) => Deno.env.get(name),
    fetch: (input, init) => fetch(input, init),
    now: () => Date.now(),
    // deno-lint-ignore no-explicit-any
    waitUntil: (p) => { const rt = (globalThis as any).EdgeRuntime; if (rt && rt.waitUntil) rt.waitUntil(p); },
  }));
}
