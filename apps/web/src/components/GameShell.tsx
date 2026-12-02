"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

import { GameClient } from "@/game/GameClient";
import { useGameStore } from "@/game/store";

export default function GameShell() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const phase = useGameStore((state) => state.phase);
  const backend = useGameStore((state) => state.backend);
  const renderMode = useGameStore((state) => state.renderMode);
  const tier = useGameStore((state) => state.tier);
  const stateChannel = useGameStore((state) => state.stateChannel);
  const cameraMode = useGameStore((state) => state.cameraMode);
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
            <span>C · {cameraMode}</span>
            <span className="game-hud-preview">chunk 4a</span>
          </div>
          <Link className="game-exit" href="/">
            Exit
          </Link>
        </>
      ) : null}

      {phase === "booting" ? (
        <div className="game-boot">
          <section className="game-boot-card">
            <p className="eyebrow">Phase 0 / Chunk 4a</p>
            <h1>Settling the chassis</h1>
            <p className="lede">
              Booting Rapier and the four-wheel raycast suspension before
              the fixed 120 Hz physics worker starts publishing render
              state.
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
