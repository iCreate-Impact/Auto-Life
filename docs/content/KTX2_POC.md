# KTX2 proof on Windows

Run date: 2026-12-03. This proves the C1 build path, not runtime rendering.
Workstream A still has to confirm the GLB loads on WebGPU and WebGL2 (R1).

## Verdict

`ktx2-encoder@0.6.0` produced a valid Basis Universal KTX2 from a real
512x512 asphalt texture on Windows x64. The optimized GLB contains
`EXT_meshopt_compression` and `KHR_texture_basisu`.

- Khronos glTF Validator: **0 errors**, 2 warnings.
- KTX-Software 4.4.2 `ktx validate -g -f json`: **valid: true**, 0 messages.
- No KTX-Software CLI fallback was needed for encoding.

The two glTF Validator warnings are expected: the validator does not implement
KTX2 and does not support `KHR_texture_basisu`/`EXT_meshopt_compression`, so it
reports `image/ktx2` as an unrecognized format and marks the image unused. The
KTX-Software check is the authoritative container validation.

## Environment

| Item | Value |
| --- | --- |
| OS | Windows x64 |
| Node | 22.17.0 |
| pnpm | 9.15.4 |
| `ktx2-encoder` | 0.6.0 |
| `@gltf-transform/*` | 4.5.1 |
| `meshoptimizer` | 1.3.0 |
| `sharp` | 0.35.5 |
| KTX-Software | 4.4.2 |

## Result

| Artifact | Value |
| --- | --- |
| Source texture | 512x512 RGBA PNG, 356,204 bytes |
| Input GLB | 540,332 bytes, 8,192 triangles |
| Optimized GLB | 67,528 bytes, 1 draw call |
| KTX2 texture | 54,426 bytes |
| KTX2 dimensions | 512x512 |
| KTX2 mip levels | 10 |
| KTX2 `vkFormat` | 0 (Basis Universal) |
| KTX2 supercompression | 1 (BasisLZ / ETC1S) |
| KTX2 SHA-256 | `e8f8114a73a051321eb4c86aad993e855aff5da8db22948c34453ab665112f72` |
| GLB SHA-256 | `01955d013a0e92e73e2f32e2b4c20d6c469f17587de12c8e1bc767797857c5af` |
| Extensions | `EXT_meshopt_compression`, `KHR_mesh_quantization`, `KHR_texture_basisu` |
| Build time | ~2 s |

The source texture is generated from a fixed-seed PRNG (asphalt grain and
aggregate), not a downloaded image. The proof is repeatable; only the timing
changes between runs.

## Commands

```text
# normal run; KTX-Software is optional and will warn if missing
pnpm --filter @auto-life/assets assets:poc-ktx2

# full container validation on this machine
set KTX_CLI=%TEMP%\ktx\bin\ktx.exe
pnpm --filter @auto-life/assets assets:poc-ktx2
```

On macOS/Linux use `export KTX_CLI=/path/to/ktx` instead of `set`.

Artifacts and `report.json` are written under the OS temp directory:

- Windows: `%TEMP%\auto-life-assets\ktx2-poc\`
- macOS/Linux: `$TMPDIR/auto-life-assets/ktx2-poc/`

They are not committed.

## Validator output

glTF Validator summary:

```json
{
  "errors": 0,
  "warnings": 2,
  "messages": [
    "UNSUPPORTED_EXTENSION: EXT_meshopt_compression (info)",
    "UNSUPPORTED_EXTENSION: KHR_texture_basisu (info)",
    "VALUE_NOT_IN_LIST: image/ktx2 (warning)",
    "UNUSED_OBJECT: /images/0 (info)",
    "IMAGE_UNRECOGNIZED_FORMAT: /images/0 (warning)"
  ]
}
```

KTX-Software summary:

```json
{
  "$schema": "https://schema.khronos.org/ktx/validate_v0.json",
  "valid": true,
  "messages": []
}
```

Exact command:

```text
ktx validate -g -f json asphalt-poc.ktx2
```

`-g` checks compatibility with the `KHR_texture_basisu` glTF extension.

## What this does and does not prove

Proved:

- The Node/WASM encoder runs on Windows without a native KTX SDK.
- Sharp produces raw RGBA that the encoder accepts.
- The KTX2 container is valid and Basis Universal transcodable.
- glTF-Transform writes meshopt + KTX2 into one GLB with the expected
  extensions.
- The manifest validator's KTX2 header checks agree with the encoder output.

Not proved here:

- Browser transcoding/rendering on WebGPU or WebGL2. A's loader is the gate for
  C3.
- The Kestrel's real textures and materials. C2 uses this pipeline on the car.
- Track texture budgets or long-run performance. C7 measures those.

## Decision

Use `ktx2-encoder@0.6.0` for C2/C7. Keep KTX-Software 4.4.2 as the independent
validator and documented fallback. Install steps are in
[ASSET_PIPELINE.md](./ASSET_PIPELINE.md#ktx-software-install-for-validation-or-fallback).
