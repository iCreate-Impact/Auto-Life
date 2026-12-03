# Car specs and wheel-node contract

The Kestrel 240 values come from `packages/shared/src/cars/prototypeCar.json`
and are authoritative. The other three cars are Workstream B proposals; A's
provisional per-car dimensions table wins when it lands. All dimensions are in
metres, mass in kilograms, and the car-local frame is **+X left, +Y up, +Z
forward**.

## Authoritative: Kestrel 240

| Property | Value |
| --- | --- |
| Car id | `kestrel-240` |
| Layout | RWD coupe |
| Mass | 1280 kg |
| Wheelbase | 2.58 m |
| Track width (centre-to-centre) | 1.64 m |
| Suspension rest length | 0.30 m |
| Max compression | 0.20 m |
| Chassis half extents | `[0.78, 0.24, 2.00]` |
| Collider centre | `[0, 0, 0]` |
| Centre of mass | `[0, -0.12, 0]` |
| Steering max | 32 deg |

| Wheel | Hardpoint | Radius | Width | Steerable | Driven |
| --- | --- | --- | --- | --- | --- |
| `frontLeft` | `[0.82, 0, 1.28]` | 0.32 | 0.24 | yes | no |
| `frontRight` | `[-0.82, 0, 1.28]` | 0.32 | 0.24 | yes | no |
| `rearLeft` | `[0.82, 0, -1.30]` | 0.32 | 0.24 | no | yes |
| `rearRight` | `[-0.82, 0, -1.30]` | 0.32 | 0.24 | no | yes |

Source: `packages/shared/src/cars/prototypeCar.json`.

## Proposals for the other three cars

These are placeholders so C2/C3 have concrete targets. They are not physics
changes and must not be copied into `packages/shared` by B.

| Property | Vela 140 | Borealis RS | Caldera GT |
| --- | --- | --- | --- |
| Status | Proposed | Proposed | Proposed |
| Layout | FWD hatchback | AWD rally sedan | RWD GT |
| Mass | 1180 kg | 1390 kg | 1420 kg |
| Wheelbase | 2.50 m | 2.62 m | 2.70 m |
| Track width | 1.52 m | 1.60 m | 1.70 m |
| Suspension rest length | 0.31 m | 0.34 m | 0.26 m |
| Chassis half extents | `[0.74, 0.28, 1.94]` | `[0.80, 0.28, 2.05]` | `[0.86, 0.26, 2.12]` |
| Front axle Z | +1.23 | +1.30 | +1.36 |
| Rear axle Z | -1.27 | -1.32 | -1.34 |
| Tyre radius | 0.31 | 0.33 | 0.34 |
| Tyre width | 0.22 | 0.25 | 0.28 |
| Driven wheels | front | all four | rear |
| Visual style | light hatch | rally sedan | aero GT |

Machine-readable proposals and wheel arrays: `tools/assets/config/cars.json`.
The Kestrel entry there is marked `authoritative`; the other three are marked
`proposed`. A needs to confirm or replace them before C3.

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

**A must confirm this formula** against how the runtime places visual wheels.
If the loader puts the wheel node at the hardpoint and applies its own offset,
the GLB must not bake the offset a second time. If the loader expects the node
origin at the contact patch, the mapping changes by `tyreRadiusM`.

Also confirm the visual root offset. The Kestrel chassis spans y=-0.24..+0.24,
while a wheel centre at y=-0.30 with r=0.32 puts the contact patch at y=-0.62.
The current placeholder visual and the GLB need the same root convention.

## Node and material names

- Wheel nodes are named exactly `frontLeft`, `frontRight`, `rearLeft`,
  `rearRight`. Do not use `FL`, `FR`, `RL`, `RR`, `wheel_FL`, or Blender's
  `.001` suffix.
- `meta.wheelNodes` in the manifest maps each id to the exact GLB node name. B
  uses the same string on both sides.
- Recommended hierarchy: car root -> wheel node (translation above) -> wheel
  mesh. No scale on the wheel node; apply transforms before export.
- Wheel spin axis is local X. The sign must match forward motion; A confirms
  whether clockwise-positive is expected on both sides.
- Steering rotates the front wheel nodes around local Y. The loader owns
  steering; B does not bake steering into the rest pose.
- Car materials: `paint`, `livery`, `trim`, `glass`, `wheel`, `rim`.
  `paint` and `livery` must be separate materials so paint/livery can be
  swapped without rebuilding geometry. `meta.paintMaterial` and
  `meta.liveryMaterial` point at them.
- The livery uses a separate UV set or a clean UV layout on the body; B will
  document the final UV convention in C2.

## LOD and budget targets

| LOD | Triangles | Bytes | Draw calls | Use |
| --- | --- | --- | --- | --- |
| 0 | 38k Kestrel target; 60k ceiling | <= 3.2 MB | <= 12 | gameplay/garage |
| 1 | <= 24k | <= 1.3 MB | n/a | distant gameplay |
| 2 | <= 9k | <= 0.45 MB | n/a | far LOD/shadow |

Per-model LOD0 ceilings: Vela 28k, Kestrel 38k, Borealis 44k, Caldera 52k.
The whole car (all LODs + textures) must stay under 5.0 MB. Paint/livery
textures are max 512 px and KTX2.

## C2 acceptance checklist

- [ ] GLB loads with `EXT_meshopt_compression` and `KHR_texture_basisu`.
- [ ] Four exact wheel node names, one each.
- [ ] `paint` and `livery` materials exist and are separate.
- [ ] `meta.triangles`, `drawCalls`, and `boundsM` match the GLB.
- [ ] KTX2 textures pass `ktx validate -g`.
- [ ] Khronos glTF Validator: 0 errors.
- [ ] Preview renders on both renderer backends once A wires the loader.
- [ ] A confirms the wheel placement and visual root formula above.
