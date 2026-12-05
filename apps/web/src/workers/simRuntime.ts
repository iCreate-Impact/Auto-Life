import {
  initVehiclePhysics,
  InputRecorder,
  RapierVehicleSimulation,
  replayRecording,
  SimulationRunner,
} from "@auto-life/physics";
import {
  applyPitLimiter,
  copySimSnapshot,
  createDefaultSetup,
  createRaceVehicleSample,
  createSimTelemetry,
  createTimedSimSnapshot,
  hashCarSetup,
  NEUTRAL_INPUT,
  PLACEHOLDER_TRACK,
  PROTOTYPE_CAR_DEFINITION,
  RaceSession,
  SOLARIA_GP,
  RENDER_STATE_HZ,
  SIM_DT_SECONDS,
  SIM_PROTOCOL_VERSION,
  SIM_TICK_HZ,
  SimRenderStateWriter,
  STORE_UPDATE_HZ,
  TELEMETRY_HZ,
  type InputFrame,
  type SessionRules,
  type SimSnapshot,
  type SimStateChannel,
  type SimStats,
  type SimWorkerScope,
} from "@auto-life/shared";

const WAKE_INTERVAL_MS = Math.max(
  2,
  Math.round(1000 / SIM_TICK_HZ / 2),
);
const STATS_INTERVAL_MS = 1000 / STORE_UPDATE_HZ;
const SESSION_RULES: SessionRules = {
  kind: "practice",
  countdownSeconds: 0,
  lapLimit: null,
  timeLimitSeconds: null,
  rollingStart: false,
  pitSpeedLimitKph: SOLARIA_GP.pitLane?.speedLimitKph ?? 60,
  trackLimits: {
    maxLateralOffsetM: 12,
    maxWallContactSeconds: 0.5,
    wrongWaySeconds: 3,
    maxOffTrackSeconds: 0.25,
  },
};

