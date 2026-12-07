# Phase 1 standing brief

This file records the user's standing brief for the Phase 1 completion run. It
is the scope anchor for autonomous work. Read it with `AGENTS.md`; when they
conflict, this brief's explicit gates and stop conditions win for this run.

- Run date: 2026-12-07
- Repository: `X:\Github\Auto Life`
- Branch: `main`
- Working agreement: one engineer, no Workstream A/B split.
- Commit at milestone boundaries. Push only after the milestone's human gate.

## Objective

Complete Phase 1 autonomously, in order: factual repo audit, M2b fixes, real
Kestrel asset loading, ghosts, and session flow. Stop at Gate 1 after Sections
6, 7 and 8. Do not stop earlier for a status update unless a STOP CONDITION is
triggered or the remaining work needs a human gate.

## Section 0: audit before coding

1. Read `AGENTS.md`, `README.md`, `VISION.md`, every `docs/PHASE*_REPORT.md`,
   `docs/FEEL_TUNING.md`, `docs/DETERMINISM.md`, `docs/IDEAS.md`, and every file
   in `docs/content/`.
2. Run and record: `git log --oneline -20`, `git status`, branch/remote check,
   `pnpm install`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm test:e2e`,
   `pnpm build`, plus asset pipeline validation.
3. Inspect `packages/shared`, `packages/physics`, `packages/engine`,
   `apps/web`, `tools/assets`, schemas, track/car data, public assets, and UI.
4. Create `docs/PHASE1_STATUS.md` with per-item status. Mark DONE only when
   personally verified; otherwise PARTIAL, NOT STARTED, or BLOCKED.

## Section 1: scope and constraints

- Deliverable is a browser driving game: deterministic physics, real assets,
  ghosts and a complete single-car driving session. Menus and garage may be
  placeholder quality.
- Priorities: driving feel, determinism, asset pipeline, ghost replay, session
  flow. Visual polish, car roster, ranked multiplayer and force feedback are
  deferred.
- Frozen stack: pnpm workspaces, Turborepo, TypeScript strict, Next.js App
  Router, Three.js `WebGPURenderer` with WebGL2 fallback, Rapier WASM, Zustand,
  Vitest, Playwright.
- Keep physics at a fixed 120 Hz, deterministic, no DOM/Three.js/browser imports
  in `packages/physics`, no `Math.random`/wall-clock time in the sim.
- HUD updates at 10-30 Hz, not per frame. Inputs are `InputFrame`s with ticks.
  Ghosts replay inputs, not pose snapshots. The server must be able to re-run
  inputs later.
- Do not add dependencies or commit binaries outside the pipeline without a
  STOP CONDITION report.
- Do not delete or overwrite files outside scope; do not rewrite Git history.

## Section 2: deliverables

Phase 1 is complete when all of these are true:

- Real Kestrel 240 assets load through a versioned manifest and are visible in
  the browser on WebGPU and WebGL2, with working fallback.
- Asset pipeline turns an authored source car into LOD GLBs, validates them,
  enforces budgets, and produces an immutable manifest.
- Ghosts record a driven lap from input replay, persist, reload, and reproduce
  the same lap time and final state hash. Playback is visual and smooth while
  the live sim runs.
- Complete session flow: Menu → Garage → Loading → Pit Box → Out Lap → Hot
  Lap(s) → In Lap → Pit, with pause, restart and session limits.
- Solaria GP is a valid, drivable circuit with elevation, runoff, walls, pit
  lane, gates, sectors and deterministic race rules.
- Existing UI, audio, telemetry, settings and accessibility gaps are either
  implemented to a useful baseline or documented as PARTIAL with the exact
  reason.

## Section 3: operating rules

- Work through Sections 5-13 in order. Do not ask for plan approval between
  sections; the brief already authorizes the work.
- Keep `docs/PHASE1_STATUS.md` current as each item changes.
- Run `pnpm typecheck`, `pnpm lint` and `pnpm test` before calling work done;
  add browser checks where relevant and report exactly what was run.
- Commit at milestone boundaries with a descriptive body. Do not add attribution
  trailers. Do not push before the relevant gate is signed off.
- Human gates: Gate 1 after Sections 6-8; Gate 2 after Sections 9-11; Gate 3
  after Sections 12-13.
- Stop and report a STOP CONDITION if a required tool or asset is unavailable,
  a new dependency is needed, a destructive action is required, or a gate
  fails.

## Section 4: realities from the reports

- Treat old phase reports as historical claims, not verification. Reconcile
  stale statements about pushes and the Kestrel manifest.
- Phase 0 established the architecture, determinism rules and performance
  budgets.
- M1 delivered the tire model and setup effects.
- M2a delivered the placeholder circuit/mesh/colliders.
- M2b delivered Solaria GP and race rules. Its report was written before later
  merges, so verify the code.
- Existing Kestrel GLBs are regular Git blobs by an explicit `.gitattributes`
  exemption. Do not rewrite history; use LFS for future large binaries.

## Section 5: M2b fixes

1. **Elevation-aware runoff.** Runoff must follow the sampled road elevation,
   not float at a single world height. Build it from the same sampled centreline
   and surface zones, with sensible outer edges.
2. **Gate timing.** Gates/sector splits must use interpolated crossings, not
   whole-tick positions. The line-crossing time is between ticks.
3. **Gate-plus-corridor cut detection.** Detect cuts by the actual gate plane
   crossing plus the corridor of track between successive gates. Do not use only
   a lateral distance test.
4. **Personal-best eligibility.** Only valid laps can set a personal best or
   become a ghost. Off-track, wall contact, pit lane, shortcuts, wrong way,
   resets and incomplete laps are ineligible.
5. **Wall-contact policy.** Define per-session wall-contact tolerance, detect
   chassis/wall contact, invalidate after the threshold, and surface the reason.
   Single-player contact must not be silently ignored.
6. **Pit lane visual/collider.** Solaria GP has pit data but needs a visible
   pit-road ribbon, pit boxes and a collider. Pit-lane speed limits and entry/
   exit rules must be enforceable.
7. **Solaria validation.** Validate the circuit: closed loop, length, gates,
   sectors, elevation, surface zones, walls, runoff, pit data, no self-crossing
   trap, and spawn/heading. Add tests.
8. **WebGPU and WebGL2 smoke.** Both backends must boot in a Chromium browser
   with the real Kestrel GLB and Solaria, with the same asset/build id and no
   console error. WebGPU may be skipped only if the local browser exposes no
   `navigator.gpu`; report that honestly and still verify the WebGL2 path.

## Section 6: Kestrel real assets

1. **Pipeline prerequisites.** Prove the asset pipeline runs on this machine:
   Node, pnpm, Blender, ffmpeg/ffprobe, KTX-Software (or document the missing
   optional validator), glTF validator, gltf-transform/meshopt and KTX2 encoder.
2. **Manifest contract.** Versioned envelope, deterministic build id, no
   timestamps, no absolute paths, track/car ids, LODs, source hash, byte size,
   triangle/draw-call counts, bounds, wheel nodes, material names, asset zones.
3. **Kestrel LODs.** Produce LOD0/1/2 from the authored source with a repeatable
   script including texture compression and meshoptimization. Validate LODs and
   failure fixtures (bad signature, wrong hash, too many triangles, missing
   node) are rejected.
4. **Loader.** Manifest validation, progress UI, abort, HTTP caching via a
   versioned build id, timeout, hash/size verification, KTX2 Basis transcoder
   and Meshopt decoding, graceful fallback to a placeholder if an asset is
   missing/corrupt, and a load result with the selected LOD/build id.
5. **Runtime visual.** Replace the placeholder car in both WebGPU and WebGL2
   render paths. Wheels align with physics hardpoints, steer and spin, and body
   suspension follows the simulation. Preserve the fixed tick loop.
6. **Budgets.** Record actual sizes and draw calls against the budgets: first
   track under 30 MB compressed, each extra car under 5 MB, tab memory under
   1.5 GB, 60 fps on mid-range at medium quality. Document any regression.

## Section 7: ghosts

1. **Versioned input-replay schema.** Ghost record contains schema version,
   ID, track id/revision/hash, car id, setup hash, lap summary, tick rate,
   quantized input trace, initial deterministic state, initial/final state
   hashes, and replay hash algorithm.
2. **Recording.** Record only a complete lap from its true start tick to finish
   tick, starting from the exact deterministic state, without unrelated menu/
   pit time. Reject invalid laps. Store the effective setup.
3. **Playback.** On load, replay the ghost once in a worker to build a 60 Hz
   precomputed pose track, then render that track with interpolation while the
   live sim runs. Never run a second live sim simultaneously.
4. **Persistence.** Save, list, load, delete in IndexedDB. Export/import JSON
   and a binary format (gzip allowed). Validate on import; version mismatches
   fail clearly.
5. **Delta and leaderboard.** Show live delta to the best valid ghost, plus a
   lap-only leaderboard. Only valid laps are eligible. Show best/last sectors.
6. **Verification.** A ghost recorded, reloaded and replayed must produce the
   same lap time and final state hash. Add tests for corrupt/truncated/wrong-
   version/wrong-track/edited-input data and for exact reload reproduction.

## Section 8: session flow

1. **Menu.** Load menu from the manifest with track and car selection. Mock
   data is acceptable if clearly labelled, but the chosen car/track must reach
   the sim.
2. **Garage.** Show the real Kestrel, paint/livery placeholder allowed, setup
   editing with limits, tire compound, fuel/tyres for the session, and a loading
   transition that shows asset progress.
3. **Loading.** Real progress and error state; retry; no blank screen.
4. **Pit box.** Spawn in the pit box, engine on, pit limiter, clear "out" prompt.
5. **Out lap.** Count as out lap, not a hot lap; respect pit exit and limiter.
6. **Hot laps.** Timing starts on the start/finish crossing, valid-lap rules,
   lap counter, delta, sector split, pause/resume, restart.
7. **In lap.** Player can enter the pit lane and finish; in-lap is not a valid
   hot lap.
8. **Pit.** Summary with last/best lap, sectors, valid/invalid reasons, ghost
   saved for the best lap, restart/return.
9. **Limits and pause.** Session time/lap limits, pause/resume and restart
   preserve determinism and do not corrupt ghost data.
10. **Tests.** Add unit tests for phase transitions and a browser smoke for the
    full flow. Cross-browser checks where practical.

## Section 9: M4 vehicle model

- Four distinct fictional cars with authored JSON and real GLBs: Kestrel 240
  (RWD), Pipit 130 (FWD), Varek 320 (AWD turbo), Solenne GT (RWD GT).
- Supports turbo, FWD/RWD/AWD drivetrain, open/limited-slip/locked
  differentials, per-compound tire data and setup limits.
- Aerodynamics with ride-height-sensitive ground effect, measured with a setup
  sweep; no silently authored-but-unused fields.
- Handling review in five areas: corner entry, mid-corner, exit, braking
  stability, high-speed stability. Record concrete tunables.
- Four cars distinguishable by measured telemetry, each within performance
  budgets.
- Update `FEEL_TUNING.md`, `DETERMINISM.md` and tests for every new dynamic
  path.

## Section 10: M5 telemetry and analysis

- Versioned telemetry schema; ring buffer; per-lap trace with track position,
  speed, inputs, gear, RPM, tire temps/pressure/wear, slip, forces, aero, fuel,
  sector times and validity.
- In-game overlay with speed/gear/RPM, delta, tire state, fuel, limiter and
  session phase.
- Post-session analysis chart (speed/inputs/gear/tires/brakes) with cursor and
  synced replay.
- F1-style tire strategy prediction is not required; show measured wear and
  projected laps remaining with an explicit model.
- Persist telemetry in IndexedDB with export/import.
- Tests for schema versioning, corrupt data, ring wrap and exact sector/lap
  alignment. Record overhead and memory.

## Section 11: M6 Northern Ridge

- Add a second circuit, Northern Ridge, from authored track data: elevation,
  crests, blind corners, banked corner, tight technical section, fast sweeper.
- Visual identity distinct from Solaria with terrain, barriers, kerbs, runoff,
  trackside props, sky/time-of-day, pit lane and start gantry.
- Track-specific art loads through manifest zones and streams; fallback when an
  asset fails. Physics uses the same centreline.
- No hidden loading hitch over budget; physical memory stays under budget.
- Validate gates/sectors/walls/runoff/pit; add regression tests.

## Section 12: M7 audio and presentation

- Procedural or asset-based engine audio with RPM/load/gear/turbo, tire scrub/
  roll, wind, kerb/impact, pit limiter, session beeps, menu/UI sounds.
- Payload/item budgets; no clipping; dynamic range; mute/slider settings.
- Camera presentation: chase, cockpit/hood, TV; FOV and look-ahead; smooth
  transitions; pause/summary framing.
- Optional start-light sequence and hold; not required for Gate 3.
- Document asset generation/swap; add tests for audio graph and camera state.

## Section 13: M8 shell, settings, performance, ship

- Menu → garage → settings → loading → session → pause → results → menu.
- Settings: resolution/quality, backend selection, camera, assists, audio,
  keybinds, units, colorblind/contrast/reduced motion, reset defaults.
- Persist settings; URL overrides for debug/backend/quality.
- Loading/error/retry states; no blank screens.
- Performance: tier presets, adaptive resolution, streaming, instancing/
  merging, texture compression, no per-frame allocations; record fps, frame
  time, memory and load times.
- Keyboard-first accessibility, focus, tab order, reduced motion; note any
  outstanding accessibility gaps.
- CI: install, typecheck, lint, test, build, Playwright smoke; stable enough to
  report red/green honestly.
- Diagnostics: debug overlay with backend/tier/fps/physics/state age, asset
  build id, ghost/hash/session info; screenshot/recording ready.
- Docs: update README, VISION gaps, phase report, tuning and content docs.
- Photo mode is optional; skip it rather than half-implementing it.

## Section 14: exit criteria

- A new player can load, choose car/track, complete a timed session, save and
  replay a ghost, and restart without console errors.
- Determinism and lap/ghost hashes match across reload.
- Real assets visible and budgeted; no placeholder-only path on the required
  backend.
- Session flow, pause, results and error states complete.
- Typecheck, lint, unit tests, build and Playwright smoke pass (or failures are
  reported as failures).
- Status doc and phase report reflect what was verified.

## Section 15: spec checks

- `VISION.md` says canonical 120 Hz. Keep it consistent with the sim.
- `aero.groundEffect` stays documented as deferred until M4 measures it. Do not
  claim a feel change from it before then.
- `DETERMINISM.md` lists every shipped non-trig math function and covers all
  math imported by `packages/physics/src`.
- Phase 0/1 reports' unverified caveats stay explicit until tested.
- Out-of-scope ideas go to `docs/IDEAS.md`, not into code.

## Human gates

- **Gate 1** after Sections 6-8: real Kestrel visible on WebGL2 (and WebGPU if
  available), ghosts recorded/reloaded/verified, complete Solaria session flow.
- **Gate 2** after Sections 9-11: four cars, telemetry/analysis, Northern Ridge.
- **Gate 3** after Sections 12-13: audio/presentation, shell/settings/
  performance/CI/docs ready for sign-off.

## STOP CONDITIONS

Stop and report if a required tool/asset is unavailable or cannot be installed
without a new dependency/config change; if a mutating action outside the repo or
a destructive action is required; if the gate cannot be met without a product
decision; or if a dependency is needed (name it, why, size). Do not silently
substitute a lesser asset or skip a required verification.
