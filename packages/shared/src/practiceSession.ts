import { SOLARIA_GP } from "./tracks/solariaGp";
import type { SessionRules } from "./session";

/**
 * Phase 1 single-player practice rules for Solaria GP. Shared by the worker,
 * the HUD and results so lap limits cannot drift between the simulation and UI.
 */
export const SOLARIA_PRACTICE_RULES: SessionRules = {
  kind: "practice",
  countdownSeconds: 3,
  lapLimit: 5,
  timeLimitSeconds: 600,
  rollingStart: false,
  pitSpeedLimitKph: SOLARIA_GP.pitLane?.speedLimitKph ?? 60,
  trackLimits: {
    maxLateralOffsetM: 12,
    maxWallContactSeconds: 0.5,
    wrongWaySeconds: 3,
    maxOffTrackSeconds: 0.25,
  },
};
