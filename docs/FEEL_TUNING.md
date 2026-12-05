# Feel and Tuning Guide

This document is the tuning reference for the Phase 1 Kestrel 240 and the
current physics stack. It covers every player-facing setup field, the authored
car/platform constants that change feel, and a repeatable ten-lap stint that
shows the lap-time cost of cold tires and wear.

The authoritative data lives in:

- `packages/shared/src/cars/prototypeCar.json` — Kestrel dimensions, engine,
  gearbox, brakes and setup defaults/limits.
- `packages/shared/src/carSetup.ts` — setup schema and validation.
- `packages/shared/src/tireCompounds.ts` — central Pacejka and thermal table.
- `packages/physics/src/vehicle/TireThermal.ts` — thermal/pressure/wear
  integration and force multipliers.
- `packages/physics/src/sim/RapierVehicleSimulation.ts` — vehicle assembly,
  suspension, drivetrain, aero and surface application.
- `packages/physics/src/track/surfaces.ts` — surface grip and rolling drag.

## How to judge a change

Use the debug overlay (`?debug=1`) and the setup-effect harness:

```bash
pnpm vitest run packages/physics/src/sim/setupEffects.test.ts
pnpm vitest run packages/physics/src/sim/stintBenchmark.test.ts
```

The setup-effect harness changes one field at a time and fails if its chosen
metric does not move. It is a regression guard, not a lap-time oracle. The
current measured deltas are in
[`PHASE1_SETUP_EFFECTS.md`](./PHASE1_SETUP_EFFECTS.md).

When you tune, change one field, run a fixed stint or a fixed manoeuvre, and
write down the before/after. Do not tune two fields at once unless you are
looking for an interaction.

## Player-facing setup fields

All fields are validated against the per-car limits. Ranges below are the
Kestrel's limits, not the wider generic schema bounds.

### Tires

| Field | Default | Range / step | What it does |
| --- | ---: | --- | --- |
| `tire.compound` | `sport` | `street`, `sport`, `slick` | Selects the Pacejka curve, rolling resistance, relaxation length and thermal window. `street` is the low-grip, cool-running option; `slick` has the most grip, the highest optimal temperature and the fastest wear. |
| `tire.pressureKPa.front` | 220 | 160–280, 5 | Cold fill pressure. Hot pressure follows core temperature; grip peaks near 235 kPa for sport and falls by about 0.1% per kPa away from it. |
| `tire.pressureKPa.rear` | 210 | 160–280, 5 | Same as front. A lower rear pressure gives a little more rear compliance on paper, but the main effect here is the pressure-grip curve. |
| `tire.camberDeg.front` | -1.5 | -4.0–0.0, 0.1 | Negative camber trades some longitudinal grip for lateral grip. More negative front camber sharpens turn-in. |
| `tire.camberDeg.rear` | -1.0 | -4.0–0.0, 0.1 | More negative rear camber adds lateral grip but reduces traction; too much rear camber makes the car nervous under power. |
| `tire.toeDeg.front` | +0.1 | -0.5–+0.5, 0.05 | Positive is toe-in in this model. Toe changes static steer and adds `3 × normalLoad × abs(toeRad)` of drag at speed. Small positive values stabilise the straight; large values scrub speed and heat the tires. |
| `tire.toeDeg.rear` | +0.1 | -0.5–+0.5, 0.05 | Same drag model. Rear toe has a larger effect on straight-line speed and on the car's tendency to rotate on a trailing throttle. |

Compound reference points:

| Compound | Peak lateral D | Optimal surface | Useful window | Full-wear grip loss |
| --- | ---: | ---: | ---: | ---: |
| `street` | 0.90 | 75 °C | ±55 °C | 30% |
| `sport` | 1.05 | 90 °C | ±50 °C | 28% |
| `slick` | 1.22 | 105 °C | ±45 °C | 35% |

### Suspension

