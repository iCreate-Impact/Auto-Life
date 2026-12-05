import { expect, test } from "@playwright/test";

interface RenderReadyInfo {
  backend: "webgpu" | "webgl2";
  mode: "worker" | "main";
  stateChannel: "shared" | "message";
  tier: string;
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
  } | null;
}

declare global {
  interface Window {
    __AUTO_LIFE_DEBUG__?: DebugApi;
  }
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

  await page.waitForFunction(
    () =>
      (window.__AUTO_LIFE_DEBUG__?.getSimSnapshot()?.tick ?? 0) > 20,
    undefined,
    { timeout: 30_000 },
  );

  const telemetry = await page.evaluate(
    () => window.__AUTO_LIFE_DEBUG__?.getSimTelemetry() ?? null,
  );
  expect(telemetry?.wheels).toHaveLength(4);
  expect(telemetry?.wheels[0]?.surfaceTempC).toBeGreaterThan(0);
  expect(telemetry?.wheels[0]?.pressureKPa).toBeGreaterThan(0);

  await page.waitForFunction(
    () => window.__AUTO_LIFE_DEBUG__?.getSession()?.phase === "running",
    undefined,
    { timeout: 30_000 },
  );
  const session = await page.evaluate(
    () => window.__AUTO_LIFE_DEBUG__?.getSession() ?? null,
  );
  expect(session?.currentLapNumber).toBe(1);
  expect(session?.currentLapTimeSeconds).toBeGreaterThanOrEqual(0);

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
  expect(pageErrors).toEqual([]);
});
