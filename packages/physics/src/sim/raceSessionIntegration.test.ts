import {
  createDefaultSetup,
  createRaceVehicleSample,
  hashCarSetup,
  NEUTRAL_INPUT,
  PROTOTYPE_CAR_DEFINITION,
  RaceSession,
  SOLARIA_GP,
  type SessionRules,
} from "@auto-life/shared";
import { beforeAll, describe, expect, it } from "vitest";

import {
  initVehiclePhysics,
  RapierVehicleSimulation,
} from "./RapierVehicleSimulation";

const RULES: SessionRules = {
  kind: "practice",
  countdownSeconds: 0,
  lapLimit: null,
  timeLimitSeconds: null,
  rollingStart: false,
  pitSpeedLimitKph: 60,
  trackLimits: {
    maxLateralOffsetM: 12,
    maxWallContactSeconds: 0.5,
    wrongWaySeconds: 3,
    maxOffTrackSeconds: 0.25,
  },
};

describe("race session integration", () => {
  beforeAll(async () => {
    await initVehiclePhysics();
  });

  it("consumes real Solaria sim state without leaving the start straight", () => {
    const setup = createDefaultSetup(PROTOTYPE_CAR_DEFINITION);
    const simulation = new RapierVehicleSimulation(
      PROTOTYPE_CAR_DEFINITION,
      setup,
      undefined,
      { track: SOLARIA_GP },
    );
    const session = new RaceSession(SOLARIA_GP, {
      carId: simulation.getCarId(),
      setupHash: hashCarSetup(setup),
      rules: RULES,
    });
    session.start();
    simulation.setInput({
      ...NEUTRAL_INPUT,
      sequence: 1,
      throttle: 0.5,
    });

    const sample = createRaceVehicleSample();
    for (let index = 0; index < 360; index += 1) {
      simulation.step();
      simulation.writeRaceSample(sample);
      session.step(sample);
    }

    const snapshot = session.getSnapshot();
    expect(snapshot.phase).toBe("running");
    expect(snapshot.completedLaps).toHaveLength(0);
    expect(snapshot.offTrack).toBe(false);
    expect(snapshot.currentLapInvalidReasons).toHaveLength(0);
    expect(snapshot.distanceTravelledM).toBeGreaterThan(5);
    expect(sample.wheels.every((wheel) => wheel.contact)).toBe(true);
    expect(
      sample.wheels.every((wheel) => wheel.surface === "asphalt"),
    ).toBe(true);
    simulation.dispose();
  });
});
