import { describe, expect, it } from "vitest";

import type { Vec3 } from "./carDefinition";
import { SIM_DT_SECONDS } from "./constants";
import type { InputFrame } from "./input";
import { applyPitLimiter } from "./pitLimiter";
import {
  RaceSession,
  isLapRecordEligible,
  type RaceVehicleSample,
  type RaceWheelSample,
} from "./raceSession";
import type { SessionRules } from "./session";
import type { TrackDefinition, TrackSurfaceKind } from "./trackDefinition";
import { sampleTrackSpline, type TrackSample } from "./trackGeometry";
import {
  SOLARIA_GP,
  SOLARIA_GP_LENGTH_M,
} from "./tracks/solariaGp";

const SPEED_MS = 60;
const WHEEL_COUNT = 4;
const SOLARIA_SAMPLING = sampleTrackSpline(SOLARIA_GP.spline, true);

interface DriveOptions {
  readonly targetLaps?: number;
  readonly offTrackRangeM?: readonly [number, number];
  readonly oneWheelOffRangeM?: readonly [number, number];
  readonly wallContactRangeM?: readonly [number, number];
  readonly jumpAtM?: number;
  readonly jumpM?: number;
  readonly lateralM?: number;
  readonly maxTicks?: number;
}

interface DriveResult {
  readonly session: RaceSession;
  readonly steps: number;
}

