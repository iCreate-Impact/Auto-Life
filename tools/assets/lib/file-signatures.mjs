import { open } from "node:fs/promises";

import { hasKtx2Identifier } from "./ktx2.mjs";

export async function readFirstBytes(filePath, count = 1024) {
  const handle = await open(filePath, "rb");
  try {
    const buffer = Buffer.alloc(count);
    const { bytesRead } = await handle.read(buffer, 0, count, 0);
    return new Uint8Array(buffer.buffer, buffer.byteOffset, bytesRead);
  } finally {
    await handle.close();
  }
}

export function isPng(bytes) {
  return (
    bytes.byteLength >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  );
}

export function isWebp(bytes) {
  return (
    bytes.byteLength >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
  );
}

export function isOggOpus(bytes) {
  if (
    bytes.byteLength < 4 ||
    String.fromCharCode(...bytes.slice(0, 4)) !== "OggS"
  ) {
    return false;
  }
  const text = new TextDecoder("latin1").decode(bytes);
  return text.includes("OpusHead");
}

export function isSvg(bytes) {
  const text = new TextDecoder("utf-8").decode(bytes.slice(0, 1024)).trim();
  return text.startsWith("<svg") || (text.startsWith("<?xml") && text.includes("<svg"));
}

export function isKtx2(bytes) {
  return hasKtx2Identifier(bytes);
}

export function isWoff(bytes) {
  return (
    bytes.byteLength >= 4 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "wOFF"
  );
}

export function isWoff2(bytes) {
  return (
    bytes.byteLength >= 4 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "wOF2"
  );
}

export function isTtf(bytes) {
  if (bytes.byteLength < 4) {
    return false;
  }
  return (
    (bytes[0] === 0x00 &&
      bytes[1] === 0x01 &&
      bytes[2] === 0x00 &&
      bytes[3] === 0x00) ||
    String.fromCharCode(...bytes.slice(0, 4)) === "true"
  );
}

export function isOtf(bytes) {
  return (
    bytes.byteLength >= 4 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "OTTO"
  );
}
