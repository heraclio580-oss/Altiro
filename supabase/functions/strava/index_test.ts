// Run with: ALTIRO_STRAVA_TEST=1 deno test supabase/functions/strava/index_test.ts
// (tests/run-all.js runs it too when `deno` is installed.) Strava and the database are both faked --
// this checks the function's own logic: sign-in exchange, token refresh, run filtering, revocation.
import { assertEquals } from "jsr:@std/assert@1";
import { bestEfforts, elevProfile, makeHandler, routeOf, type Deps } from "./index.ts";

const NOW = Date.parse("2026-09-27T15:00:00Z");

function setup(opts: { tokenStatus?: number; tokenBody?: string; activitiesStatus?: number; limit?: string; others?: number; countFails?: boolean; bests?: boolean; others2?: boolean; routes?: boolean; machines?: boolean } = {}) {
  const connections: Record<string, any> = {};
  const activities: Record<string, any> = {};
  const calls: string[] = [];
  const stravaActivities = [
    { id: 1, name: "Long Run", sport_type: "Run", distance: 25749.5, moving_time: 8400, elapsed_time: 8700, total_elevation_gain: 68, start_date: "2026-09-27T12:02:00Z", start_date_local: "2026-09-27T08:02:00Z",
      ...(opts.routes ? { map: { id: "a1", summary_polyline: "_p~iF~ps|U_ulLnnqC_mqNvxq`@", polyline: null } } : {}) },
    { id: 2, name: "Leg Day", sport_type: "WeightTraining", distance: 0, moving_time: 3000, elapsed_time: 3000, start_date: "2026-09-26T22:00:00Z", start_date_local: "2026-09-26T18:00:00Z" },
    { id: 3, name: "Treadmill", type: "VirtualRun", distance: 4828, moving_time: 1800, elapsed_time: 1800, start_date: "2026-09-26T01:30:00Z", start_date_local: "2026-09-25T21:30:00Z" },
    ...(opts.others2 ? [
      { id: 4, name: "Afternoon Hike", sport_type: "Hike", distance: 8047, moving_time: 7200, elapsed_time: 7800, total_elevation_gain: 300, start_date: "2026-09-26T21:00:00Z", start_date_local: "2026-09-26T14:00:00Z" },
      { id: 5, name: "Gravel Grind", sport_type: "GravelRide", distance: 40234, moving_time: 5400, elapsed_time: 5600, start_date: "2026-09-25T15:00:00Z", start_date_local: "2026-09-25T08:00:00Z" },
      { id: 6, name: "Dog Walk", sport_type: "Walk", distance: 2414, moving_time: 1800, elapsed_time: 1900, start_date: "2026-09-24T15:00:00Z", start_date_local: "2026-09-24T08:00:00Z" },
      { id: 7, name: "Swim", sport_type: "Swim", distance: 1000, moving_time: 1800, elapsed_time: 1800, start_date: "2026-09-24T12:00:00Z", start_date_local: "2026-09-24T05:00:00Z" },
    ] : []),
    ...(opts.machines ? [
      { id: 8, name: "Stairs", sport_type: "StairStepper", distance: 0, moving_time: 1500, elapsed_time: 1500, start_date: "2026-09-26T12:00:00Z", start_date_local: "2026-09-26T05:00:00Z" },
      { id: 9, name: "Indoor Row", sport_type: "VirtualRow", distance: 5000, moving_time: 1260, elapsed_time: 1260, start_date: "2026-09-25T12:00:00Z", start_date_local: "2026-09-25T05:00:00Z" },
      { id: 10, name: "Elliptical", sport_type: "Elliptical", distance: 4000, moving_time: 1800, elapsed_time: 1800, start_date: "2026-09-24T13:00:00Z", start_date_local: "2026-09-24T06:00:00Z" },
    ] : []),
  ];
  const details: Record<number, any[]> = {
    1: [
      { name: "400m", elapsed_time: 131 }, { name: "1 mile", elapsed_time: 539, moving_time: 539 }, { name: "2 mile", elapsed_time: 1091 },
      { name: "5K", elapsed_time: 1780 }, { name: "10K", elapsed_time: 3720 }, { name: "Half-Marathon", elapsed_time: 7900 },
    ],
  };
  const deps: Deps = {
    now: () => NOW,
    env: (n) => ({ STRAVA_CLIENT_ID: "123", STRAVA_CLIENT_SECRET: "shh", STRAVA_WEBHOOK_TOKEN: "hook-token", SUPABASE_URL: "https://proj.supabase.co", ...(opts.limit ? { STRAVA_ATHLETE_LIMIT: opts.limit } : {}) } as Record<string, string>)[n],
    fetch: async (input, init) => {
      const url = String(input);
      calls.push(`${init?.method || "GET"} ${url}`);
      if (url.endsWith("/oauth/token")) {
        if (opts.tokenStatus) return new Response(opts.tokenBody || "{}", { status: opts.tokenStatus });
        const body = JSON.parse(String(init!.body));
        assertEquals(body.client_secret, "shh");
        return Response.json({
          access_token: body.grant_type === "refresh_token" ? "fresh-access" : "access-1",
          refresh_token: "refresh-2",
          expires_at: NOW / 1000 + 6 * 3600,
          athlete: body.grant_type === "authorization_code" ? { id: 99, firstname: "Sam", lastname: "Runner" } : undefined,
        });
      }
      const st = url.match(/\/api\/v3\/activities\/(\d+)\/streams\?keys=altitude,distance/);
      if (st) {
        // (A climb to 100 m and back down, every 10 m along.)
        const d = Array.from({ length: 401 }, (_, i) => i * 10), a = d.map((x) => 1500 + 100 - Math.abs(2000 - x) / 20);
        return Response.json({ distance: { data: d }, altitude: { data: a } });
      }
      const one = url.match(/\/api\/v3\/activities\/(\d+)$/);
      if (one) {
        const a = stravaActivities.find((x) => String(x.id) === one[1]);
        // (A run's full details carry its best efforts; the list of runs doesn't.)
        return a ? Response.json({ ...a, best_efforts: details[a.id] || [] }) : new Response("{}", { status: 404 });
      }
      if (url.endsWith("/api/v3/push_subscriptions") && init?.method === "POST") {
        calls.push(`BODY ${String(init.body)}`);
        return Response.json({ id: 321 });
      }
      if (url.includes("/api/v3/athlete/activities")) {
        if (opts.activitiesStatus) return new Response("{}", { status: opts.activitiesStatus });
        return Response.json(stravaActivities);
      }
      return new Response("{}", { status: 200 });
    },
    db: {
      userIdFromJwt: async (jwt) => (jwt === "good-jwt" ? "user-1" : null),
      getConnection: async (u) => connections[u] ?? null,
      getConnectionByAthlete: async (id) => Object.values(connections).find((c) => c.athlete_id === id) ?? null,
      saveConnection: async (row) => { connections[row.user_id] = { ...connections[row.user_id], ...row }; },
      deleteConnection: async (u) => { delete connections[u]; },
      // (`others` stands in for other people's connections.)
      countConnections: async () => {
        if (opts.countFails) throw new Error("db down");
        return Object.keys(connections).length + (opts.others || 0);
      },
      insertNewActivities: async (rows) => {
        rows.forEach((r) => {
          const had = activities[r.id as number];
          if (!had) activities[r.id as number] = r;
          else {
            if (r.elev_gain_m != null) had.elev_gain_m = r.elev_gain_m;
            if (r.best_efforts != null) had.best_efforts = r.best_efforts;
            if (r.route_polyline != null) had.route_polyline = r.route_polyline;
            if (r.elev_profile != null) had.elev_profile = r.elev_profile;
          }
        });
      },
      deleteUnappliedActivities: async (u) => {
        Object.keys(activities).forEach((k) => { if (activities[k].user_id === u && !activities[k].applied_at) delete activities[k]; });
      },
      deleteUnappliedActivity: async (id) => { if (activities[id] && !activities[id].applied_at) delete activities[id]; },
      ...(opts.bests ? { idsWithBests: async (ids: number[]) => new Set(ids.filter((id) => activities[id] && activities[id].best_efforts != null)) } : {}),
      ...(opts.routes ? { idsWithProfiles: async (ids: number[]) => new Set(ids.filter((id) => activities[id] && activities[id].elev_profile != null)) } : {}),
    },
  };
  const call = async (body: unknown, jwt = "good-jwt", headers?: Record<string, string>) => {
    const res = await makeHandler(deps)(new Request("http://x/strava", {
      method: "POST", headers: headers ?? { Authorization: `Bearer ${jwt}` }, body: JSON.stringify(body),
    }));
    return { status: res.status, body: await res.json() };
  };
  const raw = (req: Request) => makeHandler(deps)(req);
  return { call, raw, connections, activities, calls };
}

