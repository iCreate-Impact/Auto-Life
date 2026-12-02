/**
 * Deterministic-core math boundary.
 *
 * Phase 0 verifies same-engine, same-build determinism only. ECMAScript does
 * not require Math.sin/cos/tan/atan/atan2 to be bit-identical across engines,
 * so every use inside the physics core goes through this module. Replace these
 * wrappers with portable polynomial/table implementations before server-side
 * replay validation or cross-engine ghost comparison.
 */
export const sin = Math.sin;
export const cos = Math.cos;
export const tan = Math.tan;
export const atan = Math.atan;
export const atan2 = Math.atan2;
