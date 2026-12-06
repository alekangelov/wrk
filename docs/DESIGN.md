# Design language: "Iron · Mono"

Build UI in this exact style. Dark, monochrome, iOS-native feel, data-first, quietly animated. It should feel like a precise instrument, not a toy.

Source of truth for values: `src/ui/app.css` (tokens + motion keyframes).

## Identity
- Near-black canvas, one accent: **white**. No brand colour, no gradients, no glow, no emoji, no glassmorphism on cards.
- Native iOS feel: system font, iOS segmented controls and switches, a floating glass tab bar, grouped settings lists.
- Numbers are the hero: big, bold, tabular figures. Labels are small, uppercase, muted.
- Calm and confident copy: short, direct, motivating, never cheesy. "Strong week", "Hold · grind", "On pace for 11 Feb".

## Tokens
```css
--bg: #0b0c0e;            /* page */
--surface: #151619;       /* cards */
--surface2: #222328;      /* fields, chips, inactive tracks */
--surface3: #2c2e34;      /* inactive bars, ring tracks */
--edge: rgba(255,255,255,.07);   /* 1px card border */
--line: #23252a;          /* dividers, chart grid */
--line-strong: #3a3d44;   /* focus border, outlines */
--text: #f3f4f6;
--muted: #8e9199;         /* ≥4.5:1 on surface */
--accent: #f2f2f2;        /* the only accent: primary buttons, active states, chart lines */
--accent-ink: #0b0c0e;    /* text on accent */
--warn: #ffc560; --warn-bg: #3a2a10;   /* the only semantic colour: amber warnings */
--danger: #ff6b6b;
--radius: 22px;  /* cards */   --field-r: 12px;  /* inputs */   --pill: 999px; /* buttons, chips */
--font: -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif;
--font-display: -apple-system, BlinkMacSystemFont, "SF Pro Display", system-ui, sans-serif;
--ease-out: cubic-bezier(.23, 1, .32, 1);      /* everything that appears / responds */
--ease-drawer: cubic-bezier(.32, .72, 0, 1);   /* things that slide: screens, tab lens, thumbs, sheets */
```
One grey family only. One radius scale only: pill / 22 / 12.

## Typography
- Titles: display font, 30–34px, weight 800, letter-spacing −0.02 to −0.025em, line-height 1.05, `text-wrap: balance`.
- Hero numbers: 28–56px, weight 700–800, `font-variant-numeric: tabular-nums`, letter-spacing −0.02em. Units sit beside them small and muted ("81.9 kg").
- Eyebrows and labels: 11–12px, weight 600, uppercase, letter-spacing 0.05–0.06em, muted.
- Body 15–16px; secondary 13px muted. `-webkit-font-smoothing: antialiased`.
- Non-breaking space between number and unit.

## Layout
- Mobile-first, max-width 560px, 16px side padding, 14px gap between cards.
- Safe areas via `env(safe-area-inset-*)`. Leave bottom padding for the floating tab bar.
- **Card:** surface bg, 1px `--edge` border, radius 22, padding 16–18. Depth comes from the shadow `inset 0 1px 0 rgba(255,255,255,.03), 0 8px 24px rgba(0,0,0,.35)`, never from borders.
- **Grouped lists** (iOS Settings style): rows of at least 52px, label left, value or control right, 1px `--line` dividers, chevron on links. Section caption above, muted footnote below.
- **Tiles:** 2-column grid, eyebrow top-left, icon top-right (muted), big value at the bottom, optional thin progress bar.
- Avoid boxes inside boxes (cards inside cards). Keep secondary actions as quiet text buttons.

