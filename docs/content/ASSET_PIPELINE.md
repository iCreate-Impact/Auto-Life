# Asset pipeline

C1 implements the build, manifest, validation, and KTX2 proof. C2 adds the
Kestrel 240 source, LOD0/1/2 GLBs, KTX2/meshopt output, and the runtime loader.
C7 adds track-specific art only after the placeholder track and visual handoff
exist.

## Prerequisites

| Tool | Version used | Needed for | Notes |
| --- | --- | --- | --- |
| Node.js | 22.17.0 | all scripts | `engines` requires >= 22 |
| pnpm | 9.15.4 | workspace | corepack or the repo's existing pnpm |
| Blender | 5.0.1 | C2, C7 | set `BLENDER_BIN` if not in a default location |
| ffmpeg / ffprobe | current build | C6 | must be on `PATH` |
| KTX-Software | 4.4.2 | optional validation / fallback | set `KTX_CLI` or put `ktx` on `PATH` |
| Git | 2.50+ | branch/status only | B never commits |

Check the machine:

```text
pnpm --filter @auto-life/assets assets:check-tools
pnpm --filter @auto-life/assets assets:check-tools -- --strict
```

`--strict` also requires Blender, ffmpeg, and KTX-Software. C1 itself only
requires Node and pnpm.

## Setup by OS

### Windows

1. Install Node 22 LTS and pnpm 9.15.4. From the repo:
   `corepack prepare pnpm@9.15.4 --activate`.
2. Install Blender 5.0 from blender.org. The current machine has
   `C:\Program Files\Blender Foundation\Blender 5.0\blender.exe`. If the
   default path differs, set `BLENDER_BIN` to the executable.
3. Put `ffmpeg.exe` and `ffprobe.exe` on `PATH` (C6).
4. Install KTX-Software 4.4.2 using the section below if you want
   `ktx validate`.
5. Run `pnpm install`.

### macOS

1. Install Node 22 and pnpm; `corepack prepare pnpm@9.15.4 --activate`.
2. Install Blender 5.0. The default executable is
   `/Applications/Blender.app/Contents/MacOS/Blender`; otherwise set
   `BLENDER_BIN`.
3. Install ffmpeg (for example with the official static build or Homebrew) and
   make sure `ffmpeg` and `ffprobe` resolve.
4. Install KTX-Software with the signed `.pkg` if needed.
5. Run `pnpm install`.

### Linux

1. Install Node 22 and pnpm; `corepack prepare pnpm@9.15.4 --activate`.
2. Install Blender 5.0; the checker looks for `/usr/bin/blender` and
   `/usr/local/bin/blender`, or set `BLENDER_BIN`.
3. Install ffmpeg with your distribution package manager or a static build.
4. Install KTX-Software from the Linux `.tar.bz2`, `.deb`, or `.rpm` if needed.
5. Run `pnpm install`.

