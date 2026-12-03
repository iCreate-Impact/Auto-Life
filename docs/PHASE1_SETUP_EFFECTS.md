# Phase 1 M1: Setup Effect Harness

This table is generated from
`packages/physics/src/sim/setupEffects.test.ts`, which runs the real Rapier
vehicle simulation. It varies one setup field at a time from the Kestrel 240
default and compares a driving metric against the baseline.

The test fails if a delta is at or below its threshold, so a field with no
measurable effect turns the suite red. It does not whitelist or skip any
dynamic setup field. `schemaVersion` and `carId` are identity fields and are
not expected to change physics.

## Scenarios

| Name | Input | Metric |
| --- | --- | --- |
| `corner` | 150 ticks throttle, then throttle + 0.42 steer | finite yaw rate at tick 330 |
| `straight` | full throttle | road speed at tick 360 |
| `settle` | neutral | body height |
| `damper` | neutral, 40 ticks | body height |
| `brakeTurn` | 180 ticks throttle, then brake + 0.35 steer | body height or yaw rate at tick 240/300 |
| `coastTurn` | 180 ticks throttle, then coast + 0.35 steer | yaw rate at tick 330 |
| `highSpeed` | full throttle, 600 ticks | front or rear normal load |

## Measured deltas

Measured on this development machine with the current build. Deltas are
`abs(changed - baseline)`. The values are sensitive to the tire thermal state
and to the selected scenario, so treat the pass/fail check as the contract and
the numbers as a regression reference.

| Field | Scenario | Metric | Baseline | Changed | Delta |
| --- | --- | --- | ---: | ---: | ---: |
| `tire.compound` (sport -> street) | corner | yaw rate | 0.865983 | 0.607834 | 0.258149 |
| `tire.pressureKPa.front` (220 -> 260) | corner | yaw rate | 0.865983 | 0.853441 | 0.012543 |
| `tire.pressureKPa.rear` (210 -> 250) | corner | yaw rate | 0.865983 | 0.852381 | 0.013602 |
| `tire.camberDeg.front` (-1.5 -> -3.5) | corner | yaw rate | 0.865983 | 0.911541 | 0.045558 |
| `tire.camberDeg.rear` (-1.0 -> -3.0) | corner | yaw rate | 0.865983 | 0.756863 | 0.109120 |
| `tire.toeDeg.front` (0.1 -> 0.5) | straight | speed m/s | 11.453748 | 11.449820 | 0.003928 |
| `tire.toeDeg.rear` (0.1 -> 0.5) | straight | speed m/s | 11.453748 | 10.962932 | 0.490815 |
| `suspension.springRateNPerM.front` (39000 -> 25000) | settle | body height m | 0.542826 | 0.523201 | 0.019625 |
| `suspension.springRateNPerM.rear` (39000 -> 25000) | settle | body height m | 0.542826 | 0.522809 | 0.020016 |
| `suspension.damperCompressionNsPerM.front` (2600 -> 500) | damper | body height m | 0.543915 | 0.543638 | 0.000278 |
| `suspension.damperCompressionNsPerM.rear` (2600 -> 500) | damper | body height m | 0.543915 | 0.540869 | 0.003046 |
| `suspension.damperReboundNsPerM.front` (3400 -> 500) | brakeTurn | body height m | 0.541388 | 0.542675 | 0.001287 |
| `suspension.damperReboundNsPerM.rear` (3400 -> 500) | brakeTurn | body height m | 0.541388 | 0.540817 | 0.000571 |
| `suspension.antiRollBarNPerM.front` (0 -> 40000) | corner | yaw rate | 0.865983 | 0.776921 | 0.089063 |
| `suspension.antiRollBarNPerM.rear` (0 -> 40000) | corner | yaw rate | 0.865983 | 0.965330 | 0.099347 |
| `suspension.rideHeightM.front` (0 -> 0.06) | settle | body height m | 0.542826 | 0.572921 | 0.030095 |
| `suspension.rideHeightM.rear` (0 -> 0.06) | settle | body height m | 0.542826 | 0.572301 | 0.029475 |
| `brakes.biasFront` (0.62 -> 0.35) | brakeTurn | yaw rate | 0.108067 | 0.123748 | 0.015681 |
| `drivetrain.differentialPreloadNm` (0 -> 1200) | corner | yaw rate | 0.865983 | 0.602039 | 0.263945 |
| `drivetrain.differentialPowerRampDeg` (45 -> 5) | corner | yaw rate | 0.865983 | 0.791231 | 0.074753 |
| `drivetrain.differentialCoastRampDeg` (30 -> 5) | coastTurn | yaw rate | 0.471486 | 0.465692 | 0.005794 |
| `drivetrain.finalDrive` (3.7 -> 4.4) | straight | speed m/s | 11.453748 | 10.658998 | 0.794749 |
| `drivetrain.gearRatios` (default -> [4.4, 2.6, 1.8, 1.3, 1.0, 0.85]) | straight | speed m/s | 11.453748 | 10.460827 | 0.992921 |
| `aero.frontDownforceSetting` (0.3 -> 1.0) | highSpeed | front load N | 5280.043731 | 5231.283954 | 48.759776 |
| `aero.rearDownforceSetting` (0.4 -> 1.0) | highSpeed | rear load N | 8201.851985 | 8397.447831 | 195.595846 |

## Current gaps / notes

- `brakes.biasFront` is validated by yaw response during a combined brake and
  steer manoeuvre, not by stopping distance alone.
- `differentialCoastRampDeg` is the smallest effect in the table. It requires a
  coasting turn because the diff only couples the driven wheels when they are
  turning at different speeds.
- The aero cases run long enough to build speed; a short straight-line launch
  would not give the downforce terms enough dynamic pressure to be measurable.
- `tire.compound` also changes the thermal and pressure coefficients because
  the compound table is the single source of grip and thermal data.
