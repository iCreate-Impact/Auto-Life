# Car specs and wheel-node contract

A's `phase1-core` `carDimensions.ts` is the authoritative modelling table for
ids, names, wheelbase, track width, wheel radius/width, and wheel hardpoints.
Kestrel values come from `packages/shared/src/cars/prototypeCar.json`. Other
mass/body values are B proposals until the full car definitions land. All
dimensions are metres, mass is kilograms, and the car-local frame is
**+X left, +Y up, +Z forward**.

## Authoritative dimensions

| Car | Id | Status | Wheelbase | Front track | Rear track | Wheel radius | Wheel width |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Kestrel 240 | `kestrel-240` | existing | 2.58 m | 1.64 m | 1.64 m | 0.32 m | 0.24 m |
| Pipit 130 | `pipit-130` | provisional | 2.50 m | 1.50 m | 1.50 m | 0.30 m | 0.22 m |
| Varek 320 | `varek-320` | provisional | 2.72 m | 1.60 m | 1.60 m | 0.33 m | 0.25 m |
| Solenne GT | `solenne-gt` | provisional | 2.66 m | 1.70 m | 1.70 m | 0.34 m | 0.28 m |

Hardpoints:

| Car | `frontLeft` | `frontRight` | `rearLeft` | `rearRight` |
| --- | --- | --- | --- | --- |
| Kestrel 240 | `[0.82, 0, 1.28]` | `[-0.82, 0, 1.28]` | `[0.82, 0, -1.30]` | `[-0.82, 0, -1.30]` |
| Pipit 130 | `[0.75, 0, 1.22]` | `[-0.75, 0, 1.22]` | `[0.75, 0, -1.28]` | `[-0.75, 0, -1.28]` |
| Varek 320 | `[0.80, 0, 1.35]` | `[-0.80, 0, 1.35]` | `[0.80, 0, -1.37]` | `[-0.80, 0, -1.37]` |
| Solenne GT | `[0.85, 0, 1.28]` | `[-0.85, 0, 1.28]` | `[0.85, 0, -1.38]` | `[-0.85, 0, -1.38]` |

Do not move the Kestrel hardpoints. A has fixed the other three for M4
modelling; changes require an explicit A response.

## Kestrel 240 details

| Property | Value |
| --- | --- |
| Layout | RWD coupe |
| Mass | 1280 kg |
| Suspension rest length | 0.30 m |
| Max compression | 0.20 m |
| Chassis half extents | `[0.78, 0.24, 2.00]` |
| Collider centre | `[0, 0, 0]` |
| Centre of mass | `[0, -0.12, 0]` |
| Steering max | 32 deg |

## B proposals for the other three

These values are modelling targets, not physics changes. A's full car
definitions win when they land.

| Property | Pipit 130 | Varek 320 | Solenne GT |
| --- | --- | --- | --- |
| Class | FWD hatch | AWD turbo sedan | Aero GT |
| Mass | 1180 kg | 1390 kg | 1420 kg |
| Suspension rest length | 0.31 m | 0.34 m | 0.26 m |
| Chassis half extents | `[0.74, 0.28, 1.94]` | `[0.80, 0.28, 2.05]` | `[0.86, 0.26, 2.12]` |
| Front axle Z | +1.22 | +1.35 | +1.28 |
| Rear axle Z | -1.28 | -1.37 | -1.38 |
| Driven wheels | front | all four | rear |
| Visual style | light hatch | rally sedan | aero GT |

Machine-readable contract: `tools/assets/config/cars.json`.

## Wheel-node placement

The wheel node origin is the **wheel centre**, not the hardpoint and not the
contact patch. At full droop:

```text
wheelNode.translation = hardpointM - [0, restLengthM, 0]
```

For the Kestrel, that is `[0.82, -0.30, 1.28]` for `frontLeft` (and the mirrored
values for the other three). At runtime, if the sim exposes the current
suspension length:

```text
wheelNode.translation = hardpointM + [0, -suspensionLengthM, 0]
suspensionLengthM in [restLengthM - maxCompressionM, restLengthM]
```

