# Auto-Life

Browser driving game. Next.js is the application shell; the deterministic
driving simulation and Three.js renderer run in Web Workers.

> Phase 0 is an architecture spike: one car, a flat plane, no menus, no
> multiplayer, and no content pipeline. Product intent lives in
> [`docs/VISION.md`](docs/VISION.md).

## Requirements

- Node.js 22+
- pnpm 9.15+ (Corepack; this repo pins 9.15.4)
- A browser with WebGPU for the primary path; WebGL2 is an automatic fallback

## Commands

```bash
pnpm install
pnpm dev        # Next.js at http://localhost:3000
pnpm build
pnpm typecheck
pnpm lint
pnpm test
```

## Try the renderer spike

```bash
pnpm dev
# open http://localhost:3000/play
```

The car currently follows a temporary orbit so the renderer can be exercised
before the simulation worker exists. Press `C` to toggle the chase and hood
cameras. Renderer test switches:

- `?backend=webgl2` forces the WebGL2 backend.
- `?render=main` forces the main-thread renderer instead of the worker.
- `?tier=low|medium|high` overrides the initial quality tier.
- `?camera=hood` starts in the hood camera.

The renderer worker uses `OffscreenCanvas` and automatically falls back to the
main thread if the worker cannot start. WebGPU falls back to WebGL2.

## Workspace

```text
apps/web          Next.js App Router shell
packages/engine   renderer, loop, input, perf tooling
packages/physics  deterministic vehicle simulation (no DOM)
packages/shared   types, constants, schemas, thread protocol
```

## Status

Chunk 1: monorepo scaffold, strict TypeScript, client-only game route, and
COOP/COEP headers for SharedArrayBuffer.

Chunk 2: WebGPU/WebGL2 scene renderer in an `OffscreenCanvas` worker, with a
main-thread fallback, checker ground, static obstacles, placeholder car,
chase/hood cameras, sky and shadows, plus initial quality tiers. Simulation,
controls, debug overlay, replay, and the Phase 0 report follow in later chunks.
