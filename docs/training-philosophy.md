# Altiro Training Philosophy

This document is the source of truth for how Altiro builds training plans. The plan generator
(`www/index.html` → "plan engine") is built to follow it.

**How to fill it in:**

- Every section shows **what the app does today**, then asks for **your approach**.
- Write under **✏️ Your approach** in plain language — bullet points, rough notes, "same as today" or
  "never do this" are all fine. You don't need to know how it's coded.
- Tick boxes where it helps (`[x]`), leave anything you're unsure about blank, and add sections if
  something important is missing.
- When a section changes, the plans change to match, with tests that check every generated plan follows it.

---

## 1. Core beliefs

The few principles everything else should follow. If two rules ever conflict, these win.

> **Today:** Build gradually, recover every 4th week, keep hard days apart, start people where they
> actually are, and let beginners go by feel.

✏️ **Your approach:**

**Where it comes from:** a background in competitive powerlifting and strongman, and competing in arm
wrestling now. Strength is at the center: I know how to get people strong, and how to do it
efficiently. As a truck driver I don't have much time, so every part of training has to earn its place.

1. **Strength first.** Getting stronger is the foundation the rest of the training is built on.
2. **Efficiency.** Every exercise and every minute should give the most return for the time spent.
   No filler.
3. **Start light and build over time.** In lifting and in running. One light day is worth far more
   than one all-out day that ends in an injury and sets you back weeks.
4. **Volume over intensity.** Volume is the key, and intensity still matters, but the number on the
   bar matters less than the amount of good-quality work done.
5. **Every rep clean.** Form never breaks down to hit a number.

**Who is Altiro for?** (tick all that apply)

- [ ] Brand-new exercisers
- [ ] Runners who want to add strength
- [ ] Lifters who want to add running
- [ ] Race-focused runners (5K → marathon)
- [ ] General health / longevity
- [ ] Other:

---

## 2. Running

### 2.1 Easy vs. hard balance

> **Today:** 0–2 hard sessions a week by level (beginner 0 for the first 4 weeks then 1,
> intermediate 1, advanced 2); intensity setting adds or removes one. Everything else is easy.

✏️ **Your approach:** mostly easy, with **one quality session a week** (intervals or tempo) for
runners with some experience.

Example: an experienced runner, 4 days a week:

| Day | Run |
|---|---|
| Tuesday | **Tempo or intervals**: start the week fast |
| Wednesday | Rest |
| Thursday | Longer easy run: zone 2, relaxed |
| Saturday | **Long run**: the longest of the week; how long depends on the runner |
| Sunday | Short, really easy recovery: light jog, hike or even a walk |

Days can move around to suit the user; the shape stays: one fast day early, easy in the middle, long
run at the weekend, easy the day after.

**The building block:** one fast session (tempo or intervals) + two easy runs (the first one a bit
longer) + the long run. A real week:

| Run | Miles | Share of the week |
|---|---|---|
| Tempo | 4.5 | ~15% |
| Longer easy | 6.5 | ~21% |
| Long run | 16 | ~52% |
| Easy recovery (Sunday) | 3.5 | ~11% |
| **Total** | **30.5** | |

**More real weeks** (4 runs):

| Week | Quality | Longer easy | 4th run | Long |
|---|---|---|---|---|
| ~21 mi | 800m repeats 3.8 (18%) | 4.5 (21%) | easy 4.5 (21%) | 8.5 (40%) |
| ~27 mi | steady into tempo 4.5 (16.5%) | 5.5 (20%) | easy 3.25 (12%) | 14 hilly (51%) |
| ~30 mi | tempo 4.5 (15%) | 6.5 (21%) | recovery 3.5 (11.5%) | 16 (52%) |

The quality run and the longer easy run hold steady shares. As the week grows, the long run takes the
extra and the 4th run shrinks from a second easy run to a short recovery run.

✅ **In the app:**
- **Shares:** quality ~17% and longer easy ~21% of the week. A 4th run is ~21% at 21 mi or less,
  shrinking to ~12% by 27 mi; any more runs are ~15% each (the recovery run ~12%).
- **The long run** is what's left, kept between 35% and 55% of the week and within the level's cap. No
  other run goes past 55% of it.
- **Result:** 21 mi comes out 3.5 / 4.5 / 4.5 / 9; 27 mi comes out 4.5 / 5.5 / 3.5 / 13.5; 30 mi
  comes out 5 / 6.5 / 3.5 / 15.5.