Deno.test("reads the user's token from x-altiro-user (the anon key in Authorization gets past the gateway)", async () => {
  const { call } = setup();
  const res = await call({ action: "sync" }, "", { Authorization: "Bearer anon-key", "x-altiro-user": "good-jwt" });
  assertEquals(res.status === 401, false);
  assertEquals((await call({ action: "sync" }, "", { Authorization: "Bearer anon-key", "x-altiro-user": "bad-jwt" })).status, 401);
});

Deno.test("rejects callers who aren't signed in", async () => {
  const { call } = setup();
  assertEquals((await call({ action: "sync" }, "bad-jwt")).status, 401);
});

Deno.test("authorize_url asks for private activities too, and sends Strava back to the given page", async () => {
  const { call } = setup();
  const { body } = await call({ action: "authorize_url", redirect_uri: "https://example.com/Altiro/strava-callback.html" });
  const url = new URL(body.url);
  assertEquals(url.origin + url.pathname, "https://www.strava.com/oauth/authorize");
  assertEquals(url.searchParams.get("client_id"), "123");
  assertEquals(url.searchParams.get("scope"), "read,activity:read_all");
  assertEquals(url.searchParams.get("redirect_uri"), "https://example.com/Altiro/strava-callback.html");
});

Deno.test("connect stores the tokens and pulls in runs only (not strength), dated by local start time", async () => {
  const { call, connections, activities } = setup();
  const { status, body } = await call({ action: "connect", code: "abc", scope: "read,activity:read_all" });
  assertEquals(status, 200);
  assertEquals(body, { connected: true, athlete_name: "Sam Runner", fetched: 2 });
  assertEquals(connections["user-1"].athlete_id, 99);
  assertEquals(connections["user-1"].refresh_token, "refresh-2");
  assertEquals(Object.keys(activities).sort(), ["1", "3"]);
  assertEquals(activities[1].local_date, "2026-09-27");
  // Ran at 9:30pm local on the 25th -- already the 26th in UTC, but it belongs on the 25th.
  assertEquals(activities[3].local_date, "2026-09-25");
  assertEquals(activities[3].sport_type, "VirtualRun");
});