| Field | Default | Range / step | What it does |
| --- | ---: | --- | --- |
| `suspension.springRateNPerM.front` | 39,000 | 15,000–80,000, 500 | Higher rate reduces body movement and adds load transfer. It makes the car feel sharper but less compliant over crests and kerbs. |
| `suspension.springRateNPerM.rear` | 39,000 | 15,000–80,000, 500 | Rear spring rate controls rear ride height and power-on squat. Stiffer rear gives a more aggressive, less planted feel. |
| `suspension.damperCompressionNsPerM.front` | 2,600 | 500–8,000, 50 | Controls bump absorption. Low values let the body move quickly over kerbs; high values make the car feel harsh and can skip over a crest. |
| `suspension.damperCompressionNsPerM.rear` | 2,600 | 500–8,000, 50 | Same at the rear. Too much rear bump damping can make traction worse over bumps. |
| `suspension.damperReboundNsPerM.front` | 3,400 | 500–8,000, 50 | Controls how quickly the spring extends after a bump. More rebound slows weight transfer back to the outside; too much can pack the suspension down. |
| `suspension.damperReboundNsPerM.rear` | 3,400 | 500–8,000, 50 | Same at the rear. Rebound tuning is the main tool for kerb/crest stability. |
| `suspension.antiRollBarNPerM.front` | 0 | 0–50,000, 500 | Couples the left and right front compression. More front bar reduces front grip and adds understeer. |
| `suspension.antiRollBarNPerM.rear` | 0 | 0–50,000, 500 | More rear bar reduces rear grip and adds oversteer. This is the quickest balance change once the springs are close. |
| `suspension.rideHeightM.front` | 0.00 | -0.08–+0.08, 0.005 | Raises/lowers the front rest length. It changes static ride height and the load on the bump stops; it does not move the hardpoint. |
| `suspension.rideHeightM.rear` | 0.00 | -0.08–+0.08, 0.005 | Same at the rear. Raising the rear adds a little rake; lowering it can make the rear bottom out. |

### Brakes and drivetrain

| Field | Default | Range / step | What it does |
| --- | ---: | --- | --- |
| `brakes.biasFront` | 0.62 | 0.30–0.80, 0.01 | Share of brake torque sent to the front axle. More front bias is stable but lengthens stopping and can lock the fronts; less front bias rotates the car but can lock the rears. |
| `drivetrain.differentialPreloadNm` | 0 | 0–2,000, 10 | Constant coupling between the two driven wheels. More preload reduces inside-wheel spin and makes the rear more stable, at the cost of understeer. |
| `drivetrain.differentialPowerRampDeg` | 45 | 0–90, 1 | Additional locking under drive, proportional to wheel-speed difference. More ramp = more locked under power, more understeer and more inside-wheel drag. |
| `drivetrain.differentialCoastRampDeg` | 30 | 0–90, 1 | Additional locking on a trailing throttle. More coast ramp stabilises the rear on entry but can make the car reluctant to rotate. |
| `drivetrain.finalDrive` | 3.7 | 2.5–5.5, 0.01 | Final reduction. Higher values multiply torque and cut top speed; lower values do the opposite. |
| `drivetrain.gearRatios` | `[3.2, 2.1, 1.5, 1.15, 0.92, 0.78]` | 1–8 ratios, each 0.05–10 | Individual gear ratios. Close ratios keep the engine in its power band; long ratios reduce shift frequency and improve top speed. |

### Aero

| Field | Default | Range / step | What it does |
| --- | ---: | --- | --- |
| `aero.frontDownforceSetting` | 0.30 | 0.00–1.00, 0.01 | Scales front downforce. More front downforce adds front grip at speed, sharpens turn-in and moves balance toward oversteer. |
| `aero.rearDownforceSetting` | 0.40 | 0.00–1.00, 0.01 | Scales rear downforce. More rear downforce stabilises the rear at speed and moves balance toward understeer. |

The current aero implementation applies drag and front/rear downforce at the
axle positions. Drag depends on the authored car `dragCoefficient` and
`frontalAreaM2`; the two setup settings change downforce only, not drag.

## Authored car constants

These are changed in `prototypeCar.json`, not from the in-game setup screen.
They are validated by `validateCarDefinition`. The "practical range" is tuning
guidance for a Kestrel-class car, not a runtime validation limit.

