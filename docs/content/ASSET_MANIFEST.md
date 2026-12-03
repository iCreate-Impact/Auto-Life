# Asset manifest v1

The envelope is Workstream A's. B fills `assets[]`, `zones[]`, and the
content-specific fields inside each asset's `meta`. The JSON Schema is
`tools/assets/schema/asset-manifest.schema.json`.

## Envelope

```json
{
  "schemaVersion": 1,
  "id": "phase1-content",
  "buildId": "sha256:<64 lowercase hex characters>",
  "baseUrl": "/assets/",
  "assets": [],
  "zones": []
}
```

| Field | Rules |
| --- | --- |
| `schemaVersion` | `1`; bump only for a breaking envelope change |
| `id` | Stable manifest identifier; lowercase, digits, `.`, `_`, `-` |
| `buildId` | `sha256:` plus a hash of the sorted asset tuples `(key, url, bytes, sha256)`; no timestamp |
| `baseUrl` | Absolute site path ending in `/`; currently `/assets/` |
| `assets` | Array of asset entries; may be empty during bootstrap |
| `zones` | Array of load groups; empty until track art exists |

There is deliberately no `generatedAt`. Identical bytes must produce an
identical manifest, including `buildId`.

## Asset entry

```json
{
  "key": "car.kestrel-240.lod0",
  "kind": "car-model",
  "url": "cars/kestrel-240/kestrel-240.lod0.glb",
  "mimeType": "model/gltf-binary",
  "bytes": 2345678,
  "sha256": "<64 lowercase hex characters>",
  "meta": {
    "carId": "kestrel-240",
    "group": "car.kestrel-240",
    "lod": 0,
    "wheelNodes": {
      "frontLeft": "frontLeft",
      "frontRight": "frontRight",
      "rearLeft": "rearLeft",
      "rearRight": "rearRight"
    },
    "paintMaterial": "paint",
    "liveryMaterial": "livery",
    "triangles": 36000,
    "drawCalls": 6,
    "boundsM": { "min": [-0.9, -0.7, -2.1], "max": [0.9, 0.7, 2.1] }
  }
}
```

