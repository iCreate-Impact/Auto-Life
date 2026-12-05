import type { InputFrame } from "./input";

/**
 * Driver-aid pit limiter. It never modifies the recorded raw input; callers
 * apply it immediately before stepping the simulation. The session decides
 * when the car is actually inside the pit lane.
 */
export function applyPitLimiter(
  input: InputFrame,
  speedMs: number,
  limitKph: number,
  active: boolean,
): InputFrame {
  if (!active || !(limitKph > 0)) {
    return input;
  }
  const limitMs = limitKph / 3.6;
  if (speedMs >= limitMs) {
    const brake = Math.min(
      1,
      Math.max(input.brake, 0.2 + (speedMs - limitMs) * 0.35),
    );
    return { ...input, throttle: 0, brake };
  }

  const headroom = limitMs - speedMs;
  const throttleLimit = Math.min(1, headroom / 2);
  return {
    ...input,
    throttle: Math.min(input.throttle, throttleLimit),
  };
}
