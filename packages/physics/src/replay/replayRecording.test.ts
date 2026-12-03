import {
  hashVehicleDeterministicState,
  PROTOTYPE_CAR_DEFINITION,
  sanitizeInputFrame,
  type SimReplayRecording,
} from "@auto-life/shared";
import { beforeAll, describe, expect, it } from "vitest";

import { initVehiclePhysics, RapierVehicleSimulation } from "../sim/RapierVehicleSimulation";
import { InputRecorder } from "./InputRecorder";
import { replayRecording } from "./replayRecording";

describe("input replay", () => {
  beforeAll(async () => {
    await initVehiclePhysics();
  }, 30_000);

  it("replays one input per tick to a byte-identical final state", () => {
    const simulation = new RapierVehicleSimulation();
    const recorder = new InputRecorder();
    recorder.start(simulation, PROTOTYPE_CAR_DEFINITION);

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

  it("rejects a recording with a missing tick", () => {
    const simulation = new RapierVehicleSimulation();
    const recorder = new InputRecorder();
    recorder.start(simulation, PROTOTYPE_CAR_DEFINITION);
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