| Constant | Current | Practical range | Feel effect |
| --- | ---: | --- | --- |
| `chassis.massKg` | 1,280 | 900–1,600 | Inertia and load transfer. Lighter is more agile; heavier is more stable but slower to change direction. |
| `chassis.centerOfMassM` | `[0, -0.12, 0]` | y -0.30–0.05; z -0.4–0.4 | Lower COM reduces roll and pitch. Rearward COM adds rotation and oversteer. |
| `chassis.inertiaKgM2` | `[520, 1700, 1600]` | 0.5×–1.5× | Yaw inertia is the `[1]` value. Lower yaw inertia makes the car turn in faster and feel twitchy; higher values make it lazy and stable. |
| `chassis.linearDamping` | 0.03 | 0–0.10 | Numerical drag. Raise only for stability, not as a handling tool. |
| `chassis.angularDamping` | 0.18 | 0.05–0.40 | Yaw damping. Higher values make the car feel heavy and slow to rotate. |
| `suspension.restLengthM` | 0.30 | 0.20–0.45 | Ride height and wheel travel. Changing it moves the visual/ray origin relationship; keep hardpoints fixed. |
| `suspension.maxCompressionM` | 0.20 | 0.10–0.30 | Suspension travel before the bump stop. More travel absorbs kerbs and crests better. |
| `suspension.bumpStopTravelM` | 0.12 | 0.05–0.20 | Travel before the bump-stop rate applies. |
| `suspension.bumpStopRateNPerM` | 160,000 | 50,000–300,000 | Stiffness after bump-stop contact. Too high makes kerbs and crests feel like walls. |
| `steering.maxAngleDeg` | 32 | 20–40 | Maximum front wheel angle. High values help hairpins but make high-speed inputs too aggressive because there is no speed-sensitive steering. |
| `aero.dragCoefficient` | 0.32 | 0.20–0.45 | Straight-line drag. |
| `aero.frontalAreaM2` | 1.90 | 1.6–2.2 | Scales both drag and downforce. |
| `aero.frontDownforceCoefficient` | 0.35 | 0.10–0.80 | Front downforce before the setup multiplier. |
| `aero.rearDownforceCoefficient` | 0.42 | 0.10–0.90 | Rear downforce before the setup multiplier. |
| `aero.groundEffect` | min 0.04, max 0.18, gains 0.25/0.20 | Not currently active | Reserved for ride-height-sensitive downforce. It is authored but not used by `updateAero` yet. Do not tune it expecting a change. |
| `drivetrain.engine.idleRpm` | 850 | 700–1,100 | Idle and auto-shift floor. |
| `drivetrain.engine.redlineRpm` | 7,200 | 6,000–9,000 | Auto upshift point (redline minus 250 rpm). |
| `drivetrain.engine.torqueCurve` | 180–320 Nm | Dyno-shaped curve | Throttle response and acceleration. Keep it monotonic or the auto shift logic will feel inconsistent. |
| `drivetrain.gearbox.efficiency` | 0.92 | 0.85–0.98 | Wheel torque and coast drag. |
| `drivetrain.gearbox.shiftTimeSeconds` | 0.12 | 0.05–0.30 | Time with drive torque cut during a shift. Short is crisp but can upset the car; long feels lazy. |
| `drivetrain.brakes.maxTorqueNm` | 9,000 | 5,000–12,000 | Maximum brake torque. |
| `drivetrain.brakes.handbrakeTorqueNm` | 3,200 | 1,000–5,000 | Rear handbrake torque. |
| `wheels[].radiusM` | 0.32 | 0.28–0.36 | Rolling radius and ride height. Keep the visual GLB consistent. |
| `wheels[].inertiaKgM2` | 6 | 2–12 | Wheel spin-up and lock-up. Lower values respond faster to throttle and brakes. |
| `tireSet.gripScale` | 1.0 front/rear | 0.85–1.10 | Per-axle multiplier on the compound's force. It is a multiplier, not a second mu. Use only for car identity, not as the main balance tool. |