- **Placement:** one quality run a week (tempo or intervals) early in the week, and the long run on
  Saturday (Sunday if there's no Saturday). The short run goes the day after the long run as a
  recovery run. If it can't, it becomes a short easy run placed after the longer easy one: Tue fast,
  Wed longer easy, Thu short easy, Sat long.

- [ ] Polarized (mostly easy, some very hard, little in between)
- [ ] 80/20 easy/hard
- [ ] Threshold-focused
- [ ] Other:

Notes:

### 2.2 Weekly volume and progression

> **Today:** Start at the miles the runner does now. Increase each build week by +6% (beginner),
> +8% (intermediate), +10% (advanced). Level off at 1.5× the starting mileage (or +10 mi), capped
> at 25 / 40 / 60 mi a week by level.

✏️ **Your approach:**

- Build by: [ ] miles  [ ] time  [ ] either
- Max weekly increase:
- When should volume stop growing?
- Notes:

### 2.3 Recovery / deload weeks

> **Today:** 3 build weeks, then 1 recovery week at 80% volume; hard sessions become easy runs
> with strides; lifting drops a set.

✏️ **Your approach:** (cycle length, how much to cut, what changes)

**Every 4th week is a deload week, not a rest week.** People build their week around their workouts,
so the training days stay the same. Only the volume and intensity come down, to about 80–90% of the
week before. After it, the user can adjust things up if the workouts have felt good.

✅ **In the app** ("Deload week" on the Plan tab):
- Runs: about 80% of the miles, and the tempo or interval run becomes an easy run with strides.
- Lifting: every day's pyramid tops out at about 85% of that day's level the week before, with no
  single. It's a shorter ladder: 10 sets instead of 13 (3 × 10 warm-up, 2 × 10, 2 × 5, then 2 × 5
  and 1 × 10 back down). Accessories are a set less.

**Starting the plan.** Users choose when their plan starts: today, tomorrow, next Monday or a date they
pick, in setup and in Adjust (where "Keep my plan" is the default). Nothing is planned before that day,
and its week is week 1.

### 2.4 The long run

> **Today:** 30–55% of the week (less the more runs there are), capped at 10 / 16 / 22 mi by
> level. On the weekend, Sunday preferred. Easy effort throughout.

✏️ **Your approach:** (max % of week, max length/time, progression, any faster finishes?)

- Saturday morning, followed by a short easy recovery run (or hike/walk) on Sunday.

### 2.5 Hard sessions — what, how often, how they progress

> **Today:** rotated week to week —
> beginner: fartlek, hills · intermediate: tempo, intervals, fartlek · advanced: tempo, intervals, hills.
>
> | Session | Today's structure |
> |---|---|
> | Tempo | warm-up, half the run at tempo (~1:15/mi faster than easy), cool-down |
> | Intervals | warm-up, 4–12 × 400m / 800m / 1000m (~1:45/mi faster than easy), 200m jog recoveries, cool-down |
> | Fartlek | warm-up, 6–12 × 1 min fast / 1–2 min easy, cool-down |
> | Hills | warm-up, 4–10 × 60s uphill, walk/jog down, cool-down |
> | Strides | easy run + 4 × 20s quick and relaxed |

✏️ **Your approach:** (which sessions you use, favorite workouts, how they build over a block)

- Favorites: **intervals** and **tempo**. One of them a week.
- **Spell out every quality run for new runners.** Many don't know what "tempo" or "warm-up" means,
  or when to speed up. Show the warm-up distance (easy), the work (pick up the pace), and the
  cool-down (slow back down). The distances are guidance, e.g. about a mile each side of a 4.5 mi
  tempo, and scale with the run and the runner. ✅ In the app.

| Session | Your structure | Who gets it | How it progresses |
|---|---|---|---|
|  |  |  |  |
|  |  |  |  |
|  |  |  |  |

### 2.6 Paces and effort

> **Today:** Paces are relative to the runner's easy pace (starts from their intensity setting,
> then moves with logged runs). New runners get no paces at all — effort only.

✏️ **Your approach:** [ ] pace  [ ] heart rate  [ ] effort (RPE)  [ ] a mix — explain:

