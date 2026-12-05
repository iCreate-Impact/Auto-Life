# Asset manifest v1

B uses Workstream A's phase1-core envelope from
`packages/shared/src/assetManifest.ts`. The checked-in JSON Schema is
`tools/assets/schema/asset-manifest.schema.json`; the source of truth is A's
validator.

## Envelope

```json
{
  "schemaVersion": 1,
  "id": "phase1-content",
  "buildId": "cbf29ce484222325",
  "baseUrl": "/assets/",
  "assets": [],
  "zones": []
}
```

| Field | Rules |
| --- | --- |
| `schemaVersion` | `1`; bump only for a breaking envelope change |
| `id` | Lowercase letters, digits, and hyphens only |
| `buildId` | 16 lowercase hex chars; FNV-1a 64-bit identity, not an integrity signature |
| `baseUrl` | Site path ending in `/`; currently `/assets/` |
| `assets` | Asset entries; may be empty during bootstrap |
| `zones` | Load groups; empty until runtime zones exist |

There is deliberately no `generatedAt`. Identical bytes must produce an
identical manifest.

`buildId` is computed by:
`computeAssetManifestBuildId(assets)` in A's shared package. It sorts by `key`,
joins `key + NUL + sha256` with newlines, and applies FNV-1a 64-bit. B's
`computeBuildId()` matches it; the empty manifest id is `cbf29ce484222325`.

## Asset entry

