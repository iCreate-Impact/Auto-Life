# Phase 1 Report

Status: **M1 complete; M2a implementation complete and stopped for review.**
Phase 1 as a whole (circuit, hillclimb, four cars, ghosts, sector timing,
telemetry, content integration) is not complete.

## M1 delivered

### Vehicle setup and tire state

- Every dynamic `CarSetup` field is applied by the simulation:
  compound, pressures, camber, toe, spring/damper rates, anti-roll bars, ride
  height, brake bias, differential preload/ramps, final drive, gear ratios and
  aero settings.
- Tire surface temperature, core temperature, hot pressure and wear are
  integrated at 120 Hz. They feed back into longitudinal and lateral force as
  multipliers; the Pacejka curve remains the single peak-grip source.
- Cold-start grip is lower than optimal-temperature grip. Sustained slip heats
  the tire and raises pressure; overheating accelerates wear; wear reduces
  available grip.
- The setup-effect harness varies one field at a time and fails if a field has
  no measurable effect. See
  [`PHASE1_SETUP_EFFECTS.md`](./PHASE1_SETUP_EFFECTS.md). There are no
  unmeasured dynamic fields in the current harness.

### Replay and determinism

- Replay v3 recordings now embed the effective `CarSetup`. A recording without
  it is rejected with a re-record error.
- Deterministic state includes tire surface/core temperature, pressure, wear,
  suspension compression, slip state, gears and aero state, so replay compares
  thermal and mechanical state, not just position.
- Input quantization remains `int16-axis-v1`; recorded inputs are exactly the
  inputs the simulation consumed.
- `docs/DETERMINISM.md` documents the math boundary. Wrappers cover `sin`,
  `cos`, `tan`, `atan`, `atan2`, `exp`, `log`, `pow`, `tanh`, `cbrt` and
  `hypot`; ESLint and a Vitest source guard reject direct calls and wall-clock
  reads.

### Browser smoke

- `pnpm test:e2e` runs a Chromium-only Playwright boot smoke with
  `render=main&state=messages&backend=webgl2&tier=low`.
- The test waits for the engine-ready debug API, requires 20+ simulation ticks,
  checks four telemetry wheels with positive temperature/pressure, and fails on
  page errors.

### Debug UI

- The debug overlay now shows aero drag, front/rear downforce, tire surface and
  core temperature, hot pressure and wear.

### M2a collider spike

- Built a 300 m, 12° banked road as a Rapier trimesh.
- Ran a 1,200 kg car-sized body at 70 m/s over it for 2 seconds at 120 Hz with
  continuous collision detection enabled.
- The body stayed on the surface: no tunneling, no lost contacts, no NaNs, and
  it covered more than 100 m.
- **Chosen approach:** sampled-track trimesh for the driving surface, CCD on
  the car, and separate cuboid/trimesh colliders for walls and kerbs. This
  supports arbitrary banking, elevation and overpasses; a heightfield would
  not.

## Verification

Run on `main` after the M1 changes:

| Command | Result |
| --- | --- |
| `pnpm typecheck` | Pass |
| `pnpm lint` | Pass |
| `pnpm test` | 24 files, 105 tests pass |
| `pnpm test:e2e` | 1 Chromium boot smoke passes |

Measured physics cost: **0.1546 ms average per 120 Hz step** in the browser
worker with thermal and aero active (0.195 ms max, 119.64 Hz, no dropped time).
An interactive production check with the placeholder track measured
0.221–0.260 ms average depending on backend. The budget is under 1 ms average.
The earlier 0.056 ms figure was a flat-ground Node benchmark and is superseded.

## Not done / known gaps

- Kestrel GLB loader spike and cars 2–4: blocked on B’s GLB and a non-empty
  asset manifest. The manifest is still empty and no asset files are present.
- M2a: implemented pending review — placeholder `test-loop`, shared track mesh,
  sampled road/kerb/wall colliders, surface mapping, renderer integration and
  browser validation. See [`PHASE2A_REPORT.md`](./PHASE2A_REPORT.md).
- M2b: lap/sector timing, track limits, pit limiter and session state machine.
- M3/M4: full content integration, ghosts, HUD, garage, hillclimb and final
  telemetry tooling.
- The math wrappers currently delegate to engine `Math`. This is deterministic
  for same-engine, same-build replay only; cross-engine/server validation needs
  portable implementations and new replay vectors.
- Tire thermal/wear coefficients are tuned for Phase 1 testing and should be
  reviewed against longer driving sessions.

## Next gate

M2a is implemented and stopped for review. It needs the placeholder circuit and
surface mapping accepted before M2b starts. M2b then adds lap/sector timing,
track-limit enforcement, the pit limiter and the session state machine.
