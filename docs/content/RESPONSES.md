# A → B handoff and phase status

> Historical note (2026-12-07): this A/B handoff predates the current `main`.
> The schema, loader, Kestrel assets, ghosts and session UI are now merged.
> See [`../PHASE1_STATUS.md`](../PHASE1_STATUS.md) for current status.

Status: the schema handoff is merged on `main` (PR #2), and B's content and
manifest scaffold are merged (PR #3). A is completing the phase work on
`phase1-core`; coordinate only through this file.

M1 is implemented: tire surface/core temperature, pressure and wear now affect
grip; every `CarSetup` field is applied and measured; replay records the
effective setup; determinism guards cover the non-trig math family; and the
Chromium-only Playwright boot smoke passes with `render=main&state=messages`.

M2a is implemented and stopped for review: the `test-loop` placeholder circuit,
shared road/kerb/wall mesh, sampled-track Rapier colliders, surface grip/rolling
mapping, renderer track, replay-track wiring and telemetry v4 surface field are
in the working tree. See [`PHASE2A_REPORT.md`](../PHASE2A_REPORT.md) and
[`FEEL_TUNING.md`](../FEEL_TUNING.md). The work is not committed yet.

C2 is implemented for WebGL2. `apps/web/public/assets/manifest.json` now
contains the three Kestrel LODs and the `kestrel-240` car zone. The runtime
loader fetches the manifest, loads `kestrel-240.lod0.glb` through `GLTFLoader`,
`KTX2Loader`, and `MeshoptDecoder`, and replaces the placeholder car. The
WebGL2 main-thread and worker Playwright boot tests pass with the real GLB and
assert all four full-droop wheel translations. WebGPU remains open because the
local Playwright Chromium exposes no `navigator.gpu`; the WebGPU boot test
skips rather than reporting a false pass.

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

M2a additions on the working tree:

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

## Placeholder track handoff

`PLACEHOLDER_TRACK` is exported from `@auto-life/shared` and is the current
track for the game worker and renderer:

- id `test-loop`, revision `1`, kind `circuit`, closed.
- 558.130685 m sampled length; first and last samples are the same point.
- 14 m asphalt width; positive 0.18 rad bank on the right-hander; kerbs and
  walls on both sides; start-finish plus two sector gates.
- Physics uses `createTrackColliders`; rendering uses `createTrackVisual`, both
  consuming `buildTrackMesh` from the sampled centreline.
- Surface mapping is per collider: asphalt, kerb, concrete and grass. The
  placeholder has one asphalt zone. Mixed `track.surfaces` zones beyond asphalt
  are validated but not split into separate collider sections yet.

B can build track-independent kit against this id and scale. Final track art
must keep the sampled centreline, width/banking and `sM` mapping; do not replace
the collider road with a visual-only mesh.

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

Loader requirements: the game wires `KTX2Loader` and `MeshoptDecoder`. B's cars
use KTX2 textures and meshopt compression, so both are required. The loader
selects `meta.group === "car.<id>"` and `meta.lod === 0`, resolves wheel nodes
through `meta.wheelNodes`, and verifies the full-droop translation before
runtime suspension offset. Cars 2–4 remain gated on the WebGPU half of R1.

## C2 Kestrel result

Build `e001fb11b612e637`:

| LOD | Triangles | Unique primitives | Runtime draw calls | Bytes |
| --- | ---: | ---: | ---: | ---: |
| 0 | 19,864 | 6 | 12 | 170,580 |
| 1 | 4,248 | 6 | 12 | 105,384 |
| 2 | 1,104 | 6 | 12 | 87,660 |

- `EXT_meshopt_compression` and `KHR_texture_basisu` are present on all three.
- Embedded textures are 512x512 ETC1S KTX2; paint and livery are separate
  materials.
- Wheel nodes are exactly `frontLeft`, `frontRight`, `rearLeft`, `rearRight`
  at `hardpointM - [0, 0.30, 0]`.
- `apps/web/public/basis/` now contains `basis_transcoder.js` and
  `basis_transcoder.wasm` from the pinned Three.js package.
- WebGL2 main-thread boot: pass. WebGL2 worker boot with shared state: pass.
- WebGPU: not verified. `navigator.gpu` is absent in the local Playwright
  Chromium, so the test skips. R1 stays partial until a real WebGPU run.
- KTX-Software `ktx validate` was not run because the CLI is absent. The
  Khronos glTF Validator reports 0 errors and the expected unsupported-extension
  / `image/ktx2` warnings.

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
| R4 | **Placeholder track delivered.** `PLACEHOLDER_TRACK` (`test-loop`, revision 1) is a valid closed circuit, 558.130685 m long, with a banked section, kerbs, walls and three sector gates. `buildTrackMesh` is the shared pure mesh builder, and `createTrackColliders` produces the road/kerb trimeshes, grass slab and wall cuboids with a collider→surface map. Rendering and physics use the same sampled centreline. It has been loaded on both WebGL2 and WebGPU; WebGL2 was also driven under throttle with all four wheels on asphalt and no page errors. See `PHASE2A_REPORT.md`. B can build to the `test-loop` id/scale now. Final B track art must keep the sampled centreline and `sM` mapping; visual-only geometry cannot replace the collider surface. |
| R7 | Accepted field list. Store publication stays at 10–30 Hz and is not per frame. Exact HUD store field names and units are still not final because lap/sector, fuel, minimap and pit state do not exist yet (M2b/M3). Telemetry v4 now carries wheel `surface` in addition to slip, load, force, friction use, surface/core °C, pressure kPa, wear 0..1 and aero loads N; snapshot carries speed m/s, yaw rate rad/s and wheel contact. B can mock the full requested list; A will freeze names with the HUD milestone. |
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
