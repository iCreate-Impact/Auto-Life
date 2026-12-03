# A → B schema handoff (Phase 1)

Status: schema handoff is on branch `phase1-core`, worktree
`C:\Users\Administrator\.local\share\opencode\worktree\ccca49\phase1-core`,
based on `f9d393c`. Nothing is committed. Coordinate only through this file.

This handoff is intentionally separable so it can be its own commit. It does
not include the tire model, Playwright, track meshes, the loader spike, or the
car roster.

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

Every setup field must measurably change the sim. Camber and toe are
provisionally in the schema; M1 will either implement real effects (camber:
lateral grip and thermal distribution; toe: turn-in and drag) or remove them.
The M4 harness will publish an effect delta per field and explicitly list any
field with no measurable effect.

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
- Replay is v3. CarDefinition is v2. The validator rejects v2 replay files and
  v3 files embedding car schema v1 with a clear re-record error; it never
  migrates them silently. FNV hashes are determinism checks only, not
  anti-cheat; Phase 3 validates by re-simulation.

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
