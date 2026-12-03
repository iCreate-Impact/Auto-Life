import { STORE_UPDATE_HZ } from "@auto-life/shared";

import { nextAdaptiveScale } from "./adaptiveResolution";
import { createCarRenderState } from "./carRenderState";
import type { SceneRenderer } from "./SceneRenderer";
import { RollingWindow } from "./stats";
import type {
  CarRenderState,
  CarRenderStateSource,
  FrameScheduler,
  RenderStats,
} from "./types";

const STATS_INTERVAL_MS = 1000 / STORE_UPDATE_HZ;
const MAX_FRAME_DELTA_S = 0.1;
const STATS_WINDOW_FRAMES = 240;
const STATE_AGE_WINDOW_FRAMES = 240;
const ADAPTIVE_INTERVAL_MS = 2000;
const ADAPTIVE_MIN_FRAMES = 60;

export interface RenderLoopOptions {
  sceneRenderer: SceneRenderer;
  stateSource: CarRenderStateSource;
  scheduler: FrameScheduler;
  onStats: (stats: RenderStats) => void;
  onError?: (message: string) => void;
}

export class RenderLoop {
  private readonly state: CarRenderState = createCarRenderState();
  private readonly frameWindow = new RollingWindow(STATS_WINDOW_FRAMES);
  private readonly renderWindow = new RollingWindow(STATS_WINDOW_FRAMES);
  private readonly stateAgeWindow = new RollingWindow(
    STATE_AGE_WINDOW_FRAMES,
  );

  private running = false;
  private frameHandle: number | null = null;
  private lastTimeMs = 0;
  private lastStatsTimeMs = 0;
  private lastAdaptiveTimeMs = 0;
  private elapsedSeconds = 0;
  private latestStats: RenderStats | null = null;

  constructor(private readonly options: RenderLoopOptions) {}

  start(): void {
    if (this.running) {
      return;
    }
    this.running = true;
    this.lastTimeMs = 0;
    this.lastStatsTimeMs = 0;
    this.lastAdaptiveTimeMs = 0;
    this.elapsedSeconds = 0;
    this.frameWindow.reset();
    this.renderWindow.reset();
    this.stateAgeWindow.reset();
    this.scheduleNextFrame();
  }

  stop(): void {
    this.running = false;
    if (this.frameHandle !== null) {
      this.options.scheduler.cancel(this.frameHandle);
      this.frameHandle = null;
    }
  }

  getLatestStats(): RenderStats | null {
    return this.latestStats;
  }

  private scheduleNextFrame(): void {
    this.frameHandle = this.options.scheduler.request(this.tick);
  }

  private readonly tick = (timeMs: number): void => {
    if (!this.running) {
      return;
    }
    this.scheduleNextFrame();

    const dtSeconds =
      this.lastTimeMs === 0
        ? 0
        : Math.min((timeMs - this.lastTimeMs) / 1000, MAX_FRAME_DELTA_S);
    this.lastTimeMs = timeMs;
    this.elapsedSeconds += dtSeconds;

    try {
      const timing = this.options.stateSource.sample(
        this.elapsedSeconds,
        this.state,
      );
      this.options.sceneRenderer.update(this.state, dtSeconds);

      const renderStartMs = performance.now();
      this.options.sceneRenderer.render();
      const renderMs = performance.now() - renderStartMs;

      if (dtSeconds > 0) {
        this.frameWindow.push(dtSeconds * 1000);
        this.renderWindow.push(renderMs);
      }
      if (timing) {
        this.stateAgeWindow.push(timing.displayedStateAgeMs);
      }

      if (this.lastStatsTimeMs === 0) {
        this.lastStatsTimeMs = timeMs;
      }
      if (this.lastAdaptiveTimeMs === 0) {
        this.lastAdaptiveTimeMs = timeMs;
      }
      if (
        timeMs - this.lastAdaptiveTimeMs >= ADAPTIVE_INTERVAL_MS &&
        this.frameWindow.count >= ADAPTIVE_MIN_FRAMES
      ) {
        const currentScale = this.options.sceneRenderer.getAdaptiveScale();
        const nextScale = nextAdaptiveScale(
          currentScale,
          this.frameWindow.average(),
        );
        this.options.sceneRenderer.setAdaptiveScale(nextScale);
        this.lastAdaptiveTimeMs = timeMs;
      }
      if (timeMs - this.lastStatsTimeMs >= STATS_INTERVAL_MS) {
        this.publishStats(timeMs);
      }
    } catch (error) {
      this.stop();
      const message =
        error instanceof Error ? error.message : "Unknown render loop error";
      this.options.onError?.(message);
    }
  };

  private publishStats(timeMs: number): void {
    const averageFrameMs = this.frameWindow.average();
    const frameInfo = this.options.sceneRenderer.getFrameInfo();
    const stats: RenderStats = {
      fps: averageFrameMs > 0 ? 1000 / averageFrameMs : 0,
      frameMsAvg: averageFrameMs,
      frameMsP95: this.frameWindow.percentile(0.95),
      frameMsMax: this.frameWindow.max(),
      renderMsAvg: this.renderWindow.average(),
      drawCalls: frameInfo.drawCalls,
      triangles: frameInfo.triangles,
      stateAgeMs: this.stateAgeWindow.average(),
      widthPx: frameInfo.widthPx,
      heightPx: frameInfo.heightPx,
      renderScale: frameInfo.renderScale,
    };

    this.latestStats = stats;
    this.lastStatsTimeMs = timeMs;
    this.options.onStats(stats);
  }
}
