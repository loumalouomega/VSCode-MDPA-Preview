/**
 * Append-only numeric buffers over typed arrays.
 *
 * A mesh reader stages millions of numbers whose final count it does not know.
 * A plain `number[]` boxes doubles, grows one push at a time and is then copied
 * into a typed array anyway; these grow by doubling and append in bulk.
 *
 * Pure module: no imports.
 */

type Backing = Float64Array | Int32Array;

class GrowBuffer<T extends Backing> {
  length = 0;

  constructor(private data: T, private readonly make: (n: number) => T) {}

  private reserve(extra: number): void {
    const need = this.length + extra;
    if (need <= this.data.length) return;
    const next = this.make(Math.max(need, this.data.length * 2));
    next.set(this.data.subarray(0, this.length));
    this.data = next;
  }

  push(value: number): void {
    if (this.length === this.data.length) this.reserve(1);
    this.data[this.length++] = value;
  }

  append(values: ArrayLike<number>): void {
    this.reserve(values.length);
    this.data.set(values, this.length);
    this.length += values.length;
  }

  /** Appends `values[start..end)`, each plus `shift`. */
  appendShifted(values: ArrayLike<number>, start: number, end: number, shift: number): void {
    if (!(end > start)) return;
    this.reserve(end - start);
    const { data } = this;
    let at = this.length;
    for (let i = start; i < end; i++) data[at++] = values[i] + shift;
    this.length = at;
  }

  get(i: number): number | undefined {
    return i < this.length ? this.data[i] : undefined;
  }

  /** The values so far, without a copy: valid until the next append. */
  view(): T {
    return this.data.subarray(0, this.length) as T;
  }

  /** An exactly sized copy that owns its memory. */
  toArray(): T {
    return this.data.slice(0, this.length) as T;
  }
}

export type Float64Buffer = GrowBuffer<Float64Array>;
export type Int32Buffer = GrowBuffer<Int32Array>;

export function float64Buffer(capacity = 64): Float64Buffer {
  return new GrowBuffer(new Float64Array(capacity), (n) => new Float64Array(n));
}

export function int32Buffer(capacity = 64): Int32Buffer {
  return new GrowBuffer(new Int32Array(capacity), (n) => new Int32Array(n));
}
