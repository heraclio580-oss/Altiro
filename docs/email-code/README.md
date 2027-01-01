# Email confirmation with a 6-digit code (on hold)

**Status: a plan, not built.** On hold since January 1, 2027. Pick it up if more people get stuck confirming their email:
that day 2 of 49 email accounts were unconfirmed, none from the last 30 days.
Mockups: [English](mockup-en.png), [Spanish](mockup-es.png).

## Why

Creating an account with an email needs a tap on a link before the app opens. Visitor recordings showed people stopping there.
Google and Apple sign-in aren't affected. Two known weak spots:

- **The link works once.** Some email services open links to scan them, which can confirm the account before the person taps.
  Their own tap then says "expired or was already used", and "Send a new confirmation link" said "Sent" (now it says to sign in if nothing comes) -- Supabase sends
  nothing for an address that's already confirmed (`/resend` answers OK). They wait for an email that never comes; signing in
  with their password would work.
- **The link opens the website**, also for someone who signed up in the app.

## The plan

1. Create Account -> "Is this email right?" with the address, **Yes, continue** and **Change it**.
2. Straight into the app, on their plan. A 6-digit code is emailed.
3. A card on Today, "Protect your account", until the code is entered (a sheet in the app: six digits, send another code,
   change the email).

Protections: a stronger reminder after the first workout, a warning before signing out, the code required before buying Pro.

## How

- Supabase **anonymous sign-in**, then `updateUser({email, password})`: the address is attached but stays unconfirmed until
  `verifyOtp({type: 'email_change'})`. Founding spots and our emails go by `email_confirmed_at`, so they still wait for a real
  address.
- **Don't turn "Confirm email" off**: Supabase then marks every address as confirmed, also mistyped and made-up ones.
- Until the code is entered, the account lives only on that device: signing out or removing the app loses it.
- The email: `{{ .Token }}`, and a button to a page of ours that confirms only when tapped there (so a scanner can't use it up,
  and older app versions still have a way). The code and the link share one token.
- To check first: the row-level rules with anonymous users (they have the `authenticated` role), the rate limit on anonymous
  sign-ins (CAPTCHA), an address that already has an account, promo codes (`signup_source`, `promo_code` in the metadata), the
  founding, welcome and first-workout emails for an account that starts anonymous, old unconfirmed guests cleaned up.
- Order: build against a test project, website first, then the app builds. The user changes the Supabase settings and the template.

## Is it time?

Reads counts only:

```sql
select coalesce(raw_user_meta_data->>'signup_source', 'unknown') as signed_up_on,
       count(*) as email_signups,
       count(*) filter (where email_confirmed_at is null) as never_confirmed
from auth.users
where created_at > now() - interval '30 days'
  and raw_app_meta_data->>'provider' = 'email'
group by 1;
```

Someone stuck: if this shows a date, they're confirmed and can sign in with their password.

```sql
select email_confirmed_at, last_sign_in_at from auth.users where email = lower('THEIR_EMAIL');
```
