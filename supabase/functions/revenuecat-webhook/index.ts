// Altiro Pro subscriptions -- a Supabase Edge Function that RevenueCat calls.
//
// RevenueCat runs the App Store and Google Play subscriptions; whenever one starts, renews, changes,
// is cancelled or runs out, it POSTs an event here (RevenueCat -> Project -> Integrations -> Webhooks,
// with this function's URL and an Authorization header value of your choosing). This keeps the
// user's row in `subscriptions` up to date, which is how Pro reaches the website too (the store apps
// also ask RevenueCat directly). See docs/pro-setup.md.
//
// The app signs users in to RevenueCat with their Supabase user id, so an event's app_user_id is that
// id. A cancelled subscription still has Pro until it runs out, so the row keeps its expiry date and
// the app compares that with the time.
//
// It also notes when the account first paid (first_paid_at) and when a purchase was refunded (refunded_at):
// a friend's promo code is paid out for each follower who paid and wasn't refunded (docs/promo-codes.md).
// Test purchases (sandbox), store free trials and promotional grants don't count as paying. Each real payment
// and refund is also saved on its own (subscription_payments), for friends paid a share of what their
// followers pay: what the customer paid, and what reaches Altiro after the store's cut and tax.
//
// A first purchase is also reported to HeyCatch (the analytics) as subscription_started, from here -- the
// server knows for sure, and an ad blocker can't hide it (heycatch.ai/agents.md, step 3). If HeyCatch can't
// be reached, the subscription is saved all the same.
//
// Secrets: REVENUECAT_WEBHOOK_AUTH -- the exact Authorization value set in RevenueCat (for example
// "Bearer <a long random string>"). SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided
// automatically. Turn "Verify JWT" off for this function: RevenueCat sends its own header, not a
// Supabase token.

import { createClient } from "jsr:@supabase/supabase-js@2";

export type SubscriptionRow = {
  user_id: string;
  revenuecat_app_user_id: string;
  entitlement: string;
  status: "active" | "cancelled" | "expired" | "billing_issue";
  product_id: string | null;
  store: string | null;
  expires_at: string | null;
  updated_at: string;
  first_paid_at?: string | null;
  refunded_at?: string | null;
};
export type Db = {
  /** The row as it is now (to ignore an older event arriving late). */
  current(userId: string): Promise<{ updated_at: string | null; status: string | null; first_paid_at?: string | null; refunded_at?: string | null } | null>;
  save(row: SubscriptionRow): Promise<void>;
  /** Saves one payment or refund; the same event_id twice is kept once. Optional. */
  addPayment?(row: PaymentRow): Promise<void>;
};
export type PaymentRow = {
  event_id: string;
  user_id: string;
  kind: "payment" | "refund";
  paid_at: string;
  product_id: string | null;
  store: string | null;
  price_usd: number | null;    // what the customer paid, in US dollars (negative for a refund)
  proceeds_usd: number | null; // what reaches Altiro after the store's cut and tax, when RevenueCat says
  currency: string | null;
  price_local: number | null;
};
/** Reports a business event for a user (HeyCatch's trackEvent). Optional; never fails the request. */
export type Track = (userId: string, name: string, props: Record<string, string | number | boolean | null>) => Promise<void>;
export type Deps = { db: Db; auth: string | undefined; now?: () => number; track?: Track };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// What each event means for Pro.
const STATUS: Record<string, SubscriptionRow["status"]> = {
  INITIAL_PURCHASE: "active",
  RENEWAL: "active",
  PRODUCT_CHANGE: "active",
  UNCANCELLATION: "active",
  NON_RENEWING_PURCHASE: "active",
  SUBSCRIPTION_EXTENDED: "active",
  TEMPORARY_ENTITLEMENT_GRANT: "active",
  CANCELLATION: "cancelled",
  BILLING_ISSUE: "billing_issue",
  EXPIRATION: "expired",
};
// Events where money changed hands (unless it was a test purchase, a store free trial or a promotional grant).
const PAID = new Set(["INITIAL_PURCHASE", "RENEWAL", "PRODUCT_CHANGE", "NON_RENEWING_PURCHASE"]);
// Events that are a charge of their own (a product change is charged through one of these).
const CHARGES = new Set(["INITIAL_PURCHASE", "RENEWAL", "NON_RENEWING_PURCHASE"]);
const num = (v: unknown) => (v === null || v === undefined || v === "" || !isFinite(Number(v)) ? null : Number(v));
// RevenueCat's take-home share: 0.7 or 70 both mean 70%.
const share = (v: unknown) => { const n = num(v); return n === null ? null : n > 1 ? n / 100 : n; };
const STORES: Record<string, string> = { APP_STORE: "app_store", MAC_APP_STORE: "app_store", PLAY_STORE: "play_store", STRIPE: "stripe" };

