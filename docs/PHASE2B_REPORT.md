# Phase 2b Report: Solaria GP and Race Rules

> Historical note (2026-12-07): the code is now merged on `main` and the
> loader/manifest are complete. This report describes the state when M2b stopped
> for review; see [`PHASE1_STATUS.md`](./PHASE1_STATUS.md) for current status.

Status: **M2b is implemented and stopped for review.** M2a is committed as
`2b9e77e`; the M2b code commit is `e537262`. The local branch has not been
pushed, and the earlier M2a push attempt was rejected with HTTP 403.

## Branch and content merge

- B's `08d356e` is already an ancestor of the M2a branch point at `353e67e`.
  `git merge 08d356e` therefore reported `Already up to date.` No conflicts were
  invented, and no manifest or asset data was silently adapted.
- `origin/phase1-core` is still at `6c72e5d`; `main` is `8fdcee5`. The local
  `phase1-core` work is ahead of its remote and unpushed.
- The M2a push failed with:
  `remote: Permission to iCreate-Impact/Auto-Life.git denied to FrivolityIguess.`
  and HTTP 403. No credential or permission workaround was attempted.
- Per the stop rule, M2b has not been pushed either. Push after review/sign-off.

## Solaria GP

Solaria GP is authored in `packages/shared/src/tracks/solariaGp.ts` and is now
the default game/renderer circuit. `test-loop` remains the short test fixture.

Measured from `sampleTrackSpline`:

| Property | Value |
| --- | ---: |
| Sampled length | `4560.024994724468 m` |
| Samples | `2282` |
| Marked corners | `14` |
| Sectors | `3` |
| Elevation minimum | `-0.3026346679 m` |
| Elevation maximum | `22.5657088764 m` |
| Elevation range | `22.8683435443 m` |
| Banking range | `-0.11990555` to `0.11985735 rad` |
| Road width | `14` to `18 m` |
| Kerb sections | `10` |
| Wall sections | `4` |
| Pit boxes | `7` |

The circuit is closed: the first and last sampled positions are `[0, 0, 0]`.
The three sector gates are at the start/finish line and at approximately
one-third and two-thirds of the lap. The 14-corner count is the marked/named
layout count, not every small radius change produced by the spline.

The wet-asphalt zone covers 58–62% of the lap (about `2644.81` to `2827.22 m`).
The right-side pit lane has a 60 km/h limit, a 10 m width and a centreline 20 m
right of the racing line. Its seven boxes run along the final straight with
offsets consistent with the right-side lane. Entry is near the end of the lap;
exit is after the start/finish line, so a lap can finish while the limiter is
active.

## Surface-zone colliders

`buildTrackMesh` now emits one road mesh section per authored `track.surfaces`
zone. It interpolates the exact start/end crossing, so adjacent zones share a
boundary instead of a sampling-sized gap. `createTrackColliders` creates a
separate trimesh collider and surface mapping for every section.

Track validation now also requires surface zones to be ordered, non-overlapping
and contiguous from `0 m` to the sampled lap length (with a 1 cm tolerance for
the rounded `test-loop` endpoint). This prevents a valid-looking track from
having an unpaved collider hole.

Solaria exercises `asphalt -> wetAsphalt -> asphalt`. Wet asphalt uses 0.72 grip
and 1.15x rolling resistance. The collider test additionally exercises gravel
and grass zones. `test-loop` stays an all-asphalt fixture.

## M2b race rules

The rules engine is `packages/shared/src/raceSession.ts`. It is pure and
deterministic: it consumes `RaceVehicleSample` ticks and simulation time, never
`Date.now`, `performance.now` or `Math.random`.

Implemented:

- Lap timing, three sector splits, current sector time, completed-lap summaries,
  best valid lap and session-time/distance accumulation. Gate crossings are
  interpolated within the fixed tick, so sector sums equal the lap time exactly
  instead of inheriting tick-boundary error.
- Track limits where a lap is invalidated only when **all four** wheels are off
  the road/kerb for longer than `maxOffTrackSeconds` (0.25 s in the worker).
- Wrong-way detection after 3 s above 3 m/s against the centreline tangent.
- Cut detection: ordered gate crossings are checked every tick. Skipping an
  expected gate, crossing gates out of order, or crossing outside the gate
  lateral corridor (`gate.widthM / 2 + 0.5 m`) adds the `shortcut` reason. The
  old plausible-travel jump check remains as a second guard.
- Pit detection by `s` range and lateral offset, 2 km/h overspeed grace for
  0.5 s, and a `pitLane` invalid reason. Pit-lane entry/exit also marks the
  relevant lap as `inLap`/`outLap`.