describe("RaceSession on Solaria GP", () => {
  it("times one scripted lap and all three sectors", () => {
    const session = newSession(rules());
    const { steps } = driveLap(session, SOLARIA_GP, { targetLaps: 1 });
    const snapshot = session.getSnapshot();
    expect(steps).toBeGreaterThan(1_000);
    expect(snapshot.completedLaps).toHaveLength(1);
    const lap = snapshot.completedLaps[0];
    expect(lap?.valid).toBe(true);
    expect(lap?.lapTimeSeconds).toBeCloseTo(
      SOLARIA_GP_LENGTH_M / SPEED_MS,
      2,
    );
    expect(lap?.sectors).toHaveLength(3);
    expect(lap?.sectors.map((sector) => sector.index)).toEqual([1, 2, 3]);
    expect(
      lap?.sectors.every((sector) => (sector.timeSeconds ?? 0) > 20),
    ).toBe(true);
    const sectorSum = (lap?.sectors ?? []).reduce(
      (total, sector) => total + (sector.timeSeconds ?? 0),
      0,
    );
    expect(sectorSum).toBeCloseTo(lap?.lapTimeSeconds ?? 0, 6);
    expect(lap && isLapRecordEligible(lap)).toBe(true);
    expect(snapshot.lastLap).toEqual(lap);
  });

  it("flags a gate crossing outside the lateral corridor as a shortcut", () => {
    const session = newSession(rules());
    driveLap(session, SOLARIA_GP, {
      targetLaps: 1,
      lateralM: 11,
    });
    const lap = session.getSnapshot().completedLaps[0];
    expect(lap?.valid).toBe(false);
    expect(lap?.invalidReasons).toContain("shortcut");
  });

  it("finishes the session when the lap limit is reached", () => {
    const session = newSession(rules({ lapLimit: 1 }));
    driveLap(session, SOLARIA_GP, { targetLaps: 1 });
    const snapshot = session.getSnapshot();
    expect(snapshot.phase).toBe("finished");
    expect(snapshot.completedLaps).toHaveLength(1);
  });

  it("invalidates a lap once all four wheels are off track", () => {
    const session = newSession(rules());
    driveLap(session, SOLARIA_GP, {
      targetLaps: 1,
      offTrackRangeM: [2_000, 2_100],
    });
    const lap = session.getSnapshot().completedLaps[0];
    expect(lap?.valid).toBe(false);
    expect(lap?.invalidReasons).toContain("offTrack");
  });

  it("keeps a lap valid when only one wheel leaves the track", () => {
    const session = newSession(rules());
    driveLap(session, SOLARIA_GP, {
      targetLaps: 1,
      oneWheelOffRangeM: [2_000, 2_100],
    });
    const lap = session.getSnapshot().completedLaps[0];
    expect(lap?.valid).toBe(true);
    expect(lap?.invalidReasons).not.toContain("offTrack");
  });

  it("invalidates a lap after sustained wall contact", () => {
    const session = newSession(rules());
    driveLap(session, SOLARIA_GP, {
      targetLaps: 1,
      wallContactRangeM: [2_000, 2_100],
    });
    const lap = session.getSnapshot().completedLaps[0];
    expect(lap?.valid).toBe(false);
    expect(lap?.invalidReasons).toContain("wallContact");
  });

  it("flags a forward progress jump as a shortcut", () => {
    const session = newSession(rules());
    driveLap(session, SOLARIA_GP, {
      targetLaps: 1,
      jumpAtM: 1_000,
      jumpM: 50,
    });
    const lap = session.getSnapshot().completedLaps[0];
    expect(lap?.valid).toBe(false);
    expect(lap?.invalidReasons).toContain("shortcut");
  });

  it("detects pit-lane speeding and exposes the limiter state", () => {
    const session = newSession(rules());
    driveLap(session, SOLARIA_GP, {
      targetLaps: 1,
      lateralM: -20,
    });
    const snapshot = session.getSnapshot();
    const lap = snapshot.completedLaps[0];
    expect(lap?.valid).toBe(false);
    expect(lap?.invalidReasons).toContain("pitLane");
    expect(lap?.invalidReasons).toContain("outLap");
    expect(lap?.invalidReasons).toContain("inLap");
    expect(lap && isLapRecordEligible(lap)).toBe(false);
    expect(snapshot.pitSpeeding).toBe(true);
  });

  it("runs the countdown, pause and resume state machine", () => {
    const session = newSession({
      ...rules(),
      countdownSeconds: 1,
    });
    session.start();
    const sample = sampleAtS(
      SOLARIA_GP,
      0,
      0,
      undefined,
      SOLARIA_SAMPLING,
    );
    for (let tick = 1; tick <= 60; tick += 1) {
      session.step({ ...sample, tick, timeSeconds: tick * SIM_DT_SECONDS });
    }
    expect(session.getSnapshot().phase).toBe("countdown");
    for (let tick = 61; tick <= 130; tick += 1) {
      session.step({ ...sample, tick, timeSeconds: tick * SIM_DT_SECONDS });
    }
    expect(session.getSnapshot().phase).toBe("running");
    for (let tick = 131; tick <= 140; tick += 1) {
      session.step({ ...sample, tick, timeSeconds: tick * SIM_DT_SECONDS });
    }
    session.pause();
    const frozenTime = session.getSnapshot().sessionTimeSeconds;
    const frozenLapTime = session.getSnapshot().currentLapTimeSeconds;
    expect(frozenLapTime).toBeGreaterThan(0);
    for (let tick = 141; tick <= 250; tick += 1) {
      session.step({ ...sample, tick, timeSeconds: tick * SIM_DT_SECONDS });
    }
    expect(session.getSnapshot().phase).toBe("paused");
    expect(session.getSnapshot().sessionTimeSeconds).toBe(frozenTime);
    expect(session.getSnapshot().currentLapTimeSeconds).toBe(frozenLapTime);
    session.resume();
    expect(session.getSnapshot().phase).toBe("running");
  });

  it("clamps throttle and applies brake through the pit limiter", () => {
    const input: InputFrame = {
      sequence: 3,
      steer: 0,
      throttle: 1,
      brake: 0,
      handbrake: false,
      gearboxMode: "auto",
      shiftUp: false,
      shiftDown: false,
      clutch: 0,
    };
    const over = applyPitLimiter(input, 30, 60, true);
    expect(over.throttle).toBe(0);
    expect(over.brake).toBeGreaterThan(0);
    const under = applyPitLimiter(input, 15, 60, true);
    expect(under.throttle).toBeLessThan(1);
    expect(applyPitLimiter(input, 30, 60, false)).toBe(input);
  });
});

function newSession(sessionRules: SessionRules): RaceSession {
  return new RaceSession(SOLARIA_GP, {
    carId: "prototype",
    setupHash: "test-setup",
    rules: sessionRules,
  });
}

function rules(overrides: Partial<SessionRules> = {}): SessionRules {
  return {
    kind: "timeAttack",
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
    ...overrides,
  };
}

