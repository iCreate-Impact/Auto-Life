import { spawn } from "node:child_process";
import { readFile, stat, writeFile } from "node:fs/promises";
import process from "node:process";

import { Document } from "@gltf-transform/core";
import sharp from "sharp";

import { createIO } from "./gltf.mjs";

export const TEXTURE_SIZE = 512;
const GRID_SEGMENTS = 64;

function mulberry32(seed) {
  let value = seed >>> 0;
  return function random() {
    value += 0x6d2b79f5;
    let next = value;
    next = Math.imul(next ^ (next >>> 15), next | 1);
    next ^= next + Math.imul(next ^ (next >>> 7), next | 61);
    return ((next ^ (next >>> 14)) >>> 0) / 4294967296;
  };
}

function createAsphaltPixels(size) {
  const random = mulberry32(0x5a1a5);
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const index = (y * size + x) * 4;
      const coarse =
        Math.sin((x / size) * Math.PI * 5.3) *
        Math.cos((y / size) * Math.PI * 4.1);
      const grain = random();
      let value = 62 + coarse * 8 + grain * 34;
      if (grain > 0.985) {
        value += 42;
      } else if (grain < 0.012) {
        value -= 22;
      }
      value = Math.max(24, Math.min(150, value));
      pixels[index] = Math.round(value);
      pixels[index + 1] = Math.round(value * 1.01);
      pixels[index + 2] = Math.round(value * 0.98);
      pixels[index + 3] = 255;
    }
  }
  return pixels;
}

function createGridPlane() {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  const step = 4 / GRID_SEGMENTS;
  for (let row = 0; row <= GRID_SEGMENTS; row += 1) {
    for (let column = 0; column <= GRID_SEGMENTS; column += 1) {
      positions.push(-2 + column * step, 0, -2 + row * step);
      normals.push(0, 1, 0);
      uvs.push(column / GRID_SEGMENTS, row / GRID_SEGMENTS);
    }
  }
  for (let row = 0; row < GRID_SEGMENTS; row += 1) {
    for (let column = 0; column < GRID_SEGMENTS; column += 1) {
      const a = row * (GRID_SEGMENTS + 1) + column;
      const b = a + 1;
      const c = a + GRID_SEGMENTS + 1;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  return {
    positions: new Uint16Array(positions),
    normals: new Uint16Array(normals),
    uvs: new Uint16Array(uvs),
    indices: new Uint32Array(indices),
  };
}

/** Create a deterministic, non-downloaded asphalt PNG for the proof. */
export async function createAsphaltPng(pngPath) {
  const pixels = createAsphaltPixels(TEXTURE_SIZE);
  await sharp(pixels, {
    raw: { width: TEXTURE_SIZE, height: TEXTURE_SIZE, channels: 4 },
  })
    .png({ compressionLevel: 9 })
    .toFile(pngPath);
  const fileStat = await stat(pngPath);
  return {
    bytes: fileStat.size,
    width: TEXTURE_SIZE,
    height: TEXTURE_SIZE,
    texels: TEXTURE_SIZE * TEXTURE_SIZE,
  };
}

/** Build a textured plane that exercises the same pipeline as a real mesh. */
export async function buildProofGlb(inputPath, pngPath) {
  const doc = new Document();
  const buffer = doc.createBuffer("buffer");
  const plane = createGridPlane();
  const position = doc
    .createAccessor("position")
    .setType("VEC3")
    .setArray(plane.positions)
    .setBuffer(buffer);
  const normal = doc
    .createAccessor("normal")
    .setType("VEC3")
    .setArray(plane.normals)
    .setBuffer(buffer);
  const uv = doc
    .createAccessor("uv")
    .setType("VEC2")
    .setArray(plane.uvs)
    .setBuffer(buffer);
  const indices = doc
    .createAccessor("indices")
    .setType("SCALAR")
    .setArray(plane.indices)
    .setBuffer(buffer);

  const image = new Uint8Array(await readFile(pngPath));
  const texture = doc
    .createTexture("asphalt-poc-albedo")
    .setImage(image)
    .setMimeType("image/png");
  const material = doc
    .createMaterial("asphalt-poc")
    .setBaseColorTexture(texture)
    .setMetallicFactor(0)
    .setRoughnessFactor(0.92);
  const primitive = doc
    .createPrimitive()
    .setAttribute("POSITION", position)
    .setAttribute("NORMAL", normal)
    .setAttribute("TEXCOORD_0", uv)
    .setIndices(indices)
    .setMaterial(material);
  const mesh = doc.createMesh("asphalt-poc-mesh").addPrimitive(primitive);
  const node = doc.createNode("AsphaltProof").setMesh(mesh);
  const scene = doc.createScene("Scene").addChild(node);
  doc.getRoot().setDefaultScene(scene);

  await createIO().write(inputPath, doc);
  return {
    triangles: plane.indices.length / 3,
    vertices: plane.positions.length / 3,
  };
}

export function runKtxValidator(ktx2Path) {
  const cli = process.env.KTX_CLI || "ktx";
  return new Promise((resolve) => {
    const child = spawn(cli, ["validate", "-g", "-f", "json", ktx2Path], {
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", (error) => {
      resolve({
        available: false,
        command: cli,
        error: error.code === "ENOENT" ? "not installed" : error.message,
      });
    });
    child.on("close", (code) => {
      if (code !== 0) {
        resolve({
          available: true,
          command: cli,
          valid: false,
          exitCode: code,
          stdout: stdout.trim(),
          stderr: stderr.trim(),
        });
        return;
      }
      let parsed;
      try {
        parsed = JSON.parse(stdout);
      } catch {
        resolve({
          available: true,
          command: cli,
          valid: false,
          error: "ktx validate did not return JSON",
          stdout: stdout.trim(),
          stderr: stderr.trim(),
        });
        return;
      }
      resolve({ available: true, command: cli, ...parsed });
    });
  });
}

export async function extractKtx2(glbPath, outputPath) {
  const doc = await createIO().read(glbPath);
  const textures = doc.getRoot().listTextures();
  if (textures.length !== 1) {
    throw new Error(`Expected one texture, found ${textures.length}.`);
  }
  const texture = textures[0];
  if (texture.getMimeType() !== "image/ktx2") {
    throw new Error(`Expected image/ktx2, found ${texture.getMimeType()}.`);
  }
  const bytes = texture.getImage();
  if (!bytes) {
    throw new Error("Optimized texture has no image bytes.");
  }
  await writeFile(outputPath, bytes);
  return new Uint8Array(bytes);
}
