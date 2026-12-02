/** Canonical simulation tick rate. Change here only. */
export const SIM_TICK_HZ = 120;

/** Fixed physics timestep in seconds. */
export const SIM_DT_SECONDS = 1 / SIM_TICK_HZ;

/** Render snapshots published by the simulation, in Hz. */
export const RENDER_STATE_HZ = 60;

/** Tire/vehicle telemetry messages sent to the main thread, in Hz. */
export const TELEMETRY_HZ = 20;

/** Maximum Zustand bridge update rate. The debug UI reads this store. */
export const STORE_UPDATE_HZ = 10;

export const PROTOCOL_VERSION = 1;

export const QUALITY_TIERS = ["low", "medium", "high"] as const;
export type QualityTier = (typeof QUALITY_TIERS)[number];

export const DEFAULT_QUALITY_TIER: QualityTier = "medium";