All scripts use `node:path`, `fileURLToPath`, and forward-slash manifest URLs.
Do not add bash-only commands or hardcoded `/` or `\` for filesystem paths.

## Commands

```text
pnpm --filter @auto-life/assets assets:check-tools
pnpm --filter @auto-life/assets assets:selftest
pnpm --filter @auto-life/assets assets:build-kestrel
pnpm --filter @auto-life/assets assets:manifest
pnpm --filter @auto-life/assets assets:validate
pnpm --filter @auto-life/assets assets:poc-ktx2
```

Useful direct-node flags:

```text
node tools/assets/scripts/build-manifest.mjs --check
node tools/assets/scripts/validate-assets.mjs --require-assets
node tools/assets/scripts/validate-assets.mjs --skip-hash
node tools/assets/scripts/optimize-glb.mjs input.glb output.glb --max-texture 512 --validate
```

`assets:build` is the future stage runner. C1 supports only
`--only manifest`:

```text
node tools/assets/scripts/build-assets.mjs --only manifest
```

## Pipeline stages

1. **Author** the source in Blender. Cars use A's `carDimensions.ts` hardpoints;
   wheel nodes are named exactly `frontLeft`, `frontRight`, `rearLeft`,
   `rearRight`. A's track schema v1 is published; track-specific art still waits
   for a placeholder track.
2. **Export GLB** with embedded textures, no Draco, and no external URIs.
   Material names are stable (`paint`, `livery`, `trim`, `glass`, `wheel`,
   `rim` for cars).
3. **Optimize** with `lib/gltf.mjs`: dedup, prune, weld, quantize, meshopt,
   resize, then KTX2. Base color/emissive use ETC1S; normal/ORM use UASTC;
   anything unmatched uses UASTC as the conservative path.
4. **Inspect** with `inspectGlb()` for triangles, draw calls, bounds, node
   names, materials, textures, and extensions. These numbers go into the
   asset's `meta`.
5. **Register** the output in `tools/assets/config/asset-registry.json` with
   `key`, `kind`, `path`, `mimeType`, and `meta`.
6. **Build the manifest** with `assets:manifest`. It recomputes bytes and
   SHA-256 from disk, rejects unregistered files, computes `buildId` with
   FNV-1a 64-bit over sorted `(key, sha256)` tuples, and writes
   `apps/web/public/assets/manifest.json`.
7. **Validate** with `assets:validate`: manifest grammar, budgets, file sizes,
   hashes, GLB extensions/nodes/materials, KTX2 headers, audio/font/JSON
   signatures, and orphan files.
8. **Preview** (C2/C7): render deterministic Blender previews to
   `docs/content/previews/`; previews are not shipped in the first-load budget.

## Kestrel 240 (C2)

Source and build files:

- `tools/assets/blender/build-kestrel.py`: deterministic Blender source. It
  builds the body, glass, livery, trim, tires, and rims from the dimensions and
  wheel hardpoints in `config/cars.json`.
- `tools/assets/lib/kestrel-textures.mjs`: deterministic 512x512 paint and
  livery PNGs. No random or time-based input.
- `tools/assets/scripts/build-kestrel.mjs`: finds Blender, runs the source
  export, optimizes each LOD, checks wheel nodes and budgets, and updates
  `config/asset-registry.json`.

Run:

```text
pnpm --filter @auto-life/assets assets:build-kestrel
pnpm --filter @auto-life/assets assets:manifest
pnpm --filter @auto-life/assets assets:validate
```

Current output (`build e001fb11b612e637`):

| LOD | Triangles | Unique primitives | Runtime draw calls | File |
| --- | ---: | ---: | ---: | ---: |
| 0 | 19,864 | 6 | 12 | 170.6 kB |
| 1 | 4,248 | 6 | 12 | 105.4 kB |
| 2 | 1,104 | 6 | 12 | 87.7 kB |

The four tires share one mesh and the four rims share one mesh, so the GLB
contains six primitives while the runtime issues twelve draw calls. Total car
payload is 363.6 kB. Bounds are `[-0.9401, -0.62, -2.08]` to
`[0.9401, 0.5624, 2.08]` m.

The asset embeds two 512x512 ETC1S KTX2 textures and uses
`EXT_meshopt_compression`. Materials are `paint`, `livery`, `trim`, `glass`,
`wheel`, and `rim`; paint and livery remain separate. Paint uses the body
loft's `(segment/segments, (z+2)/4)` projection plus an explicit roof island;
livery uses explicit UV islands for the side stripes, hood stripe, and light
panels.

### Wheel contract and loader

- Node names are exactly `frontLeft`, `frontRight`, `rearLeft`, `rearRight`.
- Node translation at full droop is
  `hardpointM - [0, suspension.restLengthM, 0]`.
- The runtime owns steering, spin, and suspension offset. It reparents each
  wheel's meshes under a spin group but does not add a visual root offset.
- `packages/engine/src/render/carAsset.ts` fetches
  `/assets/manifest.json`, selects `meta.group === "car.kestrel-240"` and
  `meta.lod === 0`, then loads with `GLTFLoader`, `KTX2Loader`, and
  `MeshoptDecoder`.
- The Basis transcoder is served from `apps/web/public/basis/`
  (`basis_transcoder.js`, `basis_transcoder.wasm`). The loader uses one
  transcoder worker.
- A missing or empty manifest falls back to the procedural placeholder. A
  manifest entry that exists but fails to load is a hard error, so a broken
  build cannot silently pass as the placeholder.
- `RenderReadyInfo.carAsset` reports the loaded key, LOD, build id, wheel node
  names, full-droop translations, and triangle count. The Playwright boot tests
  assert the GLB source and all four wheel translations.

### Git LFS

`.gitattributes` routes `apps/web/public/assets/**/*.glb`, `*.ktx2`, and `*.ogg`
through Git LFS. The three current Kestrel GLBs are an explicit exception:
GitHub rejects new LFS objects on public forks, and the fork must stay public
for the upstream PR, so those 363 KB are stored as regular blobs. Keep new
runtime assets in LFS.

Run `git lfs install` once per machine. After cloning, run `git lfs pull`
before starting the web app; without it LFS-backed GLBs are pointer files and
the loader will fail.

### Verified backends

- WebGL2, main-thread renderer: pass.
- WebGL2, worker renderer with the shared state channel: pass.
- WebGPU: not verified on this machine. Playwright Chromium exposes no
  `navigator.gpu`, so the WebGPU boot test skips. The loader uses the same
  `KTX2Loader`/`MeshoptDecoder` path and `detectSupport(renderer)`, but a real
  WebGPU run remains the open R1 gate.

## Asset types and naming

- Car LODs: `cars/<car-id>/<car-id>.lod0.glb`, `.lod1.glb`, `.lod2.glb`.
- Car textures: `cars/<car-id>/textures/<name>.<channel>.ktx2`.
- Track props: `tracks/shared/props/<name>.lod0.glb`; track-specific art waits
  for A's placeholder track and visual handoff. A's track schema v1 is published.
- Surfaces: `surfaces/<material>/<name>.<channel>.ktx2`.
- Environment presets: `environment/<preset-id>.json` (data only until A's
  sky contract is confirmed; A's `environment` kind already exists).
- Audio: `audio/engine/<engine-id>/<rpm-layer>.ogg`,
  `audio/sfx/<category>/<name>.ogg`, `audio/ui/<name>.ogg`.
- UI code/CSS is not a manifest asset. Runtime fonts use `font`; JSON config
  uses `data` under `ui/<area>/`.

Keys are lowercase and use only `a-z0-9-`; no dots or underscores. Manifest
URLs are relative to `baseUrl` and never start with `/`, contain `..`, or use
backslashes.

## Texture and LOD rules

- Car paint/livery textures: max 512 px. Track surfaces: max 2048 px.
- Power-of-two dimensions; generate mipmaps; ship KTX2 only.
- Albedo/emissive: sRGB. Normal/ORM: linear.
- ETC1S for base color/emissive; UASTC for normal/ORM. KTX2 is Basis Universal
  (`vkFormat 0`) so both WebGPU and WebGL2 can transcode.
- LOD triangle ceilings: 60k / 24k / 9k (car-specific LOD0 caps in
  `config/budgets.json`).
- LOD0 draw calls: max 12 for cars; track props max 4.

## Budgets

Decimal megabytes. The checker enforces what it can from `meta`; track and
first-load totals are completed in C7.

| Budget | Hard limit |
| --- | --- |
| Car total (all LODs + textures) | 5.0 MB |
| Car LOD0 | 3.2 MB, 60k triangles, 12 draw calls |
| Car LOD1 | 1.3 MB, 24k triangles |
| Car LOD2 | 0.45 MB, 9k triangles |
| Track-specific art | 26 MB internal gate (AGENTS ceiling: 30 MB) |
| First load (one car + track + shared audio/UI) | 30 MB |
| Audio total | 4 MB |
| Engine loop | 160 kB each |
| SFX | 500 kB each |
| UI audio | 100 kB each |
| UI font/data total | 1 MB |
| Manifest | 150 kB |

The current budgets are intentionally stricter than the AGENTS ceiling so a
track plus one car remains under 30 MB.

## KTX2 path and proof

C1 uses `ktx2-encoder` 0.6.0 (Node/WASM) wrapped by
`@gltf-transform/functions`. Sharp decodes the source image to raw RGBA for the
encoder. The proof on Windows produced:

- 512x512, 10 mip levels, Basis Universal (`vkFormat 0`), supercompression 1.
- Khronos glTF Validator: 0 errors. It reports two warnings because the
  validator does not understand `EXT_meshopt_compression` or
  `KHR_texture_basisu`; those are validator limitations, not asset errors.
- KTX-Software 4.4.2 `ktx validate -g -f json`: `valid: true`, 0 messages.

See [KTX2_POC.md](./KTX2_POC.md) for the exact report.

Run the proof:

```text
pnpm --filter @auto-life/assets assets:poc-ktx2
```

If `ktx` is not on `PATH`, set `KTX_CLI` to the executable. The script still
runs the glTF Validator when KTX-Software is absent, but release proof should
include both.

### KTX-Software install (for validation or fallback)

The encoder did not need the fallback. Keep KTX-Software available for release
validation and for a manual fallback if a future platform cannot run the WASM
encoder.

**Windows (official installer):** download
`KTX-Software-4.4.2-Windows-x64.exe` from
<https://github.com/KhronosGroup/KTX-Software/releases/tag/v4.4.2>, install it,
add its `bin` folder to `PATH`, then run `ktx --version`.

**Windows (no-admin extraction used for the C1 proof):**

```text
curl -L -o "%TEMP%\KTX-Software-4.4.2-Windows-x64.exe" https://github.com/KhronosGroup/KTX-Software/releases/download/v4.4.2/KTX-Software-4.4.2-Windows-x64.exe
7z x -o"%TEMP%\ktx" "%TEMP%\KTX-Software-4.4.2-Windows-x64.exe"
set KTX_CLI=%TEMP%\ktx\bin\ktx.exe
"%KTX_CLI%" --version
"%KTX_CLI%" validate -g -f json path\to\texture.ktx2
```

**macOS:** download `KTX-Software-4.4.2-Darwin-arm64.pkg` (Apple silicon) or
`...-Darwin-x86_64.pkg` (Intel), then:

```text
sudo installer -pkg ~/Downloads/KTX-Software-4.4.2-Darwin-arm64.pkg -target /
ktx --version
ktx validate -g -f json /path/to/texture.ktx2
```

**Linux:** download `KTX-Software-4.4.2-Linux-x86_64.tar.bz2` (or arm64):

```text
mkdir -p "$HOME/.local/ktx"
tar -xjf ~/Downloads/KTX-Software-4.4.2-Linux-x86_64.tar.bz2 -C "$HOME/.local/ktx" --strip-components=1
export PATH="$HOME/.local/ktx/bin:$PATH"
ktx --version
ktx validate -g -f json /path/to/texture.ktx2
```

Pinned release page: <https://github.com/KhronosGroup/KTX-Software/releases/tag/v4.4.2>.
If a future encoder failure requires the manual path, use KTX-Software's
`toktx` or `ktx create` for the texture conversion and ask A to confirm the
loader accepts the resulting KTX2; C1 did not need this path.

## Dependencies added in C1

All versions are exact and were published at least 14 days before 2026-12-03.

| Package | Version | Published | Unpacked | License | Install scripts | Purpose |
| --- | --- | --- | --- | --- | --- | --- |
| `@gltf-transform/core` | 4.5.1 | 2026-09-28 | 1.8 MB | MIT | none | GLB read/write |
| `@gltf-transform/extensions` | 4.5.1 | 2026-09-28 | 2.1 MB | MIT | none | meshopt/KTX2/quantization extensions |
| `@gltf-transform/functions` | 4.5.1 | 2026-09-28 | 2.0 MB | MIT | none | dedup, weld, quantize, resize, meshopt |
| `gltf-validator` | 2.0.0-dev.3.10 | 2024-10-22 | 0.38 MB | Apache-2.0 | none | official Khronos glTF validation |
| `ktx2-encoder` | 0.6.0 | 2026-07-19 | 3.4 MB | MIT | none | Node/WASM KTX2 encoding |
| `meshoptimizer` | 1.3.0 | 2026-09-25 | 0.31 MB | MIT | none | meshopt encoder/decoder |
| `sharp` | 0.35.5 | 2026-09-27 | 1.0 MB + 19.8 MB platform | Apache-2.0 | none | decode/resize textures for KTX2 |

`sharp` was changed from the proposed `0.35.6` to `0.35.5` because `0.35.6`
was four days old and fails the 14-day rule. Its matching platform package is
`@img/sharp-win32-x64@0.35.5` on this machine: 19.8 MB unpacked, license
`Apache-2.0 AND LGPL-3.0-or-later` because it bundles libvips. The direct
tooling is about 31 MB unpacked on Windows, almost entirely Sharp's platform
binary; it is dev-only and never shipped. The lockfile also records
`sharp@0.35.6` as Next 16.5.0's optional dependency; that entry predates C1 and
is not used by `@auto-life/assets`.

Why sharp stays: the Node path of `ktx2-encoder` requires an `imageDecoder`, and
gltf-transform's resize path also needs an encoder. Sharp provides prebuilt
binaries for Windows, macOS, and Linux with no compiler or system libvips
install. It is a dev-only build dependency and is not shipped to the browser.
Dropping it would restrict source textures to PNG and require a new pure-JS
decoder/resizer; that is not justified for C1.

None of the seven packages has an `install`, `postinstall`, or `prepare` script.
`sharp`'s `build` script and `meshoptimizer`'s `prepublishOnly` are package
author scripts, not install hooks. `pnpm install` did not need build-script
approval for these packages.

## Cross-platform rules

- Use `path.join`, `path.resolve`, and `fileURLToPath`; no hardcoded separators.
- Use forward slashes only in manifest URLs, never as filesystem paths.
- Quote paths in documentation and shell examples.
- Do not require bash, `chmod`, symlinks, or case-insensitive filesystems.
- Keep generated preview and work files under the OS temp directory unless
  they are intentional, reviewed deliverables.

## Troubleshooting

- **`encodeFilterOct` is not a function**: the meshopt encoder is not
  registered on the I/O. `lib/gltf.mjs` registers both
  `meshopt.encoder` and `meshopt.decoder`; keep that registration.
- **glTF Validator reports `UNSUPPORTED_EXTENSION` or `image/ktx2`**: expected.
  Use KTX-Software's `ktx validate -g` for the KTX2 container.
- **Sharp fails to load**: run `pnpm install` on the target OS so the matching
  `@img/sharp-*` binary is linked. Do not copy a Windows binary to macOS/Linux.
- **Blender is not found**: set `BLENDER_BIN` to the absolute executable.
- **Manifest is stale or has unregistered files**: run `assets:manifest`; add
  new outputs to `config/asset-registry.json`.
- **KTX-Software is not found**: install it or set `KTX_CLI`; the KTX2 proof
  will warn but the manifest validator still runs.
- **`/basis/basis_transcoder.js` 404s**: copy the transcoder from
  `three/examples/jsm/libs/basis/` into `apps/web/public/basis/`. The runtime
  needs both the JS loader and the WASM module.
- **The game boots with the placeholder car**: check that
  `apps/web/public/assets/manifest.json` is non-empty and that the car entry is
  registered. A fetch or parse failure is logged to the browser console.
- **A committed LFS-backed GLB is a few hundred bytes**: it is a Git LFS
  pointer. Run `git lfs pull`. The three Kestrel GLBs are regular blobs and
  are not affected.
