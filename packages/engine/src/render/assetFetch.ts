import type { AssetEntry } from "@auto-life/shared";

const DEFAULT_TIMEOUT_MS = 20_000;
const SHA256_PATTERN = /^[0-9a-f]{64}$/;

export interface AssetFetchProgress {
  /** Bytes received so far. */
  readonly loadedBytes: number;
  /** Entry byte count when known. */
  readonly totalBytes: number;
  /** 0..1 progress, or null when the total is unknown. */
  readonly fraction: number | null;
}

export interface FetchVerifiedAssetOptions {
  readonly signal?: AbortSignal;
  readonly timeoutMs?: number;
  readonly onProgress?: (progress: AssetFetchProgress) => void;
}

/**
 * Fetch an immutable manifest entry, optionally streaming progress, then check
 * its byte count and SHA-256 before any decoder sees it. The `?v=buildId` URL
 * supplied by the caller makes the browser cache safe across builds.
 */
export async function fetchVerifiedAsset(
  url: string,
  entry: AssetEntry,
  options: FetchVerifiedAssetOptions = {},
): Promise<ArrayBuffer> {
  if (!SHA256_PATTERN.test(entry.sha256)) {
    throw new Error(`Asset ${entry.key} has an invalid sha256.`);
  }
  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const abortFromCaller = (): void => controller.abort(options.signal?.reason);
  options.signal?.addEventListener("abort", abortFromCaller, { once: true });

  try {
    const response = await fetch(url, {
      cache: "force-cache",
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(
        `Asset request failed for ${entry.key}: ${response.status} ${response.statusText}`,
      );
    }
    const declaredBytes = Number(response.headers.get("content-length"));
    const totalBytes =
      Number.isFinite(declaredBytes) && declaredBytes > 0
        ? declaredBytes
        : entry.bytes;
    const bytes = await readResponseBytes(
      response,
      totalBytes,
      options.onProgress,
    );
    if (bytes.byteLength !== entry.bytes) {
      throw new Error(
        `Asset ${entry.key} size mismatch: expected ${entry.bytes}, got ${bytes.byteLength}.`,
      );
    }
    const digest = await sha256Hex(bytes);
    if (digest !== entry.sha256) {
      throw new Error(`Asset ${entry.key} hash mismatch.`);
    }
    return bytes;
  } catch (error) {
    if (timedOut) {
      throw new Error(`Asset ${entry.key} timed out after ${timeoutMs} ms.`);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener("abort", abortFromCaller);
  }
}

async function readResponseBytes(
  response: Response,
  totalBytes: number,
  onProgress?: (progress: AssetFetchProgress) => void,
): Promise<ArrayBuffer> {
  if (!response.body) {
    const bytes = await response.arrayBuffer();
    onProgress?.({
      loadedBytes: bytes.byteLength,
      totalBytes: Math.max(totalBytes, bytes.byteLength),
      fraction: 1,
    });
    return bytes;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let loadedBytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    if (!value) {
      continue;
    }
    chunks.push(value);
    loadedBytes += value.byteLength;
    onProgress?.({
      loadedBytes,
      totalBytes,
      fraction:
        totalBytes > 0 ? Math.min(1, loadedBytes / totalBytes) : null,
    });
  }

  const combined = new Uint8Array(loadedBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return combined.buffer;
}

async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("Web Crypto is unavailable; cannot verify asset hashes.");
  }
  const digest = new Uint8Array(await subtle.digest("SHA-256", bytes));
  let hex = "";
  for (const byte of digest) {
    hex += byte.toString(16).padStart(2, "0");
  }
  return hex;
}
