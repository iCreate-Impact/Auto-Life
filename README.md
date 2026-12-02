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

## Workspace

```text
apps/web          Next.js App Router shell
packages/engine   renderer, loop, input, perf tooling
packages/physics  deterministic vehicle simulation (no DOM)
packages/shared   types, constants, schemas, thread protocol
```

## Status

Chunk 1: monorepo scaffold, strict TypeScript, client-only game route, and
COOP/COEP headers for SharedArrayBuffer. Renderer, simulation, controls, debug
overlay, and the Phase 0 report follow in later chunks.
