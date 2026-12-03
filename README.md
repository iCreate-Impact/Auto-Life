# Auto-Life

Browser driving game. Next.js is the application shell; the deterministic
vehicle simulation and the Three.js renderer run in Web Workers.

> Phase 0 is an architecture spike: one fictional car, a flat test plane, static
> boxes, and no menus or content pipeline. Product intent lives in
> [`docs/VISION.md`](docs/VISION.md); measured results and known gaps live in
> [`docs/PHASE0_REPORT.md`](docs/PHASE0_REPORT.md).

## Requirements

- Node.js 22+
- pnpm 9.15.4 (the version pinned in `package.json`)
- A Chromium-based browser with WebGPU for the primary path. WebGL2 is the
  automatic fallback and can be forced for testing.

## Quick start

```bash
pnpm install
pnpm dev
# open http://localhost:3000/play
```

The first load downloads the client and creates the simulation and render
workers. The HUD shows the active backend, quality tier, state channel, sim rate,
and sim-to-render state age.

## Controls

| Input | Action |
|---|---|
| W / Up | Throttle |
| S / Down | Brake |
| A / D or Left / Right | Steer |
| Space | Handbrake |
| M | Toggle AUTO / MANUAL gearbox (default AUTO) |
| Q / E | Shift down / up (1 → N → R and R → N → 1; also works as an override in AUTO) |
| C | Chase / hood camera |
| F3 | Debug overlay |
| F4 | Assists on/off (default on) |
| F5 | Tire force vectors in the 3D view |
| R | Start / stop recording (resets the car to spawn on start) |
| P | Replay the latest recording (headless verification) |

Standard-mapping gamepad: left stick steers, right trigger throttles, left
trigger brakes, A handbrake, LB/RB shift down/up.

In AUTO, holding S at near-zero speed engages reverse after a short hold. Once
reverse has moved the car, stopping and pressing W again selects first gear.
In MANUAL, Q/E reach neutral and reverse directly. R remains the recording key.

Assists only shape the normalized `InputFrame` on the main thread. The physics
worker never reads an assist flag, so recorded input stays valid.

## Architecture

```mermaid
flowchart LR
  Input[Keyboard + gamepad] --> Controller[SimInputController<br/>deadzone, response, assists]
  Controller -->|sim/input| Sim[Simulation worker<br/>Rapier vehicle, fixed 120 Hz]
  Sim -->|SharedArrayBuffer ring<br/>60 Hz snapshots| Render[Render worker<br/>OffscreenCanvas + WebGPU/WebGL2]
  Sim -->|postMessage fallback| Main[Main thread<br/>snapshot forwarding]
  Main --> Render
  Sim -->|20 Hz telemetry| Main
  Main -->|Zustand, max 10 Hz| HUD[React HUD + F3 overlay]
  Main -->|render/debug + render/telemetry| Render
```

- **Simulation** advances only in canonical 120 Hz steps. The render state is
  published at 60 Hz and interpolated on the render side. Fixed-step input
  replay, not wall-clock input, is the source of truth for ghost data later.
- **State channel**: the primary path is a versioned, four-slot seqlock ring in
  `SharedArrayBuffer`. `?state=messages` exercises the `postMessage` fallback
  when cross-origin isolation or SAB is unavailable.
- **Rendering** runs in a worker with `OffscreenCanvas`. If the worker cannot
  start, or GPU access fails, the renderer falls back to the main thread.
  WebGPU is primary; `?backend=webgl2` forces the WebGL2 backend.
- **React never runs the game loop.** The HUD reads a Zustand store at a maximum
  of 10 Hz. Input is normalized once on the main thread and sent to the sim as
  `InputFrame` values with monotonically increasing sequence numbers.
- **Determinism** is the design constraint: no `Math.random`, `Date.now`, or
  `performance.now` in the simulation. The input stream is the only varying
  data. The physics package has no DOM, Three.js, or browser imports.

## Recording and replay

Pressing R resets the car to the spawn point and starts an input recording.
Pressing R again downloads a versioned JSON file. The recording contains:

- the full fictional car definition,
- the complete tick-0 vehicle state,
- one effective `InputFrame` for every fixed tick,
- the final vehicle state and FNV-1a 64-bit hashes of both states.

P replays the latest recording through a fresh simulation from tick 0 and
compares the initial and final hashes. The worker and Vitest use the same replay
function. This is a headless verification pass today; visual ghost playback and
lap-time comparison are Phase 1 work.

Replay is same-engine, same-build determinism. Cross-engine arithmetic is not
guaranteed by ECMAScript; the trig wrappers in
`packages/physics/src/math/trig.ts` must become portable approximations before
cross-engine replay or server validation can be trusted.

## Quality and debugging

F3 shows renderer, simulation, and tire panels: backend, SAB/OffscreenCanvas
status, FPS, frame avg/p95/max, render time, draw calls, triangles, resolution
scale, JS heap, state age, tick/publish rates, physics step cost, dropped time,
gear, RPM, engine torque, and per-wheel slip/load/forces. F5 draws tire force
vectors from 20 Hz telemetry.

Quality tiers:

| Tier | Resolution scale | Shadows | Shadow map | View distance |
|---|---|---|---|---|
| low | 0.70 | off | 0 | 90 m |
| medium | 0.90 | on | 1024 | 160 m |
| high | 1.00 | on | 2048 | 260 m |

The initial tier is auto-detected from device capabilities. An adaptive
controller adjusts resolution inside a 0.55-1.0 scale band every two seconds,
targeting 60 fps. `?tier=low|medium|high` overrides the initial tier, and
`window.__AUTO_LIFE_DEBUG__` exposes runtime quality switching plus snapshots,
stats, telemetry, input state, recording, and replay.

## URL switches

| Query | Effect |
|---|---|
| `?backend=webgl2` | Force WebGL2 instead of WebGPU |
| `?render=main` | Force main-thread rendering |
| `?tier=low\|medium\|high` | Override initial quality tier |
| `?camera=hood` | Start in the hood camera |
| `?state=messages` | Use the postMessage state fallback |

## Commands and tests

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

At Phase 0 sign-off the Vitest suite covers car schema validation, suspension
settling, Pacejka tire forces, drivetrain torque/gearing, input assists,
adaptive resolution, snapshot copying, and deterministic replay. There is no
Playwright browser suite yet; browser verification was performed manually and
through the debug API during Phase 0. Playwright is deferred to Phase 1.

## Workspace

```text
apps/web          Next.js App Router shell, HUD, input, workers
packages/engine   renderer, loop, camera, adaptive resolution, debug visuals
packages/physics  deterministic vehicle simulation (no DOM)
packages/shared   types, constants, schemas, thread protocol, replay format
docs              vision and Phase 0 report
```

The prototype car is authored in
`packages/shared/src/cars/prototypeCar.json` with runtime schema validation.
Handling changes only require editing that JSON and refreshing the page. All
cars, tracks, and brands are original and fictional placeholders.
