/** Fixed-capacity rolling statistics window. No allocation on push. */
export class RollingWindow {
  private readonly values: Float64Array;
  private cursor = 0;
  private size = 0;

  constructor(capacity: number) {
    this.values = new Float64Array(capacity);
  }

  push(value: number): void {
    this.values[this.cursor] = value;
    this.cursor = (this.cursor + 1) % this.values.length;
    this.size = Math.min(this.size + 1, this.values.length);
  }

  reset(): void {
    this.cursor = 0;
    this.size = 0;
  }

  get count(): number {
    return this.size;
  }

  average(): number {
    if (this.size === 0) {
      return 0;
    }
    let total = 0;
    for (let i = 0; i < this.size; i += 1) {
      total += this.values[i] ?? 0;
    }
    return total / this.size;
  }

  max(): number {
    if (this.size === 0) {
      return 0;
    }
    let result = 0;
    for (let i = 0; i < this.size; i += 1) {
      result = Math.max(result, this.values[i] ?? 0);
    }
    return result;
  }

  percentile(fraction: number): number {
    if (this.size === 0) {
      return 0;
    }
    const sorted = Array.from(this.values.subarray(0, this.size)).sort(
      (a, b) => a - b,
    );
    const index = Math.min(
      sorted.length - 1,
      Math.max(0, Math.floor((sorted.length - 1) * fraction)),
    );
    return sorted[index] ?? 0;
  }
}
