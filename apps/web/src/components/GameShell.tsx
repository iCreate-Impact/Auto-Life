"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

import { GameClient } from "@/game/GameClient";
import { useGameStore } from "@/game/store";
import { DebugOverlay } from "./DebugOverlay";

export default function GameShell() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const phase = useGameStore((state) => state.phase);
  const backend = useGameStore((state) => state.backend);
  const renderMode = useGameStore((state) => state.renderMode);
  const tier = useGameStore((state) => state.tier);
  const stateChannel = useGameStore((state) => state.stateChannel);
  const cameraMode = useGameStore((state) => state.cameraMode);
  const assistsEnabled = useGameStore((state) => state.assistsEnabled);
  const recording = useGameStore((state) => state.recording);
  const debugOverlayVisible = useGameStore(
    (state) => state.debugOverlayVisible,
  );
  const stats = useGameStore((state) => state.stats);
  const simStats = useGameStore((state) => state.simStats);
  const error = useGameStore((state) => state.error);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }
    const client = new GameClient(container);
    return () => client.dispose();
  }, []);

  return (
    <main className="game-root">
      <div className="game-canvas-host" ref={containerRef} />

      {phase === "ready" ? (
        <>
          <div className="game-hud" aria-hidden="true">
            <span className="game-hud-dot" />
            <span>{backend ?? "renderer"}</span>
            <span className="game-hud-sep" />
            <span>{renderMode ?? "boot"}</span>
            <span className="game-hud-sep" />
            <span>{tier ?? "quality"}</span>
            <span className="game-hud-sep" />
            <span>{stateChannel ?? "state"}</span>
            <span className="game-hud-sep" />
            <span>
              {simStats ? `${simStats.stepHz.toFixed(0)} Hz sim` : "sim"}
            </span>
            <span className="game-hud-sep" />
            <span>
              {stats ? `${stats.stateAgeMs.toFixed(0)} ms age` : "age"}
            </span>
            <span className="game-hud-sep" />
            <span>F4 assists {assistsEnabled ? "on" : "off"}</span>
            <span className="game-hud-sep" />
            <span>C · {cameraMode}</span>
            {recording ? (
              <>
                <span className="game-hud-sep" />
                <span className="game-rec">REC</span>
              </>
            ) : null}
            <span className="game-hud-preview">chunk 7</span>
          </div>
          <div className="game-controls" aria-hidden="true">
            <span><b>W/S</b> throttle/brake</span>
            <span><b>A/D</b> steer</span>
            <span><b>Q/E</b> shift</span>
            <span><b>Space</b> handbrake</span>
            <span><b>Pad</b> RT/LT, stick, RB/LB</span>
            <span><b>F3</b> telemetry</span>
            <span><b>F4</b> assists</span>
            <span><b>F5</b> forces</span>
            <span><b>C</b> camera</span>
            <span><b>R</b> record</span>
            <span><b>P</b> replay</span>
          </div>
          {debugOverlayVisible ? <DebugOverlay /> : null}
          <Link className="game-exit" href="/">
            Exit
          </Link>
        </>
      ) : null}

      {phase === "booting" ? (
        <div className="game-boot">
          <section className="game-boot-card">
            <p className="eyebrow">Phase 0 / Chunk 6</p>
            <h1>Looking inside the sim</h1>
            <p className="lede">
              Booting the deterministic 120 Hz vehicle worker with live
              tire telemetry, force vectors and adaptive resolution.
            </p>
          </section>
        </div>
      ) : null}

      {phase === "error" ? (
        <div className="game-error">
          <section className="game-boot-card">
            <p className="eyebrow">Renderer error</p>
            <h1>Could not start the scene.</h1>
            <p className="lede">
              {error ?? "The renderer failed without a diagnostic message."}
            </p>
            <div className="actions">
              <Link className="button" href="/">
                Back to overview
              </Link>
              <Link className="text-link" href="/play?render=main">
                Retry on main thread
              </Link>
            </div>
          </section>
        </div>
      ) : null}
    </main>
  );
}