### Tire model constants

The compound table is the only authored grip source. The simulation scales the
Pacejka forces with temperature, pressure, wear, camber and surface; it does not
add a second friction coefficient.

| Constant group | Current (sport) | Practical range | Feel effect |
| --- | ---: | --- | --- |
| Pacejka `D` longitudinal / lateral | 1.15 / 1.05 | 0.8–1.4 | Peak force. This is the main compound grip lever. |
| Pacejka `B`, `C`, `E` | 10.5, 1.65, 0.9 (long); 8.5, 1.35, 0.85 (lat) | Shape depending | Slip at which peak occurs and how quickly force falls after peak. Change only with tire model tests. |
| `rollingResistanceCoefficient` | 0.012 | 0.008–0.020 | Coast-down drag and speed loss. |
| `relaxationLengthM` | 0.35 | 0.20–0.60 | How quickly slip builds after a steering or throttle input. Short is sharp; long is lazy. |
| `thermal.surface.optimalTempC` | 90 | 70–110 | Temperature for reference grip. |
| `thermal.surface.windowC` | 50 | 30–70 | Width of the useful temperature window. Smaller is more temperature-sensitive. |
| `thermal.surface.heatGainPerSlip` | 0.24 | 0.15–0.35 | Heating from friction work. Higher values make a stint heat up faster. |
| `thermal.surface.coolingPerSecond` | 0.04 | 0.02–0.08 | Passive cooling. |
| `thermal.core.heatTransferPerSecond` | 0.09 | 0.05–0.15 | Coupling from surface to core. |
| `thermal.pressure.heatGainKPaPerC` | 0.38 | 0.25–0.50 | Hot-pressure rise. |
| `thermal.pressure.gripSensitivityPerKPa` | 0.001 | 0.0005–0.002 | Grip loss per kPa away from optimal. |
| `thermal.wear.ratePerFrictionUsage` | 0.00035 | 0.0002–0.0006 | Wear per second at full friction usage. |
| `thermal.wear.gripLossAtFullWear` | 0.28 | 0.20–0.40 | Fraction of grip lost at `wear01 = 1`. |
| `thermal.wear.temperatureMultiplier` | 1.6 | 1.2–2.0 | Wear rate multiplier outside the thermal window. |

The force multipliers are clamped to 0.20–1.30. The temperature penalty is
quadratic outside the window; the pressure scale is clamped to 0.70–1.02; the
wear scale is linear. Camber adds lateral grip and removes longitudinal grip.
The exact formulas are in `packages/physics/src/vehicle/TireThermal.ts`.

## Surface mapping

Wheel rays identify the collider they hit. Each authored `track.surfaces` zone
becomes its own road trimesh, so the collider handle resolves the exact zone.
Kerbs, walls and the grass slab are separate colliders too. The surface then
scales the Pacejka force and rolling resistance:

| Surface | Grip scale | Rolling-resistance scale | Notes |
| --- | ---: | ---: | --- |
| Asphalt | 1.00 | 1.00 | Reference. |
| Wet asphalt | 0.72 | 1.15 | Solaria GP wet section at 58–62% of the lap. |
| Concrete | 0.92 | 1.05 | Walls and concrete run-off. |
| Kerb | 0.90 | 1.20 | 6 cm placeholder kerbs; also a geometry step. |
| Grass | 0.52 | 5.00 | Run-wide penalty; the car should be slow and slidey. |
| Dirt | 0.50 | 6.00 | Not used by an authored track yet. |
| Gravel | 0.42 | 8.00 | Not used by an authored track yet. |

Solaria GP uses three road zones: asphalt, wet asphalt, then asphalt. The split
is exercised by the collider test, which also covers gravel and grass zones.
`test-loop` remains an all-asphalt test fixture.

## Race-rules tunables

The worker currently runs a practice session with these values:

