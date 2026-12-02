"use client";

import Link from "next/link";
import { useState } from "react";

import { SIM_TICK_HZ, STORE_UPDATE_HZ } from "@auto-life/shared";

export default function GameShell() {
  const [crossOriginIsolated] = useState<boolean | null>(() =>
    typeof window === "undefined" ? null : window.crossOriginIsolated,
  );

  const sharedArrayBuffer =
    crossOriginIsolated === null
      ? "Checking..."
      : crossOriginIsolated
        ? "Enabled"
        : "Fallback buffers";

  return (
    <main className="game-placeholder">
      <section className="panel">
        <p className="eyebrow">Phase 0 / Chunk 1</p>
        <h1>Scaffold online.</h1>
        <p className="lede">
          This route is loaded with <code>ssr: false</code>. No game loop lives
          in React; the renderer and simulation workers arrive in the next
          chunks.
        </p>
        <div className="facts">
          <dl className="fact">
            <dt>Tick rate</dt>
            <dd>{SIM_TICK_HZ} Hz</dd>
          </dl>
          <dl className="fact">
            <dt>Store cap</dt>
            <dd>{STORE_UPDATE_HZ} Hz</dd>
          </dl>
          <dl className="fact">
            <dt>SharedArrayBuffer</dt>
            <dd>{sharedArrayBuffer}</dd>
          </dl>
        </div>
        <p className="note">
          The canvas, physics worker, render worker, and debug overlay are
          intentionally absent here. Chunk 1 only proves the workspace and the
          client-only application boundary.
        </p>
        <div className="actions">
          <Link className="text-link" href="/">
            Back to overview
          </Link>
        </div>
      </section>
    </main>
  );
}
