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
| `pnpm test` | DONE | 32 files, 139 tests pass. |
| `pnpm test:e2e` | PARTIAL | 2 pass, 1 skipped. WebGL2 main-thread and worker+Kestrel GLB pass; WebGPU test skipped because local Chromium exposes no `navigator.gpu`. |
| `pnpm build` | DONE | Next.js production build passes. |
| Asset toolchain | PARTIAL | Node 24.11.1, pnpm 9.15.4, Git 2.52.0, ffmpeg/ffprobe 8.1 and Blender 5.0.1 found. KTX-Software is not installed, so `--strict` tool check fails. |
| Asset validation | DONE | 3 assets, 363.6 kB, build `e001fb11b612e637`, manifest current; glTF Validator reports 4 expected KTX2/meshopt warnings per LOD. |
| Git LFS | PARTIAL | `git lfs ls-files` is empty. Kestrel GLBs are regular Git blobs under an explicit `.gitattributes` exemption. History must not be rewritten. |
| Stale reports | DONE | `PHASE2B_REPORT.md` and `docs/content/RESPONSES.md` still describe the loader as blocked/unpushed; current `main` has the merged runtime loader and non-empty manifest. |

## Section 5: M2b fixes

| Item | Status | Evidence / gap |
| --- | --- | --- |
| 5.1 Elevation-aware runoff | DONE | `buildTrackMesh` extrudes 2 m gravel and 8 m grass strips from the sampled frame; `TrackColliders` creates separate runoff trimeshes; `solariaGp.test.ts` checks runoff follows the highest road sample. Outer terrain remains a flat fallback slab by design. |
| 5.2 Interpolated gate timing | DONE | `RaceSession` computes `crossingFraction` and lerps session/sector time between ticks; test times a scripted lap and all sectors. |
| 5.3 Gate + corridor cut detection | DONE | Gate order, lateral corridor at the interpolated crossing, forward-progress jump and off-track checks are in `RaceSession`; tests cover outside-corridor crossing and progress jumps. |
| 5.4 Personal-best eligibility | NOT STARTED | No personal-best or best-ghost store exists; `RaceSession` produces valid/invalid flags only. |
| 5.5 Wall-contact policy | NOT STARTED | Track wall colliders exist as cuboids, but chassis-wall contact is not observed by `RaceSession` and no tolerance/invalid reason is applied. `wallContact` is an unused `LapInvalidReason`. |
| 5.6 Pit lane visual/collider | NOT STARTED | Data exists (`pitLane`, seven boxes) and the limiter is tested, but `trackMesh` emits no pit ribbon and `TrackColliders` has no pit surface. |
| 5.7 Solaria validation | DONE | `SOLARIA_GP` calls `validateTrackDefinition`; tests cover length, closed loop, sectors, pit boxes, elevation, banking and per-zone road meshes. Self-crossing is not geometrically checked; see note below. |
| 5.8 WebGPU + WebGL2 smoke | PARTIAL | WebGL2 main-thread and worker+Kestrel GLB pass. WebGPU cannot be verified on this machine because Chromium exposes no `navigator.gpu`; the test is skipped. |

## Section 6: Kestrel real assets

| Item | Status | Evidence / gap |
| --- | --- | --- |
| 6.1 Pipeline prerequisites | PARTIAL | Blender/ffmpeg/glTF validator work. KTX-Software CLI is missing; KTX2 container validation cannot be rerun locally. |
| 6.2 Manifest contract | DONE | `manifest.json` has schema v1, deterministic `buildId`, assets with key/kind/url/mime/bytes/sha256/meta and car zone; no timestamps or absolute paths. Uses the repository's established `model` kind rather than the brief's shorthand `car-model`. |
| 6.3 Kestrel LODs | DONE | LOD0/1/2 GLBs (170,580 / 105,384 / 87,660 bytes), Blender source script, KTX2/meshopt output, manifest validation and glTF validation pass. Failure fixtures are covered by asset selftests; see caveat that the latest selftest run is not yet repeated after this audit. |
| 6.4 Loader | PARTIAL | Manifest validation, KTX2 Basis transcoder, Meshopt decoder and GLB selection exist. Missing: progress UI/callback, abort, versioned HTTP cache, timeout, hash/size verification, graceful placeholder fallback on a corrupt/missing selected asset. |
| 6.5 Runtime visual | PARTIAL | WebGL2 worker boots the real GLB, reports the selected LOD/build id and expected wheel nodes. WebGPU is unverified. Steering/spin/suspension alignment is covered by unit tests but not visually checked in a browser. |
| 6.6 Budgets | DONE | Current Kestrel payload is 363.6 kB and 6 draw calls at LOD0 in the manifest, well inside the 5 MB car budget. Tab memory/fps were not re-measured this run. |

