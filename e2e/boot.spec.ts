import { expect, test } from "@playwright/test";

interface CarAssetInfo {
  source: "glb" | "placeholder";
  key: string | null;
  lod: number | null;
  buildId: string | null;
  wheelNodes: string[];
  wheelTranslations: Record<string, [number, number, number]>;
  triangles: number | null;
}

interface RenderReadyInfo {
  backend: "webgpu" | "webgl2";
  mode: "worker" | "main";
  stateChannel: "shared" | "message";
  tier: string;
  carAsset?: CarAssetInfo;
}

function expectLoadedKestrel(carAsset: CarAssetInfo | undefined): void {
  expect(carAsset?.source).toBe("glb");
  expect(carAsset?.key).toBe("kestrel-240-lod0");
  expect(carAsset?.lod).toBe(0);
  expect(carAsset?.buildId ?? "").toMatch(/^[0-9a-f]{16}$/);
  expect(carAsset?.wheelNodes).toEqual([
    "frontLeft",
    "frontRight",
    "rearLeft",
    "rearRight",
  ]);
  expect(carAsset?.triangles ?? 0).toBeGreaterThan(0);

  const expected: Record<string, [number, number, number]> = {
    frontLeft: [0.82, -0.3, 1.28],
    frontRight: [-0.82, -0.3, 1.28],
    rearLeft: [0.82, -0.3, -1.3],
    rearRight: [-0.82, -0.3, -1.3],
  };
  for (const [wheelId, expectedTranslation] of Object.entries(expected)) {
    const actual = carAsset?.wheelTranslations[wheelId];
    expect(actual).toBeDefined();
    if (!actual) {
      continue;
    }
    expect(actual[0]).toBeCloseTo(expectedTranslation[0], 5);
    expect(actual[1]).toBeCloseTo(expectedTranslation[1], 5);
    expect(actual[2]).toBeCloseTo(expectedTranslation[2], 5);
  }
}

interface DebugApi {
  getReadyInfo: () => RenderReadyInfo | null;
  getSimSnapshot: () => { tick: number } | null;
  getSimTelemetry: () => {
    wheels: { surfaceTempC: number; pressureKPa: number }[];
  } | null;
  getSession: () => {
    phase: string;
    currentLapNumber: number;
    currentLapTimeSeconds: number;
    distanceTravelledM: number;
  } | null;
  finishSession: () => void;
}

declare global {
  interface Window {
    __AUTO_LIFE_DEBUG__?: DebugApi;
  }
}

async function startPracticeSession(page: import("@playwright/test").Page) {
  await page.getByRole("button", { name: /Kestrel 240/ }).click();
  await page.getByRole("button", { name: "Enter pit box" }).click();
  await page.waitForFunction(
    () => window.__AUTO_LIFE_DEBUG__?.getSession()?.phase === "running",
    undefined,
    { timeout: 30_000 },
  );
  await page
    .getByText("Pit exit · out lap. Cross the start line to open a timed lap.")
    .waitFor({ timeout: 10_000 });
}

test("boots the main-thread renderer over the message state channel", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => {
    pageErrors.push(error.message);
  });

  await page.goto(
    "/play?render=main&state=messages&backend=webgl2&tier=low",
  );

  await page.waitForFunction(
    () => window.__AUTO_LIFE_DEBUG__?.getReadyInfo() != null,
    undefined,
    { timeout: 60_000 },
  );

  const ready = await page.evaluate(
    () => window.__AUTO_LIFE_DEBUG__?.getReadyInfo() ?? null,
  );
  expect(ready?.mode).toBe("main");
  expect(ready?.stateChannel).toBe("message");
  expect(ready?.backend).toBe("webgl2");
  expectLoadedKestrel(ready?.carAsset);

  await page.waitForFunction(
    () =>
      (window.__AUTO_LIFE_DEBUG__?.getSimSnapshot()?.tick ?? 0) > 20,
    undefined,
    { timeout: 30_000 },
  );

  await startPracticeSession(page);

  const telemetry = await page.evaluate(
    () => window.__AUTO_LIFE_DEBUG__?.getSimTelemetry() ?? null,
  );
  expect(telemetry?.wheels).toHaveLength(4);
  expect(telemetry?.wheels[0]?.surfaceTempC).toBeGreaterThan(0);
  expect(telemetry?.wheels[0]?.pressureKPa).toBeGreaterThan(0);

  const session = await page.evaluate(
    () => window.__AUTO_LIFE_DEBUG__?.getSession() ?? null,
  );
  expect(session?.currentLapNumber).toBe(1);
  expect(session?.currentLapTimeSeconds).toBeGreaterThanOrEqual(0);

  expect(pageErrors).toEqual([]);
});

