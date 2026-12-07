"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

import { GameClient } from "@/game/GameClient";
import { useGameStore } from "@/game/store";
import { DebugOverlay } from "./DebugOverlay";
import { SessionFlow } from "./session/SessionFlow";

export default function GameShell() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const phase = useGameStore((state) => state.phase);
  const backend = useGameStore((state) => state.backend);
  const simStats = useGameStore((state) => state.simStats);
  const simSession = useGameStore((state) => state.simSession);
  const assetProgress = useGameStore((state) => state.assetProgress);
  const debugOverlayVisible = useGameStore(
    (state) => state.debugOverlayVisible,
  );
  const error = useGameStore((state) => state.error);
  const sessionActive =
    simSession?.phase === "countdown" ||
    simSession?.phase === "running" ||
    simSession?.phase === "paused";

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
          <SessionFlow />
          {debugOverlayVisible ? <DebugOverlay /> : null}
          <div className="runtime-badge" aria-hidden="true">
            <span className="game-hud-dot" />
            <span>{backend ?? "renderer"}</span>
            <span className="game-hud-sep" />
            <span>
              {simStats ? `${simStats.stepHz.toFixed(0)} Hz sim` : "sim"}
            </span>
            <span className="game-hud-sep" />
            <span>F3 diagnostics</span>
          </div>
          {!sessionActive ? (
            <Link className="game-exit" href="/">
              Exit
            </Link>
          ) : null}
        </>
      ) : null}

      {phase === "booting" ? (
        <div className="game-boot">
          <section className="game-boot-card">
            <p className="eyebrow">Phase 1 / Solaria practice</p>
            <h1>Bringing the car online</h1>
            <p className="lede">
              Booting the deterministic 120 Hz vehicle worker, verifying the
              immutable asset manifest and decoding the Kestrel GLB.
            </p>
            <div className="asset-progress">
              <div className="asset-progress-head">
                <span>
                  {assetProgress?.label ??
                    "Initialising simulation and renderer"}
                </span>
                <b>
                  {assetProgress?.fraction === null ||
                  assetProgress?.fraction === undefined
                    ? "loading"
                    : `${Math.round(assetProgress.fraction * 100)}%`}
                </b>
              </div>
              <div
                className={
                  assetProgress?.fraction === null ||
                  assetProgress?.fraction === undefined
                    ? "loading-bar indeterminate"
                    : "loading-bar"
                }
              >
                <span
                  style={
                    assetProgress?.fraction === null ||
                    assetProgress?.fraction === undefined
                      ? undefined
                      : { width: `${assetProgress.fraction * 100}%` }
                  }
                />
              </div>
            </div>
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
