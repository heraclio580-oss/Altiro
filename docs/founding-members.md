# Founding members: the first 100 get Pro free for life

Decided with the founder, December 3, 2026. **Built** (December 11): `supabase/founding-members.sql` and the
app (Home card, founding badge with Share, trophy case, Settings line, Welcome page line). Switched off until
launch day: nothing shows and nobody is numbered until `private.founding_launch()` runs.

## Launch day, step by step (Supabase → SQL Editor)

1. **Set it up** (any time before; safe to run again): paste and run all of `supabase/founding-members.sql`.
2. **Your cleanup** (below): verify or delete unverified accounts, delete junk ones.
3. **Leave out** the store review account and your own test accounts, one line each:
   ```sql
   insert into founding_excluded (email) values ('review-account@example.com'), ('your-test@example.com');
   ```
4. **Check who gets which number** before anything happens:
   ```sql
   select * from private.founding_preview;
   ```
5. **Launch**, in one step. It turns off early access (new accounts get the free week again), makes sure every
   account from before now keeps Pro for life, numbers them #1, #2, ... and opens the remaining spots:
   ```sql
   select private.founding_launch();
   ```
   It says how many were numbered and how many spots are left. Running it again changes nothing.
6. **Check:**
   ```sql
   select * from private.founding_list;   -- everyone with a number
   select founding_status();              -- open, spots left
   ```
7. **Announce it** (website, Play listing, Instagram) with the real "X of 100 spots left". The Welcome page shows
   the live count by itself.

After launch, a new account gets the next number the moment it has verified its email, built a plan and saved a
logged workout. The database does this itself, so it works in every version of the app, including the store
builds from before this existed (they already honor Pro for life). The Home card, the badge and the Settings
line show in the app versions that have them.

## Until the iPhone app is approved
- Every account gets Pro free for life (`docs/pro-setup.md`, section 5b: "Turn it on").
- Nothing about it on the website or the store listings. Hold the "FREE WEEK, THEN ALTIRO PRO" part of the new
  Play description until launch day.

## The founder's cleanup (before launch)
- Nudge unverified accounts to verify; delete the ones that don't, and any junk accounts.
- **Don't delete the store review account** (Apple and Google sign in with it). Review and the founder's own
  test accounts are kept but **never get a number** -- the founder sends that list of emails privately.
- Deleted accounts never get a number.

## Launch day (the plan, as decided)
1. Turn off early access (`docs/pro-setup.md` 5b, "Turn it off").
2. Number the remaining accounts #1, #2, ... in sign-up order, leaving out the excluded emails.
3. The offer opens: the next numbers, up to #100, go to new accounts in the order they finish all three steps:
   verify their email, finish setup (build a plan), log their first workout. The number is given by the
   database at that moment, never changes, and two people can never get the same one.
4. The website and the Play listing (and Instagram) say it the same day, with the real "X of 100 spots left".

## What members see
- **Before their first workout:** a three-step checklist that ticks off as they go -- "Log your first workout
  to claim your spot. X left." It says plainly that if the 100 fill first, they get the free week and then a
  subscription.
- **When they claim a spot:** the founder's badge opens:
  > **Founding Member #51**
  > Thank you for choosing Altiro early in the journey. Altiro Pro is yours for life.
  > – The Altiro team

  (ES: "Miembro fundador #51. Gracias por elegir Altiro desde el principio. Altiro Pro es tuyo de por vida.
  – El equipo de Altiro")
  Signed by the team, not the founder (the founder's call, December 4: Altiro is about its users).
- The badge has a **Share** button (a share card like the workout ones: "Founding member #51 of Altiro").
- The badge stays in their badge collection, styled apart from the workout badges, with their number.
- **Settings:** "Altiro Pro · Free for life · Founding member #51 of 100".
- Accounts numbered on launch day see the same welcome the first time they open the updated app.

## Notes
- Claiming works in the database (a saved workout triggers it), so it works on launch day even in the current
  store builds (they already honor lifetime Pro). The number, badge, checklist and Settings line come with the
  next builds (iPhone 1.0.12, Android 1.0.14) -- built and tested, switched off until launch.
- Lifetime Pro never depends on leaving a review (both stores forbid rewarding reviews).
- Someone who already pays and claims a spot: they get lifetime; show them how to cancel the store
  subscription.