- Easy runs are **zone 2**: relaxed, easy heart rate. ✅ The app's easy-run description says so.
- ✅ **Mile time:** runners (not new runners) can enter their best recent mile in setup or Adjust. It's
  the marker every pace comes from, as a share of the mile's speed:

  | Run | Share of mile speed | 10:00 mile | 7:00 mile |
  |---|---|---|---|
  | Tempo | 85–90% | 11:07–11:46 | 7:47–8:14 |
  | Easy (under 80%) | 75% | 13:20 | 9:20 |
  | Long run | 72% | 13:53 | 9:43 |
  | Recovery | 68% | 14:42 | 10:18 |
  | Intervals | 95% | 10:32 | 7:22 |

  A new mile time resets every run's pace target; without one, paces come from the intensity setting.

### 2.7 Brand-new runners

> **Today:** Light intensity starts with 2 weeks of brisk walks (20, then 25 min), then run/walk:
> run 1 / walk 2 × 6 → … → run 15 / walk 1 × 2, then continuous easy running. No hard sessions until
> 4 weeks after that. All by feel.

✏️ **Your approach:** start with time, not distance, and grow the jog **from the end** of the session.

Example: 3 days a week (Mon / Wed / Fri), 20 minutes each.

| Day | Session |
|---|---|
| Mon | 20 min brisk walk. That's it. Then ask: how did it feel? Was there more in the tank? |
| Wed | 20 min: brisk walk, and the **last 5 min a light jog**. No speed-up needed: keep the walking pace and just do the motion of a jog. |
| Fri | 20 min: brisk walk, last 5 min a jog a touch quicker (e.g. walk 3.0 mph → jog 3.5 mph on a treadmill). |

- If they can't hold the jog for the full 5 minutes, that's fine: note how long they jogged and walk
  the rest of the 20 minutes.

**Week 1 sets the baseline:** the longest steady jog they held. Say it was 3 minutes out of the 5.

**Week 2** builds from that baseline, still 20 minutes:

| Minutes | Do |
|---|---|
| 0–10 | Brisk walk |
| 10–13 | Jog 3 min (the baseline) |
| 13–14 | Walk 1 min |
| 14–17 | Jog 3 min |
| 17–18 | Walk 1 min |
| 18–20 | Jog the rest |

Jog blocks are the length of the baseline, with 1-minute walks between them, in the second half of the session.

✅ **In the app:** exactly the week 1 and week 2 above. After each walk/jog the app asks for the
**longest steady jog**, which becomes the baseline. After that:

- The starting walk is 10 minutes in week 2, 5 minutes in weeks 3–4, then none.
- Jog blocks grow each week they're held (+1 min at first, about 25% once they're longer: 3, 4, 5, 6,
  8, 10, 13, 16, 20). If a block wasn't held, the next week repeats what they managed.
- Recovery weeks repeat the week before.
- Once they jog the whole 20 minutes, they move on to continuous easy running, with no tempo or
  intervals for another 4 weeks. Everything is by feel, with no paces.

---

## 3. Weight training

### 3.1 Weekly structure (splits)

> **Today:**
>
> | Lifting days | Split |
> |---|---|
> | 1 | Full body |
> | 2 | Full body A / B |
> | 3 | Upper / Lower / Full (beginners: Full × 3) |
> | 4 | Upper / Lower / Upper / Lower |
> | 5 | Push / Pull / Legs / Upper / Lower |
> | 6 | Push / Pull / Legs × 2 |

✏️ **Your approach:**

| Lifting days | Your split |
|---|---|
| 1 |  |
| 2 |  |
| 3 |  |
| 4 |  |
| 5–6 |  |

### 3.1b The weekly wave

Intensity rises through the week to one peak day in the middle, then comes back down, so the week
ends recovered instead of sore going into the weekend. Same reps and the same pyramid every day; only
how heavy it goes changes.

| 5-day example | Intensity |
|---|---|
| Monday | Light: start the week easy |
| Tuesday | Heavier: a bit more weight |
| **Wednesday** | **Peak: the heaviest day, the main focus of the week** |
| Thursday | Step down: recover from the peak |
| Friday | Light again, back near Monday's level |

The number of days varies by person; the idea is the same: build slowly to a mid-week peak, then taper.

✅ **In the app:** each lifting day's pyramid tops out at a share of the lift's top weight: light 80%,
building 90%, peak 100% (a single, focus lift only), step-down 85%. The workout that trains the focus
lift is placed mid-week (the later middle day for an even number). Recovery weeks stay light.

**The peak lift rotates.** Don't peak the same lift every week. Run a ~3-week rotation of focus lifts,
e.g. week 1 peaks the press (dumbbell or bench), week 2 the squat, week 3 the deadlift, then around
again with new variations (e.g. back squat instead of front).

**The user picks their split.** Instead of asking what they want to get stronger at, ask how they
like to split their lifting: full body every day, push / pull / legs, or one muscle group a day.

