import { beforeAll, describe, it } from "vitest";

import {
  initVehiclePhysics,
  RapierVehicleSimulation,
} from "./RapierVehicleSimulation";

describe("temporary rapier diagnostics", () => {
  beforeAll(async () => {
    await initVehiclePhysics();
  });

  it("prints body state", () => {
    const sim = new RapierVehicleSimulation();
    const body = (
      sim as unknown as {
        chassis: {
          translation(): { x: number; y: number; z: number };
          linvel(): { x: number; y: number; z: number };
          isSleeping(): boolean;
          mass(): number;
        };
      }
    ).chassis;

    for (let tick = 1; tick <= 1_560; tick += 1) {
      body.wakeUp();
      sim.step();
      if (
        tick === 1 ||
        tick === 2 ||
        tick === 60 ||
        tick === 120 ||
        tick === 600 ||
        tick === 1_200 ||
        tick === 1_440 ||
        tick === 1_500 ||
        tick === 1_560
      ) {
        const t = body.translation();
        const v = body.linvel();
        console.log(tick, {
          p: [t.x, t.y, t.z],
          v: [v.x, v.y, v.z],
          sleeping: body.isSleeping(),
          mass: body.mass(),
        });
      }
    }
    sim.dispose();
  });
});
