# wrk — design spec

Date: 2026-12-06
Status: draft, awaiting review

## 1. What it is

A personal workout tracker PWA for one user (iPhone, installed to the home screen) who lifts on a
push/pull/legs split and rides a bike. It replaces a day-of-the-week plan with:

- a **lifting queue** (next session in a rotation, never tied to a weekday),
- **cycling as weekly targets plus rules** (with a suggested ride for today),
- **per-exercise progression** (double progression, stall detection, cut mode),
- **adaptive calorie targets** (TDEE back-calculated from intake + weight trend).

No accounts, no backend. All data lives on the phone.

## 2. Architecture

```
GitHub repo (public, code only)
   └─ push to main → GitHub Actions → build → GitHub Pages (static HTTPS site)

iPhone
   └─ Safari → Add to Home Screen → standalone PWA
        ├─ Service worker: caches the app shell → works offline
        └─ IndexedDB (via Dexie): ALL user data
             └─ JSON export/import for backups (Files app / share sheet)
```

### Stack

| Concern | Choice | Why |
|---|---|---|
| Build | Vite + TypeScript | Fast, static output, trivial to host on Pages |
| UI | React | Familiar, large ecosystem |
| Styling | Plain CSS with design tokens (CSS custom properties) | Matches the mockup 1:1, no framework weight |
| Storage | IndexedDB via Dexie | Structured, indexed, async, large quota; Dexie gives schema versions + migrations |
| Offline / install | vite-plugin-pwa (Workbox) | Generates manifest + service worker |
| Routing | Hash-based router (4 tabs + sub-screens) | Works on GitHub Pages without server rewrites |
| Tests | Vitest | Domain logic is pure TS and fully unit-tested |
| Deploy | GitHub Actions → GitHub Pages | Push to `main` = live |

### Where data is saved

- **IndexedDB on the phone**, inside the installed PWA's own storage container. Note: on iOS the
  home-screen app's storage is separate from Safari's, so data entered in a Safari tab does not
  appear in the installed app. The app should only be used from the home screen.
- On first launch the app calls `navigator.storage.persist()` to request persistent storage.
- Nothing is ever sent to GitHub or any server. The repo contains only code and the seed program.
- **Backups:** Settings → Export writes a single JSON file (all tables + schema version) via the
  share sheet, so it can be saved to Files/iCloud Drive. Import restores it (replace-all, with
  confirmation). The app shows "last backup N days ago" in Settings and nudges after 14 days.

### Code layout

```
src/
  domain/        pure functions, no DOM, no DB — fully unit-tested
    progression.ts   next target load/reps per exercise, stall detection, cut mode
    e1rm.ts          Epley e1RM
    queue.ts         rotation pointer, advance/skip/swap
    rides.ts         weekly ride targets, today's suggested ride, key-ride rules
    nutrition.ts     weight EMA trend, adaptive TDEE, calorie/macro targets, day carb shifting
    volume.ts        hard sets per muscle over last 7 days
    week.ts          week boundaries (Mon–Sun, local time)
  db/
    schema.ts        Dexie schema + versions/migrations
    seed.ts          the user's current program as initial templates
    repo.ts          typed read/write helpers used by UI
    backup.ts        export/import JSON
  ui/
    tokens.css       design tokens (Iron · Mono)
    components/      Card, Button, Chip, Segmented, TabBar, SetRow, RestTimer, NumberField, Chart…
    screens/         Today, Workout, Progress, Log, Settings (+ editors)
  app.tsx, router.ts, main.tsx
```

Rule: screens never compute training logic themselves. They read from `db/repo`, call `domain/*`,
and render.

## 3. Data model (IndexedDB tables)

```ts
Exercise        { id, name, muscle: Muscle[], kind: 'barbell'|'dumbbell'|'cable'|'machine'|'bodyweight-loaded'|'bodyweight',
                  increment: number /* kg */, progression: 'double'|'fixed', archived: boolean }

SessionTemplate { id, name /* "Push 1" */, items: TemplateItem[], estMinutes?: number }
TemplateItem    { exerciseId, sets, repMin, repMax, restSec, group?: string /* "A" for superset A1/A2 */,
                  order, cutPriority?: 1|2|3 /* drop order when over time */ }

Queue           { id: 'main', order: templateId[], pointer: number }

Workout         { id, templateId, startedAt, endedAt?, bodyweightKg?, notes? }
SetLog          { id, workoutId, exerciseId, setIndex, weightKg, reps, rir?: number, done: boolean, at }

Ride            { id, date, type: 'z2'|'easy'|'tempo'|'vo2'|'other', minutes, avgPower?, avgHr?, rpe?, notes? }

DayLog          { date /* YYYY-MM-DD, primary key */, weightKg?, kcal?, proteinG? }

Settings        { id: 'main',
                  phase: { mode: 'cut'|'maintain'|'bulk', startDate, targetRatePctPerWeek },
                  rideTargets: { z2MinutesPerWeek, keyRidesPerWeek, offDaysPerWeek },
                  keyRideMinHoursAfterLegs: 48, lastKeyRideType: 'tempo'|'vo2',
                  sessionCapMinutes: 50, proteinGPerKg, fatGPerKg, lastBackupAt? }
```

## 4. Domain rules

### Lifting queue
- Rotation `Push 1 → Pull 1 → Legs → Push 2 → Pull 2 → repeat`.
- Today screen shows `order[pointer]`. Finishing a workout advances the pointer.
- User can **skip** (advance without logging) or **pick any session** (does not move pointer unless
  it is the current one).

### Progression (per exercise, from its last logged workout)
- **Double progression:** all working sets hit `repMax` → next time `+increment`, reps reset to
  `repMin`. Otherwise same weight, aim for +1 rep somewhere.
