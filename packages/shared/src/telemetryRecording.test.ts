import { describe, expect, it } from "vitest";

import {
  createTelemetryLap,
  TELEMETRY_WHEEL_STRIDE,
  telemetryLapBytes,
  telemetryWheelIndex,
} from "./telemetryRecording";

describe("recorded telemetry", () => {
  it("preallocates struct-of-arrays columns", () => {
    const lap = createTelemetryLap(
      {
        trackId: "test-circuit",
        trackRevision: 1,
        carId: "kestrel-240",
        setupHash: "0123456789abcdef",
        lapNumber: 1,
        sessionKind: "timeAttack",
        sampleRateHz: 60,
      },
      120,
    );

    expect(lap.sampleCount).toBe(0);
    expect(lap.capacity).toBe(120);
    expect(lap.columns.speedMs).toBeInstanceOf(Float32Array);
    expect(lap.columns.speedMs).toHaveLength(120);
    expect(lap.columns.wheelSurfaceTempC).toHaveLength(
      120 * TELEMETRY_WHEEL_STRIDE,
    );
    expect(lap.columns.wheelContact).toBeInstanceOf(Uint8Array);
    expect(telemetryWheelIndex(3, 2)).toBe(3 * 4 + 2);
    expect(telemetryLapBytes(lap)).toBeGreaterThan(120 * 4);
  });
});
