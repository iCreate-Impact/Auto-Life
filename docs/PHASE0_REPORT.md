# Phase 0 Report

Phase 0 is an architecture spike, not a content milestone. This report records
what was built, what was measured on the development machine, and what remains
unverified. The one gate that automated tests cannot replace is the human feel
review of the car.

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
- Chunk 7: deterministic input recording and replay are implemented. A
  recording embeds the car definition, tick-0 state, one effective `InputFrame`
  per fixed tick, final state, and hash. The worker and Vitest use the same
  replay path. Playback is currently a headless verification pass; visual ghost
  playback is Phase 1 work.
- Chunk 8: 30-second WebGPU and WebGL2 runs are complete, the README has the
  setup, controls, and architecture diagram, and this report replaces the
  in-progress notes. The human feel review is still pending.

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
| R | Start / stop recording (resets the car to spawn on start) |
| P | Replay the latest recording |

Standard-mapping gamepad: left stick steers, right trigger throttles, left
trigger brakes, A handbrake, LB/RB shift down/up.

## Verified numbers

### 30-second runs

Machine: Windows 11 Pro 26100, Intel Core i7-6700 (4C/8T), NVIDIA Quadro
K2200 4 GB, Edge 158.0.4370.45. This is an older desktop, not a mid-range
laptop. Both runs used the visible browser, worker renderer, high quality tier,
1280x800 CSS viewport, SharedArrayBuffer state channel, and 3 seconds of warmup.

Each run held W+A for 30 seconds, producing a steady approximately 8.1 m/s
skidpad circle. The page sampled the debug API once per second for 30 samples.
Values below are means over those samples unless marked otherwise. The frame
p95 figure is the mean of the once-per-second p95 windows, not a percentile of
every raw frame in the 30-second run.

| Metric | WebGPU | WebGL2 |
|---|---|---|
| Mean FPS (minimum sample) | 59.998 (59.995) | 59.998 (59.994) |
| Frame avg | 16.667 ms | 16.667 ms |
| Frame p95 | 16.82 ms | 16.83 ms |
| Worst frame in any 1 s window | 16.97 ms | 16.99 ms |
| Render avg (worker-reported) | 1.52 ms | 1.71 ms |
| Sim-to-render state age | 16.67 ms | 16.67 ms |
| Sim ticks / published states | 119.98 / 60.03 Hz | 119.94 / 59.97 Hz |
| Physics step avg / worst | 0.154 / 0.420 ms | 0.181 / 0.555 ms |
| Draw calls | 64-68 | 65-68 |
| Triangles | 2,463-2,511 | 2,475-2,511 |
| Resolution / scale | 1280x800 @ 1.00 | 1280x800 @ 1.00 |
| Main-thread JS heap | 21-45 MiB | 21-46 MiB |
| Dropped simulation time | 0 s | 0 s |

Both backends were vsync-pinned at 60 fps for the whole run. That is the
correct result for this scene, but it also means the runs did not expose the
GPU headroom or a sustained overload. The heap figure is the main thread's
`performance.memory` value only; worker and GPU memory are not included, so the
1.5 GB tab-memory budget is not fully verified.

The measured physics cost is far below the Phase 0 1 ms budget on this machine.
The mid-range-laptop claim is still an extrapolation because no laptop has been
measured. The Quadro K2200 result is evidence that the architecture is not
pathologically heavy, not proof of the target hardware.

### Other measurements

- Quality tiers: low measured 35 draw calls / 1,731 triangles at 0.70 scale;
  high measured 68 / 2,511 at 1.00. F5 tire arrows raised the high-tier numbers
  to 84 draw calls / 2,591 triangles.
- Adaptive resolution was tested by moving rendering to the main thread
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

## Recording and replay

Recording is an input trace, not a position snapshot. Pressing R resets the car
to the spawn point at tick 0, starts capturing, and downloads a JSON file when
pressed again. P replays the latest recording through a fresh simulation.

- The versioned recording contains the full car definition, the tick-0 vehicle
  state, one `InputFrame` for every fixed tick, the final vehicle state, and an
  FNV-1a 64-bit hash of both state snapshots. The full state includes chassis
  pose/velocities, gearbox state, engine state, and per-wheel spin, steer,
  compression, slip, load, force, contact, temperature, and wear values.
- The worker records the input the simulation actually consumed on each step,
  including shift edges and neutral frames between main-thread input messages.
  This is what makes replay independent of render frame rate and message timing.
- Replay validates the schema version, 120 Hz tick rate, hash algorithm, and
  contiguous tick sequence; rebuilds the car from the embedded definition; then
  feeds the recorded frames from tick 0. It compares both the initial and final
  state hashes.