```json
{
  "key": "kestrel-240-lod0",
  "kind": "model",
  "url": "cars/kestrel-240/kestrel-240.lod0.glb",
  "mimeType": "model/gltf-binary",
  "bytes": 2345678,
  "sha256": "<64 lowercase hex characters>",
  "meta": {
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
| `key` | Unique; lowercase letters, digits, and hyphens only |
| `kind` | `model`, `texture`, `audio`, `data`, `font`, or `environment` |
| `url` | Relative to `baseUrl`; forward slashes; no leading `/`, `..`, `\`, query, or hash |
| `mimeType` | Valid media type; models `model/gltf-binary`; textures `image/ktx2`; audio `audio/ogg` |
| `bytes` | Actual file size on disk; recomputed by the build |
| `sha256` | Actual file hash; recomputed by the build |
| `meta` | Optional in A's envelope; B always writes it for runtime assets |

The loader joins `baseUrl` and `url` directly. It must not receive absolute
URLs, Windows paths, or encoded traversal.

## Kind mapping

A's merged schema has one `model` kind, not separate car/track kinds. B keeps
the distinction in `meta.group` and in the asset key/URL:

| B content | `kind` | `meta.group` | Runtime classification |
| --- | --- | --- | --- |
| Car GLB | `model` | `car.<car-id>` | `meta.wheelNodes` and paint/livery |
| Track GLB/prop | `model` | `track.<track-id>` (`.prop` for props) | no wheel/paint fields |
| KTX2 texture | `texture` | `car.<id>`, `track.<id>`, or `ui.<name>` | group prefix |
| Ogg Opus | `audio` | `audio.engine`, `audio.ui`, or `audio.sfx` | group prefix |
| Font | `font` | `ui.<name>` | MIME/extension |
| JSON/data | `data` | `ui.<name>` or track/data group | group prefix |
| Environment preset | `environment` | `environment.<id>` | pending A schema |

A's accepted `meta` fields are exactly: `lod`, `group`, `triangles`,
`drawCalls`, `boundsM`, `paintMaterial`, `liveryMaterial`, `wheelNodes`,
`loopStartSeconds`, `loopEndSeconds`, `rpmMin`, `rpmMax`, `channels`,
`sampleRateHz`. B does not put width, height, channel, or color-space fields in
`meta`; B reads those from the KTX2 header. A drops unknown fields, so B's
validator warns about them.

## `meta` by kind

### `model`

Required: `group`, `lod` (0, 1, or 2), `triangles`, `drawCalls`, `boundsM`.
Car models also require `wheelNodes`, `paintMaterial`, and `liveryMaterial`.

- `wheelNodes` keys are exactly `frontLeft`, `frontRight`, `rearLeft`,
  `rearRight`. Values are the GLB node names. B uses the same exact string for
  the key and value; `FL`/`FR`/`RL`/`RR` are rejected.
- The wheel node origin is the wheel centre. At full droop,
  `translation = hardpointM - [0, restLengthM, 0]`; see
  [CAR_SPECS.md](./CAR_SPECS.md).
- `boundsM` is the GLB world-space AABB and must have `min < max` on every
  axis. The validator compares it with the actual GLB.
- Each LOD is a separate asset with the same `group` and a different `lod`.
- A track model has no wheel/paint fields. Shared props use
  `group: "track.shared.prop"`; track-specific props use
  `track.<track-id>.prop`.

### `texture`

Required: KTX2 file and a `group` for budget grouping. No dimensions in
`meta`; B validates `pixelWidth`, `pixelHeight`, and `levelCount` from the KTX2
header.

- Car textures max 512 px; track textures max 2048 px.
- Albedo/emissive use sRGB; normal/ORM use linear. Those channel choices live in
  the build config, not in A's manifest meta.

### `audio`

Required: `channels` (1-8) and `sampleRateHz` (8000-192000). Optional:
`loopStartSeconds`, `loopEndSeconds`, `rpmMin`, `rpmMax`. Loop and RPM fields
must be supplied as a valid pair. C6 uses these fields directly; there is no
separate audio metadata format.

Categories are encoded in `group`: `audio.engine`, `audio.ui`, or
`audio.sfx`. C6 owns the final event list and AudioWorklet contract.

### `font`, `data`, `environment`

- `font`: WOFF, WOFF2, TTF, or OTF. UI fonts use `group: "ui.<name>"`.
- `data`: JSON/config; JSON is parsed by the validator. UI data uses
  `group: "ui.<name>"`.
- `environment`: JSON only until A publishes a sky/time-of-day contract. B
  does not invent preset fields.

`ui` is no longer an asset kind. HUD/menu components are code and CSS; any
runtime font/data asset uses `font`/`data`.

## Zones

A zone is A's exact shape:

```json
{
  "id": "solaria-first-load",
  "kind": "track",
  "assetKeys": ["solaria-gp-lod0", "asphalt-albedo"],
  "boundsM": { "min": [0, 0, 0], "max": [1200, 40, 900] }
}
```

- `id` uses lowercase letters, digits, and hyphens.
- `kind` is `track`, `car`, `ui`, or `audio`.
- `assetKeys` must reference existing asset keys.
- `boundsM` is optional and must be `{min:[x,y,z],max:[x,y,z]}` with
  `min < max`.
- There is no `trackId` or `dependencies` field in A's schema. B removed both.
- C1 ships `zones: []`.

## Build and validation

`tools/assets/config/asset-registry.json` is the checked-in source list. The
build recomputes `bytes` and `sha256` from disk, rejects unregistered files, and
writes `apps/web/public/assets/manifest.json`.

```text
pnpm --filter @auto-life/assets assets:manifest
pnpm --filter @auto-life/assets assets:validate
pnpm --filter @auto-life/assets assets:manifest -- --check
```

`assets:validate` rejects unsafe URLs, duplicate keys/URLs, missing hashes,
build-id mismatches, missing files, budget overruns, GLBs without meshopt/KTX2,
wrong wheel node names, missing paint/livery materials, oversized KTX2, bad
fonts, and non-Ogg audio. It warns on an empty manifest, missing model/audio
meta, unknown meta fields, provisional environment data, and glTF Validator
warnings.

## Loader contract for Workstream A

1. Fetch `manifest.json`, validate it with `validateAssetManifest()`, and use
   `${baseUrl}${asset.url}`.
2. `buildId` is an identity, not an integrity signature. If integrity matters,
   verify `bytes` and `sha256` separately.
3. Load `EXT_meshopt_compression` and `KHR_texture_basisu`. WebGL2 is verified
   in the main-thread and worker boot tests; WebGPU remains open (R1).
4. Use `meta.wheelNodes` to find the four wheel nodes. The loader resolves the
   map rather than assuming node names (R13); the Kestrel uses the ids for both.
5. Treat `meta` as additive, but A's validator currently keeps only its
   accepted fields. Do not rely on width/height/channel fields.
6. Use `meta.paintMaterial` and `meta.liveryMaterial`; do not infer names from
   meshes.

C2 writes the three Kestrel LODs and the `kestrel-240` car zone. The manifest
still validates as an empty envelope for bootstrap; the runtime falls back to
the procedural placeholder when no car entry is present.