- `isLapRecordEligible()` gates best-lap/PB-style use; pit-lane, in-lap and
  out-lap laps remain timed but cannot become the session best.
- Pit limiter helper in `packages/shared/src/pitLimiter.ts`; it clamps throttle
  and adds brake above the Solaria 60 km/h limit.
- Session FSM: `loading`, `countdown`, `running`, `paused`, `finished`; pause
  preserves the displayed lap/sector clock, and a lap limit finishes the session
  on the crossing.
- Reusable `TrackProjector` for nearest-centreline `s`/lateral projection and
  seam-safe forward distance.
- `RACE_RULES` centralizes the deterministic gate corridor, progress-jump,
  wrong-way, and pit-speed grace thresholds shared with a future server.

Worker integration:

- `RapierVehicleSimulation.writeRaceSample` copies position, forward vector,
  speed and four wheel contact/surface states without allocating a new sample.
- `simRuntime` creates the session after the sim, feeds it every fixed step,
  applies the limiter to the next input, and records the **limited** input so a
  replay reproduces what the simulation actually used.
- A `sim/session` message publishes `SessionSnapshot` at telemetry rate; the
  protocol version moved to v3. The Zustand store and debug overlay expose
  phase, lap/sector times, best lap, flags, pit state and distance.

The tests use deterministic 120 Hz scripted sample streams around the full
Solaria lap (timing, all-four-off, one-wheel-off, cut, pit speed, FSM) plus a
real Rapier integration test over the first 360 steps. They are not a recorded
player lap; no valid 4.5 km player replay exists yet.

## Verification

Run on the M2b tree:

| Command | Result |
| --- | --- |
| `pnpm typecheck` | Passed; 4/4 package tasks successful |
| `pnpm lint` | Passed with no output |
| `pnpm test` | Passed; 31 files, 134 tests |
| `pnpm test:e2e` | Passed; 1 Chromium WebGL2 smoke, WebGPU smoke skipped because `navigator.gpu` is unavailable |
| `pnpm build` | Passed; Next.js static build completed |
| `pnpm --filter @auto-life/assets assets:validate` | Passed, but 0 assets; warns the manifest is empty |

The E2E smoke waits for `getSession()?.phase === "running"` and checks lap
number 1. It remains a WebGL2/main-thread/message-channel boot test. A second
smoke requests `backend=webgpu` and skips when `navigator.gpu` is unavailable.
Solaria has not had a real WebGPU run on this machine.

## Asset manifest and Kestrel loader

The checked-in manifest at `apps/web/public/assets/manifest.json` is exactly:

```json
{
  "schemaVersion": 1,
  "id": "phase1-content",
  "buildId": "cbf29ce484222325",
  "baseUrl": "/assets/",
  "assets": [],
  "zones": []
}
```

It passes A's `validateAssetManifest()` unchanged and B's
`assets:validate` script (`0 assets, 0 B`). `buildId` matches the empty sorted
asset set. No fields were added or rewritten.

The Kestrel loader spike remains blocked and was **not** faked:

- The manifest has no asset entries.
- The checkout contains no GLB, GLTF, KTX2, image or audio files outside
  dependencies.
- `apps/web/public/basis/` does not exist, so the Basis transcoder files are
  absent.
- There is no GLTF/KTX2/meshopt loader wiring yet.
- B's `08d356e` is already an ancestor, so merging it again cannot populate the
  manifest.

Consequently there is no WebGPU or WebGL2 Kestrel load result to report. B must
deliver `kestrel-240.lod0.glb`, its manifest entry and the KTX2/meshopt
prerequisites; A then adds the transcoder/loader and runs the two-backend spike.

## Known gaps

- Kestrel loader spike blocked as above.
- The pit lane is data plus timing/limiter behavior, not a separate visual road
  or collider ribbon. Driving the lane uses the low-grip ground slab today.
- The outer visual/physics ground is flat while the road climbs to about 22.5 m.
  Gravel and grass runoff now follow the sampled road elevation, but terrain
  beyond the 10 m runoff strip remains a flat fallback slab; see
  [`IDEAS.md`](./IDEAS.md).
- Wall-contact invalidation is not wired; `maxWallContactSeconds` is published
  but unused.
- Gate-corridor cut detection is implemented, but there is still no recorded
  player lap that exercises every gate at race pace.
- `aero.groundEffect` is authored but still unused. It is explicitly deferred to
  M4 for measurement rather than silently enabled; see
  [`IDEAS.md`](./IDEAS.md) and [`FEEL_TUNING.md`](./FEEL_TUNING.md).
- No production HUD or pit UI; session state is visible in the debug overlay.

M2b stops here for review. Do not push until the milestone is signed off.