- The worker and Vitest call the same `replayRecording` function. The Vitest
  test runs a 360-tick scripted drive twice and compares the complete final
  state JSON and hash byte-for-byte.
- Browser verification recorded 275 ticks. Initial hash matched, final hash
  `02dfd82417fefba1` matched, and the downloaded JSON round-tripped through the
  debug replay importer.
- A 275-tick recording is about 44 KB because the car definition dominates the
  file; the per-tick input payload is small.
- Replay is headless verification, not visual ghost playback. The car does not
  animate during P in Phase 0. Ghost rendering and lap-time comparison are
  Phase 1.

This proves same-engine, same-build determinism. It does not prove
cross-engine determinism; see the Rapier package section for the remaining
portable-trig work.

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

## What worked

- The fixed 120 Hz simulation worker, 60 Hz interpolation, versioned
  SharedArrayBuffer ring, and postMessage fallback all held up in the browser.
- WebGPU and WebGL2 both kept 60 fps with the same scene and quality tier on the
  development machine, including 30 seconds of continuous driving input.
- Replay from tick 0 with one effective input per tick reproduced the final
  state and hash byte-for-byte in the worker and in Vitest.
- The F3/F5 debug path was useful enough to catch real behavior: shift-window
  torque zeros, adaptive-resolution recovery, and the state-channel mode.
- The car is controllable on a keyboard with progressive throttle/steer and
  one-shot shifts; the HUD and camera toggles work without React running the
  game loop.

## What did not work yet

- The car has not passed the human feel review. It drives, but "drives" is not
  "feels good"; that judgment belongs to the human reviewer.
- Cross-engine determinism is unproven. The replay hash is only meaningful on
  the same JS engine and build until the trig wrappers become portable.
- Replay has no visual ghost player and no lap-time comparison.
- The adaptive-resolution test used main-thread CPU throttling, not sustained
  GPU load in the render worker.
- Physical gamepad hardware has not been connected. Gamepad support was
  exercised with a synthetic standard-mapping pad.
- There is no Playwright browser suite yet. Phase 0 browser checks were manual
  plus debug-API scripts.
- Total tab memory is not measured. Only the main-thread JS heap is reported.
- WebGPU devices can be lost during development-server HMR after renderer
  class changes. A full page reload or browser restart restores the session.

## Phase 1 recommendations

1. Do the human feel review before adding content. Tune tire curves, steering
   response, gearing, and weight transfer against a fixed test track, and keep
   the current tuning table as the starting point.
2. Add a track and lap timing before ghosts. A ghost is only useful once the
   start line, lap invalidation, and finish conditions are deterministic.
3. Add full snapshot/restore so a lap can start from an arbitrary tick, not only
   from spawn. This is also the path to mid-lap ghost capture and server
   validation.
4. Replace the trig wrappers with portable approximations, then test replay
   across browsers and JS engines. Keep the same-engine hash test as a fast
   regression gate.
5. Add Playwright smoke coverage for boot, input, recording, replay, and both
   backends. Keep the debug API stable for tests.
6. Measure total tab memory and run on a mid-range laptop and a low-end GPU.
   Report CPU/GPU frame cost separately, not just vsync-locked FPS.
7. Keep visual ghost playback on the Phase 1 list; the current replay is a
   verification pass, not a gameplay feature.

## Known issues / not yet verified

- At idle the chassis position is visually stable, but Rapier reports a small
  residual vertical velocity (~0.037 m/s) and the body can creep a few
  millimetres over a couple of seconds. This is tracked as a rest/sleeping
  solver investigation; it does not currently cause visible jitter.
- Chunk 4 still needs the human feel review. Runtime numbers and unit tests do
  not establish that the car feels good.
- Physical gamepad hardware and cross-engine determinism are not tested.
  Replay hashing is verified only on this JS engine and build.
- The 30-second runs were vsync-limited and not a GPU stress test. Total tab
  memory and worker heaps are not measured.
- WebGPU may lose its device after development-server HMR; restart the page or
  browser. This is a development workflow issue, not a replay determinism
  failure.
- Replay is a headless verification pass. There is no visual ghost playback or
  lap-time comparison yet.
- Recordings always start from the spawn state, so there is no mid-session
  snapshot/restore path yet. This is sufficient for Phase 0 but will need a
  full state restore before time-attack laps start mid-track.
- Adaptive resolution was verified under CPU throttling of main-thread
  rendering, not under worker GPU load.
- The numbers above come from one development machine. Do not treat them as a
  mid-range laptop guarantee.
