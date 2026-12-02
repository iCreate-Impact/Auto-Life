import {
  createSimSnapshot,
  SIM_DT_SECONDS,
  type SimSnapshot,
} from "@auto-life/shared";
import { describe, expect, it } from "vitest";

import { SimulationRunner } from "./SimulationRunner";
import { DemoVehicleSimulation } from "./DemoVehicleSimulation";
import type { Simulation } from "./types";

class CountingSimulation implements Simulation {
  tick = 0;
  simTimeSeconds = 0;
  steps = 0;

  step(): void {
    this.tick += 1;
    this.steps += 1;
    this.simTimeSeconds = this.tick * SIM_DT_SECONDS;
  }

  writeSnapshot(out: SimSnapshot): void {
    out.tick = this.tick;
    out.simTimeSeconds = this.simTimeSeconds;
  }
}

describe("SimulationRunner", () => {
  it("advances in fixed 120 Hz steps and publishes on cadence", () => {
    const simulation = new CountingSimulation();
    const publishedTicks: number[] = [];
    const runner = new SimulationRunner({
      simulation,
      publishEveryTicks: 2,
      onPublish: (snapshot) => publishedTicks.push(snapshot.tick),
    });

    expect(runner.advance(0).steps).toBe(0);

    let totalSteps = 0;
    for (let tick = 1; tick <= 120; tick += 1) {
      totalSteps += runner.advance(tick * SIM_DT_SECONDS).steps;
    }
    expect(totalSteps).toBe(120);
    expect(simulation.tick).toBe(120);
    expect(publishedTicks).toHaveLength(60);
    expect(publishedTicks[0]).toBe(2);
    expect(publishedTicks.at(-1)).toBe(120);
  });

  it("carries a sub-step remainder into the next advance", () => {
    const simulation = new CountingSimulation();
    const runner = new SimulationRunner({
      simulation,
      publishEveryTicks: 2,
      onPublish: () => undefined,
    });

    runner.advance(0);
    expect(runner.advance(SIM_DT_SECONDS * 0.6).steps).toBe(0);
    expect(runner.advance(SIM_DT_SECONDS * 2.6).steps).toBe(2);
    expect(simulation.tick).toBe(2);
  });

  it("caps catch-up work after a stall and reports dropped time", () => {
    const simulation = new CountingSimulation();
    const runner = new SimulationRunner({
      simulation,
      publishEveryTicks: 2,
      onPublish: () => undefined,
      maxCatchUpSeconds: 0.25,
    });

    runner.advance(0);
    const report = runner.advance(10);
    expect(report.steps).toBe(30);
    expect(report.droppedSeconds).toBeCloseTo(9.75, 12);
    expect(runner.droppedSeconds).toBeCloseTo(9.75, 12);
  });

  it("rejects a non-integer publication cadence", () => {
    expect(
      () =>
        new SimulationRunner({
          simulation: new CountingSimulation(),
          publishEveryTicks: 1.5,
          onPublish: () => undefined,
        }),
    ).toThrow();
  });
});

describe("demo simulation determinism", () => {
  it("produces identical snapshots for the same tick sequence", () => {
    const first = new DemoVehicleSimulation();
    const second = new DemoVehicleSimulation();

    for (let i = 0; i < 1_200; i += 1) {
      first.step();
      second.step();
    }

    const firstSnapshot = createSimSnapshot();
    const secondSnapshot = createSimSnapshot();
    first.writeSnapshot(firstSnapshot);
    second.writeSnapshot(secondSnapshot);

    expect(firstSnapshot).toEqual(secondSnapshot);
    expect(firstSnapshot.tick).toBe(1_200);
    expect(firstSnapshot.simTimeSeconds).toBeCloseTo(10, 12);
    expect(firstSnapshot.speedMs).toBeCloseTo(20, 12);
    expect(firstSnapshot.position[2]).toBeGreaterThan(0);
    expect(Number.isFinite(firstSnapshot.position[0])).toBe(true);
    expect(Number.isFinite(firstSnapshot.position[2])).toBe(true);
    expect(firstSnapshot.wheels.every((wheel) => wheel.contact)).toBe(
      true,
    );
  });
});