Deno.test("keeps the watch's climb, and fills it in on a run stored before it was kept", async () => {
  const { call, connections, activities } = setup();
  await call({ action: "connect", code: "abc", scope: "read,activity:read_all" });
  assertEquals(activities[1].elev_gain_m, 68);
  // A treadmill run has no climb from Strava.
  assertEquals(activities[3].elev_gain_m, null);
  // A run already filed, from before the climb was kept: the next sync adds it and leaves the rest.
  activities[1] = { ...activities[1], elev_gain_m: null, applied_at: "2026-09-27T14:00:00Z" };
  connections["user-1"].last_synced_at = new Date(NOW - 3600 * 1000).toISOString();
  await call({ action: "sync" });
  assertEquals(activities[1].elev_gain_m, 68);
  assertEquals(activities[1].applied_at, "2026-09-27T14:00:00Z");
});

Deno.test("connect when Altiro's Strava connections are all taken: says so, saves nothing", async () => {
  const { call, connections } = setup({ tokenStatus: 403, tokenBody: JSON.stringify({ message: "Limit of connected athletes exceeded", errors: [{ resource: "Application", field: "", code: "limit exceeded" }] }) });
  const { status, body } = await call({ action: "connect", code: "abc", scope: "read,activity:read_all" });
  assertEquals(status, 403);
  assertEquals(body.error, "athlete_limit");
  assertEquals(connections["user-1"], undefined);
});

