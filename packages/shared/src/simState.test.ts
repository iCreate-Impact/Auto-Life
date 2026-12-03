import { describe, expect, it } from "vitest";

import {
  copySimSnapshot,
  createSimSnapshot,
  createTimedSimSnapshot,
  interpolateSimVehicleState,
} from "./simState";
import {
  createSimRenderStateBuffer,
  SIM_STATE_BUFFER_BYTES,
  SIM_STATE_SLOT_COUNT,
  SimRenderStateReader,
  SimRenderStateWriter,
} from "./simStateRing";

function fillSnapshot(
  tick: number,
): ReturnType<typeof createSimSnapshot> {
  const snapshot = createSimSnapshot();
  snapshot.tick = tick;
  snapshot.simTimeSeconds = tick / 120;
  snapshot.position[0] = 1.25;
  snapshot.position[1] = 0.47;
  snapshot.position[2] = -3.5;
  snapshot.quaternion[1] = 0.5;
  snapshot.quaternion[3] = Math.sqrt(0.75);
  snapshot.linearVelocity[0] = 4;
  snapshot.linearVelocity[2] = 18;
  snapshot.speedMs = 18.4;
  snapshot.yawRateRadS = 0.42;
  snapshot.wheels[0].spinRad = 42.5;
  snapshot.wheels[0].steerRad = 0.08;
  snapshot.wheels[0].suspensionCompressionM = 0.07;
  snapshot.wheels[0].contact = true;
  snapshot.wheels[3].spinRad = 41;
  snapshot.wheels[3].contact = false;
  return snapshot;
}

describe("shared render-state ring", () => {
  it("round-trips a published snapshot", () => {
    const buffer = createSimRenderStateBuffer();
    const writer = new SimRenderStateWriter(buffer);
    const reader = new SimRenderStateReader(buffer);
    const out = createTimedSimSnapshot();

    expect(reader.read(out)).toBe(false);

    const source = fillSnapshot(24);
    writer.write(source, 1_700_000_000_000);
    expect(reader.read(out)).toBe(true);

    expect(out.tick).toBe(24);
    expect(out.simTimeSeconds).toBeCloseTo(0.2, 10);
    expect(out.publishedAtEpochMs).toBe(1_700_000_000_000);
    expect(out.position[0]).toBeCloseTo(1.25, 5);
    expect(out.position[1]).toBeCloseTo(0.47, 5);
    expect(out.position[2]).toBeCloseTo(-3.5, 5);
    expect(out.quaternion[1]).toBeCloseTo(0.5, 5);
    expect(out.quaternion[3]).toBeCloseTo(Math.sqrt(0.75), 5);
    expect(out.linearVelocity[2]).toBeCloseTo(18, 5);
    expect(out.speedMs).toBeCloseTo(18.4, 5);
    expect(out.yawRateRadS).toBeCloseTo(0.42, 5);
    expect(out.wheels[0]?.spinRad).toBeCloseTo(42.5, 5);
    expect(out.wheels[0]?.steerRad).toBeCloseTo(0.08, 5);
    expect(out.wheels[0]?.contact).toBe(true);
    expect(out.wheels[3]?.contact).toBe(false);
  });

  it("returns the newest completed slot", () => {
    const buffer = createSimRenderStateBuffer();
    const writer = new SimRenderStateWriter(buffer);
    const reader = new SimRenderStateReader(buffer);
    const out = createTimedSimSnapshot();

    for (let tick = 2; tick <= 40; tick += 2) {
      writer.write(fillSnapshot(tick), tick * 10);
    }

    expect(reader.read(out)).toBe(true);
    expect(out.tick).toBe(40);
    expect(out.simTimeSeconds).toBeCloseTo(40 / 120, 10);
  });

  it("exposes a stable, versioned layout", () => {
    expect(SIM_STATE_SLOT_COUNT).toBe(4);
    expect(SIM_STATE_BUFFER_BYTES).toBe(32 + 4 * 144);
  });
});

describe("snapshot interpolation", () => {
  const previous = createSimSnapshot();
  previous.tick = 2;
  previous.position[0] = 0;
  previous.position[2] = 10;
  previous.speedMs = 10;
  previous.yawRateRadS = 0.1;
  previous.quaternion[1] = 0;
  previous.quaternion[3] = 1;
  previous.wheels[0]!.spinRad = 10;
  previous.wheels[0]!.contact = true;

  const latest = createSimSnapshot();
  copySimSnapshot(latest, previous);
  latest.tick = 4;
  latest.position[0] = 2;
  latest.position[2] = 20;
  latest.speedMs = 14;
  latest.yawRateRadS = 0.5;
  latest.quaternion[1] = 1;
  latest.quaternion[3] = 0;
  latest.wheels[0]!.spinRad = 30;
  latest.wheels[0]!.contact = false;

  it("linearly interpolates pose and wheel state", () => {
    const out = createSimSnapshot();
    interpolateSimVehicleState(previous, latest, 0.25, out);

    expect(out.position[0]).toBeCloseTo(0.5, 12);
    expect(out.position[2]).toBeCloseTo(12.5, 12);
    expect(out.speedMs).toBeCloseTo(11, 12);
    expect(out.yawRateRadS).toBeCloseTo(0.2, 12);
    expect(out.wheels[0]?.spinRad).toBeCloseTo(15, 12);
    expect(out.wheels[0]?.contact).toBe(true);

    const length = Math.hypot(
      out.quaternion[0],
      out.quaternion[1],
      out.quaternion[2],
      out.quaternion[3],
    );
    expect(length).toBeCloseTo(1, 12);
  });

  it("clamps alpha outside the 0..1 range", () => {
    const out = createSimSnapshot();
    interpolateSimVehicleState(previous, latest, -1, out);
    expect(out.position[2]).toBeCloseTo(10, 12);

    interpolateSimVehicleState(previous, latest, 2, out);
    expect(out.position[2]).toBeCloseTo(20, 12);
    expect(out.wheels[0]?.contact).toBe(false);
  });
});
