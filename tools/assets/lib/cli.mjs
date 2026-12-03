import process from "node:process";
import { pathToFileURL } from "node:url";

export function isMainModule(metaUrl) {
  const entry = process.argv[1];
  return typeof entry === "string" && pathToFileURL(entry).href === metaUrl;
}