- **Fixed reps (e.g. 4×5):** all sets hit target → `+increment`; else same weight.
- **Stall:** 3 consecutive exposures with no load increase and no total-rep increase → flag; suggest
  −10% and rebuild.
- **Cut mode** (`phase.mode === 'cut'`): no push to add load; holding = success. Warn only when reps
  drop on ≥2 exercises across 2 consecutive workouts.
- Pre-fill: each set row is pre-filled with the suggested weight/reps; tapping the tick logs it.
- e1RM (Epley `w × (1 + reps/30)`) per exercise per workout, best set, for charts. For
  `bodyweight-loaded`, uses bodyweight + added load.

### Rides
- Weekly targets (defaults): Z2 360 min, 1 key ride, 1 full off day.
- Key ride type alternates tempo (3×12) / VO2 (5×4) by last completed, not by week number.
- Today's suggestion, in order:
  1. Hours since last Legs < 48 → no key ride; suggest Z2 or easy.
  2. Lifting today → Z2/easy only.
  3. Key ride not done this week and legs fresh and not lifting → suggest key ride.
  4. Z2 behind weekly pace → longer Z2.
  5. Next in queue is Legs and key ride not done → warn "do key ride first".
- Suggestions are advisory; the user logs whatever they actually rode.

### Nutrition
- Weight trend: EMA, α = 0.1 over daily weigh-ins; missing days skipped.
- TDEE estimate: over the last 21 days (min 14 with data),
  `TDEE ≈ avg(kcal) − (Δtrend_kg × 7700) / days`. Before enough data: `trendWeight × 33` kcal as
  a placeholder, labelled "estimate".
- Target: cut −400 kcal (clamped so rate ≤ 1%/wk), maintain 0, bulk +250.
- Macros: protein `proteinGPerKg × trendWeight` (default 2.0), fat 0.7 g/kg, carbs = rest.
- Day carb shifting (display only): key ride / long Z2 day +250 kcal, off day −250, weekly total
  unchanged.
- Guardrail: on a cut, losing > 1%/wk or the strength warning firing → suggest +150 kcal.

## 5. Screens

Design reference: `design/options.html` (Iron · Mono). Bottom tab bar: **Today · Train · Progress · Log**.
Settings is reached from a gear button on the Today header.

- **Today:** next session card (Start), suggested ride card (Log ride), this-week card
  (Z2 bar, key ride status, lifts count, trend weight, kcal target).
- **Train / Workout:** current exercise with set rows (prev, kg, reps, tick), rest timer
  (auto-starts on tick, ±15 s, skip, vibrates via `navigator.vibrate` where supported, otherwise
  visual + sound), up-next list, superset tags, finish workout. Add/remove a set, swap an exercise
  for this workout only, add notes. When not in a workout: list of sessions to start (queue order).
- **Progress:** segmented Lifts / Rides / Body.
  Lifts: e1RM chart per exercise + list with trend and stall flags.
  Rides: weekly Z2 minutes bars, key-ride history.
  Body: weight trend + raw points, TDEE estimate, intake vs target.
- **Log:** today's DayLog (weight, kcal, protein) with quick-add presets, plus "log a ride".
  Missing days stay blank.
- **Settings:** see §6.

## 6. Settings and the program editor

Everything about the program is editable in the app. The seed program is only the starting state.

- **Sessions:** list of session templates → tap to edit:
  - rename; add exercise (pick existing or create new); remove; drag to reorder;
  - per item: sets, rep min/max, rest seconds, superset group (none/A/B/C…), cut priority;
  - duplicate a session; delete a session (blocked if in the queue).
- **Queue:** reorder sessions in the rotation, add/remove sessions, set which one is next.
- **Exercises:** library list → edit name, muscles, kind, increment, progression type; archive
  (history is kept, it just disappears from pickers).
- **Cycling:** weekly Z2 minutes target, key rides per week, min hours between Legs and key ride,
  next key ride type.
- **Nutrition:** phase (cut/maintain/bulk + start date), protein g/kg, fat g/kg.
- **Data:** export JSON, import JSON, last backup date, storage-persisted status, wipe all data
  (double confirmation).

Edits to a template affect future workouts only; past `SetLog`s reference `exerciseId` and keep
their own numbers.

## 7. Design rules (from the polish pass)

Iron · Mono tokens; system font (SF) with tabular numbers; glass only on the floating tab bar;
radius scale pill / 22 card / 12 field; inputs ≥ 17 px, 44 px tall, `inputmode` decimal/numeric;
press feedback `scale(.97)` 160 ms `cubic-bezier(.23,1,.32,1)`; transform/opacity-only animation;
`prefers-reduced-motion` respected; safe-area insets via `env()`; `color-scheme: dark` and
`theme-color` meta; Lucide icons only; every state designed (first run, empty, in-progress, error).

## 8. Error handling

- All writes are local and synchronous-feeling; Dexie transactions wrap multi-table writes
  (finishing a workout = SetLogs + Workout + Queue pointer in one transaction).
- An in-progress workout is saved after every set, so killing the app loses nothing; reopening
  resumes it.
- Import validates schema version and shape before replacing anything; on failure nothing changes.
- If `storage.persist()` is denied, Settings shows a warning and pushes backups harder.

## 9. Testing

- Vitest unit tests for every `domain/*` module (progression cases, stall, cut warning, queue
  advance/skip, ride suggestion matrix, EMA, TDEE back-calc, macro split, week boundaries).
- `db/backup` round-trip test (export → import → identical data) using fake-indexeddb.
- Manual check on the real iPhone for install, offline, safe areas, keyboard, timer.

## 10. Out of scope (for now)

Strava/Garmin/Health import, food database, cloud sync, multiple users, Android tuning,
notifications, Apple Watch.
