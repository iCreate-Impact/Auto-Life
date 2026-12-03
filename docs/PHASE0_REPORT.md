# Phase 0 Report (work in progress)

This report is being filled in as the Phase 0 chunks land. It is not the final
Phase 0 sign-off; chunk 8 owns the 30-second backend runs and the finished
measurement table.

## Current status

- Chunks 1-3: complete.
- Chunk 4a: chassis, four raycast suspensions, JSON car definition, settle
  tests, and the shared visual hardpoints are in place.
- Chunk 4b: Pacejka longitudinal/lateral tires, normalized friction ellipse,
  slip relaxation, engine/gearbox/open-differential drivetrain, brakes,
  reverse, no-op extension hooks, and keyboard driving are implemented.
- Chunk 4 is awaiting a human feel review. Numbers below are not a substitute
  for that review.
- Chunk 5: keyboard and standard-mapping gamepad input, normalized
  `InputFrame`, speed-sensitive steering, deadzone/response curves, light
  counter-steer, F4 assists toggle, and input diagnostics are implemented.
  Gamepad support was exercised with a synthetic standard-mapping pad; physical
  gamepad hardware has not been tested yet.
- Chunk 6: F3 overlay, 20 Hz tire/drivetrain telemetry, F5 3D force vectors,
  quality tiers, initial-tier detection, and the adaptive resolution scaler are
  implemented. The scaler was proven by CPU-throttling main-thread rendering,
  not by forcing GPU load in the render worker.
- Chunks 7-8: not started.

## Controls

| Input | Action |
|---|---|
| W / Up | Throttle |
| S / Down | Brake |
| A / D or Left / Right | Steer |
| Space | Handbrake |
| Q / E | Shift down / up (repeated shifts reach neutral and reverse) |
| F3 | Debug overlay |
| F4 | Assists on/off (default on) |
| F5 | Tire force vectors in the 3D view |
| C | Chase / hood camera |

Standard-mapping gamepad: left stick steers, right trigger throttles, left
trigger brakes, A handbrake, LB/RB shift down/up.

## Verified numbers

Measured in the visible Edge/Chromium session at `http://localhost:3000/play`
with the WebGPU worker renderer, high quality tier, 1280x800 CSS viewport:

| Metric | Observed |
|---|---|
| Simulation rate | 119.5-120.7 Hz |
| Render-state rate | 59.7-60.6 Hz |
| Render frame time | ~1.4-1.6 ms average |
| Render FPS | ~60.0 |
| Physics step (worker, `SimulationRunner.advance`) | ~0.12-0.18 ms average |
| Worst measured advance batch | ~0.21 ms steady |
| Sim-to-render state age | ~16.7 ms |
| Dropped time | 0 s |
| Draw calls | 68 high, 35 low, 84 with F5 arrows |
| Triangles | 2,511 high, 1,731 low |
| Resolution scale | 1.00 high, 0.90 medium, 0.70 low |
| JS heap | ~23-33 MB during the session |

The measured physics cost is well below the Phase 0 1 ms budget on this
machine. The mid-range-laptop claim is still an extrapolation because only one
machine has been measured.

Adaptive resolution was tested by moving rendering to the main thread
(`?render=main`) and applying CDP 6x CPU throttling. The effective scale fell
from 1.00 to ~0.85 while frames averaged ~34 ms, then recovered toward 0.95
after the throttle was released. The worker renderer cannot be throttled the
same way by CDP, so that specific load path is covered by unit tests and the
main-thread integration run rather than a real worker GPU-load test.

## Rapier package choice

The physics package uses
`@dimforge/rapier3d-deterministic-compat@0.21.0`, not the plain compat build.
The deterministic build is the one intended for replay and future server-side
validation; it exposes the same rigid-body/collider API while keeping
cross-run arithmetic stable for the same build and JS engine. The client still
uses a fixed 120 Hz step and records effective per-tick inputs (chunk 7) rather
than wall-clock input timestamps.

This is same-engine, same-build determinism only. ECMAScript does not require
`Math.sin`/`cos`/`tan`/`atan`/`atan2` to be bit-identical across engines. All
trigonometry in the deterministic core is routed through
`packages/physics/src/math/trig.ts`; those wrappers must be replaced with
portable approximations before cross-engine replay validation or
cross-engine ghost comparison.

## State channel fallback

`SharedArrayBuffer` is the primary channel: a four-slot seqlock ring carries
render snapshots at 60 Hz. `?state=messages` falls back to `postMessage` when
cross-origin isolation or SAB is unavailable. The message path uses structured
clone of a plain snapshot object, not transferable buffers. That is deliberate:
the snapshot is small and transferable buffers would complicate ownership and
the fallback contract.

Tire telemetry is not put in the render-state ring. It is a separate 20 Hz
`sim/telemetry` message, forwarded to the render worker for the F5 arrows and
stored in Zustand for the F3 panel.

## Vehicle model

- The car is loaded from a versioned JSON definition with runtime validation.
  Invalid schema versions, wheel ids, gear ratios, torque curves, steering
  limits, and wheel inertias are rejected.
- Pacejka B/C/D/E is the single grip source of truth. The old duplicated `mu`
  and peak-slip fields were not carried into the runtime model; longitudinal
  and lateral peak grip come from the Pacejka D terms.
- Combined slip is limited by a normalized friction ellipse. Tire relaxation
  is a distance-based first-order filter using the linear distance/length
  approximation, chosen to avoid relying on `Math.exp` in the core.
