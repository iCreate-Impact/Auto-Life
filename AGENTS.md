# AGENTS.md: Auto-Life

Browser driving game. Next.js is the shell; the driving engine runs in WebGPU (WebGL2 fallback). Read `VISION.md` for product intent and `docs/PHASE*_REPORT.md` for current state.

## Hard rules (never break)

1. **Commit completed milestones, with a real description.** You may run `git commit` on the current branch at a milestone boundary. Every commit must include a descriptive message body explaining what changed and why. Do not add `Co-authored-by` trailers or any other author/attribution trailer. Do not amend, rebase, tag, or stash unless I explicitly ask.
   - Do not run `git push` until the milestone's human gate has been signed off. When a pushed milestone is authorized, push only the current branch and report the result.
   - Read-only git is fine: `git status`, `git diff`, `git log`.
   - At the end of each milestone, tell me what changed, the commit hash, and whether it is local-only or pushed.
2. **Plan first.** For any task larger than a small fix, post a short plan (files touched, approach, risks) and wait for my confirmation before writing code. An explicit standing brief authorizes work inside its stated scope and sections without a separate plan approval; stop at its human gates and stop conditions.
   - This repository has one engineer. Do not split implementation into Workstream A/B or wait for a second engineer's handoff; reconcile any stale A/B notes against the code.
3. **Never delete or overwrite files outside the task's scope.** No destructive commands (`rm -rf`, `git reset --hard`, `git clean`, force anything) without explicit approval.
4. **Do not add dependencies** without asking. Say what it is, why, and its size.
5. **Do not install global tools or edit config outside the repo.**
6. **Never put secrets in code or logs.** Use `.env.local` and keep it git-ignored.

## Stack (fixed)

- pnpm workspaces + Turborepo, TypeScript strict
- `apps/web`: Next.js App Router (shell, menus, HUD, garage)
- `packages/engine`: renderer, loop, input, audio, asset loading
- `packages/physics`: vehicle simulation (pure, shared by client and future server)
- `packages/shared`: types, constants, schemas
- Three.js `WebGPURenderer` with WebGL2 fallback; Rapier (WASM) for collisions; Zustand for the React bridge; Vitest and Playwright for tests

## Architecture rules

- The game loop never lives in React. The game route is client-only (`dynamic`, `ssr: false`).
- Physics runs on a **fixed 120 Hz timestep** in a Web Worker, decoupled from rendering, with interpolation.
- **Determinism is mandatory.** Same inputs plus same initial state must give identical output. No `Math.random`, `Date.now`, or `performance.now` inside the sim; use a seeded PRNG and tick counts.
- `packages/physics` must have **zero DOM, Three.js, or browser-only imports** so it can run on a server later.
- React HUD reads from a Zustand store updated at 10-30 Hz, never per frame.
- Input is normalized into one `InputFrame` and sent to the sim with a tick number.
- Ghosts are input replays of the deterministic sim, not position snapshots.
- Never trust client data. Design everything so the server can re-run inputs to validate.

## Commands

```
pnpm install        # install
pnpm dev            # run the web app
pnpm build          # production build
pnpm test           # unit tests (Vitest)
pnpm test:e2e       # Playwright smoke tests
pnpm lint           # lint
pnpm typecheck      # tsc --noEmit
```

Before saying a task is done, run `pnpm typecheck`, `pnpm lint`, and `pnpm test`, and report the results honestly. If something fails or you skipped it, say so.

## Code standards

- TypeScript strict; no `any` without a comment explaining why.
- Keep files under about 300 lines; small modules with typed interfaces.
- No allocations in hot paths (physics step, render loop): reuse vectors and buffers.
- Name units in identifiers or comments (`speedMs`, `torqueNm`, `dtSeconds`).
- Versioned schemas for anything persisted or shared (ghost, track data, car setup, telemetry).
- Add or update tests with every change to physics, lap logic, ghosts, or schemas.
- Match existing patterns before inventing new ones.

## Performance budgets

- 60 fps on a mid-range laptop GPU (medium quality tier), both backends
- Physics step under 1 ms average at 120 Hz
- Tab memory under 1.5 GB; first-track download under 30 MB compressed; each extra car under 5 MB
- Do not regress these. If a change risks them, flag it.

## Content rules

- All cars, tracks, and brands are **original and fictional**. No licensed or copyrighted names, logos, or models.
- Placeholder assets are fine, but document how to swap in real ones.

## How to work

- Build in small vertical steps that each run and can be demoed.
- When requirements are ambiguous, ask one focused question instead of guessing.
- When handling feel is involved, give me concrete tunable parameters and what each does; I judge feel by driving.
- Report plainly: what you changed, what you verified, what you did not, and known issues.
- Do not expand scope. Out-of-scope ideas go in a `docs/IDEAS.md` note, not into the code.

## Out of scope unless I say otherwise

Multiplayer, accounts or backend, open-world free roam, AI opponents, weather, economy and monetization, force-feedback wheel support.