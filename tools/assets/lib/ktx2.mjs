/**
 * Minimal KTX2 header reader. This checks the Khronos container signature and
 * the dimensions/mip count that the runtime needs, without adding a KTX
 * library dependency. Full conformance validation remains the job of the
 * Khronos glTF Validator (for embedded textures) or KTX-Software's `ktx
 * validate` fallback.
 */
const KTX2_IDENTIFIER = Object.freeze([
  0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a,
]);

export function hasKtx2Identifier(bytes) {
  if (bytes.byteLength < KTX2_IDENTIFIER.length) {
    return false;
  }
  return KTX2_IDENTIFIER.every((value, index) => bytes[index] === value);
}

/**
 * Parse the 80-byte KTX2 header.
 * @param {Uint8Array} bytes
 */
export function parseKtx2Header(bytes) {
  if (!hasKtx2Identifier(bytes)) {
    throw new Error("Not a KTX2 file: identifier mismatch.");
  }
  if (bytes.byteLength < 80) {
    throw new Error("Truncated KTX2 header.");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const header = {
    vkFormat: view.getUint32(12, true),
    typeSize: view.getUint32(16, true),
    pixelWidth: view.getUint32(20, true),
    pixelHeight: view.getUint32(24, true),
    pixelDepth: view.getUint32(28, true),
    layerCount: view.getUint32(32, true),
    faceCount: view.getUint32(36, true),
    levelCount: view.getUint32(40, true),
    supercompressionScheme: view.getUint32(44, true),
    dfdByteOffset: view.getUint32(48, true),
    dfdByteLength: view.getUint32(52, true),
    kvdByteOffset: view.getUint32(56, true),
    kvdByteLength: view.getUint32(60, true),
    sgdByteOffset: Number(view.getBigUint64(64, true)),
    sgdByteLength: Number(view.getBigUint64(72, true)),
  };

  if (header.pixelWidth === 0 || header.pixelHeight === 0) {
    throw new Error("KTX2 texture has a zero dimension.");
  }
  if (header.levelCount === 0) {
    throw new Error("KTX2 texture has no mip levels.");
  }
  if (header.faceCount !== 1 || header.layerCount !== 0) {
    throw new Error("KTX2 texture must be a single 2D image.");
  }
  return header;
}

/** Basis Universal uses vkFormat 0; transcodable UASTC/ETC1S is expected. */
export function isBasisUniversal(header) {
  return header.vkFormat === 0;
}
