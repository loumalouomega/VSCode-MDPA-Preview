/**
 * `Math.min(...a)` / `Math.max(...a)` without the spread. Spreading passes every
 * element as an argument, which overflows the call stack past roughly 120k
 * elements, so a mesh-sized array must not be spread. Same semantics: NaN
 * anywhere gives NaN, an empty array gives +Infinity / -Infinity. Zero imports,
 * so both runtimes can use it.
 */
export function minOf(a: ArrayLike<number>): number {
  let m = Infinity;
  for (let i = 0; i < a.length; i++) {
    const v = a[i];
    if (v !== v) return NaN;
    if (v < m || (v === 0 && m === 0 && Object.is(v, -0))) m = v;
  }
  return m;
}

export function maxOf(a: ArrayLike<number>): number {
  let m = -Infinity;
  for (let i = 0; i < a.length; i++) {
    const v = a[i];
    if (v !== v) return NaN;
    if (v > m || (v === 0 && m === 0 && Object.is(m, -0))) m = v;
  }
  return m;
}
