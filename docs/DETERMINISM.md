# Determinism Contract

The simulation must produce byte-identical deterministic state for the same
car, setup, initial state and input trace on the same build and JavaScript
engine. This is what makes input replay, ghosts and future server validation
possible.

## Math boundary

All transcendental math used by shipped physics code goes through
`packages/physics/src/math/trig.ts`. ECMAScript does not require these
functions to be bit-identical across engines, so direct `Math.*` calls are
forbidden in `packages/physics/src` (except the wrapper file itself and tests).

Covered functions:

| Function | Reason |
| --- | --- |
| `sin`, `cos`, `tan` | Engine-dependent transcendental implementations. |
| `atan`, `atan2` | Engine-dependent transcendental implementations. |
| `exp`, `log`, `pow` | Engine-dependent transcendental implementations; also easy to add accidentally in tire/aero work. |
| `tanh` | Engine-dependent transcendental implementation. |
| `cbrt` | Engine-dependent transcendental implementation. |
| `hypot` | Engine-dependent implementation; use the wrapper even though it looks like a simple length operation. |

`Math.abs`, `Math.min`, `Math.max`, `Math.floor`, `Math.round` and
`Math.sqrt` are not wrapped. `Math.sqrt` is currently not used in the
simulation; if it enters the hot path, treat it like `hypot` and add a wrapper.

The wrapper file currently delegates to the engine's `Math` functions. That is
acceptable for same-engine replay validation but **not** sufficient for
cross-engine or server validation. Before that becomes a requirement, replace
the wrappers with portable implementations (polynomials, lookup tables or a
fixed-point path) and re-record the vectors.

## Other forbidden inputs

Shipped physics source must not use:

- `Math.random` — use the seeded PRNG.
- `Date.now`, `new Date()` or `performance.now()` — use tick counts and
  `simTimeSeconds`.
- Wall-clock time in force/thermal/aero calculations.

The simulation runner is the only layer allowed to read a wall clock, and it
only uses that clock to decide how many fixed steps to run.

## Enforcement

- **ESLint:** `eslint.config.mjs` restricts direct `Math.sin`, `cos`, `tan`,
  `atan`, `atan2`, `exp`, `log`, `pow`, `tanh`, `cbrt`, `hypot`, `Math.random`,
  `Date.now`, `new Date()` and `performance.now()` in
  `packages/physics/**`.
- **Vitest guard:** `packages/physics/src/math/determinismGuard.test.ts` scans
  the shipped physics source for the same direct math/clock calls and checks
  that every wrapper exists.
- **Replay tests:** `packages/physics/src/replay/replayRecording.test.ts`
  verifies byte-identical final state, including the effective `CarSetup`.
- **Setup harness:** `packages/physics/src/sim/setupEffects.test.ts` runs every
  setup field through a driving scenario.

## Input and state rules

- Inputs are quantized at simulation entry with `int16-axis-v1`; the recorded
  frame is exactly the frame the simulation consumed.
- A replay starts from tick 0 with the same `CarDefinition` and `CarSetup`; it
  feeds one effective input frame per tick.
- Replays without an effective setup, or recordings embedding an older car
  schema, are rejected rather than silently migrated.
- Tire surface/core temperature, pressure, wear, suspension compression, wheel
  angular velocity and aero state are all part of the deterministic state
  export used for replay verification.
- Ghosts store input traces, not position snapshots. The worker replays the
  trace once at load to build a precomputed pose track; it does not run a
  second live simulation while the player drives.
