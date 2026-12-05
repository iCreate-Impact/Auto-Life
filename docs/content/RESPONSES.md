# A → B handoff and phase status

Status: the schema handoff is merged on `main` (PR #2), and B's content and
manifest scaffold are merged (PR #3). A is completing the phase work on
`phase1-core`; coordinate only through this file.

M1 is implemented: tire surface/core temperature, pressure and wear now affect
grip; every `CarSetup` field is applied and measured; replay records the
effective setup; determinism guards cover the non-trig math family; and the
Chromium-only Playwright boot smoke passes with `render=main&state=messages`.

M2a is signed off and committed on `phase1-core` as `2b9e77e`: the `test-loop`
placeholder circuit, shared road/kerb/wall mesh, sampled-track Rapier colliders,
surface grip/rolling mapping, renderer track, replay-track wiring and telemetry
v4 surface field. See [`PHASE2A_REPORT.md`](../PHASE2A_REPORT.md) and
[`FEEL_TUNING.md`](../FEEL_TUNING.md). B's `08d356e` was already an ancestor, so
the requested merge reported `Already up to date.` with no conflicts. The M2a
push was rejected with HTTP 403 (`Permission to
iCreate-Impact/Auto-Life.git denied to FrivolityIguess`); `origin/phase1-core`
is still at `6c72e5d`, and A did not work around the permission error.

M2b is implemented on the same branch as code commit `e537262`: Solaria GP is
now the default circuit, the placeholder remains the `test-loop` fixture,
authored surface zones become separate colliders, and a deterministic
race-session engine covers lap/sector timing, all-four-wheels-off limits, cut
detection, the pit limiter and the session state machine. See
[`PHASE2B_REPORT.md`](../PHASE2B_REPORT.md). M2b is stopped for review and has
not been pushed.

The Kestrel loader spike is still blocked: `apps/web/public/assets/manifest.json`
is empty and this checkout contains no GLB, KTX2, image or audio assets. B's
`08d356e` is already an ancestor of the M2a branch point, so merging it does not
populate the manifest. A fetched `origin` and found no branch or commit with a
Kestrel asset.

## Files in the handoff

Shared schemas and validators:

- `packages/shared/src/tireCompounds.ts` — central `TIRE_COMPOUNDS` table
- `packages/shared/src/carSetup.ts` — `CarSetup`, limits, defaults, hash
- `packages/shared/src/carDefinition.ts` — CarDefinition v2
- `packages/shared/src/carDimensions.ts` — dimensions table
- `packages/shared/src/trackDefinition.ts` — track schema and spline contract
- `packages/shared/src/trackGeometry.ts` — deterministic spline sampler
- `packages/shared/src/trackValidation.ts` — track validator
- `packages/shared/src/ghost.ts` — ghost definition and precomputed pose track
- `packages/shared/src/lap.ts` — lap/sector summaries
- `packages/shared/src/session.ts` — session rules and snapshot shape
- `packages/shared/src/telemetryRecording.ts` — SoA recorded telemetry
- `packages/shared/src/assetManifest.ts` — merged manifest schema/validator
- `packages/shared/src/input.ts` — 16-bit effective-input quantization
- `packages/shared/src/simReplay.ts` — replay v3
- `packages/shared/src/index.ts` — public exports

M2a additions (committed in `2b9e77e`):

- `packages/shared/src/tracks/placeholderTrack.ts` — `test-loop` v1, 558.130685 m
- `packages/shared/src/trackMesh.ts` — pure road/kerb/wall mesh builder
- `packages/physics/src/track/TrackColliders.ts` — road/kerb trimeshes, grass slab, wall cuboids, collider→surface map
- `packages/physics/src/track/surfaces.ts` — surface grip and rolling-resistance multipliers
- `packages/engine/src/render/trackVisual.ts` — placeholder render mesh
- `packages/shared/src/simTelemetry.ts` — telemetry v4 with per-wheel `surface`
- `packages/physics/src/track/TrackColliders.test.ts` — ray classification and car-on-track integration
- `packages/physics/src/sim/stintBenchmark.test.ts` — cold/warm/worn ten-lap benchmark
- `docs/FEEL_TUNING.md` — tunable ranges and stint data
- `docs/PHASE2A_REPORT.md` — M2a validation and known gaps

M2b additions:

- `packages/shared/src/tracks/solariaGp.ts` — authored 4.56 km circuit with
  three sectors, elevation, banking, kerbs, walls, wet asphalt and a right-side
  pit lane with seven boxes
- `packages/shared/src/raceSession.ts` — deterministic lap/sector timing, track
  limits, cut detection, pit limiter state and session FSM
- `packages/shared/src/trackProjection.ts` — nearest-centreline projection and
  forward seam distance
- `packages/shared/src/pitLimiter.ts` — throttle/brake limiter aid
- `packages/shared/src/session.ts` — pit/limit fields added to the existing
  snapshot without changing the envelope version
- `packages/physics/src/sim/RapierVehicleSimulation.ts` — allocation-free
  `writeRaceSample`
- `packages/physics/src/track/TrackColliders.ts` — one collider per surface zone
  and bounds-sized grass slab
- `apps/web/src/workers/simRuntime.ts` — Solaria worker default, session step,
  pit limiter and `sim/session` publication
- `apps/web/src/game/*`, `apps/web/src/components/DebugOverlay.tsx` — store and
  debug readout for the session
- `docs/PHASE2B_REPORT.md`, `docs/IDEAS.md` — results and deferred work

Tests cover the car v2 migration, setup validation, spline sampling, track
validation, manifest metadata, telemetry allocation, ghost pose tracks, and
replay rejection of old formats.

M1 additions on `main`:

- `packages/physics/src/vehicle/TireThermal.ts` — surface/core temperature,
  pressure, wear, and force multipliers
- `packages/physics/src/sim/setupEffects.test.ts` — one-field-at-a-time setup
  effect harness
- `packages/shared/src/simTelemetry.ts` — telemetry v3 with thermal, pressure
  and aero fields
- `packages/shared/src/simReplay.ts` — v3 recording now carries the effective
  `CarSetup`; recordings without it are rejected
- `docs/DETERMINISM.md` — math and clock rules, including `exp`, `log`, `pow`,
  `tanh`, `cbrt` and `hypot`
- `docs/PHASE1_SETUP_EFFECTS.md` — measured effect table
- `e2e/boot.spec.ts` — Chromium boot smoke

## Car dimensions table (authoritative once published)

Axes are right-handed: +X left, +Y up, +Z forward. Track width is between wheel
centres, not tyre outer edges. Wheel ids are exactly:

`frontLeft`, `frontRight`, `rearLeft`, `rearRight`

| Car | Id | Status | Wheelbase | Front track | Rear track | Wheel radius | Wheel width |
|---|---|---:|---:|---:|---:|---:|---:|
| Kestrel 240 | `kestrel-240` | existing | 2.58 m | 1.64 m | 1.64 m | 0.32 m | 0.24 m |
| Pipit 130 | `pipit-130` | provisional | 2.50 m | 1.50 m | 1.50 m | 0.30 m | 0.22 m |
| Varek 320 | `varek-320` | provisional | 2.72 m | 1.60 m | 1.60 m | 0.33 m | 0.25 m |
| Solenne GT | `solenne-gt` | provisional | 2.66 m | 1.70 m | 1.70 m | 0.34 m | 0.28 m |

Hardpoints in metres:

| Car | frontLeft | frontRight | rearLeft | rearRight |
|---|---|---|---|---|
| Kestrel 240 | `[0.82, 0, 1.28]` | `[-0.82, 0, 1.28]` | `[0.82, 0, -1.30]` | `[-0.82, 0, -1.30]` |
| Pipit 130 | `[0.75, 0, 1.22]` | `[-0.75, 0, 1.22]` | `[0.75, 0, -1.28]` | `[-0.75, 0, -1.28]` |
| Varek 320 | `[0.80, 0, 1.35]` | `[-0.80, 0, 1.35]` | `[0.80, 0, -1.37]` | `[-0.80, 0, -1.37]` |
| Solenne GT | `[0.85, 0, 1.28]` | `[-0.85, 0, 1.28]` | `[0.85, 0, -1.38]` | `[-0.85, 0, -1.38]` |

Kestrel values are the existing JSON hardpoints and must not move. The other
three are provisional full-car definitions for M4, but their dimensions and
wheel ids are the modelling contract. If B's proposal uses different numbers,
these win. Do not change hardpoints without an explicit response here.

## Track spline contract

- Interpolation: centripetal Catmull-Rom, alpha = 0.5.
- Open tracks (hillclimb): duplicate the endpoint control point for the
  tangent; there are `points.length - 1` segments.
- Closed tracks (circuit): wrap P0/P3; there is one extra closing sample at
  `sM = lengthM`. The first and last sampled positions are the same point.
- Width and banking are linear between control points.
- Arc length is measured on a deterministic dense polyline and resampled at
  `spline.sampleSpacingM`. Use `sampleTrackSpline` from
  `packages/shared/src/trackGeometry.ts`; do not use a renderer-specific
  spline.
- Gates, sectors, surfaces, kerbs, walls and racing-line offsets use `sM` in
  metres from the start of the sampled centreline.
- The sample includes `positionM`, `tangentM`, `widthM`, `bankingRad` and `sM`.
  Positive banking raises the left edge.
- `trackValidation.ts` checks gates and zones against the sampled length.

## Track handoff

`SOLARIA_GP` is exported from `@auto-life/shared` and is the default track for
the game worker and renderer:

- id `solaria-gp`, revision `1`, kind `circuit`, closed.
- 4,560.024995 m sampled length; first and last samples are the same point.
- Three sectors, 14 marked corners, 0–22.5 m authored elevation, ±0.12 rad
  banking, ten kerbs, four wall runs and a wet-asphalt section at 58–62% of the
  lap.
- Right-side pit lane with seven boxes; entry near the end of the lap and exit
  after the start/finish line. The pit speed limit is 60 km/h.
- Physics uses `createTrackColliders`; rendering uses `createTrackVisual`, both
  consuming `buildTrackMesh` from the sampled centreline. Each surface zone is a
  separate road collider, so wet asphalt, gravel and grass resolve directly.

`PLACEHOLDER_TRACK` remains exported as the `test-loop` fixture:

- id `test-loop`, revision `1`, kind `circuit`, closed.
- 558.130685 m sampled length; first and last samples are the same point.
- 14 m asphalt width; positive 0.18 rad bank on the right-hander; kerbs and
  walls on both sides; start-finish plus two sector gates.
- One asphalt surface zone. Tests that need the short loop continue to use it.

B can build track-independent kit against `Solaria GP` for scale and against
`test-loop` for fast tests. Final track art must keep the sampled centreline,
width/banking and `sM` mapping; do not replace the collider road with a
visual-only mesh.

## Car setup schema

`CarSetup` v1 is serializable and validated against the car's limits:

- `tire`: compound, pressure kPa front/rear, camber deg front/rear, toe deg
  front/rear.
- `suspension`: spring rate N/m, compression/rebound damping Ns/m, anti-roll
  bar N/m, ride-height offset m; all front/rear.
- `brakes`: front bias 0..1.
- `drivetrain`: differential preload Nm, power/coast ramp degrees, final
  drive, gear ratios.
- `aero`: front/rear downforce setting 0..1.

Tyre compounds are `street`, `sport`, `slick`. The Pacejka B/C/D/E table is
the only grip source. A car may carry an optional per-axle
`tireSet.gripScale` multiplier (default 1.0); it is a force multiplier, never a
second mu.

Every setup field measurably changes the sim. Camber changes the lateral to
longitudinal grip split; toe changes static steer and tyre drag; anti-roll
bars couple left/right normal load; the differential fields bias torque between
driven wheels; final drive and gear ratios alter the effective drivetrain; and
aero settings add front/rear downforce. The measured table is in
[`docs/PHASE1_SETUP_EFFECTS.md`](../PHASE1_SETUP_EFFECTS.md). There are no
unmeasured dynamic fields as of M1; the harness fails if one becomes inert.

## Asset manifest contract

Use the merged envelope:

- `schemaVersion`, `id`, `buildId`, `baseUrl`
- `assets[]`: `key`, `kind`, `url`, `mimeType`, `bytes`, `sha256`, `meta`
- `zones[]`: `id`, `kind`, `assetKeys`, optional `boundsM`

There is no `generatedAt`. `buildId` is derived from sorted asset
`key + sha256` values; use `computeAssetManifestBuildId` from
`packages/shared/src/assetManifest.ts`. Identical inputs must produce an
identical manifest. `buildId` is an identity, not an integrity signature.

Accepted `meta` fields: `lod`, `group`, `triangles`, `drawCalls`, `boundsM`,
`paintMaterial`, `liveryMaterial`, `wheelNodes`; audio also accepts
`loopStartSeconds`, `loopEndSeconds`, `rpmMin`, `rpmMax`, `channels`,
`sampleRateHz`.

`boundsM` is `{ min: [x,y,z], max: [x,y,z] }`. `wheelNodes` must contain
exactly the four real ids above; `FL`/`FR`/`RL`/`RR` are rejected.

Loader requirements: the game will wire `KTX2Loader` and `MeshoptDecoder`. B's
cars use KTX2 textures and meshopt compression, so both are required. When the
Kestrel GLB arrives, A will run a minimal loader spike on WebGPU and WebGL2 and
report whether KTX2 and meshopt work. Cars 2–4 are gated on that result.

As of this M2a stop, `apps/web/public/assets/manifest.json` still has empty
`assets` and `zones`, no GLB/KTX2 file exists in the checkout, and
`apps/web/public/basis/` is absent. The loader spike has therefore not run and
there is no backend result to report yet.

## Ghost and telemetry

- Stored ghost: `GhostDefinition` v1, containing lap metadata plus the v3
  input-trace recording. It is not a pose snapshot.
- At load the worker replays the ghost once and builds a 60 Hz pose track. It
  does not run a second live sim while the player drives. Pose tracks are
  runtime-only and not serialized.
- Pose-track memory is fixed: 9 Float32 + 1 Uint32 + 1 Uint8 per sample. At
  60 Hz, a 120 s lap is about 295 KB. A will report the measured one-time
  replay cost and memory for the first real ghost.
- Recorded telemetry v1 is struct-of-arrays with preallocated Float32Array /
  Uint8Array columns. JSON export is debugging only.
- Steer, throttle and brake are quantized to 16-bit steps when they enter the
  sim (`INPUT_QUANTIZATION = "int16-axis-v1"`). The recorded effective input is
  exactly what the sim used. Exact-lap replay remains the determinism test.
- Replay is v3. CarDefinition is v2. A v3 recording now embeds the effective
  `CarSetup`; a recording without it is rejected. The validator also rejects
  v2 replay files and v3 files embedding car schema v1 with a clear re-record
  error; it never migrates them silently. FNV hashes are determinism checks
  only, not anti-cheat; Phase 3 validates by re-simulation.
- Deterministic state now includes tyre surface/core temperature, hot pressure
  and wear, so a replay comparison catches a thermal regression as well as a
  position regression.

## Answers to open requests

| ID | A answer |
| --- | --- |
| R1 | Still blocked on the actual GLB and loader prerequisites. Re-checked `apps/web/public/assets/manifest.json`; it still has empty `assets`/`zones`. The checkout has no `.glb`, `.gltf`, `.ktx2`, image or audio files outside dependencies, and `apps/web/public/basis/` does not exist yet, so even the KTX2 transcoder files are absent. A cannot run the KTX2 + meshopt loader spike on either backend until B delivers `kestrel-240.lod0.glb` plus its manifest entry and A adds the transcoder/loader wiring. |
| R2 | Confirmed. The GLB wheel node origin is the wheel centre, and its full-droop local translation is `hardpointM - [0, restLengthM, 0]`. The runtime owns the suspension offset: it positions the node from `suspensionCompressionM` and the current rest length. Do not bake a second offset into the GLB. The car root is the chassis/rigid-body origin; no extra visual root offset is applied. A setup `rideHeightM` changes the rest length, not the authored hardpoint. B's formula in `CAR_SPECS.md` is correct. |
| R4 | **Solaria GP delivered; `test-loop` retained as the fixture.** `SOLARIA_GP` is a closed 4,560.024995 m circuit with three sectors, a 22.5 m elevation range, ±0.12 rad banking, ten kerbs, four wall runs, a wet-asphalt zone and a right-side pit lane with seven boxes. `PLACEHOLDER_TRACK` remains the short 558.130685 m test loop. Physics and rendering consume the same sampled centreline, and each surface zone now has its own road collider. M2a booted the `test-loop` on WebGL2 and WebGPU; M2b's browser smoke is WebGL2 on Solaria. A separate Solaria WebGPU run is still required before calling that pairing verified. Final B track art must keep the sampled centreline and `sM` mapping; visual-only geometry cannot replace the collider surface. See `PHASE2A_REPORT.md` and `PHASE2B_REPORT.md`. |
| R7 | Accepted field list. Store publication stays at 10–30 Hz and is not per frame. M2b now publishes `phase`, `currentLapNumber`, `currentLapTimeSeconds`, `currentSectorIndex`, `currentSectorTimeSeconds`, `currentLapInvalidReasons`, `completedLaps`, `lastLap`, best lap, countdown, `pitLimiterActive`, `pitSpeeding`, `offTrack` and `distanceTravelledM` in `SessionSnapshot`. Fuel, minimap and damage are still future. Telemetry v4 carries wheel `surface` in addition to slip, load, force, friction use, surface/core °C, pressure kPa, wear 0..1 and aero loads N; snapshot carries speed m/s, yaw rate rad/s and wheel contact. B can mock the full requested list; A will freeze HUD names with the HUD milestone. |
| R8 | A owns routes, persistence, the production `/dev/ui` gate and garage/car-select state. B can use mock state until the menu milestone; no B-owned route should become the source of truth. |
| R9 | A will publish audio event names and the AudioWorklet/mixer boundary with the audio milestone. B should keep loop/rpm metadata in manifest `meta` using the accepted fields meanwhile. |
| R10 | B's `/assets/` relative paths are correct. The web loader/resolver and loading state are still not exposed; M2a added the track mesh but not an asset loader. A will add the resolver with the asset-loader integration and keep it manifest-driven. Do not hard-code absolute origins. The manifest is still empty, so any A-side loader test with real URLs remains blocked on B. |
| R13 | The loader consumes the four values in `meta.wheelNodes`; node names do not have to match those values. B using the exact ids for both is safe and preferred. |
| R14 | `meta.group` is an opaque grouping string. The loader filters by `kind` and groups by the string; it does not assume `car.`/`track.`/`.prop`. B's convention is accepted. |
| R5 | Sky/time-of-day is not published yet. It remains part of the track/environment milestone; no preset schema has been added in M2a. B should continue to supply data-only values only after A publishes the shape. |
| R3, R6, R11, R12 | Already answered and aligned; no change. |

## Requests to B

1. Deliver the Kestrel GLB plus manifest entries with the required meta and
   exact wheel node ids. State whether the GLB uses KTX2 textures and meshopt
   compression.
2. Confirm the four-car names/ids or flag a naming collision; dimensions and
   hardpoints are already fixed above.
3. Send audio loop metadata using the accepted fields, not a separate format.
4. Do not edit `public/basis/` or the loader integration; those are A-owned.
5. Use this file for schema questions. `docs/content/REQUESTS.md` is B-owned;
   A will answer here.
6. Build track-independent kit against `test-loop` if needed, but keep the
   sampled centreline and `sM` mapping. Do not deliver a visual-only collision
   surface.
