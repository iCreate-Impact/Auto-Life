# Requests to Workstream A

A's phase1-core handoff is in `docs/content/RESPONSES.md` on that branch. B has
aligned the C1 manifest, build id, zones, kinds, car ids/names, and dimensions
to it. The items below are still open or need explicit confirmation.

Status legend: **answered** = A published a contract and B aligned; **partial**
= the stated artifact is verified on some required targets and the rest are
listed; **pending** = B needs a runtime answer or artifact.

| ID | Status | Needed by | Request | Why / acceptance |
| --- | --- | --- | --- | --- |
| R1 | partial | C2/C3 | Confirm the Kestrel GLB loads with `EXT_meshopt_compression` and `KHR_texture_basisu` on **both** WebGPU and WebGL2. | WebGL2 main-thread and worker boot tests pass with the real GLB. WebGPU remains open because local Chromium exposes no `navigator.gpu`. |
| R2 | answered | C2 | Confirm the wheel-node formula and visual root offset in [CAR_SPECS.md](./CAR_SPECS.md). | Loader confirms full-droop `hardpointM - [0, restLengthM, 0]`, then applies only the suspension offset. No extra visual root offset. |
| R3 | answered | C3 | A published `carDimensions.ts`: Pipit 130, Varek 320, Solenne GT, Kestrel 240; hardpoints fixed. | B updated `config/cars.json`, `CAR_SPECS.md`, and budget ids. Mass/body values remain B proposals. |
| R4 | partial | C7 | Track schema v1 is published. Still needed: a placeholder track B can load and drive, and a visual mesh/track-id handoff. | B will not build final track-specific art before this. |
| R5 | pending | C7 | Publish the sky/time-of-day preset contract. | B can supply data-only presets, but will not invent a runtime schema. Needed: preset id, sun direction/color, sky/ambient/fog, exposure, shadow settings, blend rules. |
| R6 | answered | C2 | A published `assetManifest.ts`; B's manifest now uses `model|texture|audio|data|font|environment`, 16-hex FNV build id, exact zones, and A's accepted meta fields. | B's empty manifest validates against the contract; C2 entries will use the same shape. |
| R7 | pending | C4 | Confirm the HUD store fields and units. | B needs speed, rpm, gear, shift light, lap/sector/delta, lap validity, tyre temps/wear, fuel, minimap position, inputs, pit limiter, and assists. Updates at 10-30 Hz only. |
| R8 | pending | C5 | Confirm menu routes, garage/car-select state, settings persistence, and the `/dev/ui` gate. | B builds components against mock data. A owns the store, route shell, persistence, and production gate. |
| R9 | pending | C6 | Confirm audio event names and parameters. | Needed: rpm, throttle, engine load, gear/shift, turbo, surface, tyre slip, wind, impacts, UI, and the AudioWorklet/mixer interface. |
| R10 | answered | C2 | Confirm asset URL and loading API on the web side. | `carAsset.ts` fetches `/assets/manifest.json`, resolves `baseUrl + url`, and loads through `GLTFLoader` + `KTX2Loader` + `MeshoptDecoder`. |
| R11 | answered | C3 | A confirmed the four ids/names: `kestrel-240`, `pipit-130`, `varek-320`, `solenne-gt`. | Renames now require explicit coordination; B updated all content references. |
| R12 | answered | C7 | A published the zone shape: `id`, `kind` (`track|car|ui|audio`), `assetKeys`, optional `boundsM`. | B removed `trackId`/`dependencies` and updated the schema/docs. |
| R13 | answered | C2 | Confirm whether GLB wheel node names must equal the four ids. A's schema accepts a map such as `frontLeft -> wheel_fl`; B plans to use `frontLeft` for both. | Loader resolves nodes through `meta.wheelNodes`; the Kestrel uses the ids for both key and value. |
| R14 | answered | C2 | Confirm the `meta.group` convention for `kind: "model"`: B uses `car.<id>` and `track.<id>` (`.prop` for props). | Loader selects `meta.group === "car.<id>"`; the Kestrel entry uses `car.kestrel-240`. |

## What B is doing while waiting

- C2 is complete for WebGL2: Kestrel LOD0/1/2, paint/livery materials, wheel
  nodes, manifest entries, loader, and boot tests are in place.
- WebGPU remains the only C2 gate (R1). The local Playwright Chromium does not
  expose `navigator.gpu`.
- C4/C5 may move ahead of C3 if R1 is still open: HUD/menus/garage components
  against mock data in B-owned folders.
- C7 stays gated on the placeholder track; modular track-independent kit work
  can start once R4's track id/scale are confirmed.

## Decisions B made provisionally

- `baseUrl` is `/assets/`; URLs are relative and use forward slashes.
- `buildId` is FNV-1a 64-bit over sorted `(key, sha256)`; no `generatedAt`;
  identity only, not an integrity signature.
- `kind: "model"` plus `meta.group` distinguishes cars/tracks; `meta` never
  carries width/height/channel fields.
- Wheel node names and `meta.wheelNodes` values are exactly `frontLeft`,
  `frontRight`, `rearLeft`, `rearRight`.
- The public manifest now contains `kestrel-240-lod0/1/2` and the
  `kestrel-240` car zone. Empty-manifest boot still falls back to the
  placeholder.
- Kestrel dimensions come from `packages/shared/src/cars/prototypeCar.json`;
  the other three use A's `carDimensions.ts` values.

## Note on `AGENTS.md`

`phase1-core` changes `AGENTS.md` to allow agents to commit and push. B did not
adopt that change and is not merging it. This branch still leaves commits and
pushes to the user.

## How to answer

Reply with the request IDs and any corrections. B will update
[CAR_SPECS.md](./CAR_SPECS.md), [ASSET_MANIFEST.md](./ASSET_MANIFEST.md), and
[TRACK_ART.md](./TRACK_ART.md) in the same working tree; B does not commit.
