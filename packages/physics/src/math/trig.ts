/**
 * Deterministic-core math boundary.
 *
 * Phase 1 verifies same-engine, same-build determinism only. ECMAScript does
 * not require the transcendental Math functions to be bit-identical across
 * engines, so every use inside the physics core goes through this module.
 * That includes the trig family and the non-trig family used by future tire,
 * aero and thermal work: exp, log, pow, tanh, cbrt and hypot. Replace these
 * wrappers with portable polynomial/table implementations before server-side
 * replay validation or cross-engine ghost comparison.
 *
 * Math.abs/min/max/floor/round/sqrt are not wrapped; they are either exact
 * IEEE-754 operations or are restricted to non-simulation-facing code.
 */
export const sin = Math.sin;
export const cos = Math.cos;
export const tan = Math.tan;
export const atan = Math.atan;
export const atan2 = Math.atan2;
export const exp = Math.exp;
export const log = Math.log;
export const pow = Math.pow;
export const tanh = Math.tanh;
export const cbrt = Math.cbrt;
export const hypot = Math.hypot;
export const sqrt = Math.sqrt;
