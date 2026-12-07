# Phase 1 status

Status of the standing brief in [`PHASE1_BRIEF.md`](./PHASE1_BRIEF.md).

- Baseline: `main` at `c7a8cf2`, clean working tree, up to date with
  `origin/main` on 2026-12-07.
- Status vocabulary: **DONE** means personally inspected and verified by a
  command or browser test during this run. **PARTIAL** means some of the
  acceptance criteria exist but at least one is missing or unverified.
  **NOT STARTED** and **BLOCKED** are literal.

## Baseline verification (Section 0)

| Check | Result | Notes |
| --- | --- | --- |
| Docs read | PARTIAL | `AGENTS.md`, `README.md`, `VISION.md`, `PHASE0_REPORT.md`, `PHASE1_REPORT.md`, `PHASE2A_REPORT.md`, `PHASE2B_REPORT.md`, `FEEL_TUNING.md`, `DETERMINISM.md`, `IDEAS.md`, `PHASE1_SETUP_EFFECTS.md`, and all `docs/content/*` read. |
| Working tree | DONE | Clean on `main`; `origin` is `https://github.com/iCreate-Impact/Auto-Life.git`. |
| History | DONE | `c7a8cf2` merge PR #5; `ab874cd` Kestrel pipeline/loader; `19e46a7` M2b runoff/gates; `88ee9b6` merge PR #4. |
| `pnpm install` | DONE | Lockfile current; 2.5 s. |
| `pnpm typecheck` | DONE | 4/4 workspace tasks pass (assets has no typecheck task). |
| `pnpm lint` | DONE | Pass, no output. |
| `pnpm test` | DONE | 34 files, 145 tests pass after the Phase 1 implementation. |
| `pnpm test:e2e` | PARTIAL | 3 pass, 1 skipped. WebGL2 main-thread, menu/pause/results/restart and worker+Kestrel GLB pass; WebGPU is skipped because local Chromium exposes no `navigator.gpu`. |
| `pnpm build` | DONE | Next.js production build passes. |
| Asset toolchain | PARTIAL | Node 24.11.1, pnpm 9.15.4, Git 2.52.0, ffmpeg/ffprobe 8.1 and Blender 5.0.1 found. KTX-Software is not installed, so `--strict` tool check fails. |
| Asset validation | DONE | 3 assets, 363.6 kB, build `e001fb11b612e637`, manifest current; glTF Validator reports 4 expected KTX2/meshopt warnings per LOD. |
| Git LFS | PARTIAL | `git lfs ls-files` is empty. Kestrel GLBs are regular Git blobs under an explicit `.gitattributes` exemption. History must not be rewritten. |
| Stale reports | DONE | `PHASE2B_REPORT.md` and `docs/content/RESPONSES.md` now carry historical banners and point to `PHASE1_STATUS.md`; the current `main` has the merged runtime loader and non-empty manifest. |

## Section 5: M2b fixes

| Item | Status | Evidence / gap |
| --- | --- | --- |
| 5.1 Elevation-aware runoff | DONE | `buildTrackMesh` extrudes 2 m gravel and 8 m grass strips from the sampled frame; `TrackColliders` creates separate runoff trimeshes; `solariaGp.test.ts` checks runoff follows the highest road sample. Outer terrain remains a flat fallback slab by design. |
| 5.2 Interpolated gate timing | DONE | `RaceSession` computes `crossingFraction` and lerps session/sector time between ticks; test times a scripted lap and all sectors. |
| 5.3 Gate + corridor cut detection | DONE | Gate order, lateral corridor at the interpolated crossing, forward-progress jump and off-track checks are in `RaceSession`; tests cover outside-corridor crossing and progress jumps. |
| 5.4 Personal-best eligibility | DONE | `isLapRecordEligible` gates ghost capture and the lap board/PB checks; only valid laps become ghosts. Off-track, wall, pit, shortcut, wrong-way, reset and incomplete reasons all invalidate. |
| 5.5 Wall-contact policy | DONE | `RapierVehicleSimulation` reports wall-collider chassis contacts; `RaceSession` accumulates contact seconds and invalidates with `wallContact` after `maxWallContactSeconds` (0.5 s in the practice rules). Unit tests cover the threshold. |
| 5.6 Pit lane visual/collider | DONE | `buildTrackMesh` emits a pit ribbon and pit-box markings; `TrackColliders` builds pit surfaces and a pit-lane collider; `RaceSession` enforces the limiter and entry/exit rules. Pit-box spawn is shared through `createPitBoxSpawn` and covered by a test. |
| 5.7 Solaria validation | DONE | `SOLARIA_GP` calls `validateTrackDefinition`; tests cover length, closed loop, sectors, pit boxes, elevation, banking and per-zone road meshes. Self-crossing is not geometrically checked; see note below. |
| 5.8 WebGPU + WebGL2 smoke | PARTIAL | WebGL2 main-thread and worker+Kestrel GLB pass. WebGPU cannot be verified on this machine because Chromium exposes no `navigator.gpu`; the test is skipped. |

