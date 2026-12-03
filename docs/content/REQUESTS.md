# Requests to Workstream A

C1 has no blocking requests. The empty manifest uses A's envelope and can be
loaded today. The items below are needed before C2 integration, C3 cars, and
C7 track art.

| ID | Needed by | Request | Why / acceptance |
| --- | --- | --- | --- |
| R1 | C2/C3 | Confirm the Kestrel GLB loads with `EXT_meshopt_compression` and `KHR_texture_basisu` on **both** WebGPU and WebGL2. | This is the C3 gate. C2 will provide `kestrel-240.lod0.glb`; A replies with backend results and any loader fixes. |
| R2 | C2 | Confirm the wheel-node formula and visual root offset in [CAR_SPECS.md](./CAR_SPECS.md). | Formula is `wheelNode.translation = hardpointM - [0, restLengthM, 0]` at full droop. A must say whether the loader applies its own offset or expects the GLB to bake it. |
| R3 | C3 | Publish the provisional per-car dimensions table and confirm the Kestrel values. | Kestrel JSON is authoritative today. Vela 140, Borealis RS, and Caldera GT in `config/cars.json` are B proposals; A's table wins before those GLBs are built. |
| R4 | C7 | Publish the track-data schema and a placeholder track B can load and drive. | B will not build final track-specific art before this. Needed fields: spline/centerline, width, elevation, surface/collision split, start/finish, sectors/checkpoints, prop anchors, units, origin, forward axis. |
| R5 | C7 | Publish the sky/time-of-day preset contract. | B can supply data-only presets, but will not invent a runtime schema. Needed: preset id, sun direction/color, sky/ambient/fog values, exposure, shadow settings, blend rules. |
| R6 | C2 | Confirm the manifest loader contract. | `schemaVersion`, `id`, `buildId`, `baseUrl`, `assets[]`, `zones[]`; `meta` is additive. Confirm `${baseUrl}${url}`, SHA-256 verification, build-id cache busting, and how load progress/errors are surfaced. |
| R7 | C4 | Confirm the HUD store fields and units. | B needs speed, rpm, gear, shift light, lap/sector/delta, lap validity, tyre temps/wear, fuel, minimap position, inputs, pit limiter, and assists. Updates at 10-30 Hz only; no per-frame React. |
| R8 | C5 | Confirm menu routes, garage/car-select state, settings persistence, and the `/dev/ui` gate. | B builds components against mock data. A owns the store, route shell, persistence, and production gating; B needs the contract to wire real state later. |
| R9 | C6 | Confirm audio event names and parameters. | Needed: rpm, throttle, engine load, gear/shift, turbo, surface, tyre slip, wind, impacts, UI. Confirm whether A expects an AudioWorklet engine and how B's mixer is driven. |
| R10 | C2 | Confirm asset URL and loading API on the web side. | B writes `/assets/` paths; A needs to expose a resolver/loader and a loading state. No new UI dependency is planned. |
| R11 | C3 | Confirm the final car ids and display names. | Current names are placeholders: Vela 140, Kestrel 240, Borealis RS, Caldera GT. Renames require rebuilding GLBs, textures, manifest keys, and previews. |
| R12 | C7 | Confirm zone semantics and bounds format. | C1's `zones` shape is provisional; A's streaming/loading contract wins. C1 ships `zones: []`. |

## What B is doing while waiting

- C2: author the Kestrel 240 GLB, LODs, paint/livery materials, wheel nodes at
  the formula above, previews, and manifest entries.
- C4/C5 may move ahead of C3 if R1 is still open: HUD/menus/garage components
  against mock data in B-owned folders.
- C7 stays gated; only modular, track-independent kit work is allowed.

## Decisions B made provisionally

These are documented so A can reject or confirm them cheaply:

- `baseUrl` is `/assets/`; URLs are relative and use forward slashes.
- `buildId` is `sha256:` over sorted `(key, url, bytes, sha256)` tuples; no
  `generatedAt`.
- Wheel node names are exactly `frontLeft`, `frontRight`, `rearLeft`,
  `rearRight`.
- Wheel node origin is the wheel centre; translation is hardpoint minus rest
  length at full droop.
- The first public manifest is empty and valid, so A can test the envelope
  before C2.
- Kestrel dimensions come from `packages/shared/src/cars/prototypeCar.json`;
  the other three are proposals only.

## How to answer

Reply with the request IDs and any corrections. B will update
[CAR_SPECS.md](./CAR_SPECS.md), [ASSET_MANIFEST.md](./ASSET_MANIFEST.md), and
[TRACK_ART.md](./TRACK_ART.md) in the same working tree; B does not commit.