Deno.test("another refused sign-in is still a plain failure", async () => {
  const { call } = setup({ tokenStatus: 403, tokenBody: JSON.stringify({ message: "Authorization Error" }) });
  const { status, body } = await call({ action: "connect", code: "abc", scope: "read,activity:read_all" });
  assertEquals(status, 502);
  assertEquals(body.error, "strava_token_403");
});

Deno.test("connect refuses a sign-in where activity access was unticked", async () => {
  const { call, connections } = setup();
  const { status, body } = await call({ action: "connect", code: "abc", scope: "read" });
  assertEquals(status, 400);
  assertEquals(body.error, "missing_activity_scope");
  assertEquals(connections["user-1"], undefined);
});

Deno.test("sync with no connection just reports not connected", async () => {
  const { call, calls } = setup();
  assertEquals((await call({ action: "sync" })).body, { connected: false, spots_open: true });
  assertEquals(calls.length, 0);
});

Deno.test("sync refreshes an expired token before asking Strava for runs", async () => {
  const { call, connections, calls } = setup();
  connections["user-1"] = {
    user_id: "user-1", athlete_id: 99, athlete_name: "Sam", access_token: "old", refresh_token: "r1",
    expires_at: new Date(NOW - 1000).toISOString(), scope: "read,activity:read_all", last_synced_at: null,
  };
  const { body } = await call({ action: "sync" });
  assertEquals(body.connected, true);
  assertEquals(connections["user-1"].access_token, "fresh-access");
  assertEquals(calls[0], "POST https://www.strava.com/oauth/token");
  // Looks back a week by default.
  const after = Number(new URL(calls[1].split(" ")[1]).searchParams.get("after"));
  assertEquals(after, NOW / 1000 - 7 * 24 * 3600);
});

Deno.test("sync looks back further when the app hasn't synced for a while", async () => {
  const { call, connections, calls } = setup();
  connections["user-1"] = {
    user_id: "user-1", athlete_id: 99, athlete_name: "Sam", access_token: "ok", refresh_token: "r1",
    expires_at: new Date(NOW + 3600_000).toISOString(), scope: "read,activity:read_all",
    last_synced_at: new Date(NOW - 20 * 24 * 3600_000).toISOString(),
  };
  await call({ action: "sync" });
  const after = Number(new URL(calls[0].split(" ")[1]).searchParams.get("after"));
  assertEquals(after, NOW / 1000 - 22 * 24 * 3600);
});

Deno.test("a sync after access was revoked on Strava drops the connection", async () => {
  const { call, connections } = setup({ activitiesStatus: 401 });
  connections["user-1"] = {
    user_id: "user-1", athlete_id: 99, athlete_name: "Sam", access_token: "ok", refresh_token: "r1",
    expires_at: new Date(NOW + 3600_000).toISOString(), scope: null, last_synced_at: null,
  };
  assertEquals((await call({ action: "sync" })).body, { connected: false, spots_open: true });
  assertEquals(connections["user-1"], undefined);
});

Deno.test("a failed token refresh (revoked) also drops the connection", async () => {
  const { call, connections } = setup({ tokenStatus: 400 });
  connections["user-1"] = {
    user_id: "user-1", athlete_id: 99, athlete_name: "Sam", access_token: "old", refresh_token: "r1",
    expires_at: new Date(NOW - 1000).toISOString(), scope: null, last_synced_at: null,
  };
  assertEquals((await call({ action: "sync" })).body, { connected: false, spots_open: true });
  assertEquals(connections["user-1"], undefined);
});

