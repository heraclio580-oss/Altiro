# Next release notes

Changes in the Android 1.0.23 and iPhone 1.0.20 builds (Dec 22). All of it is live on the website. They take the place
of Android 1.0.22 and iPhone 1.0.19, which were built but not released.
Live now: Android 1.0.21, iPhone 1.0.18.

## Done, on audit-fixes
- **Strava route comparison:** a run the phone tracked only part of the way (paused in a pocket, say)
  takes Strava's whole map, elevation and no wrong splits, even when the two distances are close and
  the missed stretch lies along the way out. Runs from the last 30 days fix themselves on the next sync.
  Full suite passed (233/0).

- **SEO audit fixes (website only):** the Runna and Edge comparisons, the hybrid training guide and the
  changelog extended past 800 words with question headings and Article markup; the changelog brought up to
  Dec 19; the sitemap's dates now come from git at each deploy. Needs a website publish to count.
- **SEO, outside the repo (for you):** HSTS header and security headers can only come from Cloudflare
  (if the site is proxied); Enforce HTTPS in GitHub Pages settings.

- **HeyCatch update (heycatch.ai/agents.md):** SDK 0.8.5 -> 0.8.6 on every page; the /get page counted too;
  short links in the guide's platform format (/x X, /i Instagram, ...); the subscription webhook sends
  subscription_started over HTTP (Deno isn't Node). Needs a website publish (the revenuecat-webhook
  function is already redeployed in Supabase).

- **Reviews on the welcome screen / homepage:** "What real Altiro users have to say" -- the two 5-star App
  Store reviews (stars, their title, their own words shortened with "…", no names), "App Store review ·
  December 2026", and a link to all the reviews (not in the Android app). Spanish: translated, and says so.
  Live on the website; the apps get it with the next builds.

- **Home always has a next step:** a rest day offers a 10-minute stretch, a walk or something else to log, and
  the next workout a tap away. After a missed workout (last 3 days) Home asks: do it today, pick another day
  or skip it, with Undo. With a workout already today, the missed one is one line under Start.
  The stretch is saved but never counts: not the week, streak, badges or reminders.
- **Finish screen:** each lift compared with last time (up in green, the rest in grey) and the change in total
  volume; then one box: rest and recover (tips open with a tap), what's next with "Remind me" when reminders
  are off, the streak and the next badge.
- **Fixed: moving a missed workout is saved to the account now.** "Shift Rest of Week" and "Move to a Later
  Day" changed only that device, so it came undone at the next sign-in; and shifting from a day missed last
  week failed outright. "Move to a Later Day" also reaches into next week now.
- **Fixed:** the exercise list on the finish screen touched the boxes above it.

- **A new user's welcome:** until their first workout, Home welcomes them by name with a thank-you, when their plan
  starts, their first workout (and "Remind me"), and three choices: the tour, how to get ready (water, sleep, food,
  what to pack), or something light today (a walk, a 15-minute starter or a stretch). No "0 week streak" or "0/1".
  It takes the place of the "Your first workout" pop-up; Day One is a line on the card; the tour is offered, not
  started by itself. On the day of the first workout: "Show me how it works", "Go straight to my workout", or the app tour.
- **First workout walkthrough:** six parts of the workout page lit up one at a time (how to do it, weight and reps, a set
  done, the rest timer, sets and swaps, Save); a run gets the GPS screen (what you're doing, signal, start and pause,
  hold to finish). Once, skippable, and its time isn't counted. Again from Settings: "See how a workout works".
- **Location is asked for when it's needed:** someone new is asked the first time they open the GPS tracker, with
  Altiro's explanation before the phone's own question (or from the checklist or weather), not on their first minute in.
- **Lighter first week for Monday starts too** (plans starting Dec 28 or later): no peak lifting day, long run or fast
  run in a plan's first week, whatever day it starts. Plans already under way keep the week they have.
