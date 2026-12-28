# The welcome email and the first-workout email

One function sends both: `first-workout-email`, every 10 minutes.

## The welcome email

Every new account gets it once, 5 to 15 minutes after its first sign-in, in their language: a thank-you, what the free
week includes, and that the plan can change and works around classes. Someone who signs up with an email and password
gets it after they confirm the address and are signed in (up to 3 days after signing up), so it never comes with the confirmation email. The
first-workout email waits until the day after it.

To set it up: run `supabase/welcome-email.sql` in the SQL editor **first** (it marks the accounts there already, so
only new ones get it), then paste the updated `supabase/functions/first-workout-email/index.ts` into the function and
deploy. "Verify JWT" stays off. In the logs: `welcomed` (sent), `notSignedIn` (waiting) and `welcomeFailed`.

People who chose Apple's "Hide My Email" have an @privaterelay.appleid.com address: Apple only passes our emails on
once getaltiro.app and hello@getaltiro.app are registered (Apple Developer -> Certificates, Identifiers & Profiles ->
Services -> Sign in with Apple for Email Communication).

## The thank-you email

Once, to the accounts from before the welcome email: a thank-you, what's new, and (unless they trained in the last
14 days) that a 5-minute walk is a good way back. Nobody gets it until `supabase/thank-you-email.sql` is run: part 2
sends it to yourself, part 3 gives everyone else a time, 40 a day. Send it once the store versions with the new
features are out for everyone. Set the `MAILING_ADDRESS` secret first (a PO box): it goes at the foot, which US law asks
of marketing emails. In the logs: `thanked` and `thanksFailed`.

## The first-workout email

New users who set up a plan but haven't logged a workout get an email a day after signing up (24 hours), in their language: their plan is ready, easy ways to start (today's workout, a
quick walk of 5 minutes or more tracked with GPS, or the 15-minute starter at home), and an
**Open Altiro** button.

Then a shorter **reminder every 3 days**, up to 4 (days 4, 7, 10 and 13 after signing up), each one
different; the last says it's the last. They stop as soon as a workout is logged.

Every email has an unsubscribe link (and the one-click unsubscribe header mail apps use), which turns
them all off for good.

They only go to a confirmed address: until then the first one waits (up to 96 hours after signing up).

Who they skip: anyone with a workout logged (in their logs, their profile's count, or their first-workout
badge), anyone who unsubscribed, accounts with no email address, and accounts older than 96 hours when
the first email would go out, so existing users never get them.

## Setting it up (once)

1. **Deploy the function** `first-workout-email` (Supabase dashboard -> Edge Functions -> Deploy a new
   function -> name it `first-workout-email`, paste `supabase/functions/first-workout-email/index.ts`;
   or from a terminal: `supabase functions deploy first-workout-email --no-verify-jwt`).
   **Set the name before the first deploy.** The dashboard fills in a made-up one, and that becomes the address for good:
   renaming it later doesn't change it, and the job gets a 404. Check that the Overview's address ends in
   `/first-workout-email`. (That happened on Dec 20; it was put right on Dec 28, when the first welcome email arrived.)
2. **Turn off "Verify JWT"** for it (Edge Functions -> first-workout-email -> Settings). Neither the
   job nor the unsubscribe link in an email carries a user's sign-in.
3. **Secrets:** nothing new. It uses `RESEND_API_KEY` (from the feedback alerts) and
   `REMINDERS_CRON_SECRET` (from the reminders). Optional: `FIRST_WORKOUT_FROM` to send from another
   address than `Altiro <hello@getaltiro.app>` (it must be on the verified getaltiro.app domain).
   Replies go to support@getaltiro.app.
4. **Run `supabase/first-workout-email.sql`** in the SQL editor. The last query should show one row with
   `calls_the_email_function = true`.

## Checking it

- Edge Functions -> first-workout-email -> Logs: each run answers with
  `{"candidates": n, "sent": n, "reminded": n, "skipped": n, "waiting": n, "failed": n}` (sent: first emails;
  reminded: reminders; waiting: address not confirmed).
- Resend -> Emails shows each email sent.
- To stop it: `select cron.unschedule('altiro-first-workout-email');`
