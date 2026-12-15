# Workout content in the database

Exercises and coaches' programs can live in Supabase instead of the app's code, so a new program goes live
without an app update. The app fetches them at start (and again after an hour away), keeps a copy on the
phone for offline use, and only ever sees rows marked **approved**.

- **The app's own exercises and plans don't change.** A new exercise is only used by the programs that name
  it, unless you also put it in the general rotation (`in_rotation`).
- **A program** can be used two ways (the coach decides which, with `modes`):
  - **As a lifting plan:** one more lifting split to pick in setup and in Adjust, next to "Let Altiro
    choose", "Push / Pull / Legs" and the others, labelled "Name · by Coach".
  - **As an add-on:** in Adjust → "Add a program to your training", on the days people pick, next to their
    own plan. On those days it shows as "Add-on program" on Today and in Day Detail, with Start (it then
    becomes that day's added workout) and a bin to skip the day. Its days go in turn, A, B, A... and a
    skipped day doesn't count. On add-on days the plan's own lifting leaves out the movements in
    `addon_skips` (for arm wrestling: arm and grip work), so nothing is trained twice.
- **Its days** have exactly the coach's exercises, sets and reps or hold times, in their order: no pyramid
  and no core finisher are added. Weights still start from the lifter's level and move up week by week
  like every other lift, with the plan's lighter days and every 4th week a deload (one set fewer).

## One-time setup

Supabase → SQL Editor → New query → paste all of `supabase/workout-content.sql` → Run. Safe to run again.
It makes the two tables and a public **exercise-photos** folder (Storage).

## Add an exercise

The key is the exercise's name in English. Fill in reps **or** a hold (`duration_sec`).

```sql
insert into workout_exercises
  (key, name_en, name_es, movement, substitute, equipment, sets, reps, seed_factor,
   cues_en, cues_es, photo_start, photo_end, photo_ratio, approved)
values
  ('Cupping', 'Cupping', 'Cupping', 'grip', 'Hammer Curl', '{gym}', 4, 8, 0.15,
   '{"Keep the elbow pinned","Curl the wrist up and in"}',
   '{"Codo fijo","Lleva la muñeca arriba y adentro"}',
   'https://…/exercise-photos/cupping-start.jpg', 'https://…/exercise-photos/cupping-end.jpg', 1.33,
   false);   -- true once it's checked
```

| Column | What it is |
|---|---|
| movement | the app's movement it belongs with, for swapping: `grip`, `armstrength`, `biceps`, `triceps`, `hpull`, `vpull`, `core`... |
| substitute | the exercise to do instead for someone without the equipment (any exercise key) |
| equipment | where it can be done: `gym`, `dumbbells`, `kettlebells`, `bodyweight` (several allowed) |
| seed_factor | starting weight as a share of the lifter's level weight (a wrist curl is about 0.1, a bench press 1.0) |
| duration_sec | a hold in seconds, instead of reps |
| bodyweight | true for moves with no added weight |
| min_level | `intermediate` or `advanced` to keep it from beginners |
| photo_ratio | the photos' width ÷ height (1.33 for 4:3 landscape, 0.75 for portrait) |
| in_rotation | true to also offer it in everyone's generated plans for its movement (leave false for program-only moves) |

**Photos:** Supabase → Storage → exercise-photos → Upload. Click each photo → **Copy URL**, and paste it
into `photo_start` / `photo_end`. A hold needs only `photo_start`.

The same key as one of the app's own exercises (for example `Wrist Curl`) changes only its names, cues and
photos.

## Add a program

```sql
insert into workout_programs (key, name_en, name_es, by_name, by_url, modes, addon_days, addon_skips, days, approved)
values ('arm-wrestling', 'Arm wrestling', 'Pulseo', 'Coach Name', 'https://coach.example.com',
  '{plan,addon}', 2, '{arms,biceps,armstrength,grip}', '[
  {"title_en": "Arm Wrestling A", "title_es": "Pulseo A", "minutes": 50, "legs": false, "exercises": [
    {"key": "Cupping", "sets": 4, "reps": 8},
    {"key": "Wrist Curl", "sets": 3, "reps": 15},
    {"key": "Dead Hang", "sets": 3, "duration_sec": 20, "lvl": 1}
  ]},
  {"title_en": "Arm Wrestling B", "title_es": "Pulseo B", "minutes": 45, "legs": false, "exercises": [
    {"key": "Hammer Curl", "sets": 4, "reps": 10},
    {"key": "Cupping", "sets": 3, "reps": 12}
  ]}
]', false);
```

- **key:** lowercase letters, digits and dashes.
- **modes:** `'{plan,addon}'` (both, the default), `'{plan}'` or `'{addon}'`.
- **addon_days:** as an add-on, the suggested sessions a week (picked for people at first, spread out).
- **addon_skips:** as an add-on, the movements the plan's own lifting leaves out that day, for example
  `'{arms,biceps,armstrength,grip}'`.
- **days:** up to 7, in order. Someone lifting 3 days a week on a 2-day program does A, B, A.
- **Day titles** must be new: not one of the app's own (like "Arm Day").
- **lvl** on an exercise: 1 = intermediate and up, 2 = advanced only. Leave it out for everyone.
- **legs:** true for a leg-heavy day (the plan keeps it away from hard runs).
- An exercise the app doesn't know is skipped; a day with none it knows leaves the whole program out.

## Check it, then turn it on

Fill everything in with `approved = false`, look it over, then:

```sql
update workout_exercises set approved = true where key in ('Cupping');
update workout_programs set approved = true where key = 'arm-wrestling';
```

The app picks it up at its next start, or within an hour.

## Change or take something off

Edit the row (for example `update workout_programs set days = '[…]' where key = 'arm-wrestling';`), or set
`approved = false` to take it off. Someone on a program that's taken off goes back to Altiro's own lifting
days; their choice is kept, so the program comes back for them if it's turned on again.

## See what's there

```sql
select key, name_en, approved, updated_at from workout_exercises order by key;
select key, name_en, by_name, approved, updated_at from workout_programs order by sort, key;
select workout_content();   -- exactly what the app receives
```
