import {
  createDefaultSetup,
  hashVehicleDeterministicState,
  PROTOTYPE_CAR_DEFINITION,
  sanitizeInputFrame,
  type SimReplayRecording,
} from "@auto-life/shared";
import { beforeAll, describe, expect, it } from "vitest";

import { initVehiclePhysics, RapierVehicleSimulation } from "../sim/RapierVehicleSimulation";
import { InputRecorder } from "./InputRecorder";
import { replayRecording } from "./replayRecording";

const SETUP = createDefaultSetup(PROTOTYPE_CAR_DEFINITION);

describe("input replay", () => {
  beforeAll(async () => {
    await initVehiclePhysics();
  }, 30_000);

  it("replays one input per tick to a byte-identical final state", () => {
    const simulation = new RapierVehicleSimulation();
    const recorder = new InputRecorder();
    recorder.start(simulation, PROTOTYPE_CAR_DEFINITION, SETUP);

    for (let tick = 1; tick <= 360; tick += 1) {
      const input = sanitizeInputFrame(
        {
          throttle: tick < 300 ? 0.5 : 0,
          brake: tick >= 300 ? 0.45 : 0,
          steer: tick > 60 && tick < 260 ? 0.08 : 0,
          shiftUp: tick === 140,
        },
        tick,
      );
      simulation.setInput(input);
      simulation.step();
      recorder.record(simulation.tick, input);
    }

    const recording = recorder.finish(simulation);
    expect(recording.frames).toHaveLength(360);
    expect(recording.initialStateHash).toBe(
      hashVehicleDeterministicState(recording.initialState),
    );

    const first = replayRecording(recording);
    const second = replayRecording(recording);

    expect(first.initialStateMatched).toBe(true);
    expect(first.finalStateMatched).toBe(true);
    expect(first.frameCount).toBe(360);
    expect(first.finalHash).toBe(recording.finalHash);
    expect(first.finalHash).toBe(first.expectedFinalHash);
    expect(second.finalHash).toBe(first.finalHash);
    expect(second.finalStateJson).toBe(first.finalStateJson);

    simulation.dispose();
  });

  it("replays manual neutral and reverse shifts deterministically", () => {
    const simulation = new RapierVehicleSimulation();
    const recorder = new InputRecorder();
    recorder.start(simulation, PROTOTYPE_CAR_DEFINITION, SETUP);

    for (let tick = 1; tick <= 300; tick += 1) {
      const input = sanitizeInputFrame(
        {
          gearboxMode: "manual",
          throttle: tick >= 120 && tick < 240 ? 0.35 : 0,
          brake: tick >= 240 ? 0.4 : 0,
          shiftDown: tick === 20 || tick === 80,
          shiftUp: tick === 260,
        },
        tick,
      );
      simulation.setInput(input);
      simulation.step();
      recorder.record(simulation.tick, input);
    }

    const recording = recorder.finish(simulation);
    const replay = replayRecording(recording);

    expect(replay.initialStateMatched).toBe(true);
    expect(replay.finalStateMatched).toBe(true);
    expect(replay.finalHash).toBe(recording.finalHash);
    expect(replay.frameCount).toBe(300);

    simulation.dispose();
  });

  it("records and replays the effective setup", () => {
    const tuned = {
      ...(JSON.parse(JSON.stringify(SETUP)) as typeof SETUP),
      aero: {
        ...SETUP.aero,
        frontDownforceSetting: 1,
      },
      suspension: {
        ...SETUP.suspension,
        rideHeightM: { front: 0.04, rear: 0.02 },
      },
    };
    const simulation = new RapierVehicleSimulation(
      PROTOTYPE_CAR_DEFINITION,
      tuned,
    );
    const recorder = new InputRecorder();
    recorder.start(simulation, PROTOTYPE_CAR_DEFINITION, tuned);
    for (let tick = 1; tick <= 240; tick += 1) {
      const input = sanitizeInputFrame(
        { throttle: 0.55, steer: tick > 100 ? 0.2 : 0 },
        tick,
      );
      simulation.setInput(input);
      simulation.step();
      recorder.record(simulation.tick, input);
    }

    const recording = recorder.finish(simulation);
    expect(recording.setup.aero.frontDownforceSetting).toBe(1);
    expect(recording.setup.suspension.rideHeightM.front).toBe(0.04);
    const replay = replayRecording(recording);
    expect(replay.initialStateMatched).toBe(true);
    expect(replay.finalStateMatched).toBe(true);

    simulation.dispose();
  });

  it("rejects a recording without an effective setup", () => {
    const simulation = new RapierVehicleSimulation();
    const recorder = new InputRecorder();
    recorder.start(simulation, PROTOTYPE_CAR_DEFINITION, SETUP);
    for (let tick = 1; tick <= 10; tick += 1) {
      const input = sanitizeInputFrame({ throttle: 0.2 }, tick);
      simulation.setInput(input);
      simulation.step();
      recorder.record(simulation.tick, input);
    }
    const recording = recorder.finish(simulation);
    const broken = {
      ...recording,
      setup: undefined,
    } as unknown as SimReplayRecording;

    expect(() => replayRecording(broken)).toThrow(
      /missing the effective car setup/i,
    );

    simulation.dispose();
  });

  it("rejects a v3 recording that embeds car schema v1", () => {
    const simulation = new RapierVehicleSimulation();
    const recorder = new InputRecorder();
    recorder.start(simulation, PROTOTYPE_CAR_DEFINITION, SETUP);
    for (let tick = 1; tick <= 10; tick += 1) {
      const input = sanitizeInputFrame({ throttle: 0.2 }, tick);
      simulation.setInput(input);
      simulation.step();
      recorder.record(simulation.tick, input);
    }
    const recording = recorder.finish(simulation);
    const oldCar = {
      ...recording.car,
      schemaVersion: 1,
    } as unknown as SimReplayRecording["car"];
    const broken: SimReplayRecording = { ...recording, car: oldCar };

    expect(() => replayRecording(broken)).toThrow(
      /car schema v1.*requires v2.*re-record/i,
    );

    simulation.dispose();
  });

  it("rejects pre-v3 replay recordings instead of reinterpreting them", () => {
    const simulation = new RapierVehicleSimulation();
    const recorder = new InputRecorder();
    recorder.start(simulation, PROTOTYPE_CAR_DEFINITION, SETUP);
    for (let tick = 1; tick <= 10; tick += 1) {
      const input = sanitizeInputFrame({ throttle: 0.2 }, tick);
      simulation.setInput(input);
      simulation.step();
      recorder.record(simulation.tick, input);
    }
    const recording = recorder.finish(simulation);
    const broken = {
      ...recording,
      v: 2,
    } as unknown as SimReplayRecording;

    expect(() => replayRecording(broken)).toThrow(
      /Unsupported replay version: 2/,
    );

    simulation.dispose();
  });

  it("rejects a recording with a missing tick", () => {
    const simulation = new RapierVehicleSimulation();
    const recorder = new InputRecorder();
    recorder.start(simulation, PROTOTYPE_CAR_DEFINITION, SETUP);
    for (let tick = 1; tick <= 10; tick += 1) {
      const input = sanitizeInputFrame({ throttle: 0.2 }, tick);
      simulation.setInput(input);
      simulation.step();
      recorder.record(simulation.tick, input);
    }
    const recording = recorder.finish(simulation);
    const broken: SimReplayRecording = {
      ...recording,
      frames: recording.frames.filter((frame) => frame.tick !== 5),
    };

    expect(() => replayRecording(broken)).toThrow();

    simulation.dispose();
  });
});