## Section 6: Kestrel real assets

| Item | Status | Evidence / gap |
| --- | --- | --- |
| 6.1 Pipeline prerequisites | PARTIAL | Blender/ffmpeg/glTF validator work. KTX-Software CLI is missing; KTX2 container validation cannot be rerun locally. |
| 6.2 Manifest contract | DONE | `manifest.json` has schema v1, deterministic `buildId`, assets with key/kind/url/mime/bytes/sha256/meta and car zone; no timestamps or absolute paths. Uses the repository's established `model` kind rather than the brief's shorthand `car-model`. |
| 6.3 Kestrel LODs | DONE | LOD0/1/2 GLBs (170,580 / 105,384 / 87,660 bytes), Blender source script, KTX2/meshopt output, manifest validation and glTF validation pass. Failure fixtures are covered by asset selftests; validation and selftest were rerun after the implementation. |
| 6.4 Loader | DONE | Manifest validation, KTX2 Basis transcoder, Meshopt decoder, GLB selection, verified byte/SHA-256 fetch, timeout/abort, versioned cache URL, progress callback and placeholder fallback are wired. The UI shows boot asset progress, and the selected LOD/build id appears in the menu. |
| 6.5 Runtime visual | PARTIAL | WebGL2 worker boots the real GLB, reports the selected LOD/build id and expected wheel nodes. Steering/spin/suspension alignment is covered by unit tests and the shared render-state path, but wheel alignment was not visually frame-by-frame checked in a browser; WebGPU remains unverified. |
| 6.6 Budgets | PARTIAL | Current Kestrel payload is 363.6 kB and 6 draw calls at LOD0 in the manifest, inside the 5 MB car budget. Tab memory and 60 fps were not re-measured this run. |

## Section 7: ghosts

| Item | Status | Evidence / gap |
| --- | --- | --- |
| 7.1 Versioned input-replay schema | DONE | `SimReplayRecording` v3 stores setup, initial/final deterministic states and hashes, tick rate and quantized frames. `GhostDefinition` v2 adds track hash, lap ticks and schema version; JSON/binary codecs validate structure and track identity. |
| 7.2 Recording | PARTIAL | Valid laps are captured automatically into a `GhostDefinition` with the effective setup and lap tick window. To guarantee exact replay, the stored input trace is the deterministic session prefix from tick 1 to the lap finish plus the lap window; the ghost pose track and lap timing are lap-only. A truly lap-only trace would need a serializable mid-session world state. |
| 7.3 Playback | DONE | On load the worker replays once and builds a 60 Hz pose track; the renderer samples it with interpolation while the live sim runs. No second live simulation is started. |
| 7.4 Persistence/export/import | DONE | IndexedDB save/list/load/delete, JSON and gzip binary export/import, structural validation, track-hash checks and clear worker errors for edited input/hash mismatch. Results UI lists stored ghosts with load/delete. |
| 7.5 Delta/leaderboard | DONE | HUD shows best/last/sector times, live ghost delta and a lap-only board; results show sorted valid laps and invalid reasons. |
| 7.6 Verification | PARTIAL | Unit tests cover JSON/binary reload, exact final-state hash equality, corrupted/truncated/wrong-version/wrong-track ghosts and edited input rejection. A full browser-recorded flying lap was not completed in this run. |

## Section 8: session flow

