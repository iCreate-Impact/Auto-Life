/**
 * Small hysteresis controller for dynamic resolution. Keeps the scale stable
 * around 60 fps instead of reacting to single slow frames.
 */

export const ADAPTIVE_SCALE_MIN = 0.55;
export const ADAPTIVE_SCALE_MAX = 1;
export const TARGET_FRAME_MS = 1000 / 60;
const DOWNSCALE_FRACTION = 1.18;
// At vsync the frame time sits exactly on target, so recovery needs a
// threshold slightly above target rather than below it.
const UPSCALE_FRACTION = 1.02;
const DOWNSCALE_STEP = 0.05;
const UPSCALE_STEP = 0.05;

export function nextAdaptiveScale(
  currentScale: number,
  frameMsAvg: number,
  targetFrameMs: number = TARGET_FRAME_MS,
): number {
  const current = clamp(currentScale, ADAPTIVE_SCALE_MIN, ADAPTIVE_SCALE_MAX);
  if (!Number.isFinite(frameMsAvg) || frameMsAvg <= 0) {
    return current;
  }
  if (frameMsAvg > targetFrameMs * DOWNSCALE_FRACTION) {
    return clamp(
      current - DOWNSCALE_STEP,
      ADAPTIVE_SCALE_MIN,
      ADAPTIVE_SCALE_MAX,
    );
  }
  if (frameMsAvg < targetFrameMs * UPSCALE_FRACTION) {
    return clamp(
      current + UPSCALE_STEP,
      ADAPTIVE_SCALE_MIN,
      ADAPTIVE_SCALE_MAX,
    );
  }
  return current;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