- **Fixed: today's workout after changing the plan.** One saved and then marked not done stayed on Plan, Calendar and
  in the week's count while Today said Rest Day; now it's gone from all of them. One already done vanished from Today;
  now it stays there too, done.
- **For you, in Supabase:** run the updated `founding_steps` function from supabase/founding-members.sql, so a stretch
  alone doesn't claim a founding spot.

## Added for these builds (not in Android 1.0.22)
- **Exercises per workout** (Adjust, under intensity): Auto (5, 6 or 7 by level, as before) or 5 to 10, core included;
  9 and 10 with high lifting intensity only. The added ones follow what the day trains, whatever it has least of first,
  never a repeat, arms and core last; from 8 up, everything after the main lift is 3 sets at most. Deload weeks, a plan's
  first week, recovery days and hard-class days don't grow. Not for a coach's program or a running-only plan.
- **Workout times come from the workout:** its sets, the rest between them and setting up, not a fixed 35/45/55 minutes.
- **For you, in Supabase:** `alter table profiles add column if not exists exercises_per_workout int;` (done, Dec 22)
- **Your own exercises, easy to find:** + Add exercise at the top of a workout; a name the app doesn't have is offered as
  "Your own exercise", with no made-up starting weight (it was 100 lb on high intensity); the box lights up once after the
  last set. In one of the plan's workouts it asks whether to keep it: every workout of that kind (A and B, from that day),
  or just today. "Take out of plan" is on the exercise, in the workout's preview. Not for a coach's program.
- **New users hear about it:** a stop in the first-workout walkthrough, a section on the homepage, and a card in the tour.
- Nothing to run in Supabase for this one: it's saved with the user's other exercise changes.
- **Light and dark from Today:** a sun or moon beside the wrench. The first time someone turns light mode on there, blue,
  green and lilac open at the bottom to try, then "Set color", with "You can always change it in Settings." Once set, never
  again. It replaces the "Prefer a lighter look?" card.

# Android 1.0.24 and iPhone 1.0.21
Android 1.0.24 (32) built Dec 27 from 0c30ed0; iPhone 1.0.21 is started in Codemagic from main.
Everything from here to "Small phones, Spanish and large text" goes in these two builds.

## GPS, saving and deleted exercises (done, on the website)
- **GPS walkthrough, first part:** "Select your activity" ("Elige tu actividad") in place of "What are you doing?", which
  could sound as if they'd made a mistake.
- **A run keeps going when the phone closes Altiro** (opening the camera can do that): opened again within 15 minutes, it
  carries on by itself, with the time away counted and a message saying so. Before, it waited, paused, for Resume. A run
  they paused themselves stays paused, and so does one left for longer.
- **Strava's route fills a gap in the phone's:** a tenth of a mile missed is enough when the phone's line has a hole in it
  (it took a quarter mile, or a tenth of the run).
- **Deleted exercises stay deleted:** deleting one that was added to every workout of its kind asks once: "Take out of my
  plan" or "Just today" ("Just this day" on another day). The answer holds after clearing the workout or changing the plan.
  Undo puts it back. Before, only that day changed, so it came back.
- **Changes are kept until they're saved:** made with no signal, they're written down on the device and sent in order by
  themselves once there's a connection, even if Altiro was closed. The message at the top says so.
- **One device doesn't undo another:** each save sends only what changed, and Altiro looks for newer changes when it's
  opened again after a minute or more away. An older app version still saves everything at once, so this holds fully only
  once every device has the new version.
- **Swapping keeps the sets already done:** they stay in the workout, above the new exercise, and in the history.

## Also for those builds (done, on the website since Dec 24)
- **Bigger buttons in the workout:** set circles, + and −, the ⋯ menu and the weight and reps boxes are bigger, and the
  rest timer is large enough to read from the floor, with bigger −15, +15 and Skip.
- **Undo after changing an exercise:** the message names the new exercise and has Undo, for today only or for every
  workout, and for skipping one. A swap for one day keeps a note under it, "Replaces Seated Cable Row, just today", with
  its own Undo. Sets already done are kept, both ways.