✅ **In the app:** setup and Adjust ask "How do you want to split your lifting?", and show the week it
gives (e.g. "5 lifting days a week: Chest Day · Back Day · Leg Day · Shoulder Day · Arm Day"):

| Lifting days | Full body every day | Push / Pull / Legs | One muscle group a day |
|---|---|---|---|
| 1 | Full body | Full body | Full body |
| 2 | Full body A / B | Push & Legs / Pull & Legs | Upper / Lower |
| 3 | Full body A / B / C | Push / Pull / Legs | Chest & Triceps / Back & Biceps / Legs & Shoulders |
| 4 | A / B / C / A | Push / Pull / Legs / Push B | Chest / Back / Legs / Shoulders & Arms |
| 5 | A / B / C / A / B | Push / Pull / Legs / Push B / Pull B | Chest / Back / Legs / Shoulders / Arms |
| 6 | A / B / C × 2 | Push / Pull / Legs × 2 | Chest / Back / Legs / Shoulders / Arms / Legs B |

"Let Altiro choose" (the default) keeps the split in the table above. The peak lift still rotates press
→ squat → deadlift, so the peak lands on Chest (or Push), Leg, or Back (or Pull) day.

**Arm and shoulder work.** Arm Day pairs curls with triceps work; curls rotate through bicep, preacher,
hammer and concentration curls, and triceps through pushdowns, overhead extensions, skull crushers and
dips. Shoulder Day is a shoulder press, lateral raises, rear-delt raises (or reverse flys / face pulls)
and front raises (or upright rows). Push days add lateral raises and pull days add curls. Each move has a
dumbbell, kettlebell and bodyweight option for home training.

**Light days don't go to a single.** They top out around 80–90% with sets of 5:

| Light-day pyramid | Sets |
|---|---|
| Warm-up | 3 × 10 |
| Working 10s | 3–4 × 10 |
| Working 5s (top ≈ 80–90%) | 3 × 5 |
| Taper down | 2 × 5 |
| Finish | 2 × 10 |

### 3.2 Exercise selection

> **Today:** Each workout is built from movement patterns (squat, hinge, lunge, horizontal/vertical
> push & pull, arms, core, calves) with options for full gym, kettlebells, dumbbells at home, or
> bodyweight only. Beginners don't get technical lifts (pull-ups, front squats, push press…).
> Main lifts stay the same for a 4-week block; smaller lifts rotate weekly.

✏️ **Your approach:** (must-have lifts, lifts you never program, how often to rotate)

- **Dumbbells over barbells, when there's a choice.** They work both sides of the body evenly and
  build the small stabilizer muscles, which later carry over to the barbell lifts.
- Always include:
- Never include:
- Beginner-friendly swaps:

### 3.3 Sets, reps and intensity

> **Today:** 3–4 sets (beginner −1, advanced +1 on main lifts), a fixed rep target per lift
> (6–15). No rep ranges, RPE/RIR, or %-of-max.

✏️ **Your approach:**

**The pyramid.** Climb in weight with clean sets of 10, switch to 5s when 10 would get ugly, touch a
single "max of the day", then work back down. Example on the dumbbell press:

| Stage | Sets | Example | ≈ % of the day's top |
|---|---|---|---|
| Warm-up | 3 × 10 | 45, 50, 55 lb | 45 · 50 · 55% |
| Working 10s | 3 × 10 | 60, 70, 80 lb | 60 · 70 · 80% |
| Heavy 5s | 3 × 5 | 85, 90, 95 lb | 85 · 90 · 95% |
| Top single | 1 × 1 | 100 lb | 100% (max of the day, not a true 1-rep max) |
| Back down, 5s | 2 × 5 | 90, 80 lb | 90 · 80% |
| Back down, 10s | 4 × 10 | 70, 60, 50, 40 lb | 70 · 60 · 50 · 40% (5s instead of 10 if needed) |

The rules that make it work:

- **Drop to 5 when 10 would get ugly.** If the last rep of a set of 10 looks like it'll be a grind, or
  might not happen, that set becomes a set of 5, and so does everything heavier.
- **Single when 5 isn't there.** When a set of 5 isn't possible, do one clean rep. That is the top of
  the day.
- **The top moves with the person.** It depends on how rested or tired they are that week. The
  exact weight matters much less than completing the sets.
- **Coming back down**, go back to 10s as soon as 10 clean reps are possible again.