Deno.test("disconnect revokes on Strava and forgets runs not yet filed", async () => {
  const { call, connections, activities, calls } = setup();
  await call({ action: "connect", code: "abc", scope: "read,activity:read_all" });
  activities[1].applied_at = "2026-09-27T15:00:00Z";
  assertEquals((await call({ action: "disconnect" })).body, { connected: false, spots_open: true });
  assertEquals(connections["user-1"], undefined);
  assertEquals(Object.keys(activities), ["1"]);
  assertEquals(calls.includes("POST https://www.strava.com/oauth/deauthorize"), true);
});

// ---------------- Strava's athlete limit ----------------

Deno.test("sync tells someone not connected whether Strava has room (10 by default)", async () => {
  assertEquals((await setup({ others: 9 }).call({ action: "sync" })).body, { connected: false, spots_open: true });
  assertEquals((await setup({ others: 10 }).call({ action: "sync" })).body, { connected: false, spots_open: false });
});

Deno.test("STRAVA_ATHLETE_LIMIT raises the limit once Strava approves", async () => {
  assertEquals((await setup({ others: 10, limit: "999" }).call({ action: "sync" })).body.spots_open, true);
});

Deno.test("authorize_url says Strava is full when it is, unless you're already connected", async () => {
  const full = await setup({ others: 10 }).call({ action: "authorize_url", redirect_uri: "https://x/cb" });
  assertEquals(full.status, 403);
  assertEquals(full.body.error, "athlete_limit");
  const { call, connections } = setup({ others: 10 });
  connections["user-1"] = { user_id: "user-1", athlete_id: 99 };
  assertEquals(typeof (await call({ action: "authorize_url", redirect_uri: "https://x/cb" })).body.url, "string");
});

Deno.test("a connected user's sync doesn't mention spots", async () => {
  const { call, connections } = setup({ others: 50 });
  connections["user-1"] = {
    user_id: "user-1", athlete_id: 99, athlete_name: "Sam", access_token: "ok", refresh_token: "r1",
    expires_at: new Date(NOW + 3600_000).toISOString(), scope: "read,activity:read_all", last_synced_at: null,
  };
  const { body } = await call({ action: "sync" });
  assertEquals(body.connected, true);
  assertEquals("spots_open" in body, false);
});

Deno.test("if the count can't be read, the button stays (Strava's own answer still catches a full app)", async () => {
  const { call } = setup({ countFails: true });
  assertEquals((await call({ action: "sync" })).body, { connected: false, spots_open: true });
  assertEquals(typeof (await call({ action: "authorize_url", redirect_uri: "https://x/cb" })).body.url, "string");
});

// ---------------- Strava's webhook ----------------
async function connected() {
  const t = setup();
  await t.call({ action: "connect", code: "abc", scope: "read,activity:read_all" });
  Object.keys(t.activities).forEach((k) => delete t.activities[k]); // start empty: only the webhook fills it
  return t;
}
const event = (e: Record<string, unknown>) => new Request("https://proj.supabase.co/functions/v1/strava", {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ subscription_id: 321, event_time: 1, updates: {}, ...e }),
});

Deno.test("webhook: Strava's address check is answered only with the right token", async () => {
  const { raw } = setup();
  const ok = await raw(new Request("https://proj.supabase.co/functions/v1/strava?hub.mode=subscribe&hub.verify_token=hook-token&hub.challenge=xyz"));
  assertEquals(await ok.json(), { "hub.challenge": "xyz" });
  const bad = await raw(new Request("https://proj.supabase.co/functions/v1/strava?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=xyz"));
  assertEquals(bad.status, 403);
});

Deno.test("webhook: a new run on Strava is stored right away, before the app is opened", async () => {
  const { raw, activities } = await connected();
  const res = await raw(event({ object_type: "activity", aspect_type: "create", object_id: 1, owner_id: 99 }));
  assertEquals(res.status, 200);
  assertEquals(activities[1]?.name, "Long Run");
  assertEquals(activities[1]?.user_id, "user-1");
  assertEquals(activities[1]?.local_date, "2026-09-27");
});