function json(body: unknown, status = 200) {
  console.log(JSON.stringify({ status, ...(body as Record<string, unknown>) }));
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

export function makeHandler(deps: Deps) {
  const now = deps.now || (() => Date.now());
  return async (req: Request): Promise<Response> => {
    if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    // Only RevenueCat knows the header; without the secret set, nothing is accepted.
    if (!deps.auth || req.headers.get("Authorization") !== deps.auth) return json({ error: "unauthorized" }, 401);
    let body: Record<string, unknown> = {};
    try { body = await req.json(); } catch { return json({ error: "bad_json" }, 400); }
    const ev = (body.event || {}) as Record<string, unknown>;
    const type = String(ev.type || "");
    if (type === "TEST") return json({ ok: true, test: true });
    const status = STATUS[type];
    if (!status) return json({ ok: true, ignored: type || "no_type" }); // (TRANSFER, SUBSCRIPTION_PAUSED, ...)
    // The Supabase user: app_user_id, or one of its aliases (a purchase made before signing in).
    const ids = [ev.app_user_id, ev.original_app_user_id, ...((ev.aliases as unknown[]) || [])].map(String);
    const userId = ids.find((id) => UUID.test(id));
    if (!userId) return json({ ok: true, ignored: "no_altiro_user" });
    const ents = (ev.entitlement_ids as string[]) || (ev.entitlement_id ? [String(ev.entitlement_id)] : []);
    if (ents.length && !ents.includes("pro")) return json({ ok: true, ignored: "not_pro" });
    const at = Number(ev.event_timestamp_ms) || now();
    const exp = Number(ev.expiration_at_ms);
    const storeName = STORES[String(ev.store || "")] || (ev.store ? String(ev.store).toLowerCase() : null);
    // A payment or a refund, saved on its own, whatever else this event does (even arriving late).
    const sandbox0 = String(ev.environment || "") === "SANDBOX", period0 = String(ev.period_type || "NORMAL");
    const refund = type === "CANCELLATION" && String(ev.cancel_reason || "") === "CUSTOMER_SUPPORT";
    const charge = CHARGES.has(type) && period0 !== "TRIAL" && period0 !== "PROMOTIONAL";
    if (deps.db.addPayment && !sandbox0 && (charge || refund) && ev.id) {
      const price = num(ev.price), local = num(ev.price_in_purchased_currency), take = share(ev.takehome_percentage);
      const signed = (n: number | null) => (n === null ? null : refund ? -Math.abs(n) : n);
      try {
        await deps.db.addPayment({
          event_id: String(ev.id), user_id: userId, kind: refund ? "refund" : "payment", paid_at: new Date(at).toISOString(),
          product_id: ev.product_id ? String(ev.product_id) : null, store: storeName,
          price_usd: signed(price), proceeds_usd: signed(price !== null && take !== null ? Math.round(price * take * 100) / 100 : null),
          currency: ev.currency ? String(ev.currency) : null, price_local: signed(local),
        });
      } catch (e) {
        return json({ error: "save_failed", detail: String((e as Error).message || e) }, 500); // (RevenueCat retries)
      }
    }
    const row: SubscriptionRow = {
      user_id: userId,
      revenuecat_app_user_id: String(ev.app_user_id || userId),
      entitlement: "pro",
      status,
      product_id: ev.product_id ? String(ev.product_id) : null,
      store: storeName,
      expires_at: exp ? new Date(exp).toISOString() : null,
      updated_at: new Date(at).toISOString(),
    };
    try {
      const cur = await deps.db.current(userId);
      // A lifetime grant (given by hand, see docs/pro-setup.md) is never replaced by a store event.
      if (cur && cur.status === "lifetime") return json({ ok: true, ignored: "lifetime" });
      // Events can arrive out of order: an older one doesn't undo a newer one.
      if (cur && cur.updated_at && Date.parse(cur.updated_at) > at) return json({ ok: true, ignored: "older_event" });
      // When the account first paid, and whether a purchase was refunded (RevenueCat: a cancellation by
      // customer support). A new first purchase after a refund starts over.
      const period = String(ev.period_type || "NORMAL"), sandbox = String(ev.environment || "") === "SANDBOX";
      const paid = PAID.has(type) && !sandbox && period !== "TRIAL" && period !== "PROMOTIONAL";
      const stamp = new Date(at).toISOString();
      let firstPaid = (cur && cur.first_paid_at) || null, refunded = (cur && cur.refunded_at) || null;
      if (type === "CANCELLATION" && String(ev.cancel_reason || "") === "CUSTOMER_SUPPORT" && !sandbox) refunded = stamp;
      else if (paid && type === "INITIAL_PURCHASE" && refunded) { firstPaid = stamp; refunded = null; }
      else if (paid && !firstPaid) firstPaid = stamp;
      row.first_paid_at = firstPaid;
      row.refunded_at = refunded;
      await deps.db.save(row);
      if (type === "INITIAL_PURCHASE" && deps.track) {
        const plan = /year/i.test(row.product_id || "") ? "yearly" : /month/i.test(row.product_id || "") ? "monthly" : (row.product_id || "pro");
        try { await deps.track(userId, "subscription_started", { plan, store: row.store }); } catch { /* (analytics never fails a delivery) */ }
      }
      return json({ ok: true, user_id: userId, subscription: status, expires_at: row.expires_at });
    } catch (e) {
      // RevenueCat retries a failed delivery.
      return json({ error: "save_failed", detail: String((e as Error).message || e) }, 500);
    }
  };
}

function supabaseDb(): Db {
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  return {
    // (Until the promo code columns are added -- docs/promo-codes.md -- it reads and saves without them.)
    async current(userId) {
      const q = (cols: string) => admin.from("subscriptions").select(cols).eq("user_id", userId).maybeSingle();
      let { data, error } = await q("updated_at, status, first_paid_at, refunded_at");
      if (error) ({ data, error } = await q("updated_at, status"));
      if (error) throw error;
      return (data as unknown as { updated_at: string | null; status: string | null; first_paid_at?: string | null; refunded_at?: string | null } | null) ?? null;
    },
    async save(row) {
      let { error } = await admin.from("subscriptions").upsert(row, { onConflict: "user_id" });
      if (error && /first_paid_at|refunded_at/.test(error.message || "")) {
        const { first_paid_at: _f, refunded_at: _r, ...rest } = row;
        ({ error } = await admin.from("subscriptions").upsert(rest, { onConflict: "user_id" }));
      }
      if (error) throw error;
    },
    // (Until the table is added -- docs/promo-codes.md -- payments just aren't kept.)
    async addPayment(row) {
      const { error } = await admin.from("subscription_payments").upsert(row, { onConflict: "event_id", ignoreDuplicates: true });
      if (error && !/subscription_payments|42P01|PGRST205/.test(`${error.message || ""} ${error.code || ""}`)) throw error;
    },
  };
}

// HeyCatch, server side. This runs on Deno, not Node, so the event goes over plain HTTP (heycatch.ai/agents.md,
// "Backend not on Node"): the same project key as the website (a public key), the same user id as the app's
// setIdentity, "$lib": "heycatch-python" (HeyCatch's marker for "a server sent this"), and no session (a
// webhook has none). Sent once per first purchase, with a short timeout; a failure never fails the delivery.
export const HEYCATCH_KEY = "hck_pk_lLJ2SwhN4rLJ0wp-8UntgVCFFkwVs-DN";
export function heycatchEvent(userId: string, name: string, props: Record<string, unknown>, at: Date) {
  return {
    api_key: "phc_oiDt6uXiBiEA2aT43SMzMAFE9D4gMVkRP3BtvYRsmHqe",
    event: name,
    distinct_id: userId,
    timestamp: at.toISOString(),
    properties: {
      ...props,
      heycatch_project_key: HEYCATCH_KEY,
      $groups: { project: HEYCATCH_KEY },
      $lib: "heycatch-python",
      heycatch_custom_user_event: true,
    },
  };
}
export function heycatchTrack(send: typeof fetch = fetch): Track {
  return async (userId, name, props) => {
    const res = await send("https://in.heycatch.ai/capture/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(heycatchEvent(userId, name, props, new Date())),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`heycatch ${res.status}`);
  };
}

if (!Deno.env.get("ALTIRO_REVENUECAT_TEST")) {
  const track = heycatchTrack();
  Deno.serve(makeHandler({ db: supabaseDb(), auth: Deno.env.get("REVENUECAT_WEBHOOK_AUTH"), track }));
}