## Section 7: ghosts

| Item | Status | Evidence / gap |
| --- | --- | --- |
| 7.1 Versioned input-replay schema | PARTIAL | `SimReplayRecording` v3 and `GhostDefinition`/pose-track skeleton exist. Ghost records lack a track hash, a persisted lap-start tick, encoding/serialization and import validation. |
| 7.2 Recording | PARTIAL | `InputRecorder` records from tick 0 for manual replay. No lap-slice capture, no automatic valid-lap ghost, no persistence of the effective setup in a ghost record. |
| 7.3 Playback | PARTIAL | Pose-track columns exist but there is no replay-to-pose builder, no rendering path for a ghost car, and no interpolation/delta driver. |
| 7.4 Persistence/export/import | NOT STARTED | No IndexedDB store, JSON/binary codec, gzip path, delete/list UI or import validation. |
| 7.5 Delta/leaderboard | NOT STARTED | No best ghost, live delta, sector comparison or lap leaderboard. |
| 7.6 Verification | PARTIAL | Existing replay tests cover deterministic replay/hash matching for manual recordings, but no ghost round-trip or corrupt/version/track tests. |

## Section 8: session flow

| Item | Status | Evidence / gap |
| --- | --- | --- |
| 8.1 Menu | NOT STARTED | `GameShell` boots directly into `/play`; no menu or track/car selection. |
| 8.2 Garage | NOT STARTED | No garage, setup UI, paint/livery or tire/fuel selection. |
| 8.3 Loading | PARTIAL | `GameLoader` shows a boot/error state, but no asset progress, retry or track/car transition. |
| 8.4 Pit box | PARTIAL | Solaria has pit data and the sim can spawn at the default start; no pit-box spawn/UI/prompt. |
| 8.5 Out lap | PARTIAL | Session rules model pit limiter and out-lap invalidity in places, but there is no player-facing flow. |
| 8.6 Hot laps | PARTIAL | `RaceSession` runs laps, sectors, countdown, pause and limits in the worker; no session UI, delta, pause/restart controls or results. |
| 8.7 In lap | PARTIAL | Rules know pit limiter and invalid reasons; no pit entry flow or in-lap result. |
| 8.8 Pit/results | NOT STARTED | No results screen, ghost save, restart/return flow. |
| 8.9 Limits/pause | PARTIAL | Countdown/pause/resume and lap-limit tests exist in `RaceSession`; UI and restart semantics are absent. |
| 8.10 Tests | PARTIAL | Unit tests cover the rules engine; no browser flow test. |

## Sections 9-13 (not started in this run)

| Section | Status | Evidence / gap |
| --- | --- | --- |
| 9 M4 vehicles | NOT STARTED | Only Kestrel JSON/GLB exists. Differentials are open-only, `aero.groundEffect` is authored but unread, and no four-car feel review exists. |
| 10 M5 telemetry | PARTIAL | Versioned telemetry and a recording helper exist; no ring-buffer store, in-game HUD, analysis chart, persistence or tests for wrap/corruption. |
| 11 M6 Northern Ridge | NOT STARTED | No track or art exists. |
| 12 M7 audio/presentation | NOT STARTED | No audio package, camera set beyond chase/hood/TV rig code, no start lights/settings. |
| 13 M8 shell/settings/perf/CI | PARTIAL | Debug overlay and error/loading boot state exist. No menu/garage/settings routes, no `/dev/ui`, no CI workflow, no persisted settings/accessibility pass, and no photo mode. |
| 14 Exit criteria | NOT STARTED | Complete player flow and ghost round-trip are not present. |
| 15 Spec checks | PARTIAL | `VISION.md` already says 120 Hz; `aero.groundEffect` remains documented as deferred; determinism guard list is current. Phase reports still need reconciliation. |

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
- **No dependency or destructive action has been taken.**

## Work log

- 2026-12-07: Completed the baseline audit, added `PHASE1_BRIEF.md`, corrected
  `AGENTS.md` for one engineer and gate-only pushes, and recorded this status.
