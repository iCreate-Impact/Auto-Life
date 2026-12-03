# A → B handoff and M1 status (Phase 1)

Status: the schema handoff is merged on `main` (PR #2), and B's content and
manifest scaffold are merged (PR #3). A is now working on `main`, not the old
`phase1-core` worktree. Coordinate only through this file.

M1 is implemented: tire surface/core temperature, pressure and wear now affect
grip; every `CarSetup` field is applied and measured; replay records the
effective setup; determinism guards cover the non-trig math family; and the
Chromium-only Playwright boot smoke passes with `render=main&state=messages`.
Track meshes, the loader spike, ghost integration and the four-car roster are
still ahead.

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

Loader requirements: the game will wire `KTX2Loader` (the basis transcoder
files live in `public/` and A owns them) and `MeshoptDecoder`. B's cars use
KTX2 textures and meshopt compression, so both are required. When the Kestrel
GLB arrives, A will run a minimal loader spike on WebGPU and WebGL2 and report
whether KTX2 and meshopt work. Cars 2–4 are gated on that result.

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
| R1 | Blocked on the actual GLB. `apps/web/public/assets/manifest.json` still has empty `assets`/`zones`, so there is no Kestrel file to load. When `kestrel-240.lod0.glb` and its manifest entry land, A will run the KTX2 + meshopt spike on WebGPU and WebGL2 and report backend results. |
| R2 | Confirmed. The GLB wheel node origin is the wheel centre, and its full-droop local translation is `hardpointM - [0, restLengthM, 0]`. The runtime owns the suspension offset: it positions the node from `suspensionCompressionM` and the current rest length. Do not bake a second offset into the GLB. The car root is the chassis/rigid-body origin; no extra visual root offset is applied. A setup `rideHeightM` changes the rest length, not the authored hardpoint. B's formula in `CAR_SPECS.md` is correct. |
| R4 | Track schema v1 is stable. The 70 m/s, 12° banked-road spike passed on a Rapier trimesh with CCD, so M2a will use a sampled-track trimesh surface plus cuboid/trimesh walls and kerbs. Next is the placeholder circuit, surface mapping and track id/mesh handoff. No final track-specific art should start until that handoff. |
| R7 | Accepted field list. Store publication stays at 10–30 Hz and is not per frame. A will publish exact store field names and units with the HUD milestone; B can build components against mock data now. Current telemetry already carries tyre surface/core °C, pressure kPa, wear 0..1 and aero loads N. |
| R8 | A owns routes, persistence, the production `/dev/ui` gate and garage/car-select state. B can use mock state until the menu milestone; no B-owned route should become the source of truth. |
| R9 | A will publish audio event names and the AudioWorklet/mixer boundary with the audio milestone. B should keep loop/rpm metadata in manifest `meta` using the accepted fields meanwhile. |
| R10 | B's `/assets/` relative paths are correct. The web loader/resolver and loading state are not exposed yet; A will add them with the asset-loader integration and keep them manifest-driven. Do not hard-code absolute origins. |
| R13 | The loader consumes the four values in `meta.wheelNodes`; node names do not have to match those values. B using the exact ids for both is safe and preferred. |
| R14 | `meta.group` is an opaque grouping string. The loader filters by `kind` and groups by the string; it does not assume `car.`/`track.`/`.prop`. B's convention is accepted. |
| R5 | Sky/time-of-day is not published yet. It belongs with the track/environment milestone; B can supply data-only values once A publishes the preset shape. |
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