- **Your week:** on Sunday and Monday, a card on Today opens the week: workouts done, time, weight lifted, miles, what
  went well, and next week's plan; Share makes a picture of it. After a quieter week it offers a lighter one (a deload
  week, with Undo). Once done with, it's gone until the next Sunday.
- **Sign-in messages in plain words, in both languages, with a way on:** wrong password (Reset password), an email that
  already has an account (Sign in instead -- it used to say "Check your email" for an email that never came), no
  connection (Try again), a short password, a mistyped email, too many tries.
- **Fixed: past workouts in Spanish** came back from the account with their English names; now in Spanish.
- **Fixed: Getting started** could untick "Do your first workout" on a Monday.

## Added after that (done, on the website since Dec 24)
- **Armwrestling is in the class list** ("Pulseo" in Spanish), after Wrestling. Like rock climbing, the plan keeps
  upper-body lifting days off it where it can; runs and leg days don't move for it.
- **Fixed: full body days with armwrestling or rock climbing.** Today said "Planned around your class" while the workout
  stayed the same. Now the legs lead that day where they can (the back and shoulders never do), there's no heavy bench,
  press or deadlift, the pull is a set shorter and triceps take the place of biceps. The day says so: "Less pulling and
  grip work today, to save your arms for class." Nobody without one of the two sports sees a change.

## Classes and sports in one spot (done, on the website since Dec 24)
- **Classes and sports box:** while building the plan (under the training days, optional), in Adjust plan and in
  Settings (it takes the place of My classes). Pick one or type your own, tap the days, and add a time if there is one.
  Each day can have its own time and length. Tap one to change it or remove it (before, it had to be deleted and added again).
  + Add Workout -> Class opens the same form, with "just once" for a drop-in.
- **Built around from day one:** what's added in setup is part of the first plan, also when the email is confirmed later.
  The box says what a training day with a class gets ("Jiu-Jitsu plus a lighter workout").
- **"How was your class?"** after a class (Pilates, yoga, indoor cycling...), **"How was your training?"** after a sport (jiu-jitsu,
  armwrestling, handball, one they typed), "How was your workout?" for the rest: Rough / Tough / OK / Good / Great.
  Asked on Today too when it was marked done with the switch. Nothing asks how hard a class is, and the plan doesn't
  change by the answer. One they typed themselves shows on its days, and the plan doesn't adjust for it.
- **No trademarks in the class list:** CrossFit is out (whoever already added it keeps it as they named it), Dance / Zumba
  is Dance, and Spin Class is Indoor Cycling ("Ciclismo indoor"), in the app, the website and docs/store/listing.md. The live
  store listings need the new text pasted in. A bike tracked indoors says "stationary bike".