Deno.test("webhook: other activities, unknown athletes and deletions", async () => {
  const { raw, activities } = await connected();
  await raw(event({ object_type: "activity", aspect_type: "create", object_id: 2, owner_id: 99 })); // Leg Day (lifting)
  assertEquals(activities[2], undefined);
  await raw(event({ object_type: "activity", aspect_type: "create", object_id: 1, owner_id: 12345 })); // not an Altiro user
  assertEquals(activities[1], undefined);
  await raw(event({ object_type: "activity", aspect_type: "create", object_id: 3, owner_id: 99 }));
  assertEquals(activities[3]?.name, "Treadmill");
  await raw(event({ object_type: "activity", aspect_type: "delete", object_id: 3, owner_id: 99 }));
  assertEquals(activities[3], undefined);
});

Deno.test("webhook: removing Altiro on Strava disconnects", async () => {
  const { raw, connections } = await connected();
  await raw(event({ object_type: "athlete", aspect_type: "update", object_id: 99, owner_id: 99, updates: { authorized: "false" } }));
  assertEquals(connections["user-1"], undefined);
});

Deno.test("webhook setup: subscribes this function's address, only with the key", async () => {
  const { raw, calls } = setup();
  assertEquals((await raw(new Request("https://proj.supabase.co/functions/v1/strava?setup=webhook&key=wrong"))).status, 403);
  const res = await raw(new Request("https://proj.supabase.co/functions/v1/strava?setup=webhook&key=hook-token"));
  const body = await res.json();
  assertEquals(body.subscribed, true);
  assertEquals(body.callback, "https://proj.supabase.co/functions/v1/strava");
  const sent = new URLSearchParams(calls.find((c) => c.startsWith("BODY "))!.slice(5));
  assertEquals(sent.get("callback_url"), "https://proj.supabase.co/functions/v1/strava");
  assertEquals(sent.get("verify_token"), "hook-token");
  assertEquals(sent.get("client_id"), "123");
});

Deno.test("best efforts: Strava's names as the app's keys, in seconds", () => {
  assertEquals(bestEfforts([{ name: "400m", elapsed_time: 131 }, { name: "1 mile", elapsed_time: 539 }, { name: "5k", elapsed_time: 1780 },
    { name: "10K", elapsed_time: 3720 }, { name: "Half-Marathon", elapsed_time: 7900 }, { name: "Marathon", elapsed_time: 16000 }, { name: "1 mile", elapsed_time: 0 }]),
    { "1mi": 539, "5k": 1780, "10k": 3720, half: 7900, full: 16000 });
  assertEquals(bestEfforts([]), {});
});

Deno.test("sync fetches each new run's full details once, for its best efforts", async () => {
  const { call, activities, calls } = setup({ bests: true });
  await call({ action: "connect", code: "abc", scope: "read,activity:read_all" });
  assertEquals(activities[1].best_efforts, { "1mi": 539, "5k": 1780, "10k": 3720, half: 7900 });
  assertEquals(activities[3].best_efforts, {}); // (a treadmill run: none)
  const details = calls.filter((c) => /\/api\/v3\/activities\/\d+$/.test(c)).length;
  assertEquals(details, 2);
  // The next sync doesn't ask again.
  await call({ action: "sync" });
  assertEquals(calls.filter((c) => /\/api\/v3\/activities\/\d+$/.test(c)).length, 2);
});

Deno.test("a run already filed gets its best efforts on the next sync, and stays filed", async () => {
  const { call, activities, connections } = setup({ bests: true });
  await call({ action: "connect", code: "abc", scope: "read,activity:read_all" });
  activities[1] = { ...activities[1], best_efforts: null, applied_at: "2026-09-27T14:00:00Z" };
  connections["user-1"].last_synced_at = new Date(NOW - 3600 * 1000).toISOString();
  await call({ action: "sync" });
  assertEquals(activities[1].best_efforts["1mi"], 539);
  assertEquals(activities[1].applied_at, "2026-09-27T14:00:00Z");
});