| Parameter | Current | Effect |
| --- | ---: | --- |
| `countdownSeconds` | 0 | No start hold in the current boot flow; the state machine supports a countdown. |
| `lapLimit` | unlimited | Practice mode. A finite value finishes the session on the lap crossing. |
| `timeLimitSeconds` | unlimited | Optional session timeout. |
| `trackLimits.maxOffTrackSeconds` | 0.25 s | Grace before a lap is invalidated when **all four** wheels are off the road/kerb. One wheel off is allowed. |
| `trackLimits.wrongWaySeconds` | 3 s | Time above 3 m/s pointing more than 90° from the track tangent. |
| `trackLimits.maxWallContactSeconds` | 0.5 s | Published but not wired yet; see `IDEAS.md`. |
| Pit speed limit | 60 km/h | Read from Solaria GP's `pitLane.speedLimitKph`. |
| Pit overspeed grace | 2 km/h + 0.5 s | Tolerance and duration before `pitLane` invalidates the lap. |
| Pit limiter | automatic | Clamps throttle and adds brake above the limit; the recorded input is the limited input. |
| Cut detection | `max(4 m, speed × dt × 4 + 2 m)` | Forward projection jump that invalidates the lap as `shortcut`. |

The rules engine is `packages/shared/src/raceSession.ts`; the pit-limiter aid is
`packages/shared/src/pitLimiter.ts`. Both are deterministic and consume sample
ticks/time, not wall-clock time.

## Platform constants that affect feel

| Constant | Current | Effect |
| --- | ---: | --- |
| Fixed timestep | 1/120 s | Smaller steps are more stable but cost more; do not change without re-running replays and collider tests. |
| Solver iterations | 12 | Contact stability and cost. Lower values can let the car sink or jitter on kerbs. |
| CCD on chassis | enabled | Prevents tunneling at 60+ m/s. Keep it on. |
| `MAX_SLIP_RATIO` | 4 | Clamp on the Pacejka slip input. |
| `MAX_SLIP_ANGLE_RAD` | π/2 | Clamp on slip angle. |
| Auto upshift margin | 250 rpm | Shift feel near redline. |
| Auto downshift | 1,900 rpm | Downshift aggressiveness. |
| Stop speed | 1.5 m/s | Slip denominator floor; lower values make low-speed tire forces noisier. |
| Tire ambient | 20 °C | Starting temperature when no benchmark override is supplied. |

There is no traction-control or ABS model in the current simulation. The input
frame has no assist flags; the car relies on the tire model, brake bias and
driver modulation. Do not tune a nonexistent TC/ABS parameter. If assists are
added, they should be a deterministic layer around the same tire/brake forces,
not a second physics path.

## Ten-lap stint: cold vs warm vs worn

This is a repeatable synthetic stint, not a real circuit lap. The car holds
`steer = -0.13`, `throttle = 0.16`, starts at 16 m/s and drives a 35 m circle on
flat asphalt at 120 Hz. One "lap" is one 360° orbit, about 16 seconds. Each
number is the mean of the four tires at the lap crossing.

Run it with:

```bash
pnpm vitest run packages/physics/src/sim/stintBenchmark.test.ts
```

The test asserts the relationships below; the exact seconds are reference
values from this development machine.

