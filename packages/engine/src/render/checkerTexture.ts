import * as THREE from "three/webgpu";

const TEXTURE_SIZE_PX = 512;
const CHECKER_SQUARES = 8;

export type GroundCanvas = HTMLCanvasElement | OffscreenCanvas;
type Ground2DContext =
  | CanvasRenderingContext2D
  | OffscreenCanvasRenderingContext2D;

/**
 * Lightweight procedural checker texture. Works in both a worker
 * (OffscreenCanvas) and the main thread.
 */
export function createCheckerTexture(): THREE.CanvasTexture<GroundCanvas> {
  const canvas: GroundCanvas =
    typeof OffscreenCanvas !== "undefined"
      ? new OffscreenCanvas(TEXTURE_SIZE_PX, TEXTURE_SIZE_PX)
      : document.createElement("canvas");

  canvas.width = TEXTURE_SIZE_PX;
  canvas.height = TEXTURE_SIZE_PX;

  const context = canvas.getContext("2d") as Ground2DContext | null;
  if (!context) {
    throw new Error("Unable to create a 2D context for the ground texture.");
  }

  const squarePx = TEXTURE_SIZE_PX / CHECKER_SQUARES;
  context.fillStyle = "#505b66";
  context.fillRect(0, 0, TEXTURE_SIZE_PX, TEXTURE_SIZE_PX);
  context.fillStyle = "#616d79";

  for (let y = 0; y < CHECKER_SQUARES; y += 1) {
    for (let x = 0; x < CHECKER_SQUARES; x += 1) {
      if ((x + y) % 2 === 0) {
        context.fillRect(x * squarePx, y * squarePx, squarePx, squarePx);
      }
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}