**R2 is confirmed by the runtime loader.** The GLB bakes the full-droop
translation above. `LoadedCarVisual` verifies each node is within 1 cm of that
position, then writes `hardpointM + [0, -suspensionLengthM, 0]` every frame.
The loader does not add a second visual root offset; the GLB root is at the car
origin. The chassis spans y=-0.24..+0.24, the wheel centre at y=-0.30 with
r=0.32 puts the contact patch at y=-0.62, and the runtime car root is the same
origin used by the placeholder.

## Node and material names

- Wheel nodes are named exactly `frontLeft`, `frontRight`, `rearLeft`,
  `rearRight`. Do not use `FL`, `FR`, `RL`, `RR`, `wheel_FL`, or Blender's
  `.001` suffix.
- `meta.wheelNodes` maps each id to the exact GLB node name. The Kestrel uses
  the same string for the key and value. The loader resolves nodes only through
  this map, so an asset may use different node names without a loader change
  (R13).
- Recommended hierarchy: car root -> wheel node (translation above) -> wheel
  mesh. No scale on the wheel node; apply transforms before export.
- Wheel spin axis is local X. The sign must match forward motion; A confirms
  the runtime convention.
- Steering rotates the front wheel nodes around local Y. The loader owns
  steering; B does not bake steering into the rest pose.
- Car materials: `paint`, `livery`, `trim`, `glass`, `wheel`, `rim`.
  `paint` and `livery` must be separate materials so paint/livery can be
  swapped without rebuilding geometry. `meta.paintMaterial` and
  `meta.liveryMaterial` point at them.
- The livery uses a separate UV set or a clean UV layout on the body; C2
  documents the final UV convention.

## LOD and budget targets

| LOD | Triangles | Bytes | Draw calls | Use |
| --- | --- | --- | --- | --- |
| 0 | 38k Kestrel target; 60k ceiling | <= 3.2 MB | <= 12 | gameplay/garage |
| 1 | <= 24k | <= 1.3 MB | n/a | distant gameplay |
| 2 | <= 9k | <= 0.45 MB | n/a | far LOD/shadow |

Per-model LOD0 ceilings: Pipit 28k, Kestrel 38k, Varek 44k, Solenne 52k.
The whole car (all LODs + textures) must stay under 5.0 MB. Paint/livery
textures are max 512 px and KTX2.

## Current Kestrel build

`pnpm --filter @auto-life/assets assets:build-kestrel` produced:

| LOD | Triangles | Unique primitives | Runtime draw calls | Bytes |
| --- | ---: | ---: | ---: | ---: |
| 0 | 19,864 | 6 | 12 | 170,580 |
| 1 | 4,248 | 6 | 12 | 105,384 |
| 2 | 1,104 | 6 | 12 | 87,660 |

All three are under the per-LOD triangle and byte ceilings. The four tires
share one mesh and the four rims share one mesh, so the GLB has six primitives
while the runtime issues twelve draw calls. Manifest build:
`e001fb11b612e637`.

## C2 acceptance checklist

- [x] GLB loads with `EXT_meshopt_compression` and `KHR_texture_basisu` on
  WebGL2 (main-thread and worker).
- [ ] WebGPU load confirmed. The local Playwright Chromium exposes no
  `navigator.gpu`, so this remains open (R1).
- [x] Four exact wheel node names, one each.
- [x] `paint` and `livery` materials exist and are separate.
- [x] `meta.triangles`, `drawCalls`, and `boundsM` match the GLB.
- [ ] KTX2 textures pass `ktx validate -g`. KTX-Software is not installed on
  this machine; the glTF Validator reports 0 errors.
- [x] Khronos glTF Validator: 0 errors. It reports the expected unsupported
  extension and `image/ktx2` warnings.
- [x] Preview renders on WebGL2; the WebGPU preview is pending R1.
- [x] Wheel placement and visual root formula confirmed by `LoadedCarVisual`.
