# wrk

**A training app for people who lift *and* ride.** Push/pull/legs on a queue instead of a calendar, cycling built around your leg days, calories that adapt to your real numbers. It runs as an installable iPhone web app, and all your data stays on your phone.

**[Open the app →](https://alekangelov.github.io/wrk/)** · Safari on iPhone → Share → *Add to Home Screen*

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/today.png" width="230" alt="Today screen: week strip, weekly score ring with an 8-week streak, next session with target weights"><br><sub><b>Today</b>: what's next, at a glance</sub></td>
    <td align="center"><img src="docs/screenshots/workout.png" width="230" alt="Workout screen: bench press set table with prefilled targets, reps-in-reserve picker, plates per side and rest timer"><br><sub><b>Train</b>: targets prefilled, rest timer, RIR</sub></td>
    <td align="center"><img src="docs/screenshots/intervals.png" width="230" alt="Interval timer: VO2 5×4 work segment countdown with zone target and segment list"><br><sub><b>Ride</b>: key-ride interval timer</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/stats.png" width="230" alt="Stats overview: weekly review with a suggestion, goals with projections"><br><sub><b>Stats</b>: weekly review and goals</sub></td>
    <td align="center"><img src="docs/screenshots/trophies.png" width="230" alt="Trophies: weekly score history bar chart, streak, unlocked milestones"><br><sub><b>Trophies</b>: score, streak, milestones</sub></td>
    <td align="center"><img src="docs/screenshots/log.png" width="230" alt="Log screen: weight, calories, protein and ride tiles with progress toward targets"><br><sub><b>Log</b>: one tap per thing</sub></td>
  </tr>
</table>

## Why

Most plans are written as *Monday: Push, Tuesday: Pull…*. Miss a day and the week falls apart. wrk drops the calendar:

- **Lifting is a queue.** Push 1 → Pull 1 → Legs → Push 2 → Pull 2 → repeat. Whenever you train, you do the next one. Nothing to reschedule.
- **Cycling is weekly targets plus rules.** Hit your Z2 hours and key ride(s) whenever suits you. The app suggests today's ride and keeps intervals at least 48 h away from leg day.
- **Calories follow your actual data.** Daily burn (TDEE) is calculated from what you eat and your smoothed weight trend, not from a formula or a watch.

## Features

### Lifting
- **Automatic progression** for each exercise: double progression for rep ranges, linear for fixed reps. The weight goes up once you've earned it.
- **RIR per set** (reps in reserve), one tap. Easy sets add load sooner, grinders hold one more session, and repeated failure triggers an early deload.
- **Stall detection:** three sessions with no progress → −10% deload. **Cut mode** holds the load instead of pushing it.
- **PR detection** (estimated 1RM and rep PRs) with a badge on the set and a finish summary.
- **Warm-up sets** and a **plate calculator** (plates per side) for every barbell lift.
- **Rest timer** that runs through supersets, floats above the tab bar and survives reloads. The screen stays awake during a workout.
- **kg or lb per exercise**, converting history and step sizes.
- **Swap an exercise** for today only, and edit sessions, the queue and exercises in the app.

### Riding
- **Ride of the day:** key ride, Z2 or an easy spin, based on hours since Legs, whether you're lifting today and how far behind you are on weekly Z2.
- **Interval timer** for tempo 3×12 and VO2 5×4, plus steady Z2/easy rides: big countdown, zone targets, beeps, ±30 s and skip. It keeps time correctly through screen locks and reloads, and logs the ride when you finish.

### Nutrition and body
- **Smoothed weight trend** and **adaptive TDEE**, with calorie and macro targets for cut, maintain or bulk. Key-ride days get extra carbs.
- **Saved meals:** one tap adds calories and protein together.
- **Goals** for body weight and lift estimated 1RMs, with *"on pace for 11 Feb"* projections.

### Staying on it
- **Weekly score (0–100)** made up of lifts, Z2, key rides, protein days and weigh-ins, with a projection for the current week.
- **Week streaks** (70+ points) that rest days can never break.
- **Milestones and a trophy wall:** plate clubs, estimated-1RM tiers, PR counts, Z2 hours, streaks and body-weight goals.
- **Weekly review** with one concrete suggestion, e.g. *"OHP and Row stalled, take a deload week"*.

### Practical
- **First-run setup:** units, body weight, phase, starting weights, riding targets.
- **iOS Shortcuts links** (`#/add?weight=81.2&ride=75&type=z2`) for quick logging.
- **Backups:** JSON export and import through the share sheet, plus a reminder when the last backup is getting old.
- **Offline-first PWA** with transitions, count-up numbers, charts that draw in, and support for *Reduce Motion*.

## How it's built

| | |
|---|---|
| App | React 19 · TypeScript (strict) · Vite |
| Storage | IndexedDB via Dexie, on-device only |
| Offline / install | vite-plugin-pwa (Workbox) |
| Tests | Vitest. All training logic is pure functions in `src/domain/` with 250+ tests |
| Deploy | GitHub Actions → GitHub Pages on every push to `main` |

```
src/
  domain/    pure logic: progression, PRs, queue, rides, intervals, nutrition, goals, score, milestones
  db/        Dexie schema, seed program, repository, backup
  screens/   Today, Train, Log, Stats, Settings, Onboarding, interval timer
  ui/        design tokens, components, charts, motion
```

## Development

```bash
bun install
bun run dev        # http://localhost:5173/wrk/
bun run test       # vitest
bun run build      # typecheck + production build
```

## Privacy

No accounts, no servers, no analytics. Everything lives in your browser's IndexedDB on your device. Export a backup now and then from **Settings → Backup & data**.
