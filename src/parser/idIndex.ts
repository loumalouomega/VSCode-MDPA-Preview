/**
 * Id -> row lookup for mesh ids.
 *
 * Kratos ids are almost always 1..N in some order, where a flat table answers in
 * a fraction of what a `Map` costs to build and to read. Sparse or negative ids
 * fall back to a `Map`. A repeated id keeps its last row, as `Map.set` in order does.
 *
 * Pure module: no imports. The Rust core's `NodeIndex` applies the same rule.
 */
export interface IdIndex {
  get(id: number): number | undefined;
  has(id: number): boolean;
}

class DenseIndex implements IdIndex {
  constructor(private readonly min: number, private readonly table: Int32Array) {}

  get(id: number): number | undefined {
    // An id outside the table, or not an integer, reads `undefined`.
    const row = this.table[id - this.min];
    return row === undefined || row < 0 ? undefined : row;
  }

  has(id: number): boolean {
    return this.get(id) !== undefined;
  }
}

export function idIndex(ids: ArrayLike<number>, count = ids.length): IdIndex {
  let min = Infinity;
  let max = -Infinity;
  let integral = true;
  for (let i = 0; i < count; i++) {
    const id = ids[i];
    if (id < min) min = id;
    if (id > max) max = id;
    if (!Number.isInteger(id)) integral = false;
  }
  const span = max - min + 1;
  if (count > 0 && integral && span <= count * 2 + 16) {
    const table = new Int32Array(span).fill(-1);
    for (let i = 0; i < count; i++) table[ids[i] - min] = i;
    return new DenseIndex(min, table);
  }
  const map = new Map<number, number>();
  for (let i = 0; i < count; i++) map.set(ids[i], i);
  return map;
}
