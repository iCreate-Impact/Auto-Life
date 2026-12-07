import {
  decodeGhostBinary,
  decodeGhostJson,
  encodeGhostBinary,
  encodeGhostJson,
  validateGhostDefinition,
  type GhostDefinition,
} from "@auto-life/shared";

const DB_NAME = "auto-life-ghosts";
const DB_VERSION = 1;
const STORE_NAME = "ghosts";
const MAX_IMPORT_BYTES = 32 * 1024 * 1024;

export async function saveGhost(ghost: GhostDefinition): Promise<void> {
  validateGhostDefinition(ghost);
  const db = await openGhostDb();
  await requestToPromise(
    db
      .transaction(STORE_NAME, "readwrite")
      .objectStore(STORE_NAME)
      .put(ghost),
  );
}

export async function listGhosts(
  trackId?: string,
): Promise<GhostDefinition[]> {
  const db = await openGhostDb();
  const all = await requestToPromise(
    db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).getAll(),
  );
  const ghosts = (all as unknown[]).map((value) =>
    validateGhostDefinition(value),
  );
  return ghosts
    .filter((ghost) => trackId === undefined || ghost.trackId === trackId)
    .sort(
      (a, b) =>
        (a.lap.lapTimeSeconds ?? Infinity) -
        (b.lap.lapTimeSeconds ?? Infinity),
    );
}

export async function loadGhost(id: string): Promise<GhostDefinition | null> {
  const db = await openGhostDb();
  const value = await requestToPromise(
    db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(id),
  );
  return value === undefined ? null : validateGhostDefinition(value);
}

export async function deleteGhost(id: string): Promise<void> {
  const db = await openGhostDb();
  await requestToPromise(
    db.transaction(STORE_NAME, "readwrite").objectStore(STORE_NAME).delete(id),
  );
}

export async function findBestGhost(
  trackId: string,
): Promise<GhostDefinition | null> {
  return (await listGhosts(trackId))[0] ?? null;
}

export async function exportGhostJson(ghost: GhostDefinition): Promise<Blob> {
  return new Blob([encodeGhostJson(ghost)], { type: "application/json" });
}

export async function exportGhostBinary(
  ghost: GhostDefinition,
): Promise<Blob> {
  const container = encodeGhostBinary(ghost);
  const compressed = await gzip(container);
  return new Blob([toArrayBuffer(compressed)], {
    type: "application/octet-stream",
  });
}

export function downloadGhostBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

export async function importGhostFile(file: File): Promise<GhostDefinition> {
  if (file.size > MAX_IMPORT_BYTES) {
    throw new Error(
      `Ghost file is ${(file.size / 1024 / 1024).toFixed(1)} MB; the limit is ${MAX_IMPORT_BYTES / 1024 / 1024} MB.`,
    );
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (isGzip(bytes)) {
    return decodeGhostBinary(await gunzip(bytes));
  }
  if (bytes[0] === 0x7b) {
    return decodeGhostJson(new TextDecoder().decode(bytes));
  }
  return decodeGhostBinary(bytes);
}

async function openGhostDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    throw new Error("IndexedDB is unavailable; ghosts cannot be stored.");
  }
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("trackId", "trackId", { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("Could not open the ghost store."));
  });
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("Ghost store request failed."));
  });
}

function isGzip(bytes: Uint8Array): boolean {
  return bytes[0] === 0x1f && bytes[1] === 0x8b;
}

async function gzip(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream === "undefined") {
    return bytes;
  }
  const stream = new Blob([toArrayBuffer(bytes)]).stream().pipeThrough(
    new CompressionStream("gzip"),
  );
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function gunzip(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("This browser cannot decompress ghost files.");
  }
  const stream = new Blob([toArrayBuffer(bytes)]).stream().pipeThrough(
    new DecompressionStream("gzip"),
  );
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  return copy;
}