test("runs the menu, pause, results and restart flow", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => {
    pageErrors.push(error.message);
  });

  await page.goto("/play?render=main&state=messages&backend=webgl2&tier=low");
  await page.waitForFunction(
    () => window.__AUTO_LIFE_DEBUG__?.getReadyInfo() != null,
    undefined,
    { timeout: 60_000 },
  );

  await startPracticeSession(page);
  await page.waitForTimeout(1_200);
  const idleDistance = await page.evaluate(
    () =>
      window.__AUTO_LIFE_DEBUG__?.getSession()?.distanceTravelledM ?? 0,
  );
  expect(Math.abs(idleDistance)).toBeLessThan(1);

  await page.keyboard.down("w");
  await page.waitForFunction(
    () =>
      (window.__AUTO_LIFE_DEBUG__?.getSession()?.distanceTravelledM ?? 0) > 2,
    undefined,
    { timeout: 10_000 },
  );
  await page.keyboard.up("w");

  await page.keyboard.press("Escape");
  await page.waitForFunction(
    () => window.__AUTO_LIFE_DEBUG__?.getSession()?.phase === "paused",
    undefined,
    { timeout: 10_000 },
  );
  await page.getByRole("button", { name: "Resume" }).click();
  await page.waitForFunction(
    () => window.__AUTO_LIFE_DEBUG__?.getSession()?.phase === "running",
    undefined,
    { timeout: 10_000 },
  );

  await page.evaluate(() => window.__AUTO_LIFE_DEBUG__?.finishSession());
  await page.getByRole("heading", { name: "Pit summary" }).waitFor({
    timeout: 10_000,
  });
  await page.getByRole("button", { name: "Restart session" }).click();
  await page.waitForFunction(
    () => {
      const phase = window.__AUTO_LIFE_DEBUG__?.getSession()?.phase;
      return phase === "countdown" || phase === "running";
    },
    undefined,
    { timeout: 10_000 },
  );

  expect(pageErrors).toEqual([]);
});

test("boots the main-thread renderer on WebGPU when available", async ({
  page,
}) => {
  await page.goto("about:blank");
  const hasWebGpu = await page.evaluate(() => Boolean(navigator.gpu));
  test.skip(!hasWebGpu, "WebGPU is not exposed by this Chromium build.");

  const pageErrors: string[] = [];
  page.on("pageerror", (error) => {
    pageErrors.push(error.message);
  });

  await page.goto(
    "/play?render=main&state=messages&backend=webgpu&tier=low",
  );
  await page.waitForFunction(
    () => window.__AUTO_LIFE_DEBUG__?.getReadyInfo() != null,
    undefined,
    { timeout: 60_000 },
  );

  const ready = await page.evaluate(
    () => window.__AUTO_LIFE_DEBUG__?.getReadyInfo() ?? null,
  );
  expect(ready?.backend).toBe("webgpu");
  expect(ready?.mode).toBe("main");
  expect(ready?.stateChannel).toBe("message");
  expectLoadedKestrel(ready?.carAsset);
  expect(pageErrors).toEqual([]);
});

test("boots the worker renderer with the Kestrel GLB", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => {
    pageErrors.push(error.message);
  });

  await page.goto("/play?backend=webgl2&tier=low");
  await page.waitForFunction(
    () => window.__AUTO_LIFE_DEBUG__?.getReadyInfo() != null,
    undefined,
    { timeout: 60_000 },
  );

  const ready = await page.evaluate(
    () => window.__AUTO_LIFE_DEBUG__?.getReadyInfo() ?? null,
  );
  expect(ready?.mode).toBe("worker");
  expect(ready?.backend).toBe("webgl2");
  expectLoadedKestrel(ready?.carAsset);

  await page.waitForFunction(
    () =>
      (window.__AUTO_LIFE_DEBUG__?.getSimSnapshot()?.tick ?? 0) > 20,
    undefined,
    { timeout: 30_000 },
  );
  expect(pageErrors).toEqual([]);
});
