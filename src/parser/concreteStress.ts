// Required reinforcement and the Mohr-Coulomb stress of one stress state.
// Reinforcement follows Foster, Marti and Mojsilović, "Design of reinforced
// concrete solids using stress analysis", HERON 53(4): the least total ratio
// for which the concrete is left in compression in every direction.

/** `t` is a row-major symmetric 3x3, tension positive. NaN when no case is admissible. */
export function reinforcementRatios(t: number[], fy: number): [number, number, number] {
  const sx = t[0], sy = t[4], sz = t[8], xy = t[1], xz = t[2], yz = t[5];
  const det = (a: number, b: number, c: number) => a * b * c + 2 * xy * xz * yz - a * yz * yz - b * xz * xz - c * xy * xy;
  const admissible = (a: number, b: number, c: number): boolean => {
    const tol = 1e-6 * Math.max(1, Math.abs(sx), Math.abs(sy), Math.abs(sz), Math.abs(xy), Math.abs(xz), Math.abs(yz));
    return a + b + c <= tol && a * b + b * c + c * a - xy * xy - xz * xz - yz * yz >= -tol && det(a, b, c) <= tol;
  };
  // Already all compression: no steel.
  if (admissible(sx, sy, sz)) return [0, 0, 0];

  const cases: [number, number, number][] = [];
  const add = (x: number, y: number, z: number) => cases.push([x / fy, y / fy, z / fy]);
  // Steel in one direction: what makes the concrete determinant vanish.
  const full = det(sx, sy, sz);
  if (sx * sy - xy * xy !== 0) add(0, 0, full / (sx * sy - xy * xy));
  if (sx * sz - xz * xz !== 0) add(0, full / (sx * sz - xz * xz), 0);
  if (sy * sz - yz * yz !== 0) add(full / (sy * sz - yz * yz), 0, 0);
  // Steel in two directions, for each choice of the direction without.
  for (const s of [1, -1]) {
    if (sx !== 0) {
      const f = s * ((xz * xy) / sx - yz);
      add(0, sy - (xy * xy) / sx + f, sz - (xz * xz) / sx + f);
    }
    if (sy !== 0) {
      const f = s * ((yz * xy) / sy - xz);
      add(sx - (xy * xy) / sy + f, 0, sz - (yz * yz) / sy + f);
    }
    if (sz !== 0) {
      const f = s * ((xz * yz) / sz - xy);
      add(sx - (xz * xz) / sz + f, sy - (yz * yz) / sz + f, 0);
    }
  }
  // Steel in all three: a principal compression along a diagonal of the shears.
  for (const [a, b] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) {
    add(sx + a * xy + b * xz, sy + a * xy + a * b * yz, sz + b * xz + a * b * yz);
  }
  if (xy !== 0 && xz !== 0 && yz !== 0) add(sx - (xy * xz) / yz, sy - (xy * yz) / xz, sz - (xz * yz) / xy);

  let best: [number, number, number] = [NaN, NaN, NaN];
  let least = Infinity;
  for (const [x, y, z] of cases) {
    if (x < -1e-10 || y < -1e-10 || z < -1e-10 || !admissible(sx - x * fy, sy - y * fy, sz - z * fy)) continue;
    const sum = x + y + z;
    if (sum > 0 && sum < least) {
      least = sum;
      best = [Math.max(0, x), Math.max(0, y), Math.max(0, z)];
    }
  }
  return best;
}

/** How far past the Mohr-Coulomb line the state is; 0 inside it. `angle` in degrees. */
export function mohrCoulombStress(major: number, minor: number, cohesion: number, angle: number): number {
  const phi = (angle * Math.PI) / 180;
  return Math.max(0, major - minor + (major + minor) * Math.sin(phi) - 2 * cohesion * Math.cos(phi));
}
