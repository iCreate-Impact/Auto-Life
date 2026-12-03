# Contributing to Auto-Life

Thanks for wanting to help! Auto-Life is an early-stage browser driving game
(Phase 0 architecture spike). This guide explains how to get set up and how to
get changes merged.

## Before you start

- Read the [README](README.md), [`docs/VISION.md`](docs/VISION.md) and
  [`docs/PHASE0_REPORT.md`](docs/PHASE0_REPORT.md) so you know the direction
  and the known gaps.
- Read [`AGENTS.md`](AGENTS.md) for repo conventions.
- For anything bigger than a small fix, **open an issue first** so we can agree
  on the approach before you spend time on it.

## Development setup

Requirements: Node.js 22+, pnpm 9.15.4, and a Chromium-based browser
(WebGPU preferred, WebGL2 fallback).

```bash
git clone https://github.com/iCreate-Impact/Auto-Life.git
cd Auto-Life
pnpm install
pnpm dev
# open http://localhost:3000/play
```

## Workflow

1. Fork the repo and create a branch from `main`:
   `feat/short-description`, `fix/short-description`, `docs/short-description`.
2. Make your change in small, focused commits.
3. Run all checks locally before pushing:
   ```bash
   pnpm typecheck
   pnpm lint
   pnpm test
   pnpm build
   ```
4. Open a pull request against `main` and fill in the PR template.

## Architecture rules to respect

- **Determinism is a design constraint.** No `Math.random`, `Date.now` or
  `performance.now` in the simulation. Input is the only varying data.
- `packages/physics` must stay free of DOM, Three.js and browser imports.
- React never runs the game loop; the HUD reads Zustand at max 10 Hz.
- Input assists only shape the `InputFrame` on the main thread; the physics
  worker must never read an assist flag.
- All cars, tracks and brands are original and fictional. Do not add
  copyrighted vehicles, logos, or assets.

## Tests

- Add or update Vitest tests for any change to physics, schemas, replay or
  input handling.
- If you change simulation behaviour, confirm replay hashes still match.
- Playwright browser tests are planned for Phase 1 and contributions there are
  welcome.

## Pull request checklist

- [ ] Linked to an issue (or explains why not needed)
- [ ] `pnpm typecheck`, `lint`, `test` and `build` pass
- [ ] Tests added/updated
- [ ] Docs updated if behaviour changed
- [ ] No third-party code or assets without a compatible license

## Licensing of contributions

By submitting a contribution, you agree it is licensed under the project's
[MIT License](LICENSE), and that you have the right to submit it. Keep existing
copyright and license notices intact in any code you copy or modify.

## Conduct and security

Please follow the [Code of Conduct](CODE_OF_CONDUCT.md). Report security
issues privately as described in [SECURITY.md](SECURITY.md).
