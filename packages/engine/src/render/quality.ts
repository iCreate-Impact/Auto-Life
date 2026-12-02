import type { QualityTier } from "@auto-life/shared";

import type { QualitySettings } from "./types";

export const QUALITY_PRESETS: Record<QualityTier, QualitySettings> = {
  low: {
    tier: "low",
    resolutionScale: 0.7,
    shadows: false,
    shadowMapSize: 0,
    viewDistanceM: 90,
  },
  medium: {
    tier: "medium",
    resolutionScale: 0.9,
    shadows: true,
    shadowMapSize: 1024,
    viewDistanceM: 160,
  },
  high: {
    tier: "high",
    resolutionScale: 1,
    shadows: true,
    shadowMapSize: 2048,
    viewDistanceM: 260,
  },
};

export function getQualityPreset(tier: QualityTier): QualitySettings {
  return QUALITY_PRESETS[tier];
}

export function isQualityTier(value: string | null): value is QualityTier {
  return value === "low" || value === "medium" || value === "high";
}

/**
 * Coarse first guess. Backend-specific refinement and adaptive resolution
 * scaling arrive in the debug/perf chunk.
 */
export function detectInitialQualityTier(): QualityTier {
  if (typeof navigator === "undefined") {
    return "medium";
  }

  const extendedNavigator = navigator as Navigator & {
    deviceMemory?: number;
  };
  const cores = extendedNavigator.hardwareConcurrency ?? 4;
  const memoryGiB = extendedNavigator.deviceMemory ?? 8;
  const hasWebGpu = "gpu" in extendedNavigator;

  if (cores < 4 || memoryGiB < 4) {
    return "low";
  }
  if (hasWebGpu && cores >= 8 && memoryGiB >= 8) {
    return "high";
  }
  return "medium";
}
