# Phase 2a Report: Track Foundation

Status: **M2a signed off and committed on `phase1-core` as `2b9e77e`.** B's
`08d356e` content scaffold was already an ancestor of `353e67e`; merging it into
`phase1-core` is a no-op (`Already up to date.`) rather than a new content merge.
The local branch has not been pushed: the attempt was rejected with HTTP 403
(`Permission to iCreate-Impact/Auto-Life.git denied to FrivolityIguess`).
M2b supersedes the timing, surface-split and track-default gaps below; see
[`PHASE2B_REPORT.md`](./PHASE2B_REPORT.md).

## What M2a delivers

### Placeholder circuit

- `packages/shared/src/tracks/placeholderTrack.ts` defines `test-loop`, a
  closed 558.130685 m circuit with a start straight, banked right-hander,
  tighter left-hander, return straight, three sector gates, kerbs and walls.
- The start line is at the origin and the car spawns on it facing +Z.
- The track is data. Physics and rendering both sample the same centreline.
- The asphalt surface zone now covers 558.1306 m instead of stopping 8.13 m
  short. The 0.000085 m difference is below the one-millimetre sampling scale
  and is only the rounded zone endpoint.

### Shared track mesh

- `packages/shared/src/trackMesh.ts` extrudes road, kerb and wall strips from
  `sampleTrackSpline`. It has no DOM, Three.js or Rapier imports.
- Road edges follow the sampled width and banking. The banked-width test confirms
  the left edge is higher and the edge-to-edge distance matches `widthM`.
- The renderer consumes the same triangles as the collider, so the visual road
  cannot drift away from the driven road.

### Colliders and surface mapping

- `packages/physics/src/track/TrackColliders.ts` creates:
  - one road trimesh with `RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES`;
  - a separate kerb trimesh;
  - a large grass slab 0.12 m below the road;
  - a chain of fixed cuboids for walls.
- A collider-handle → `TrackSurfaceKind` map lets each wheel ray identify
  asphalt, kerb, concrete or grass. Unknown handles fall back to asphalt.
- `packages/physics/src/track/surfaces.ts` applies surface grip and rolling
  resistance. Grass is 0.52 grip / 5× rolling drag; kerb is 0.90 / 1.2×;
  concrete is 0.92 / 1.05×.
- `RapierVehicleSimulation` accepts an optional `track`; the default remains the
  flat Phase 0 ground so existing tests and probes do not change.
- Replay accepts an optional track and the worker passes `PLACEHOLDER_TRACK`, so
  a recording made on the placeholder replays on the same surface.
- Telemetry v4 adds the per-wheel `surface` field. The debug overlay shows it in
  the existing Surface column.

### Renderer and worker

- `packages/engine/src/render/trackVisual.ts` builds the placeholder road,
  kerbs and walls from the shared mesh.
- `TrackEnvironment` accepts an optional track and lowers the grass plane to
  match the physics slab. `SceneRenderer` supplies `PLACEHOLDER_TRACK`.
- `apps/web/src/workers/simRuntime.ts` builds the game simulation and track
  replay with `PLACEHOLDER_TRACK`.

## Collider spike

`packages/physics/src/track/TrackColliderSpike.test.ts` now covers five cases,
all at 120 Hz with CCD on a 1,200 kg car-sized body:

| Case | Speed | Result |
| --- | ---: | --- |
| 12° banked straight | 70 m/s | Stays in contact; no NaNs or tunneling. |
| 2 m overlapped seam between two trimeshes | 70 m/s | Crosses without a vertical launch. |
| 12° banked curved section | 70 m/s | Follows the curve with a radial correction; vertical velocity stays bounded. |
| Crest | 70 m/s | Lands on the same trimesh with bounded vertical velocity. |
| 6 cm road-to-kerb step | 65 m/s | Crosses without launch and with finite clearance. |

Disabling `FIX_INTERNAL_EDGES` caused four of the five cases to fail with
vertical launches or crest fall-through (`minClearance -34.96` in the observed
failure). The flag is required and stays enabled.

## Validation results

Run on the working tree after the M2a changes:

| Command | Result |
| --- | --- |
| `pnpm typecheck` | Pass; 4/4 package tasks, 6.74 s. |
| `pnpm lint` | Pass; no output. |
| `pnpm test` | 28 files, 115 tests pass; 6.58 s. |
| `pnpm test:e2e` | 1 Chromium boot test passes; 6.4 s total. |
| `pnpm build` | Success, exit 0; Next.js compiled in 0.46 s, TypeScript 3.2 s, four static routes. |

The Chromium boot smoke requests
`render=main&state=messages&backend=webgl2&tier=low`.

Additional production-build browser check (`next start`, low tier):

| Backend | Ready | Wheels | Result |
| --- | --- | --- | --- |
| WebGL2 | `mode=main`, `state=messages` | 4 asphalt, 4 contact | Track visible; car held y ≈ 0.543 at rest and y ≈ 0.495 after 4.5 s of throttle, travelled 37.5 m, no page errors. |
| WebGPU | `mode=main`, `state=messages` | 4 asphalt, 4 contact | Rendered at 120 Hz; no page errors. |

## Physics cost

Browser-worker measurement with thermal and aero active at 5.15 s and
15.5 m/s: **0.1546 ms average per step**, **0.1950 ms maximum**, **119.64 Hz**,
with no dropped time. Rear tire surface temperatures were about 80 °C, drag was
88.4 N and front downforce was 29.0 N.

Interactive production check with the placeholder track loaded:

- WebGL2: 0.221 ms average, 0.280 ms max, 119.8 Hz after ~12 s.
- WebGPU: 0.260 ms average, 0.355 ms max, 120.4 Hz after ~4 s.
- Startup showed JIT spikes up to 12.1 ms; steady-state warmed cost is
  approximately 0.12–0.27 ms.

This remains well under the 1 ms average budget. The earlier Phase 1 report's
0.056 ms figure was a flat-ground Node benchmark and is superseded by these
browser-worker numbers for the current question.

## Known limits and gaps

- **Fixed in M2b:** `buildTrackMesh` now emits one road section per authored
  surface zone, and `createTrackColliders` creates a separate collider and
  surface mapping for each. Solaria GP exercises wet asphalt; the collider test
  also covers gravel and grass.
- **Fixed in M2b:** lap/sector timing, all-four-wheels-off limits, cut
  detection, pit limiter and the session state machine now exist in
  `packages/shared/src/raceSession.ts` and the worker integration.
- `aero.groundEffect` remains authored but unused. It is explicitly deferred to
  M4 in [`IDEAS.md`](./IDEAS.md); see also [`FEEL_TUNING.md`](./FEEL_TUNING.md).
- The Kestrel GLB loader spike is still blocked: `apps/web/public/assets/manifest.json`
  is empty, the checkout contains no GLB, KTX2, image or audio assets, and
  `apps/web/public/basis/` is absent. There is also no GLTF/KTX2/meshopt loader
  wiring yet. The WebGPU/WebGL2 loader result cannot be reported until B
  delivers the file and manifest entry and A adds the transcoder/loader.
- There is no wall-contact invalidation yet; the rule is published but not
  wired. It is listed in [`IDEAS.md`](./IDEAS.md).

## Stop point

M2a stops here for review. M2b should not begin until the placeholder circuit
and surface mapping are accepted.