export function startSimWorker(scope: SimWorkerScope): void {
  let initialized = false;
  let initializing = false;
  let disposed = false;
  let running = false;
  const carSetup = createDefaultSetup(PROTOTYPE_CAR_DEFINITION);
  let simulation: RapierVehicleSimulation | null = null;
  let runner: SimulationRunner | null = null;
  let writer: SimRenderStateWriter | null = null;
  let channel: SimStateChannel = "message";
  let timerHandle: number | null = null;
  let latestInput: InputFrame = NEUTRAL_INPUT;
  let effectiveInput: InputFrame = NEUTRAL_INPUT;
  let session: RaceSession | null = null;
  let nextTelemetryMs = 0;
  let recorder: InputRecorder | null = null;
  let recording = false;

  const telemetry = createSimTelemetry();
  const raceSample = createRaceVehicleSample();

  let statsWindowStartMs = 0;
  let windowSteps = 0;
  let windowPublishes = 0;
  let windowAdvanceMs = 0;
  let windowAdvanceMsMax = 0;
  let windowStepMsMax = 0;
  let stepHzFiltered = 0;
  let publishHzFiltered = 0;

  const messageSnapshot = createTimedSimSnapshot();

  const publish = (snapshot: SimSnapshot): void => {
    const publishedAtEpochMs =
      scope.performance.timeOrigin + scope.performance.now();
    windowPublishes += 1;

    if (writer) {
      writer.write(snapshot, publishedAtEpochMs);
      return;
    }

    copySimSnapshot(messageSnapshot, snapshot);
    messageSnapshot.publishedAtEpochMs = publishedAtEpochMs;
    scope.postMessage({
      v: SIM_PROTOCOL_VERSION,
      type: "sim/render-state",
      snapshot: messageSnapshot,
    });
  };

  const publishStats = (nowMs: number): void => {
    if (!simulation || !runner) {
      return;
    }
    const windowSeconds = (nowMs - statsWindowStartMs) / 1000;
    const instantStepHz =
      windowSeconds > 0 ? windowSteps / windowSeconds : 0;
    const instantPublishHz =
      windowSeconds > 0 ? windowPublishes / windowSeconds : 0;
    stepHzFiltered =
      stepHzFiltered === 0
        ? instantStepHz
        : stepHzFiltered * 0.85 + instantStepHz * 0.15;
    publishHzFiltered =
      publishHzFiltered === 0
        ? instantPublishHz
        : publishHzFiltered * 0.85 + instantPublishHz * 0.15;

    const stats: SimStats = {
      tick: simulation.tick,
      simTimeSeconds: simulation.simTimeSeconds,
      stepHz: stepHzFiltered,
      publishHz: publishHzFiltered,
      stepMsAvg: windowSteps > 0 ? windowAdvanceMs / windowSteps : 0,
      stepMsMax: windowStepMsMax,
      stepBatchMsMax: windowAdvanceMsMax,
      droppedSeconds: runner.droppedSeconds,
      channel,
    };
    scope.postMessage({
      v: SIM_PROTOCOL_VERSION,
      type: "sim/stats",
      stats,
    });

    statsWindowStartMs = nowMs;
    windowSteps = 0;
    windowPublishes = 0;
    windowAdvanceMs = 0;
    windowAdvanceMsMax = 0;
    windowStepMsMax = 0;
  };

  const pump = (): void => {
    if (!running) {
      return;
    }
    timerHandle = null;

    const nowMs = scope.performance.now();
    const advanceStartMs = scope.performance.now();
    try {
      const report = runner?.advance(nowMs / 1000);
      const advanceMs = scope.performance.now() - advanceStartMs;
      if (report && report.steps > 0) {
        windowSteps += report.steps;
        windowAdvanceMs += advanceMs;
        windowAdvanceMsMax = Math.max(windowAdvanceMsMax, advanceMs);
        windowStepMsMax = Math.max(windowStepMsMax, report.stepMsMax);
      }
      if (
        simulation?.writeTelemetry &&
        nowMs >= nextTelemetryMs
      ) {
        simulation.writeTelemetry(telemetry);
        scope.postMessage({
          v: SIM_PROTOCOL_VERSION,
          type: "sim/telemetry",
          telemetry,
        });
        if (session) {
          scope.postMessage({
            v: SIM_PROTOCOL_VERSION,
            type: "sim/session",
            session: session.getSnapshot(),
          });
        }
        nextTelemetryMs = nowMs + 1000 / TELEMETRY_HZ;
      }
      if (nowMs - statsWindowStartMs >= STATS_INTERVAL_MS) {
        publishStats(nowMs);
      }
    } catch (error) {
      fail(toErrorMessage(error));
      return;
    }

    scheduleNext();
  };

  const scheduleNext = (): void => {
    if (!running) {
      return;
    }
    timerHandle = scope.setTimeout(pump, WAKE_INTERVAL_MS);
  };

  const fail = (message: string): void => {
    running = false;
    if (timerHandle !== null) {
      scope.clearTimeout(timerHandle);
      timerHandle = null;
    }
    scope.postMessage({
      v: SIM_PROTOCOL_VERSION,
      type: "sim/error",
      message,
      fatal: true,
    });
  };

  const rebuildSimulation = (resetInput: boolean): void => {
    if (resetInput) {
      latestInput = NEUTRAL_INPUT;
    }
    simulation?.dispose();
    simulation = new RapierVehicleSimulation(
      PROTOTYPE_CAR_DEFINITION,
      carSetup,
      undefined,
      { track: PLACEHOLDER_TRACK },
    );
    effectiveInput = latestInput;
    simulation.setInput(effectiveInput);
    session = new RaceSession(SOLARIA_GP, {
      carId: simulation.getCarId(),
      setupHash: hashCarSetup(carSetup),
      rules: SESSION_RULES,
    });
    session.start();
    runner = new SimulationRunner({
      simulation,
      publishEveryTicks: SIM_TICK_HZ / RENDER_STATE_HZ,
      onPublish: publish,
      nowMs: () => scope.performance.now(),
      onStep: (tick) => {
        if (!simulation || !session) {
          return;
        }
        simulation.writeRaceSample(raceSample);
        session.step(raceSample);
        if (recording && recorder) {
          recorder.record(tick, effectiveInput);
        }
        effectiveInput = applyPitLimiter(
          latestInput,
          raceSample.speedMs,
          SESSION_RULES.pitSpeedLimitKph,
          session.isPitLimiterActive(),
        );
        simulation.setInput(effectiveInput);
      },
    });
  };

  const initialize = async (
    stateBuffer: SharedArrayBuffer | null,
  ): Promise<void> => {
    if (initialized || initializing || disposed) {
      return;
    }
    initializing = true;

    try {
      channel = stateBuffer ? "shared" : "message";
      writer = stateBuffer ? new SimRenderStateWriter(stateBuffer) : null;

      await initVehiclePhysics();
      if (disposed) {
        return;
      }

      rebuildSimulation(false);

      initialized = true;
      running = true;
      statsWindowStartMs = scope.performance.now();
      nextTelemetryMs = statsWindowStartMs;

      scope.postMessage({
        v: SIM_PROTOCOL_VERSION,
        type: "sim/ready",
        info: {
          channel,
          simTickHz: SIM_TICK_HZ,
          renderStateHz: RENDER_STATE_HZ,
          stepSeconds: SIM_DT_SECONDS,
        },
      });
      scheduleNext();
    } catch (error) {
      if (!disposed) {
        fail(toErrorMessage(error));
      }
    } finally {
      initializing = false;
    }
  };

  const dispose = (): void => {
    disposed = true;
    running = false;
    if (timerHandle !== null) {
      scope.clearTimeout(timerHandle);
      timerHandle = null;
    }
    recording = false;
    recorder = null;
    simulation?.dispose();
    simulation = null;
    session = null;
    runner = null;
    writer = null;
    scope.close?.();
  };

  scope.onmessage = (event): void => {
    const message = event.data;
    if (message.v !== SIM_PROTOCOL_VERSION) {
      return;
    }
    switch (message.type) {
      case "sim/init": {
        void initialize(message.stateBuffer);
        break;
      }
      case "sim/input": {
        latestInput = message.input;
        effectiveInput =
          session?.isPitLimiterActive() === true
            ? applyPitLimiter(
                latestInput,
                raceSample.speedMs,
                SESSION_RULES.pitSpeedLimitKph,
                true,
              )
            : latestInput;
        simulation?.setInput(effectiveInput);
        break;
      }
      case "sim/record-start": {
        if (!initialized || recording) {
          break;
        }
        rebuildSimulation(true);
        if (!simulation) {
          break;
        }
        recorder = new InputRecorder();
        recorder.start(
          simulation,
          PROTOTYPE_CAR_DEFINITION,
          carSetup,
        );
        recording = true;
        statsWindowStartMs = scope.performance.now();
        windowSteps = 0;
        windowPublishes = 0;
        windowAdvanceMs = 0;
        windowAdvanceMsMax = 0;
        windowStepMsMax = 0;
        nextTelemetryMs = statsWindowStartMs;
        scope.postMessage({
          v: SIM_PROTOCOL_VERSION,
          type: "sim/recording-started",
        });
        break;
      }
      case "sim/record-stop": {
        if (!recording || !recorder || !simulation) {
          break;
        }
        recording = false;
        const completed = recorder.finish(simulation);
        recorder = null;
        scope.postMessage({
          v: SIM_PROTOCOL_VERSION,
          type: "sim/recording",
          recording: completed,
        });
        break;
      }
      case "sim/replay": {
        try {
          const result = replayRecording(
            message.recording,
            PLACEHOLDER_TRACK,
          );
          scope.postMessage({
            v: SIM_PROTOCOL_VERSION,
            type: "sim/replay-result",
            result,
          });
        } catch (error) {
          scope.postMessage({
            v: SIM_PROTOCOL_VERSION,
            type: "sim/error",
            message: toErrorMessage(error),
            fatal: false,
          });
        }
        break;
      }
      case "sim/dispose": {
        dispose();
        break;
      }
      default: {
        break;
      }
    }
  };
}

function toErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
