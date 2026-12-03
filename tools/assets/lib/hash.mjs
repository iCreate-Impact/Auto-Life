import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";

/** SHA-256 of a file, streamed so large track assets do not sit in memory. */
export async function sha256File(filePath) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(filePath)) {
    hash.update(chunk);
  }
  return hash.digest("hex");
}

/** SHA-256 of an in-memory buffer or string. */
export function sha256Bytes(data) {
  return createHash("sha256").update(data).digest("hex");
}

/** SHA-256 of a UTF-8 string. */
export function sha256Text(text) {
  return createHash("sha256").update(text, "utf8").digest("hex");
}
