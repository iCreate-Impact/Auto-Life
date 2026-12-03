import { TIRE_COMPOUNDS } from "@auto-life/shared";
import { describe, expect, it } from "vitest";

import {
  computeTireGripScales,
  createTireThermalState,
  initializeTireThermal,
  TIRE_AMBIENT_TEMP_C,
  updateTireThermal,
  type TireGripScales,
} from "./TireThermal";

const SPORT = TIRE_COMPOUNDS.sport;
const DT = 1 / 120;

function stateAtAmbient(): ReturnType<typeof createTireThermalState> {
  const state = createTireThermalState();
  initializeTireThermal(state, SPORT, 220);
  return state;
}

function scalesFor(
  state: ReturnType<typeof createTireThermalState>,
  camberRad = 0,
): TireGripScales {
  const scales: TireGripScales = {
    longitudinal: 1,
    lateral: 1,
  };
  computeTireGripScales(state, SPORT, camberRad, scales);
  return scales;
}

describe("tire thermal model", () => {
  it("starts at ambient with the cold fill pressure", () => {
    const state = stateAtAmbient();
    expect(state.surfaceTempC).toBe(TIRE_AMBIENT_TEMP_C);
    expect(state.coreTempC).toBe(TIRE_AMBIENT_TEMP_C);
    expect(state.pressureKPa).toBe(220);
    expect(state.wear01).toBe(0);
    const scales = scalesFor(state);
    expect(scales.longitudinal).toBeGreaterThan(0.5);
    expect(scales.lateral).toBeGreaterThan(0.5);
  });

  it("heats, raises pressure and wears under sustained slip", () => {
    const state = stateAtAmbient();
    const coldScales = scalesFor(state);
    for (let tick = 0; tick < 2_400; tick += 1) {
      updateTireThermal(state, SPORT, 1, 3, 4_000, DT);
    }
    expect(state.surfaceTempC).toBeGreaterThan(60);
    expect(state.coreTempC).toBeGreaterThan(30);
    expect(state.pressureKPa).toBeGreaterThan(220);
    expect(state.wear01).toBeGreaterThan(0);
    const hotScales = scalesFor(state);
    expect(hotScales.lateral).toBeGreaterThan(coldScales.lateral);
    expect(Number.isFinite(state.surfaceTempC)).toBe(true);
    expect(Number.isFinite(state.coreTempC)).toBe(true);
  });

  it("cools toward ambient when the tire is not working", () => {
    const state = stateAtAmbient();
    for (let tick = 0; tick < 2_400; tick += 1) {
      updateTireThermal(state, SPORT, 1, 3, 4_000, DT);
    }
    const hotSurface = state.surfaceTempC;
    const hotPressure = state.pressureKPa;
    for (let tick = 0; tick < 2_400; tick += 1) {
      updateTireThermal(state, SPORT, 0, 0, 0, DT);
    }
    expect(state.surfaceTempC).toBeLessThan(hotSurface);
    expect(state.pressureKPa).toBeLessThan(hotPressure);
    expect(state.surfaceTempC).toBeGreaterThanOrEqual(
      TIRE_AMBIENT_TEMP_C,
    );
  });

  it("does not compound hot pressure across updates", () => {
    const state = stateAtAmbient();
    state.coreTempC = 100;
    updateTireThermal(state, SPORT, 0, 0, 0, DT);
    const first = state.pressureKPa;
    updateTireThermal(state, SPORT, 0, 0, 0, DT);
    const second = state.pressureKPa;
    expect(Math.abs(second - first)).toBeLessThan(0.1);
    expect(first).toBeGreaterThan(220);
  });

  it("accumulates meaningful wear over a race-length run", () => {
    const state = stateAtAmbient();
    for (let tick = 0; tick < 10 * 60 * 120; tick += 1) {
      updateTireThermal(state, SPORT, 0.6, 1, 3_500, DT);
    }
    expect(state.wear01).toBeGreaterThan(0.05);
    expect(state.wear01).toBeLessThan(1);
    const worn = scalesFor(state);
    state.wear01 = 0;
    const clean = scalesFor(state);
    expect(worn.lateral).toBeLessThan(clean.lateral);
  });

  it("loses grip at full wear", () => {
    const state = stateAtAmbient();
    const clean = scalesFor(state);
    state.wear01 = 1;
    const worn = scalesFor(state);
    expect(worn.longitudinal).toBeLessThan(clean.longitudinal);
    expect(worn.lateral).toBeLessThan(clean.lateral);
  });

  it("trades straight-line camber grip for lateral camber grip", () => {
    const state = stateAtAmbient();
    const neutral = scalesFor(state, 0);
    const cambered = scalesFor(state, (-2 * Math.PI) / 180);
    expect(cambered.lateral).toBeGreaterThan(neutral.lateral);
    expect(cambered.longitudinal).toBeLessThan(neutral.longitudinal);
  });
});
