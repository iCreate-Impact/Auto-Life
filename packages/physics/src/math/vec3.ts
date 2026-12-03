/** Small allocation-free vector helpers for the deterministic physics core. */

import { hypot } from "./trig";

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface QuatLike {
  x: number;
  y: number;
  z: number;
  w: number;
}

export function dot(a: Vec3Like, b: Vec3Like): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function cross(
  out: Vec3Like,
  a: Vec3Like,
  b: Vec3Like,
): Vec3Like {
  const x = a.y * b.z - a.z * b.y;
  const y = a.z * b.x - a.x * b.z;
  const z = a.x * b.y - a.y * b.x;
  out.x = x;
  out.y = y;
  out.z = z;
  return out;
}

/** Returns the original length so callers can detect a degenerate vector. */
export function normalize(vector: Vec3Like): number {
  const length = hypot(vector.x, vector.y, vector.z);
  if (length > 1e-9) {
    vector.x /= length;
    vector.y /= length;
    vector.z /= length;
  }
  return length;
}

/**
 * Projects `vector` onto the plane defined by `normal`. Returns false when the
 * projection is degenerate.
 */
export function projectOnPlane(
  vector: Vec3Like,
  normal: Vec3Like,
): boolean {
  const scale = dot(vector, normal);
  vector.x -= normal.x * scale;
  vector.y -= normal.y * scale;
  vector.z -= normal.z * scale;
  return normalize(vector) > 1e-6;
}

export function rotateVector(
  rotation: QuatLike,
  x: number,
  y: number,
  z: number,
  out: Vec3Like,
): Vec3Like {
  const tx = 2 * (rotation.y * z - rotation.z * y);
  const ty = 2 * (rotation.z * x - rotation.x * z);
  const tz = 2 * (rotation.x * y - rotation.y * x);
  out.x = x + rotation.w * tx + rotation.y * tz - rotation.z * ty;
  out.y = y + rotation.w * ty + rotation.z * tx - rotation.x * tz;
  out.z = z + rotation.w * tz + rotation.x * ty - rotation.y * tx;
  return out;
}
