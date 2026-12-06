# wrk

Personal iPhone PWA: lifting queue + cycling + nutrition + goals + gamification. React 19, TypeScript strict, Vite, Dexie (IndexedDB, on-device only), bun, Vitest. Deployed to GitHub Pages on every push to `main`.

- **Design:** all UI must follow `docs/DESIGN.md` (Iron · Mono tokens, components, motion system). Read it before touching UI.
- **Logic** lives in pure functions under `src/domain/` with tests. Screens read via `src/db/repo.ts` / `src/screens/overview.ts` and never compute training logic inline.
- **Workflow:** commit straight to `main`, no branches. Before pushing: `bunx tsc --noEmit`, `bun run test`, `bun run build`.
- **Dev:** `bun run dev` → http://localhost:5173/wrk/