Deno.test("without the best efforts column yet, runs still come in and no details are fetched", async () => {
  const { call, activities, calls } = setup();
  await call({ action: "connect", code: "abc", scope: "read,activity:read_all" });
  assertEquals(Object.keys(activities).sort(), ["1", "3"]);
  assertEquals(calls.filter((c) => /\/api\/v3\/activities\/\d+$/.test(c)).length, 0);
});

Deno.test("webhook: a new run's best efforts come with it", async () => {
  const { raw, activities } = await connected();
  await raw(event({ object_type: "activity", aspect_type: "create", object_id: 1, owner_id: 99 }));
  assertEquals(activities[1]?.best_efforts?.["5k"], 1780);
});

Deno.test("walks, hikes and rides come in only for an app that asks for them", async () => {
  const { call, activities, connections } = setup({ others2: true });
  // An app from before (no kinds): runs only -- it would file a hike as a run.
  await call({ action: "connect", code: "abc", scope: "read,activity:read_all" });
  assertEquals(Object.keys(activities).sort(), ["1", "3"]);
  // A new app asks for them: the hike, the gravel ride and the walk come in (not the swim: it didn't ask for
  // swims), dated as runs are.
  connections["user-1"].last_synced_at = new Date(NOW - 3600 * 1000).toISOString();
  const { body } = await call({ action: "sync", kinds: ["run", "walk", "hike", "ride"] });
  assertEquals(Object.keys(activities).sort(), ["1", "3", "4", "5", "6"]);
  assertEquals(activities[4].sport_type, "Hike");
  assertEquals(activities[4].local_date, "2026-09-26");
  assertEquals(activities[5].sport_type, "GravelRide");
  assertEquals(connections["user-1"].import_kinds, ["run", "walk", "hike", "ride"]);
  assertEquals(body.fetched, 5);
});

Deno.test("a swim comes in only for an app that asks for swims", async () => {
  const { call, activities, connections } = setup({ others2: true });
  await call({ action: "connect", code: "abc", scope: "read,activity:read_all", kinds: ["run", "walk", "hike", "ride"] });
  assertEquals(activities[7], undefined);
  connections["user-1"].last_synced_at = new Date(NOW - 3600 * 1000).toISOString();
  await call({ action: "sync", kinds: ["run", "walk", "hike", "ride", "swim"] });
  assertEquals(activities[7]?.sport_type, "Swim");
  assertEquals(activities[7]?.distance_m, 1000);
  assertEquals(activities[7]?.local_date, "2026-09-24");
  assertEquals(connections["user-1"].import_kinds, ["run", "walk", "hike", "ride", "swim"]);
});

Deno.test("a stair climber, an elliptical and a rowing machine come in only for an app that asks for them", async () => {
  const { call, activities, connections } = setup({ machines: true });
  // An app from before the machines (it asks for walks, hikes and rides): they stay out.
  await call({ action: "connect", code: "abc", scope: "read,activity:read_all", kinds: ["run", "walk", "hike", "ride"] });
  assertEquals(Object.keys(activities).sort(), ["1", "3"]);
  // One that asks for them: all three.
  connections["user-1"].last_synced_at = new Date(NOW - 3600 * 1000).toISOString();
  await call({ action: "sync", kinds: ["run", "walk", "hike", "ride", "stairs", "elliptical", "rower"] });
  assertEquals(Object.keys(activities).sort((a, b) => +a - +b), ["1", "3", "8", "9", "10"]);
  assertEquals([activities[8].sport_type, activities[9].sport_type, activities[10].sport_type], ["StairStepper", "VirtualRow", "Elliptical"]);
  assertEquals(connections["user-1"].import_kinds, ["run", "walk", "hike", "ride", "stairs", "elliptical", "rower"]);
});

Deno.test("an app that turned walks, hikes and rides off gets runs only again", async () => {
  const { call, activities, connections } = setup({ others2: true });
  await call({ action: "connect", code: "abc", scope: "read,activity:read_all", kinds: ["run"] });
  assertEquals(Object.keys(activities).sort(), ["1", "3"]);
  assertEquals(connections["user-1"].import_kinds, ["run"]);
});

