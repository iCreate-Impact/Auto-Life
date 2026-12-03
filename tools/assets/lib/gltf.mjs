import { createRequire } from "node:module";

import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import {
  dedup,
  getBounds,
  meshopt,
  prune,
  quantize,
  textureCompress,
  weld,
} from "@gltf-transform/functions";
import { ktx2 } from "ktx2-encoder/gltf-transform";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";

const require = createRequire(import.meta.url);
const validator = require("gltf-validator");

export function createIO() {
  return new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({
      "meshopt.encoder": MeshoptEncoder,
      "meshopt.decoder": MeshoptDecoder,
    });
}

async function decodeTexture(buffer) {
  const { data, info } = await sharp(Buffer.from(buffer))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return {
    data: new Uint8Array(data),
    width: info.width,
    height: info.height,
  };
}

/**
 * Convert to meshopt + KTX2. Base color/emissive use ETC1S; normal and ORM
 * maps use UASTC; any remaining texture uses UASTC as the conservative path.
 */
export async function optimizeGlb({
  inputPath,
  outputPath,
  maxTextureSize = 512,
  meshoptLevel = "high",
} = {}) {
  if (!inputPath || !outputPath) {
    throw new Error("optimizeGlb needs inputPath and outputPath.");
  }
  const io = createIO();
  const doc = await io.read(inputPath);

  await doc.transform(dedup(), prune(), weld(), quantize());

  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: meshoptLevel }));

  if (doc.getRoot().listTextures().length > 0) {
    if (maxTextureSize > 0) {
      await doc.transform(
        textureCompress({
          encoder: sharp,
          resize: [maxTextureSize, maxTextureSize],
          resizeFilter: "lanczos3",
        }),
      );
    }

    await doc.transform(
      ktx2({
        slots: /^normalTexture$/,
        isUASTC: true,
        isNormalMap: true,
        generateMipmap: true,
        imageDecoder: decodeTexture,
      }),
    );
    await doc.transform(
      ktx2({
        slots: /^(occlusionTexture|metallicRoughnessTexture)$/,
        isUASTC: true,
        isNormalMap: false,
        generateMipmap: true,
        imageDecoder: decodeTexture,
      }),
    );
    await doc.transform(
      ktx2({
        slots: /^(baseColorTexture|emissiveTexture)$/,
        isUASTC: false,
        isPerceptual: true,
        generateMipmap: true,
        imageDecoder: decodeTexture,
      }),
    );
    await doc.transform(
      ktx2({
        isUASTC: true,
        generateMipmap: true,
        imageDecoder: decodeTexture,
      }),
    );

    const remaining = doc
      .getRoot()
      .listTextures()
      .filter((texture) => texture.getMimeType() !== "image/ktx2");
    if (remaining.length > 0) {
      throw new Error(
        `KTX2 conversion left ${remaining.length} texture(s) uncompressed: ${remaining
          .map((texture) => texture.getName() || texture.getURI() || "<unnamed>")
          .join(", ")}`,
      );
    }
  }

  await doc.transform(prune());
  await io.write(outputPath, doc);
  return doc;
}

export async function inspectGlb(glbPath) {
  await MeshoptDecoder.ready;
  const doc = await createIO().read(glbPath);
  const root = doc.getRoot();
  const scene = root.getDefaultScene() ?? root.listScenes()[0] ?? null;
  const bounds = scene ? getBounds(scene) : null;
  let triangles = 0;
  let drawCalls = 0;
  for (const mesh of root.listMeshes()) {
    for (const primitive of mesh.listPrimitives()) {
      const indices = primitive.getIndices();
      const position = primitive.getAttribute("POSITION");
      const count = indices
        ? indices.getCount()
        : position
          ? position.getCount()
          : 0;
      triangles += Math.floor(count / 3);
      drawCalls += 1;
    }
  }
  return {
    triangles,
    drawCalls,
    boundsM: bounds
      ? { min: [...bounds.min], max: [...bounds.max] }
      : null,
    nodes: root.listNodes().map((node) => ({
      name: node.getName(),
      translation: node.getTranslation(),
      mesh: node.getMesh()?.getName() ?? null,
    })),
    materials: root.listMaterials().map((material) => material.getName()),
    textures: root.listTextures().map((texture) => ({
      name: texture.getName(),
      uri: texture.getURI(),
      mimeType: texture.getMimeType(),
    })),
    extensionsUsed: root
      .listExtensionsUsed()
      .map((extension) => extension.extensionName),
  };
}

export async function validateGlb(glbPath) {
  const { readFile } = await import("node:fs/promises");
  const bytes = await readFile(glbPath);
  return validator.validateBytes(new Uint8Array(bytes), {
    uri: glbPath,
    maxIssues: 100,
  });
}

export function hasExtension(report, extensionName) {
  return (report.info?.extensionsUsed ?? []).includes(extensionName);
}