| Field | Rules |
| --- | --- |
| `key` | Unique; lowercase; starts with letter/digit; `a-z0-9._-` |
| `kind` | `car-model`, `track-model`, `texture`, `audio`, `environment`, `ui` |
| `url` | Relative to `baseUrl`; forward slashes; no leading `/`, no `..`, no `\`, no query/hash |
| `mimeType` | Valid media type; cars/tracks `model/gltf-binary`; texture `image/ktx2`; audio `audio/ogg; codecs=opus` |
| `bytes` | Actual file size on disk; recomputed by the build |
| `sha256` | Actual file hash; recomputed by the build |
| `meta` | Content metadata below; additive within schema v1 |

The loader joins `baseUrl` and `url` directly. It must not receive absolute
URLs, Windows paths, or encoded traversal. B's validator rejects all three.

## `meta` by kind

### `car-model`

Required: `carId`, `group` (`car.<car-id>`), `lod` (0, 1, or 2),
`wheelNodes` (all four exact IDs), `paintMaterial`, `liveryMaterial`,
`triangles`, `drawCalls`, `boundsM`.

- `wheelNodes` maps a car JSON wheel id to the GLB node name. B uses the exact
  ids `frontLeft`, `frontRight`, `rearLeft`, `rearRight`; the validator rejects
  `FL`/`FR`/`RL`/`RR`.
- `paintMaterial` and `liveryMaterial` must exist in the GLB. The livery
  material is a separate UV-mapped material so paint/livery can be swapped
  without rebuilding geometry.
- `lod` and `group` live in `meta` because A's envelope keeps only the common
  fields at the asset level.
- `boundsM` is the GLB world-space AABB in metres. The validator compares it
  with the actual GLB.
- Each LOD is a separate asset entry with the same `group` and a different
  `lod`.

### `track-model`

Required: `category` (`prop`, `structure`, `barrier`, or `surface`), `group`,
`shared` (boolean), `lod`, `triangles`, `drawCalls`, `boundsM`. A
track-specific entry also needs `trackId`; shared props set `shared: true` and
may omit `trackId`.

C1 does not add track models. C7 adds modular props first and track-specific
art only after A's schema and placeholder track exist.

### `texture`

Required: `material`, `channel` (`albedo`, `normal`, `orm`, `emissive`,
`mask`), `colorSpace` (`srgb` or `linear`), `width`, `height`. Optional:
`mipLevels`, `metersPerUv`, `group`.

- Albedo/emissive use sRGB. Normal/ORM use linear.
- Car textures are max 512 px; track textures max 2048 px.
- Texture entries must be KTX2.
- `meta.group` participates in car/track budget totals.

### `audio`

Required: `category`, `loop` (boolean), `channels` (1 or 2), `sampleRateHz`
(integer >= 8000), `durationSeconds`. Looping assets also need
`0 <= loopStartSeconds < loopEndSeconds <= durationSeconds`.

Categories used by the plan: `engine-loop`, `tire`, `wind`, `kerb`, `gravel`,
`shift`, `turbo`, `ui`. C6 owns the final list and the AudioWorklet prototype.
Full duration/codec probing is deferred to C6; C1 validates the Ogg Opus
signature.

### `environment`

Required: `presetIds` (non-empty string array), `schemaVersion` (integer >= 1).
The JSON must contain matching `presets[].id` or `presetIds`. This is
provisional until A publishes the sky/time-of-day contract; B will not invent a
runtime schema.

### `ui`

Required: `format` (`svg`, `png`, `webp`, or `ktx2`). Optional width/height.
UI graphics are rendered from data/components, not baked into a canvas; the
HUD/menus own their accessibility and layout.

## Zones

A zone groups assets for a loadable area:

```json
{
  "id": "zone.solaria-gp.first-load",
  "kind": "track",
  "trackId": "solaria-gp",
  "boundsM": [0, 0, 0, 1200, 40, 900],
  "assetKeys": ["track.solaria-gp.lod0", "surface.asphalt.albedo"],
  "dependencies": ["zone.common"]
}
```

- `trackId` is a string or `null` for non-track zones.
- `boundsM` currently accepts `[minX, minY, minZ, maxX, maxY, maxZ]` or
  `{ "min": [x,y,z], "max": [x,y,z] }`. This is provisional; A's zone schema
  wins when it lands.
- `assetKeys` must reference existing asset keys.
- `dependencies` may reference asset keys or other zone ids; unknown
  dependencies produce warnings.
- C1 ships `zones: []`.

## Build and validation

`tools/assets/config/asset-registry.json` is the checked-in source list. The
build recomputes `bytes` and `sha256` from disk, rejects unregistered files, and
writes `apps/web/public/assets/manifest.json`.

```text
pnpm --filter @auto-life/assets assets:manifest
pnpm --filter @auto-life/assets assets:validate
node tools/assets/scripts/build-manifest.mjs --check
```

`assets:validate` rejects unsafe URLs, duplicate keys/URLs, missing hashes,
build-id mismatches, missing files, budget overruns, GLBs without meshopt/KTX2,
wrong wheel node names, missing paint/livery materials, KTX2 dimension
mismatches, and non-Ogg audio. It warns on empty manifests, unknown `meta`
fields, provisional environment data, and validator warnings.

## Loader contract for Workstream A

1. Fetch `manifest.json`, check `schemaVersion` and `buildId`, then use
   `${baseUrl}${asset.url}`.
2. Verify `bytes` and `sha256` before decoding.
3. Load `EXT_meshopt_compression` and `KHR_texture_basisu` on both backends.
4. Use `meta.wheelNodes` to find the four wheel nodes. The wheel node
   translation formula is in [CAR_SPECS.md](./CAR_SPECS.md); A must confirm it
   against the runtime wheel placement.
5. Treat `meta` as additive: ignore fields you do not know, but do not ignore a
   `schemaVersion` bump.
6. Do not infer paint/livery material names from mesh names; use
   `meta.paintMaterial` and `meta.liveryMaterial`.

C1 wrote an empty manifest so A can validate the envelope immediately. C2
replaces it with real Kestrel entries.
