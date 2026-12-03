import Link from "next/link";

import { SIM_TICK_HZ } from "@auto-life/shared";

export default function HomePage() {
  return (
    <main className="landing">
      <section className="hero">
        <p className="eyebrow">Phase 0 / Architecture spike</p>
        <h1>Auto-Life</h1>
        <p className="lede">
          A deterministic 120 Hz vehicle simulation in a worker, rendered with
          Three.js WebGPU and a WebGL2 fallback. The React shell never owns the
          game loop.
        </p>
        <div className="facts">
          <dl className="fact">
            <dt>Simulation</dt>
            <dd>{SIM_TICK_HZ} Hz fixed</dd>
          </dl>
          <dl className="fact">
            <dt>Threads</dt>
            <dd>Main + sim + render</dd>
          </dl>
          <dl className="fact">
            <dt>State bridge</dt>
            <dd>10 Hz max store</dd>
          </dl>
        </div>
        <div className="actions">
          <Link className="button" href="/play">
            Drive the prototype
          </Link>
          <span className="text-link">Phase 0 report in docs/PHASE0_REPORT.md</span>
        </div>
      </section>
    </main>
  );
}
