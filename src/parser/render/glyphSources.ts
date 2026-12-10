// Glyph source shapes built in JS (roadmap item 12). The VTK C++ build's
// vtkCylinderSource has no Direction (its axis is fixed along +Y) and the
// build carries no vtkTransformPolyDataFilter, so the beam tube — a unit
// cylinder along +X — is generated here for the VTK-wasm backend. vtk.js keeps
// its own vtkCylinderSource({direction: [1, 0, 0]}); both describe the same
// shape: height 1 centred on the origin, radius 0.5, capped. The box and
// I-beam profile sources (roadmap item 59) follow the same split: vtk.js uses
// its own vtkCubeSource for the box and a polydata built from `unitIBeamX`
// for the I, the wasm backend builds both from the generators below.

import type { DisplayGeometry } from "./types";

export function unitCylinderX(resolution: number): DisplayGeometry {
  const n = Math.max(3, Math.floor(resolution));
  const points = new Float32Array(n * 2 * 3);
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n;
    const y = 0.5 * Math.cos(a);
    const z = 0.5 * Math.sin(a);
    points.set([-0.5, y, z], i * 3); // ring at x = -0.5: indices 0..n-1
    points.set([0.5, y, z], (n + i) * 3); // ring at x = +0.5: indices n..2n-1
  }
  const polys: number[] = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    // Side quad wound outward: -x ring i, -x ring j, +x ring j, +x ring i.
    polys.push(4, i, j, n + j, n + i);
  }
  // Caps, wound so their normals point along -x and +x.
  polys.push(n, ...Array.from({ length: n }, (_, k) => n - 1 - k));
  polys.push(n, ...Array.from({ length: n }, (_, k) => n + k));
  return { points, polys: Uint32Array.from(polys) };
}

/** A unit box along +X: x, y, z each span [-0.5, 0.5]. */
export function unitBoxX(): DisplayGeometry {
  const points = Float32Array.from([
    -0.5, -0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, -0.5, -0.5, 0.5, -0.5,
    -0.5, -0.5, 0.5, 0.5, -0.5, 0.5, 0.5, 0.5, 0.5, -0.5, 0.5, 0.5,
  ]);
  // Outward-wound: -x, +x, -y, +y, -z, +z.
  const polys = Uint32Array.from([
    4, 0, 3, 2, 1,
    4, 4, 5, 6, 7,
    4, 0, 1, 5, 4,
    4, 2, 3, 7, 6,
    4, 0, 4, 7, 3,
    4, 1, 2, 6, 5,
  ]);
  return { points, polys };
}

/**
 * A unit I-beam along +X: length 1 centred on the origin, height 1 (local y),
 * width 1 (local z), flange/web proportions fixed (flange 0.12 of the height,
 * web 0.10 of the width). Per-cell height and width ride the glyph scale
 * array; the proportions are a display convention, stated in the Beams panel.
 *
 * Built as one 12-vertex cross-section outline extruded to two rings. Winding
 * follows `unitCylinderX`: sides (ring0 k, ring0 k+1, ring1 k+1, ring1 k) face
 * outward, the -x cap lists the ring reversed and the +x cap forward.
 */
export function unitIBeamX(): DisplayGeometry {
  // (z, y) outline, starting at the top flange's outer corner.
  const outline: Array<[number, number]> = [
    [-0.5, 0.5], [0.5, 0.5], [0.5, 0.38], [0.05, 0.38],
    [0.05, -0.38], [0.5, -0.38], [0.5, -0.5], [-0.5, -0.5],
    [-0.5, -0.38], [-0.05, -0.38], [-0.05, 0.38], [-0.5, 0.38],
  ];
  const m = outline.length;
  const points = new Float32Array(m * 2 * 3);
  for (let i = 0; i < m; i++) {
    const [z, y] = outline[i];
    points.set([-0.5, y, z], i * 3);
    points.set([0.5, y, z], (m + i) * 3);
  }
  const polys: number[] = [];
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    polys.push(4, i, j, m + j, m + i);
  }
  polys.push(m, ...Array.from({ length: m }, (_, k) => m - 1 - k));
  polys.push(m, ...Array.from({ length: m }, (_, k) => m + k));
  return { points, polys: Uint32Array.from(polys) };
}