- Suspension normal load comes from the raycast spring, damper, and bump stop.
  Tire forces are applied at the contact patches and suspension forces at the
  hardpoints, so pitch, roll, and weight transfer are emergent.
- The drivetrain uses an engine torque curve, six forward ratios, reverse,
  final drive, efficiency, an open differential, brake bias, and a rear
  handbrake. The rev limiter cuts drive torque at redline.
- Extension hooks for tire temperature, wear, aero, and slipstream are called
  with preallocated sample objects and are no-ops in Phase 0.

## Input and assists

Assists only shape the normalized `InputFrame` on the main thread. The physics
core never reads an assist flag, so a recorded/replayed input stream stays
valid.

- Gamepad steering deadzone is 0.12 with a 1.5 response exponent; trigger
  deadzone is 0.04 with a 1.15 exponent.
- Speed-sensitive steering starts reducing authority at 6 m/s and reaches a
  0.45 scale at 55 m/s.
- Light counter-steer begins above 0.6 rad/s plus 0.02 rad/s per m/s of speed,
  adds 0.28 per rad/s of excess yaw, and is capped at 0.22 normalized steering.
  It is not added when the driver is already steering against the rotation.
- Keyboard throttle/brake/steer use rate-limited approach curves so a key tap
  is not an instant step input.
- The sim receives shift requests as one-shot edges; holding a shift key does
  not repeat the shift every tick.

## Debug tooling and quality

- F3 shows renderer, sim, and tire panels: FPS, frame avg/p95/max, render time,
  resolution scale, draw calls, triangles, state age, JS heap, tick/publish
  rates, step avg/max, dropped time, gear, RPM, engine torque, drive torque per
  driven wheel, and per-wheel slip/load/forces/friction usage.
- F5 draws tire force arrows from the latest telemetry and wheel transforms.
  Arrows are colored by axle and scale with the force magnitude.
- `QualityTier` presets:

| Tier | Resolution scale | Shadows | Shadow map | View distance |
|---|---|---|---|---|
| low | 0.70 | off | 0 | 90 m |
| medium | 0.90 | on | 1024 | 160 m |
| high | 1.00 | on | 2048 | 260 m |

- The initial tier is auto-detected from device capabilities; `?tier=` can
  override it and the debug API can switch it at runtime.
- Adaptive resolution multiplies the tier scale by a 0.55-1.0 controller. It
  samples a rolling frame-time window every two seconds, downscales 0.05 when
  the average is more than 18% over the 60 fps target, and upscales 0.05 when
  frames are at or inside the target band. The upscale threshold is slightly
  above target because vsync pins a healthy 60 Hz frame to 16.67 ms; without
  that, a transient slowdown would leave the resolution reduced forever.

One telemetry caveat: engine and drive torque read zero during the 0.12 s gear
shift interruption. That is the intended drivetrain behavior, not a telemetry
bug; a 20 Hz sample can land inside the shift window.

## Tuning surface (chunk 4 review)

Everything below is authored in
`packages/shared/src/cars/prototypeCar.json`; no recompilation is needed for
handling changes, only a dev-server refresh.

| Parameter | What it changes |
|---|---|
| `chassis.massKg`, `centerOfMassM`, `inertiaKgM2` | Overall agility, pitch/roll inertia, and how much load transfer a given force produces |
| `suspension.springRateNPerM` | Ride height and roll/pitch stiffness; higher is flatter but harsher |
| `suspension.damperCompressionNsPerM` / `damperReboundNsPerM` | How quickly suspension motion is controlled; rebound controls the release after a bump |
| `suspension.bumpStopTravelM` / `bumpStopRateNPerM` | When and how hard the suspension stops compressing further |
| `steering.maxAngleDeg` | Maximum front-wheel angle and low-speed turning circle |
| `wheels[].inertiaKgM2` | Wheel spin-up and recovery; lower values react faster and can make wheelspin less stable |
| `tire.pacejka.longitudinal` / `lateral` B/C/D/E | Tire curve shape and peak grip; `D` is the peak friction coefficient and the single grip source of truth |
| `tire.relaxationLengthM` | How quickly tire force builds after a slip change; larger is lazier |
| `tire.rollingResistanceCoefficient` | Coast-down drag at speed |
| `drivetrain.engine.torqueCurve` / `redlineRpm` / `idleRpm` | Engine response, launch torque, and limiter behavior |
| `drivetrain.gearbox.gearRatios` / `finalDrive` / `efficiency` / `shiftTimeSeconds` | Acceleration, top speed, and shift interruption |
| `drivetrain.brakes.maxTorqueNm` / `biasFront` / `handbrakeTorqueNm` | Stopping power, front/rear balance, and rear lockup tendency |
| `chassis.colliderCenterM`, `friction`, `restitution` | Collision envelope and how the body behaves against static boxes |

## Known issues / not yet verified

- At idle the chassis position is visually stable, but Rapier reports a small
  residual vertical velocity (~0.037 m/s) and the body can creep a few
  millimetres over a couple of seconds. This is tracked as a rest/sleeping
  solver investigation; it does not currently cause visible jitter.
- Chunk 4 still needs the human feel review. Runtime numbers and unit tests do
  not establish that the car feels good.
- Physical gamepad hardware, the 30-second WebGPU/WebGL2 runs, replay hashing,
  and cross-engine determinism are not done.
- Adaptive resolution was verified under CPU throttling of main-thread
  rendering, not under worker GPU load.
- The numbers above come from one development machine. Do not treat them as a
  mid-range laptop guarantee.
