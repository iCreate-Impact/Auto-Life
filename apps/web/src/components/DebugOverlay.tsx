"use client";

import { useEffect, useState } from "react";

import { useGameStore } from "@/game/store";

const WHEEL_LABELS = ["FL", "FR", "RL", "RR"] as const;
const HEAP_INTERVAL_MS = 1000;

interface PerformanceMemory {
  usedJSHeapSize: number;
  jsHeapSizeLimit: number;
}

interface PerformanceWithMemory extends Performance {
  memory?: PerformanceMemory;
}

export function DebugOverlay() {
  const backend = useGameStore((state) => state.backend);
  const renderMode = useGameStore((state) => state.renderMode);
  const tier = useGameStore((state) => state.tier);
  const stateChannel = useGameStore((state) => state.stateChannel);
  const stats = useGameStore((state) => state.stats);
  const simStats = useGameStore((state) => state.simStats);
  const telemetry = useGameStore((state) => state.simTelemetry);
  const session = useGameStore((state) => state.simSession);
  const recording = useGameStore((state) => state.recording);
  const lastReplayResult = useGameStore(
    (state) => state.lastReplayResult,
  );
  const [heapUsedMb, setHeapUsedMb] = useState<number | null>(null);

  useEffect(() => {
    const readHeap = (): void => {
      const memory = (performance as PerformanceWithMemory).memory;
      setHeapUsedMb(
        memory ? memory.usedJSHeapSize / (1024 * 1024) : null,
      );
    };
    readHeap();
    const handle = window.setInterval(readHeap, HEAP_INTERVAL_MS);
    return () => window.clearInterval(handle);
  }, []);

  return (
    <aside className="debug-overlay" aria-label="Debug telemetry">
      <header className="debug-header">
        <span>F3 telemetry</span>
        <span className="debug-live">live</span>
      </header>

      <section className="debug-section">
        <h2>Renderer</h2>
        <dl className="debug-grid">
          <Metric label="Backend" value={`${backend ?? "?"} / ${renderMode ?? "?"}`} />
          <Metric label="Tier" value={tier ?? "?"} />
          <Metric label="State" value={stateChannel ?? "?"} />
          <Metric
            label="Buffer"
            value={`${stateChannel === "shared" ? "SAB" : "messages"} + ${
              renderMode === "worker" ? "Offscreen" : "main"
            }`}
          />
          <Metric label="FPS" value={format(stats?.fps, 0)} />
          <Metric
            label="Frame avg/p95"
            value={`${format(stats?.frameMsAvg, 1)} / ${format(stats?.frameMsP95, 1)} ms`}
          />
          <Metric label="Frame max" value={`${format(stats?.frameMsMax, 1)} ms`} />
          <Metric label="Render avg" value={`${format(stats?.renderMsAvg, 2)} ms`} />
          <Metric
            label="Resolution"
            value={
              stats
                ? `${stats.widthPx}x${stats.heightPx} @ ${stats.renderScale.toFixed(2)}x`
                : "waiting"
            }
          />
          <Metric label="Draw calls" value={format(stats?.drawCalls, 0)} />
          <Metric label="Triangles" value={format(stats?.triangles, 0)} />
          <Metric label="State age" value={`${format(stats?.stateAgeMs, 1)} ms`} />
          <Metric
            label="JS heap"
            value={heapUsedMb === null ? "n/a" : `${heapUsedMb.toFixed(0)} MB`}
          />
        </dl>
      </section>

      <section className="debug-section">
        <h2>Simulation</h2>
        <dl className="debug-grid">
          <Metric label="Tick rate" value={`${format(simStats?.stepHz, 0)} Hz`} />
          <Metric label="Publish" value={`${format(simStats?.publishHz, 0)} Hz`} />
          <Metric
            label="Step avg/max"
            value={`${format(simStats?.stepMsAvg, 2)} / ${format(simStats?.stepMsMax, 2)} ms`}
          />
          <Metric
            label="Dropped"
            value={`${format(simStats?.droppedSeconds, 3)} s`}
          />
          <Metric
            label="Gear"
            value={
              telemetry
                ? telemetry.gear > 0
                  ? `G${telemetry.gear}`
                  : telemetry.gear === 0
                    ? "N"
                    : "R"
                : "waiting"
            }
          />
          <Metric
            label="Mode"
            value={telemetry?.gearboxMode?.toUpperCase() ?? "waiting"}
          />
          <Metric
            label="Engine"
            value={
              telemetry
                ? `${format(telemetry.engineRpm, 0)} rpm / ${format(telemetry.engineTorqueNm, 0)} Nm`
                : "waiting"
            }
          />
          <Metric
            label="Aero drag"
            value={`${format(telemetry?.aeroDragN, 0)} N`}
          />
          <Metric
            label="Downforce F/R"
            value={`${format(telemetry?.downforceFrontN, 0)} / ${format(telemetry?.downforceRearN, 0)} N`}
          />
          <Metric label="Record" value={recording ? "REC" : "idle"} />
          <Metric
            label="Replay"
            value={
              lastReplayResult
                ? `${lastReplayResult.frameCount} ticks · ${
                    lastReplayResult.finalStateMatched ? "match" : "MISMATCH"
                  }`
                : "—"
            }
          />
        </dl>
      </section>

      <section className="debug-section">
        <h2>Race</h2>
        <dl className="debug-grid">
          <Metric label="Phase" value={session?.phase ?? "waiting"} />
          <Metric label="Lap" value={session ? `${session.currentLapNumber}` : "—"} />
          <Metric
            label="Lap time"
            value={formatTime(session?.currentLapTimeSeconds)}
          />
          <Metric
            label="Sector"
            value={
              session
                ? `S${session.currentSectorIndex} · ${formatTime(session.currentSectorTimeSeconds)}`
                : "—"
            }
          />
          <Metric
            label="Best"
            value={
              session?.bestLapTimeSeconds == null
                ? "—"
                : formatTime(session.bestLapTimeSeconds)
            }
          />
          <Metric
            label="Flags"
            value={
              session
                ? [
                    session.offTrack ? "OFF" : null,
                    session.pitLimiterActive ? "PIT" : null,
                    session.pitSpeeding ? "PIT SPEED" : null,
                    ...session.currentLapInvalidReasons,
                  ]
                    .filter(Boolean)
                    .join(" · ") || "clean"
                : "—"
            }
          />
          <Metric
            label="Distance"
            value={session ? `${format(session.distanceTravelledM, 0)} m` : "—"}
          />
        </dl>
      </section>

      <section className="debug-section">
        <h2>Tires</h2>
        <table className="debug-tires">
          <thead>
            <tr>
              <th>Wheel</th>
              <th>Slip</th>
              <th>Angle</th>
              <th>Load</th>
              <th>Fx / Fy</th>
              <th>Use</th>
              <th>Surface</th>
              <th>Surf °C</th>
              <th>Core</th>
              <th>Pressure</th>
              <th>Wear</th>
            </tr>
          </thead>
          <tbody>
            {WHEEL_LABELS.map((label, index) => {
              const wheel = telemetry?.wheels[index];
              return (
                <tr key={label} className={wheel?.contact ? "" : "is-airborne"}>
                  <td>{label}</td>
                  <td>{format(wheel?.slipRatio, 2)}</td>
                  <td>{format(degrees(wheel?.slipAngleRad), 1)}°</td>
                  <td>{format((wheel?.normalLoadN ?? 0) / 1000, 2)} kN</td>
                  <td>
                    {format((wheel?.longitudinalForceN ?? 0) / 1000, 2)} /{" "}
                    {format((wheel?.lateralForceN ?? 0) / 1000, 2)} kN
                  </td>
                  <td>{format((wheel?.frictionUsage ?? 0) * 100, 0)}%</td>
                  <td>{wheel?.surface ?? "-"}</td>
                  <td>{format(wheel?.surfaceTempC, 0)} °C</td>
                  <td>{format(wheel?.coreTempC, 0)} °C</td>
                  <td>{format(wheel?.pressureKPa, 0)} kPa</td>
                  <td>{format((wheel?.wear01 ?? 0) * 100, 2)}%</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <footer className="debug-footer">
        <span>M auto/manual · Q/E shift</span>
        <span>R record · P replay · F5 forces · F3 hide</span>
      </footer>
    </aside>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </>
  );
}

function format(value: number | undefined | null, digits: number): string {
  if (value === undefined || value === null || !Number.isFinite(value)) {
    return "—";
  }
  return value.toFixed(digits);
}

function formatTime(seconds: number | undefined | null): string {
  if (seconds === undefined || seconds === null || !Number.isFinite(seconds)) {
    return "—";
  }
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds - minutes * 60;
  return minutes > 0
    ? `${minutes}:${remainder.toFixed(3).padStart(6, "0")}`
    : remainder.toFixed(3);
}

function degrees(radians: number | undefined): number {
  return radians === undefined ? 0 : (radians * 180) / Math.PI;
}