- **Kept:** adding or removing a hard class no longer changes what a day already done this week shows.
- The seven training days fit on one line. The store badges in Settings no longer overlap.
- No SQL to run (it's in the same `classes` column).

## Small phones, Spanish and large text (done, on audit-fixes, Dec 26)
- **"Discard this workout?" on the GPS screen:** on its own line, with the two answers under it, half each. In Spanish
  "Descartar" was cut off at the edge on an iPhone mini. It scrolls into view on short phones. "Conservarlo", not "Conservarla".
- Senderismo fits its box, the weight box in Progress has room for a weight (the button goes under it when it must), and
  Altiro Pro's two plans go one above the other on the smallest phones with the largest text.
- tests/test_small_phone_fit.js looks at every screen and sheet on small phones, in both languages.

## Ideas for later (nothing built)
- **Beat the Clock (AMRAP, For time, EMOM):** mockups, name ideas and questions for friends are saved at
  https://claude.ai/artifact/8s6rLYytjmgi2xrBipBsPG (private). Waiting on what the friends say.

## Looked at, left as it is
- **Pyramid weights at light loads:** a light pyramid can repeat a weight ("30 · 30 · 35"). Weights are rounded to
  5 lb (2.5 kg) so they can be loaded with real plates; it isn't a mistake.

## To check
- A run with only the watch (no Altiro): its map should come in from Strava on the next sync.

## Added Dec 27: planning your own workouts (asked for by an armwrestling coach) -- in Android 1.0.24 / iPhone 1.0.21
- **Plan a day set by set:** a weight (optional) and reps or hold time for every set, any exercise by any name,
  supersets. The weights belong to that day only: the same workout on another date keeps its own.
- **One Edit, before, during and after:** name, exercises (rename, swap, remove under ⋯, or add), sets, reps, weight.
  Correcting a finished workout saves nothing until "Save changes".
- **Fill in by name:** typing a past workout's name fills in all of it, as it was last done; an earlier day is one tap away.
- **Copy or move a day:** to as many days as you like, or moved to one, next to what's there, with Undo.
  Altiro's own workouts too (same exercises wherever they go). Finished ones can be copied, not moved.
- **Plan page:** every workout on a day is listed (only the first was), and opens with a tap.
- **Fixed:** weights set on a planned workout changed every workout by that name; correcting an older workout changed
  where the next one starts; editing a workout logged as already done could lose its exercises; notes typed while
  planning weren't kept (the box now shows only when it's marked completed); the calendar was a little too wide on the smallest phones.

## Added Dec 27: naming and editing runs -- in Android 1.0.24 / iPhone 1.0.21
- **Rename a finished workout, the plan's too:** a pencil by its name on Workout Complete, or Edit. A recovery run that
  became a trail run reads "Trail Run, 5.07 mi" on Today, Plan, Calendar, the share card and every device. Underneath it's
  still the plan's workout (the name is kept with what was logged: `performance.named`), so the plan doesn't change.
  Left empty, the plan's name is back.
- **Edit a run still to come:** its name, and its distance or time, for that day only -- with Undo, and "Reset to plan" on
  the day. A new name alone keeps the run's steps, its add-on and the day's lifting.
- **Map on Workout Complete:** the map's credits no longer cover the start of the route.

## For the next builds (after Android 1.0.24 / iPhone 1.0.21)
- **Fixed: the app tour** hid the top of what it points at behind the phone's status bar (Your plan, Progress).
- **Sets, reps and weight on every exercise:** bodyweight, band, core, mobility and assisted-machine moves are logged set by
  set, like the lifts: the reps for each set, and an optional weight (added weight, a band's resistance, or how much an
  assisted machine helps). What was done is saved and shown (finish screen, share card, Progress), and the next time starts
  from it. Before, they only had ticks, and the plan's reps were saved whatever was done.
  - Stretches, breathing and foam rolling no longer ask for a weight.
  - The app's bodyweight moves in a workout of the user's own no longer start with a made-up weight.
  - A strength workout planned by name alone can take exercises while it's done, each with its own sets.
  - Added weight and bands count toward volume and lift progress; an assisted machine's help never does.
- **Fixed: a grey box behind the logo** on see-through share cards, on some phones.
- **A profile picture:** in Settings (tap the circle): take or choose one, move and zoom it, change or remove it. Once there
  is one, it's in the corner of Today too and opens Settings. Only the user sees it.
  - **To turn it on:** deploy the `delete-account` function again, then run `supabase/profile-picture.sql`. Nothing about it
    shows until the script has run. Same camera permission and store privacy answers as exercise pictures.
- **Your own pictures of an exercise:** up to three each (the setup, the finish), with a label. They show under the exercise
  every time it's done, and as big as the screen with a tap. Added from the exercise's ⋯ -> Pictures. Only the user sees them.
  - **Before it's published:** deploy the `delete-account` function, then run `supabase/exercise-pictures.sql`. Nothing about
    pictures shows until the script has run.
  - **With the app builds:** the camera permission text (iOS), and the new "Photos" answers in both stores' privacy forms
    (docs/store/privacy-answers.md).
