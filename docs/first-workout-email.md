# The first-workout email

New users who set up a plan but haven't logged a workout get an email a day after signing up (24 hours,
at the next hourly run), in their language: their plan is ready, easy ways to start (today's workout, a
quick walk of 5 minutes or more tracked with GPS, or the 15-minute starter at home), and an
**Open Altiro** button.

Then a shorter **reminder every 3 days**, up to 4 (days 4, 7, 10 and 13 after signing up), each one
different; the last says it's the last. They stop as soon as a workout is logged.

Every email has an unsubscribe link (and the one-click unsubscribe header mail apps use), which turns
them all off for good.

Who they skip: anyone with a workout logged (in their logs, their profile's count, or their first-workout
badge), anyone who unsubscribed, accounts with no email address, and accounts older than 72 hours when
the first email would go out, so existing users never get them.

## Setting it up (once)

1. **Deploy the function** `first-workout-email` (Supabase dashboard -> Edge Functions -> Deploy a new
   function -> name it `first-workout-email`, paste `supabase/functions/first-workout-email/index.ts`;
   or from a terminal: `supabase functions deploy first-workout-email --no-verify-jwt`).
2. **Turn off "Verify JWT"** for it (Edge Functions -> first-workout-email -> Settings). Neither the
   hourly job nor the unsubscribe link in an email carries a user's sign-in.
3. **Secrets:** nothing new. It uses `RESEND_API_KEY` (from the feedback alerts) and
   `REMINDERS_CRON_SECRET` (from the reminders). Optional: `FIRST_WORKOUT_FROM` to send from another
   address than `Altiro <hello@getaltiro.app>` (it must be on the verified getaltiro.app domain).
   Replies go to support@getaltiro.app.
4. **Run `supabase/first-workout-email.sql`** in the SQL editor. The last query should show one row with
   `calls_the_email_function = true`.

## Checking it

- Edge Functions -> first-workout-email -> Logs: each hourly run answers with
  `{"candidates": n, "sent": n, "reminded": n, "skipped": n, "failed": n}` (sent: first emails;
  reminded: reminders).
- Resend -> Emails shows each email sent.
- To stop it: `select cron.unschedule('altiro-first-workout-email');`