✅ **In the app:** the main (first) lift of every lifting workout is a pyramid; the other lifts are
straight sets, and a workout is 4 lifts at most. The ladder is built from the lift's own numbers (a set
of 80 × 10 gives a top single of about 100, exactly the ladder above). During the workout, **Switch to
5s** turns the rest of the climb into 5s, and **Top single now** makes the next set the single and
lays out the way back down from it. Beginners climb to the heavy 5s but don't single yet. Bodyweight
plans have no pyramid.

- Main lifts:
- Accessories:
- Notes:

### 3.4 Progression

> **Today:** +5 lb when every rep is hit and the workout wasn't rated "hard". Users can also set
> their own weight and reps per lift (My Lifts).

✏️ **Your approach:** (how much to add, upper vs. lower body, what to do after a missed session or stall)

- Progress comes from building volume over time; the pyramid sets its own top weight each day.
- ✅ **In the app:** a pyramid lift moves up when a logged set of 5 or more beats its best (e.g. hitting
  the peak day's heavy 5s), never on a session rated hard. The top single is the day's number, not
  something to build on. Other lifts go up 5 lb when every rep is hit.

### 3.5 Deloads for lifting

> **Today:** In the recovery week (every 4th), each lift drops one set; weights stay the same.

✏️ **Your approach:**

---

## 4. Running + lifting together

This is where your philosophy really shows — how the two are combined.

### 4.1 How the week is split

> **Today:** The Running ↔ Weights slider splits training days 100 / 70 / 50 / 30 / 0% running.
> The user's goal breaks a tie on an even split.

✏️ **Your approach:** running and lifting go hand in hand, and running fits well after any lifting
session. How much running is up to the user. A favorite: lift, then a **20–30 minute easy jog**
right after.

✅ **In the app:** in a plan with both, lifting days are paired with an optional easy 20–30 minute jog.
It's left off the peak lifting day, the day before a hard run or the long run, and for new runners.

### 4.2 Scheduling rules

> **Today:**
> - Long run on the weekend (Sunday preferred)
> - Hard days never back to back
> - No heavy leg day right before a hard run
> - Same muscle group never two days in a row

✏️ **Your approach:** (tick or rewrite)

- [ ] "Hard days hard, easy days easy" — pair heavy lifting with hard runs on the same day
- [ ] Keep leg days at least ___ days from the long run
- [ ] Lift before / after running on the same day:
- [ ] Other rules:

### 4.3 Balancing load as training builds

> **Today:** Running volume and lifting are progressed separately.

✏️ **Your approach:** (e.g. "cut lifting volume as mileage peaks", "maintenance lifting during race blocks")

### 4.4 Mobility, core and extras

> **Today:** Each day gets a short optional add-on — foam roll after the long run, hip activation
> after hard runs, core or mobility after easy runs and lifts.

✏️ **Your approach:**

---

## 5. Adjusting to the person

> **Today:** Level (beginner / intermediate / advanced), intensity (light / moderate / high),
> current weekly miles, equipment, and training days shape the plan. Feedback saying the plan is
> "too hard" or "too easy" offers to adjust it.

✏️ **Your approach:** (anything that should change the plan — age, injury history, missed workouts,
how workouts felt, sleep/stress…)

- After a missed workout:
- After a workout rated "too hard":
- Age / life-stage considerations:
- Other:

---

## 6. Voice and coaching style

How the app talks to people in workout descriptions, tips and messages.

> **Today:** Short, friendly and practical ("Easy, conversational", "Finishing matters more than speed").

✏️ **Your approach:** (tone, phrases you use, words to avoid)

---

## 7. Non-negotiables

Anything every plan must always — or must never — do.

✏️ **Always:**

- Start lighter than you think and build up.
- Keep every rep clean. When a set of 10 would get ugly, it becomes a set of 5.

✏️ **Never:**

-

---

## 8. Anything else

✏️

---

## 9. Workout-building decisions (questionnaire, October 2026)

Answers from the 38-question workout questionnaire. **Round 1** is how the plan builds each workout;
**Round 2** adds the new setup and Adjust questions. Round 1 is in the app (October 2026).

### Round 1: how each workout is built

- **Never:** a behind-the-neck version of any exercise; telling anyone to add weight to a bodyweight
  exercise (pull-ups, dips, push-ups stay bodyweight; they progress by reps).
- **Arms last, on every split.** Push days end with triceps, pull days with biceps, upper and full-body
  days with arms; the one-muscle-a-day split keeps its own Arm Day (biceps and triceps).
- **Core after all the weights**, as the very last exercise of every lifting workout. The separate
  Core Activation add-on stays only on days without lifting.
- **Warm-up:** a 5-minute general warm-up before lifting, and light warm-up sets of the main lift (the
  pyramid's warm-up 10s).
- **How hard:** stop each set with 1–2 clean reps left. If rep 10 isn't as clean as rep 1, drop to sets
  of 5; if rep 5 isn't, that's the single for the day.
- **Weight steps:** beginners +2.5 lb upper body, +5 lb legs; they can always stay at the same weight.
- **Machines first for beginners in a gym** on the big lifts (chest press, leg press, assisted pull-up,
  assisted dip, shoulder press) for the first 4 weeks; then the plan moves to the free-weight version,
  and they can stay on the machine.
- **The main lift changes every session** its body part leads (e.g. bench press, then dumbbell press,
  then incline press); the user can keep a lift they like.
- **Focus rotation by default: Chest, Back, Legs.** Shoulders get a supporting exercise every workout
  but aren't a focus unless the user picks them. Every split rotates which lift leads.
- **Exercises per workout by length:** 20 min 3 · 30 min 4 · 45 min 5 · 60 min 6–7 · longer: 8 suggested
  and the user can add more. Until users pick a length (Round 2): beginner 4, intermediate 5, advanced 6.
- **Coaching message for every session**, following the week's wave:
  - 3 lifting days: light, peak, easy · 4: light, build, peak, easy · 5 or more: light, build, peak,
    easy, recovery.
  - Light: "Welcome back. Today is lighter, to get back into the rhythm."
  - Build: "Keep your form smooth and move the weight a little faster, under control."
  - Peak: "Peak of the week: bring it up a notch. If rep 10 isn't as clean as rep 1, drop to 5s; if
    rep 5 isn't, that's your single. Controlled, but turn it up."
  - Easy: "Nice and easy: same reps, lighter weight."
  - Recovery (last day, 5+ days): mobility and stretching are the main part of the workout.
- **Rest between sets:** main lift 2–3 min, other exercises 60–90 sec by default; users can change both.
- **Barbell squats lead:** a back squat and a front squat are never in the same workout. Both are only
  ever the main lift; a later squat is a leg press, goblet squat or similar.
- **Back work at home:** pull-ups and chin-ups, and rows with the user's dumbbells or kettlebells.
  Beginners not yet doing pull-ups get an easier back move.
- **Settled after the sample weeks:** leg days end with calves and core, no arms; beginners keep 4 lifts
  (shoulders come in at intermediate); a peak lift can repeat its variation; the recovery day is the main
  lift, the next one, the last one and core, all lighter; in kg beginners go up 1 kg upper body, 2.5 kg
  legs, everyone else 2.5 kg.

### Round 2: new setup and Adjust questions

- **Lifting goal** (lifters only): Get stronger (5–8 reps) / Build muscle (8–12) / Fitness or weight
  loss (12–15). The main lift keeps its pyramid; the goal sets the reps of the other exercises.
- **Workout length:** 20 / 30 / 45 / 60 minutes (sets the number of exercises above). After each light
  week, ask: add time or an exercise, or keep going as planned.
- **Injuries:** a collapsible checklist (knees, lower back, hips, ankles, shoulders, wrists, elbows,
  neck) with a short note; exercises that load those areas are left out.
- **Home equipment:** bench, pull-up bar, resistance bands, and how heavy their dumbbells or kettlebells go.
- **Age 50+ on light intensity:** lighter starting weights, more mobility and warm-up, no jumping or
  explosive moves. Moderate or high intensity start as picked.
- **Focus:** users pick the focus muscles (chest, back, legs, shoulders, arms, glutes) and their order,
  in setup and in Adjust, and can choose the day's primary lift.
- **Core day** as one of the days in the one-muscle-a-day split.
- **The last day for 5+ day lifters:** the user chooses mobility only, or light lifting with mobility.
- **The light week:** every 4th week by default. On a light week's Monday: "Keep it" or "Move it to
  next week"; also in Adjust any time. Users can turn it off.
- **Cardio:** in Adjust, cardio on the same days as lifting or on separate days. On lifting days with
  cardio, a collapsible cardio card: treadmill run or walk, bike (road or stationary), stair stepper, elliptical,
  rowing machine, outdoor run or walk, jump rope, or their own. The easy jog after lifting becomes one of
  these, added with a tap.
- **Supersets:** suggested, never built in; the user decides.