- **Asking for a new confirmation link** no longer just says "Sent": an address that's already confirmed gets no email, so it says to
  sign in if nothing comes.
- **Add set:** push-ups, or any bodyweight move, done through the day: a box on Today adds a set in one tap, with the last
  set's reps (and added weight), into the day's one workout of it. It shows the day's sets and reps, and has Undo.
  - Shown for the moves of the day's short bodyweight workouts (one to three moves of the user's own), and the next days
    for the ones done that way often in the last two weeks; × hides it until it's done again.
- **Fixed: the same exercise more than once a day** (push-ups through the day) starts from the last time it was done, today's
  too. Before, it went back to an older day's weight and reps each time.
  - 0 lb means no weight, and is remembered. One logged as done from the form is remembered too.
  - A finished workout's card shows the sets that were done, not the ones planned.
- **Marking a workout not done:** the green "Completed" of an added workout can be tapped the same day, on Today and in the
  day's page, with Undo. It stops counting (week, streak, records, last time); what was logged stays with it and is filled
  in if it's started again. Badges already earned stay.
- **The × on a workout means "not now":** opening the app again stays on Today, with Resume workout and its clock. It still
  opens by itself if the app closed in the middle of it.
- **Fixed:** the Run, walk, hike and ride buttons stayed on the screen after a GPS run started (they did nothing by then), "Delete
  account" showed with nobody signed in, and "Open Altiro" showed on a computer.
- **Fixed:** "This week" ran over the edge of the week's ring on Today. It's on two lines now.
- **Exercise pictures beside the exercise's name,** where the app's demonstration goes, with how many there are. One tap opens
  them, also with every set done and in a past workout (they were hidden there). The demonstration is a tap away in the
  picture's view. An exercise with neither has a camera button there to add one.
- **Another workout done instead of the planned one:** the day is done on Today, Plan and Calendar, and counts in the week's ring, like it
  already did in the streak. The planned workout says "Not done" and can still be moved. "Missed" is only for a day with nothing
  done. Today's planned workout stays open until the day ends.
- **Any set can be taken off or corrected:** the "Add set" box on Today lists today's sets, each with its number to change and an ×;
  in the workout sheet every set has an × (before, − only took the last one). Both with Undo.
- **Bodyweight exercises by name:** burpees, jumping jacks, sit-ups, box jumps, lunges, dips and the like (any spelling) have an
  optional weight, like push-ups, and the "Add set" box on Today. So does anything of the user's own logged without weight.
  "Pushups" or "pull ups" typed is the app's Push-Up or Pull-Up.
- **No guessed weight on exercises the user added:** a workout named after its exercise ("Burpees") brought in 135 lb, and it came
  back each time it was cleared. Left empty, it now stays empty.
- **A circuit, a round at a time:** linked exercises (superset or circuit) have "Round done" over them: one tap ticks a set of each.
  After the last planned round, "Another round" adds one. With Undo.
- **Finished exercises fold again:** to the name line (tap it to open it), a superset's all together after the last round. Broken
  since Dec 18. Editing a finished workout keeps every exercise open.
- **Planned weights stay as typed:** 57.5 lb planned ahead opened as 60.

## Tracked /get links (website only)
- `getaltiro.app/get?instagram`, `?tiktok`, `?message`, `?flyer` (any word works): the visit is counted in HeyCatch before
  the phone goes on to its store, and Google Play gets the source too (Play Console, store performance, UTM source).
  The plain `/get` opened inside Instagram, TikTok, Facebook, Threads or Reddit is counted as that app.
- To do: the App Store's side needs the provider ID (`APPLE_PROVIDER` in www/get.html), from a campaign link made in
  App Store Connect.

## Welcome email (no app build needed)
- **New accounts get a welcome email** soon after their first sign-in, in their language. Live since
  Dec 28 (docs/first-workout-email.md).
- **A one-time thank-you email** for the accounts from before it, in the same function. Not sent: it waits for approval, the
  store versions, a mailing address and `supabase/thank-you-email.sql`.