| Lap | Cold lap time (s) | Cold surface / core (°C) | Cold wear | Warm lap time (s) | Warm surface / core (°C) | Warm wear | Worn lap time (s) | Worn surface / core (°C) | Worn wear |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 18.058 | 47.3 / 33.6 | 0.50% | 16.783 | 75.8 / 74.8 | 0.29% | 17.900 | 78.7 / 75.8 | 50.33% |
| 2 | 16.408 | 60.7 / 48.5 | 0.83% | 16.067 | 72.9 / 68.0 | 0.59% | 17.508 | 77.6 / 71.0 | 50.69% |
| 3 | 16.150 | 66.3 / 56.7 | 1.15% | 16.092 | 71.8 / 65.7 | 0.90% | 17.625 | 77.4 / 69.9 | 51.04% |
| 4 | 16.217 | 68.8 / 60.7 | 1.47% | 16.192 | 71.4 / 64.8 | 1.21% | 17.775 | 77.3 / 69.7 | 51.40% |
| 5 | 16.275 | 70.0 / 62.5 | 1.78% | 16.250 | 71.2 / 64.4 | 1.52% | 17.875 | 77.3 / 69.6 | 51.77% |
| 6 | 16.300 | 70.6 / 63.4 | 2.10% | 16.283 | 71.1 / 64.3 | 1.84% | 17.942 | 77.4 / 69.6 | 52.13% |
| 7 | 16.333 | 70.9 / 63.9 | 2.41% | 16.317 | 71.1 / 64.2 | 2.15% | 17.975 | 77.5 / 69.7 | 52.50% |
| 8 | 16.342 | 71.1 / 64.1 | 2.73% | 16.342 | 71.2 / 64.3 | 2.47% | 18.000 | 77.5 / 69.7 | 52.86% |
| 9 | 16.350 | 71.2 / 64.2 | 3.04% | 16.342 | 71.2 / 64.3 | 2.78% | 18.025 | 77.6 / 69.8 | 53.23% |
| 10 | 16.367 | 71.2 / 64.3 | 3.36% | 16.367 | 71.2 / 64.3 | 3.10% | 18.042 | 77.6 / 69.9 | 53.60% |

Key deltas:

| Comparison | Delta |
| --- | ---: |
| Cold lap 1 vs warm lap 1 | +1.275 s slower cold |
| Cold lap 1 vs cold lap 3 | -1.908 s warm-up |
| Warm best (lap 2) vs cold best (lap 3) | +0.083 s slower cold |
| Worn lap 3 vs warm lap 3 | +1.533 s slower worn |
| Worn lap 10 vs warm lap 10 | +1.675 s slower worn |

Interpretation:

- Cold tires cost most on the first lap. The cold surface starts at 20 °C and
  the core at 20 °C, so both the temperature penalty and the cold pressure are
  below the sport compound's 90 °C / 235 kPa reference.
- The first cold lap is also a rolling-start acceleration lap; the warm stint
  starts at 90 °C but still has a first-lap penalty from pressure and slip
  relaxation settling.
- Wear is a sustained per-lap cost. At 50% starting wear the car loses more
  than 1.5 s per lap in this low-speed circle, and the wear rate continues to
  climb because the tire runs hot.
- These deltas are for this fixed stint. Real circuit load, camber and kerb
  usage will change absolute times. Use the direction and relative size, not
  the exact seconds, when tuning.

## Suggested tuning order

1. **Tire compound and pressures.** Pick the compound first; it is the largest
   grip and thermal change. Then set cold pressures near the intended hot
   pressure. On this model, sport peaks around 235 kPa hot.
2. **Springs and ride height.** Set a ride height that does not bottom out on
   the kerbs and crests. Then balance the car with spring rate.
3. **Anti-roll bars.** Use the bars for fine balance. Front bar = more
   understeer; rear bar = more oversteer.
4. **Dampers.** Tune bump first for kerb/crest absorption, then rebound for
   weight-transfer control.
5. **Brake bias.** Tune on a straight and in a trail-brake corner. If the car
   spins under braking, move bias forward; if it will not rotate, move it back.
6. **Differential.** Add preload/power ramp for traction and stability. Expect
   understeer on power as the cost.
7. **Final drive and gears.** Set top speed and acceleration last; they do not
   fix a balance problem.
8. **Aero.** Use front/rear settings to trim high-speed balance. More rear
   downforce is the safe direction for a nervous car; more front is the tool
   for a car that will not turn in.

## Known feel gaps

- `aero.groundEffect` is authored but not applied; ride-height-sensitive
  downforce is not part of the current feel.
- `car.drivetrain.differential.type` is not branched on in the sim; the setup
  preload/ramp fields drive the coupling for every car.
- There is no traction control, ABS, speed-sensitive steering or steering
  assist.
- Tire thermal/wear coefficients are Phase 1 values, tuned against the stint
  above rather than a full race distance.
- The placeholder circuit is for integration, not final track feel. Its surface
  zones are not yet split into separate collider sections.
