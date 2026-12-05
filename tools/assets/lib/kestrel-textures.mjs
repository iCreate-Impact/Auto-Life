import { mkdir } from "node:fs/promises";
import path from "node:path";

import sharp from "sharp";

const TEXTURE_SIZE = 512;

function clampByte(value) {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function noise(x, y, seed) {
  let value = (x * 73856093) ^ (y * 19349663) ^ seed;
  value = (value ^ (value >>> 13)) * 1274126177;
  return ((value ^ (value >>> 16)) >>> 0) / 0xffffffff;
}

function paintPixel(x, y) {
  const grain = (noise(x, y, 0x9e3779b9) - 0.5) * 7;
  const vertical = 1 - (y / TEXTURE_SIZE) * 0.08;
  const flake = noise(x >> 1, y >> 1, 0x85ebca6b) > 0.965 ? 10 : 0;
  return [
    clampByte(201 * vertical + grain + flake),
    clampByte(79 * vertical + grain * 0.6 + flake * 0.4),
    clampByte(50 * vertical + grain * 0.5 + flake * 0.2),
    255,
  ];
}

function liveryPixel(x, y) {
  const diagonal = (x + y * 2) % 96 < 14 ? -13 : 0;
  const weave = (noise(x, y, 0x27d4eb2f) - 0.5) * 5;
  const edge = x < 8 || x > TEXTURE_SIZE - 9 ? -18 : 0;
  return [
    clampByte(244 + diagonal + weave + edge),
    clampByte(231 + diagonal + weave + edge),
    clampByte(211 + diagonal + weave + edge),
    255,
  ];
}

export async function createKestrelTextures(outputDir) {
  await mkdir(outputDir, { recursive: true });
  const paint = Buffer.alloc(TEXTURE_SIZE * TEXTURE_SIZE * 4);
  const livery = Buffer.alloc(TEXTURE_SIZE * TEXTURE_SIZE * 4);

  for (let y = 0; y < TEXTURE_SIZE; y += 1) {
    for (let x = 0; x < TEXTURE_SIZE; x += 1) {
      const offset = (y * TEXTURE_SIZE + x) * 4;
      const paintColor = paintPixel(x, y);
      const liveryColor = liveryPixel(x, y);
      paint[offset] = paintColor[0];
      paint[offset + 1] = paintColor[1];
      paint[offset + 2] = paintColor[2];
      paint[offset + 3] = paintColor[3];
      livery[offset] = liveryColor[0];
      livery[offset + 1] = liveryColor[1];
      livery[offset + 2] = liveryColor[2];
      livery[offset + 3] = liveryColor[3];
    }
  }

  const paintPath = path.join(outputDir, "kestrel-paint.png");
  const liveryPath = path.join(outputDir, "kestrel-livery.png");
  await sharp(paint, {
    raw: { width: TEXTURE_SIZE, height: TEXTURE_SIZE, channels: 4 },
  })
    .png({ compressionLevel: 9 })
    .toFile(paintPath);
  await sharp(livery, {
    raw: { width: TEXTURE_SIZE, height: TEXTURE_SIZE, channels: 4 },
  })
    .png({ compressionLevel: 9 })
    .toFile(liveryPath);

  return { paint: paintPath, livery: liveryPath };
}