Deno.test("webhook: a new hike comes in for an app that asked for hikes, not otherwise", async () => {
  const a = setup({ others2: true });
  await a.call({ action: "connect", code: "abc", scope: "read,activity:read_all" });
  await a.raw(event({ object_type: "activity", aspect_type: "create", object_id: 4, owner_id: 99 }));
  assertEquals(a.activities[4], undefined);
  const b = setup({ others2: true });
  await b.call({ action: "connect", code: "abc", scope: "read,activity:read_all", kinds: ["run", "hike"] });
  delete b.activities[4];
  await b.raw(event({ object_type: "activity", aspect_type: "create", object_id: 4, owner_id: 99 }));
  assertEquals(b.activities[4]?.sport_type, "Hike");
});

Deno.test("best efforts are fetched for runs only", async () => {
  const { call, calls } = setup({ others2: true, bests: true });
  await call({ action: "connect", code: "abc", scope: "read,activity:read_all", kinds: ["run", "walk", "hike", "ride"] });
  const details = calls.filter((c) => /\/api\/v3\/activities\/\d+$/.test(c)).map((c) => c.split("/").pop());
  assertEquals(details.sort(), ["1", "3"]);
});

Deno.test("keeps each activity's route, and adds it to one stored before routes were kept", async () => {
  const { call, connections, activities } = setup({ routes: true });
  await call({ action: "connect", code: "abc", scope: "read,activity:read_all" });
  assertEquals(activities[1].route_polyline, "_p~iF~ps|U_ulLnnqC_mqNvxq`@");
  // A treadmill run has no route.
  assertEquals(activities[3].route_polyline, undefined);
  // Filed before routes were kept: the next sync adds it, and leaves the rest as it was.
  activities[1] = { ...activities[1], route_polyline: undefined, applied_at: "2026-11-22T14:00:00Z" };
  connections["user-1"].last_synced_at = new Date(NOW - 3600 * 1000).toISOString();
  await call({ action: "sync" });
  assertEquals(activities[1].route_polyline, "_p~iF~ps|U_ulLnnqC_mqNvxq`@");
  assertEquals(activities[1].applied_at, "2026-11-22T14:00:00Z");
});

Deno.test("routeOf: the full polyline from an activity's details, else the summary one, else none", () => {
  assertEquals(routeOf({ map: { polyline: "full", summary_polyline: "short" } }), "full");
  assertEquals(routeOf({ map: { polyline: null, summary_polyline: "short" } }), "short");
  assertEquals(routeOf({ map: { summary_polyline: "" } }), null);
  assertEquals(routeOf({}), null);
});

Deno.test("keeps the watch's height along the way for an activity with a route, once", async () => {
  const { call, connections, activities, calls } = setup({ routes: true });
  await call({ action: "connect", code: "abc", scope: "read,activity:read_all" });
  const p = activities[1].elev_profile;
  assertEquals(p.d.length <= 150, true);
  assertEquals(p.d[0], 0);
  assertEquals(p.d[p.d.length - 1], 4000);
  assertEquals(Math.max(...p.a), 1600);
  assertEquals(p.loss, 99); // (down 100 m, counted in steps of 3 m: the last metre is below the threshold)
  // The treadmill run (no route): not asked for.
  assertEquals(activities[3].elev_profile, undefined);
  assertEquals(calls.filter((c) => c.includes("/activities/3/streams")).length, 0);
  // The next sync doesn't ask again.
  const before = calls.filter((c) => c.includes("/streams")).length;
  connections["user-1"].last_synced_at = new Date(NOW - 3600 * 1000).toISOString();
  await call({ action: "sync" });
  assertEquals(calls.filter((c) => c.includes("/streams")).length, before);
});

Deno.test("elevProfile: none without both streams; skips gaps", () => {
  assertEquals(elevProfile([], []), null);
  assertEquals(elevProfile([0, 10], [100]), null);
  const p = elevProfile([0, 10, 20, 30], [100, NaN, 106, 100]);
  assertEquals(p, { d: [0, 20, 30], a: [100, 106, 100], loss: 6 });
});
