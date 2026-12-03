# @auto-life/assets

Build tooling for Auto-Life content. This package is dev-only; nothing here is
shipped to the browser.

## Quick start

```text
pnpm install
pnpm --filter @auto-life/assets assets:check-tools
pnpm --filter @auto-life/assets assets:selftest
pnpm --filter @auto-life/assets assets:manifest
pnpm --filter @auto-life/assets assets:validate
pnpm --filter @auto-life/assets assets:poc-ktx2
```

C1 outputs an empty `apps/web/public/assets/manifest.json`. C2 adds the Kestrel
240 GLB and textures.

## Layout

```text
tools/assets/
  config/asset-registry.json   checked-in asset list and zones
  config/budgets.json          hard size/triangle budgets
  config/cars.json             car dimensions and visual proposals
  lib/                         manifest, validation, budgets, glTF, KTX2
  schema/asset-manifest.schema.json
  scripts/                     CLIs and self-tests
```

## Key rules

- Manifest URLs are relative to `/assets/`, use forward slashes, and may not
  contain `..`, backslashes, queries, or fragments.
- `bytes` and `sha256` are recomputed from disk by `assets:manifest`; never
  hand-edit the generated manifest.
- `buildId` is FNV-1a 64-bit over sorted `(key, sha256)` tuples; 16 lowercase
  hex characters. There is no `generatedAt`.
- Asset kinds are A's `model|texture|audio|data|font|environment`; car and
  track models use `meta.group` (`car.<id>` / `track.<id>`).
- Cars use exact wheel node names: `frontLeft`, `frontRight`, `rearLeft`,
  `rearRight`.
- Cars and tracks require meshopt geometry; car paint/livery textures use KTX2.
- UI components are code/CSS, not manifest assets. Runtime fonts and JSON use
  `font` and `data`.
- Do not add dependencies outside this package; ask first.

## Docs

- [Asset pipeline](../../docs/content/ASSET_PIPELINE.md)
- [Manifest contract](../../docs/content/ASSET_MANIFEST.md)
- [Car specs](../../docs/content/CAR_SPECS.md)
- [Track art](../../docs/content/TRACK_ART.md)
- [Requests](../../docs/content/REQUESTS.md)
- [KTX2 proof](../../docs/content/KTX2_POC.md)