## Components
- **Primary button:** white pill, dark text, 52px tall, 17px semibold. Secondary: `--surface2` pill. Ghost: text only. Danger: `rgba(255,107,107,.12)` background with red text.
- **Segmented control** (iOS): 36px track `rgba(118,118,128,.24)`, 2px padding, pill. A **sliding thumb** (`#5b5d63`, soft double shadow) moves under the labels; labels are 13px, the selected one semibold.
- **Switch:** iOS 51×31. On = white track with a dark knob.
- **Tab bar:** floating capsule, 62px tall, inset 21px from the sides, above the home indicator. `rgba(42,44,48,.62)` with `backdrop-filter: blur(30px) saturate(190%)` and a 0.5px white/10% border. This is the **only glass in the app**. A **lens** (white/11%, radius 27) glides behind the active tab. Labels 10px semibold.
- **Inputs:** `--surface2`, radius 12, 44px tall, font size of at least 17px (stops iOS zooming in), `inputmode="decimal"` or `"numeric"`, centred tabular numbers. Big entry fields: 56px numerals with a muted unit.
- **Chips and tags:** pill, 12px semibold, `--surface2`. Solid variant: white with dark text. Superset tags ("A1"): small white rounded rectangles.
- **Rings:** 6–7px stroke, `--surface2` track, white progress with round caps, value in the centre.
- **Charts:** minimal. Grid lines in `--line`, 11px muted tabular axis labels on the right, a 2.5px white line, an endpoint dot (white fill, surface-coloured stroke), dashed muted target lines, muted bars with the current period in white.
- **Icons:** Lucide only (`lucide-react`), 20–25px, stroke 1.8–2, inherit `currentColor`. Never emoji.
- **Warnings:** amber text or amber chip. Never red/green as the only signal; pair colour with text.

## Motion
Principles: transform and opacity only, never `transition: all`. Ease-out for anything appearing or responding, the drawer curve for anything sliding. Fast (under 500ms), interruptible, and nothing moves on every keystroke.

| What | How |
|---|---|
| Press | `:active { transform: scale(.97) }`, 160ms ease-out (icon buttons .94). No tap highlight (`-webkit-tap-highlight-color: transparent`, `touch-action: manipulation`). |
| Tab switch | Screen fades in 220ms. Its blocks **rise** with a stagger: `translateY(14px) scale(.985)`, opacity 0 → none, 460ms ease-out, +40ms per child, capped at ~280ms. |
| Drill down / back | Slide 28px from the right (push, 340ms drawer curve) or from the left (pop, 300ms) with a fade. Only within the same tab; tab changes always fade. |
| Tab lens / segmented thumb | `translateX(index × 100%)`. Lens 460ms, thumb 340ms, drawer curve. |
| Numbers | Count up from 0 (or from the previous value) over 700ms with cubic ease-out (`1-(1-p)^3`), using requestAnimationFrame. See `useCountUp` / `CountUp` in `src/ui/kit.tsx`. |
| Rings | Sweep to their value over 900ms with the same easing. |
| Progress bars | `scaleX(0 → 1)` from the left, 800ms ease-out, 120ms delay. |
| Line charts | Stroke draws itself: `pathLength=1`, `stroke-dasharray: 1`, `stroke-dashoffset` 1 → 0, 1000ms, 150ms delay. |
| Bar charts | `scaleY(0 → 1)` from the bottom (`transform-box: fill-box`), 600ms, staggered 12–40ms per bar. |
| Dots, badges, unlocks | **pop**: scale .6 → 1.12 → 1 with opacity, 380–420ms. Week-strip dots stagger 40ms per day. |
| Confirm (checkbox tick) | The check path draws (dashoffset 24 → 0, 260ms) and the box **bumps** (1 → 1.12 → 1). |
| Sheets and timers | Rise from below (`translateY(100% + 40px)` → 0), 420ms drawer curve. A finished state pulses twice (scale 1.06). |
| Active tab icon | A single bump, 360ms. |

Rules that matter:
- Use `animation-fill-mode: backwards`, **never `both`/`forwards`, on anything that has fixed-position descendants.** A transform left on an ancestor (even `matrix(1,0,0,1,0,0)`) breaks `position: fixed` for everything inside it.
- `@media (prefers-reduced-motion: reduce)`: turn all animations off and transitions to 0ms, and render count-ups at their final value immediately.
- Motion is never the only feedback; there's always a static state change too.

## Don'ts
- No colourful glows or blob backgrounds; they read as AI slop.
- No glass on content cards (glass belongs to the tab bar only).
- No lime, purple or neon accents. White is the accent.
- No play icons on buttons, no hand-drawn icons, no emoji.
- No mixed radii, mixed grey families or more than one accent.
- No touch targets under 44px for anything primary.
- No `transition: all`, and no width/height/top/left animation.
