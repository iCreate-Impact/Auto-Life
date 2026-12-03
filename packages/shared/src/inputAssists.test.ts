import { describe, expect, it } from "vitest";

import {
  applyDeadzone,
  applyResponseCurve,
  applySteeringAssists,
  DEFAULT_STEERING_ASSIST,
  speedSensitiveSteerScale,
} from "./inputAssists";

describe("steering assist", () => {
  it("keeps full steering authority at low speed", () => {
    expect(speedSensitiveSteerScale(0)).toBeCloseTo(1, 12);
    expect(
      speedSensitiveSteerScale(
        DEFAULT_STEERING_ASSIST.speedFalloffStartMs,
      ),
    ).toBeCloseTo(1, 12);
  });

  it("reduces steering authority at high speed", () => {
    const scale = speedSensitiveSteerScale(80);
    expect(scale).toBeCloseTo(DEFAULT_STEERING_ASSIST.minSteerScale, 12);
  });

  it("leaves steering alone when yaw rate is below the threshold", () => {
    const assisted = applySteeringAssists(0.5, 20, 0.2);
    expect(assisted).toBeCloseTo(
      0.5 * speedSensitiveSteerScale(20),
      12,
    );
  });

  it("adds a light counter-steer at excessive right-hand yaw", () => {
    const assisted = applySteeringAssists(0.4, 20, -1.6);
    const scaled = 0.4 * speedSensitiveSteerScale(20);
    expect(assisted).toBeLessThan(scaled);
    expect(assisted).toBeGreaterThanOrEqual(-1);
    expect(assisted).toBeGreaterThan(-0.2);
  });

  it("adds a light counter-steer at excessive left-hand yaw", () => {
    const assisted = applySteeringAssists(-0.4, 20, 1.6);
    const scaled = -0.4 * speedSensitiveSteerScale(20);
    expect(assisted).toBeGreaterThan(scaled);
    expect(assisted).toBeLessThanOrEqual(1);
    expect(assisted).toBeLessThan(0.2);
  });

  it("does not fight a driver already counter-steering", () => {
    const assisted = applySteeringAssists(-0.4, 20, -1.6);
    expect(assisted).toBeCloseTo(
      -0.4 * speedSensitiveSteerScale(20),
      12,
    );
  });

  it("never exceeds full lock", () => {
    expect(applySteeringAssists(0.98, 20, -8)).toBeLessThanOrEqual(1);
    expect(applySteeringAssists(-0.98, 20, 8)).toBeGreaterThanOrEqual(-1);
  });
});

describe("gamepad shaping", () => {
  it("zeroes values inside the deadzone", () => {
    expect(applyDeadzone(0.08, 0.12)).toBe(0);
    expect(applyDeadzone(-0.08, 0.12)).toBe(0);
  });

  it("rescales values outside the deadzone", () => {
    expect(applyDeadzone(0.12, 0.12)).toBe(0);
    expect(applyDeadzone(1, 0.12)).toBeCloseTo(1, 12);
    expect(applyDeadzone(-0.56, 0.12)).toBeCloseTo(-0.5, 12);
  });

  it("preserves sign and endpoints of the response curve", () => {
    expect(applyResponseCurve(-1, 1.4)).toBeCloseTo(-1, 12);
    expect(applyResponseCurve(1, 1.4)).toBeCloseTo(1, 12);
    expect(applyResponseCurve(-0.25, 2)).toBeCloseTo(-0.0625, 12);
  });
});