function driveLap(
  session: RaceSession,
  track: TrackDefinition,
  options: DriveOptions,
): DriveResult {
  const targetLaps = options.targetLaps ?? 1;
  const maxTicks = options.maxTicks ?? 20_000;
  const sampling = sampleTrackSpline(track.spline, track.closed);
  const lengthM = sampling.lengthM;
  let distanceM = 0;
  let jumpDone = false;
  session.start();

  for (let tick = 1; tick <= maxTicks; tick += 1) {
    if (session.getSnapshot().completedLaps.length >= targetLaps) {
      return { session, steps: tick };
    }
    distanceM += SPEED_MS * SIM_DT_SECONDS;
    if (
      !jumpDone &&
      options.jumpAtM !== undefined &&
      distanceM >= options.jumpAtM
    ) {
      distanceM += options.jumpM ?? 0;
      jumpDone = true;
    }
    const wrappedSM = distanceM % lengthM;
    const lateralM = options.lateralM ?? 0;
    const sample = sampleAtS(
      track,
      wrappedSM,
      lateralM,
      wheelSurfaces(distanceM, options),
      sampling,
    );
    const wallContact =
      options.wallContactRangeM !== undefined &&
      distanceM >= options.wallContactRangeM[0] &&
      distanceM <= options.wallContactRangeM[1];
    session.step({
      ...sample,
      tick,
      timeSeconds: tick * SIM_DT_SECONDS,
      wallContact,
    });
  }
  return { session, steps: maxTicks };
}

function wheelSurfaces(
  distanceM: number,
  options: DriveOptions,
): TrackSurfaceKind[] {
  const offTrack =
    options.offTrackRangeM !== undefined &&
    distanceM >= options.offTrackRangeM[0] &&
    distanceM <= options.offTrackRangeM[1];
  const oneWheelOff =
    options.oneWheelOffRangeM !== undefined &&
    distanceM >= options.oneWheelOffRangeM[0] &&
    distanceM <= options.oneWheelOffRangeM[1];
  return Array.from({ length: WHEEL_COUNT }, (_, index) =>
    offTrack || (oneWheelOff && index === 0)
      ? ("grass" as const)
      : ("asphalt" as const),
  );
}

function sampleAtS(
  track: TrackDefinition,
  sM: number,
  lateralM = 0,
  surfaces?: readonly TrackSurfaceKind[],
  cached?: { readonly samples: readonly TrackSample[]; readonly lengthM: number },
): RaceVehicleSample {
  const sampling = cached ?? sampleTrackSpline(track.spline, track.closed);
  const wrapped =
    ((sM % sampling.lengthM) + sampling.lengthM) % sampling.lengthM;
  const sample = interpolate(sampling.samples, wrapped);
  const left = normalize([sample.tangentM[2], 0, -sample.tangentM[0]]);
  const wheelSurfaces =
    surfaces ??
    Array.from({ length: WHEEL_COUNT }, () => "asphalt" as const);
  const wheels: RaceWheelSample[] = wheelSurfaces.map((surface) => ({
    contact: true,
    surface,
  }));
  return {
    tick: 0,
    timeSeconds: 0,
    position: [
      sample.positionM[0] + left[0] * lateralM,
      sample.positionM[1],
      sample.positionM[2] + left[2] * lateralM,
    ],
    forward: [sample.tangentM[0], sample.tangentM[1], sample.tangentM[2]],
    speedMs: SPEED_MS,
    wallContact: false,
    wheels,
  };
}

function interpolate(
  samples: readonly TrackSample[],
  sM: number,
): TrackSample {
  const last = samples[samples.length - 1];
  if (!last) {
    throw new Error("test track has no samples");
  }
  if (sM >= last.sM) {
    return { ...last, sM: last.sM };
  }
  let low = 0;
  let high = samples.length - 1;
  while (low + 1 < high) {
    const middle = (low + high) >> 1;
    if ((samples[middle]?.sM ?? 0) <= sM) {
      low = middle;
    } else {
      high = middle;
    }
  }
  const before = samples[low];
  const after = samples[high];
  if (!before || !after) {
    return last;
  }
  const span = after.sM - before.sM;
  const fraction = span > 0 ? (sM - before.sM) / span : 0;
  return {
    sM,
    positionM: lerp(before.positionM, after.positionM, fraction),
    tangentM: normalize(
      lerp(before.tangentM, after.tangentM, fraction),
    ),
    widthM: before.widthM + (after.widthM - before.widthM) * fraction,
    bankingRad:
      before.bankingRad +
      (after.bankingRad - before.bankingRad) * fraction,
  };
}

function lerp(a: Vec3, b: Vec3, fraction: number): Vec3 {
  return [
    a[0] + (b[0] - a[0]) * fraction,
    a[1] + (b[1] - a[1]) * fraction,
    a[2] + (b[2] - a[2]) * fraction,
  ];
}

function normalize(value: Vec3): Vec3 {
  const magnitude = Math.hypot(value[0], value[1], value[2]);
  if (magnitude < 1e-9) {
    return [0, 0, 1];
  }
  return [
    value[0] / magnitude,
    value[1] / magnitude,
    value[2] / magnitude,
  ];
}