| Item | Status | Evidence / gap |
| --- | --- | --- |
| 8.1 Menu | PARTIAL | A complete menu selects the single Kestrel/Solaria pairing and shows the real GLB LOD/build id. A second car/track card is clearly labelled locked Phase 2 mock content; the menu does not yet load a multi-track catalog from the manifest. |
| 8.2 Garage | PARTIAL | The garage exposes tyre compound, pressures, brake bias and rear downforce within authored limits, plus an honest note that fuel burn is not modelled. The car is represented by a styled silhouette rather than a live 3D turntable. |
| 8.3 Loading | PARTIAL | Boot loading uses real verified-asset progress, with an error/retry path. The menu → garage → session transition shows a short deterministic preparation screen but does not re-stream assets. |
| 8.4 Pit box | DONE | The session spawns in the middle Solaria pit box, engine on, pit limiter active, with an out-lap prompt and 3 s countdown. A deterministic launch hold keeps the car parked through the countdown and until the first throttle/brake input after the green; the held input is recorded for replay. |
| 8.5 Out lap | DONE | The first lap is marked `outLap`, excluded from PB/ghost eligibility, and subject to pit exit/limiter rules. |
| 8.6 Hot laps | DONE | Timing starts at the start/finish crossing, validity rules run, and the HUD shows lap counter, delta, sectors, pause/resume and restart. |
| 8.7 In lap | DONE | Entering the pit lane after a completed lap finishes the session; the in-lap is not eligible for a time. Crossing the final lap limit also ends the session. |
| 8.8 Pit/results | DONE | Results show best/last lap, sectors, valid/invalid reasons, saved ghost status, export/import and restart/garage/menu actions. |
| 8.9 Limits/pause | DONE | 5-lap/600 s limits, countdown, pause/resume and restart preserve the fixed tick and deterministic rebuild. Ghost save/load is deferred away from mid-lap so replay cannot corrupt a live session. |
| 8.10 Tests | DONE | Unit tests cover session phase transitions and limits; Playwright covers menu → garage → running (idle hold, throttle launch) → pause → resume → results → restart, plus the worker/Kestrel boot path. |

## Sections 9-15 (outside the Phase 1 implementation scope)

| Section | Status | Evidence / gap |
| --- | --- | --- |
| 9 M4 vehicles | NOT STARTED | Only Kestrel JSON/GLB exists. Differentials are open-only, `aero.groundEffect` is authored but unread, and no four-car feel review exists. |
| 10 M5 telemetry | PARTIAL | Versioned telemetry and a recording helper exist, and the session HUD shows live speed/gear/RPM. No telemetry ring-buffer store, analysis chart, persistence or wrap/corruption tests. |
| 11 M6 Northern Ridge | NOT STARTED | No track or art exists. |
| 12 M7 audio/presentation | NOT STARTED | No audio package, camera set beyond chase/hood/TV rig code, no start lights/settings. |
| 13 M8 shell/settings/perf/CI | PARTIAL | Menu, garage, session HUD, results, debug overlay and error/loading states exist. No settings route, `/dev/ui`, persisted settings/accessibility pass, CI workflow or photo mode. |
| 14 Exit criteria | PARTIAL | The single-car session flow and ghost round-trip are present; remaining gaps are the manifest-driven catalog, garage visual/fuel model, browser-recorded flying lap and WebGPU verification. |
| 15 Spec checks | PARTIAL | `VISION.md` already says 120 Hz; `aero.groundEffect` remains documented as deferred; determinism guard list is current. Historical A/B reports now carry banners, but the remaining spec sections are outside this gate. |

## Known constraints and risks

- **KTX-Software missing.** The optional `ktx validate` check cannot run. This
  does not block coding, but strict asset validation is red until the CLI is
  installed. Installing it is an environment change and needs approval.
- **WebGPU unverified.** The local Chromium exposes no `navigator.gpu`, so the
  WebGPU path is only checked by code review and a skipped test.
- **Stale A/B documentation.** `docs/content/*` still describes a two-engineer
  handoff. The code is authoritative; new run notes use one engineer.
- **No LFS for current binaries.** Do not rewrite history. Future large binaries
  should go through the asset pipeline and LFS unless explicitly exempted.
- **Ghost traces include a deterministic prefix.** Ghost replay starts from the
  session spawn so the lap begins from the exact physical state. The stored
  trace therefore includes the countdown/out-lap prefix; the pose track and lap
  timing remain lap-only.
- **Garage is setup-only.** Paint/livery and a live car turntable are
  placeholders, and fuel burn is not part of the Phase 1 vehicle model.
- **No dependency or destructive action has been taken.**

## Work log

- 2026-12-07: Completed the baseline audit, added `PHASE1_BRIEF.md`, corrected
  `AGENTS.md` for one engineer and gate-only pushes, and recorded this status.
- 2026-12-07: Implemented Sections 5–8: runoff/gates/cuts/PB/wall/pit fixes,
  verified asset loading with progress/fallback, versioned ghost capture and
  playback with IndexedDB import/export, and the full menu → garage → pit →
  session → results flow. Added ghost round-trip/corruption tests, pit-spawn
  coverage and the browser session-flow smoke. `pnpm typecheck`, `pnpm lint`,
  `pnpm test`, `pnpm build` and `pnpm test:e2e` pass; WebGPU remains skipped on
  this machine.
- 2026-12-07: Browser visual pass fixed a preparing-overlay timer that was reset
  by every session snapshot, added a deterministic launch hold so the car does
  not roll out of the pit box unattended, removed a duplicate off-track HUD
  flag, and split the new UI styles into per-screen files. The Playwright flow
  now asserts the idle hold and throttle launch.
