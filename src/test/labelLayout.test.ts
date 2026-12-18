import { test } from "node:test";
import assert from "node:assert/strict";
import { layoutLabels, occludedPoints, projectPoints } from "../parser/render/labelLayout";

// Orthographic-like identity: clip = (x, y, z, 1).
const ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const tile = { left: 100, top: 50, width: 200, height: 100 };

test("centre, corners and orientation (y up in NDC = smaller top)", () => {
  const p = projectPoints(ID, new Float32Array([0, 0, 0, -1, 1, 0, 1, -1, 0]), tile);
  assert.deepEqual([p.x[0], p.y[0]], [200, 100]);
  assert.deepEqual([p.x[1], p.y[1]], [100, 50]);
  assert.deepEqual([p.x[2], p.y[2]], [300, 150]);
  assert.deepEqual([...p.inside], [1, 1, 1]);
});
test("outside the frustum or behind the camera is not inside", () => {
  const persp = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0]; // w = z
  const p = projectPoints(persp, new Float32Array([0, 0, 1, 0, 0, -1, 5, 0, 1]), tile);
  assert.deepEqual([...p.inside], [1, 0, 0]);
});
test("declutter keeps the first point per grid cell and honours the cap", () => {
  const pts = new Float32Array([0, 0, 0, 0.001, 0, 0, 0.5, 0.5, 0, -0.5, -0.5, 0]);
  const p = projectPoints(ID, pts, tile);
  assert.deepEqual(layoutLabels(p, tile, { maxLabels: 10, cell: 10 }), [0, 2, 3]);
  assert.deepEqual(layoutLabels(p, tile, { maxLabels: 2, cell: 10 }), [0, 2]);
});
test("hidden points are skipped", () => {
  const p = projectPoints(ID, new Float32Array([0, 0, 0, 0.5, 0.5, 0]), tile);
  assert.deepEqual(layoutLabels(p, tile, { maxLabels: 5, cell: 5, hidden: Uint8Array.from([1, 0]) }), [1]);
});
test("occlusion compares NDC depth with the snapshot", () => {
  const p = projectPoints(ID, new Float32Array([0, 0, 0.5]), { left: 0, top: 0, width: 4, height: 4 });
  const depth = new Float32Array(16).fill(0.2); // something nearer everywhere
  assert.deepEqual([...occludedPoints(p, depth, 4, 4, 1, 4, 1e-3)], [1]);
  depth.fill(0.9);
  assert.deepEqual([...occludedPoints(p, depth, 4, 4, 1, 4, 1e-3)], [0]);
});
test("nearestFirst keeps the point closest to the camera in each square", () => {
  // Same pixel, depths 0.5 (far) then -0.5 (near): index 1 must win.
  const p = projectPoints(ID, new Float32Array([0, 0, 0.5, 0.001, 0, -0.5, 0.5, 0.5, 0]), tile);
  assert.deepEqual(layoutLabels(p, tile, { maxLabels: 10, cell: 10, nearestFirst: true }).sort(), [1, 2]);
  assert.deepEqual(layoutLabels(p, tile, { maxLabels: 10, cell: 10 }), [0, 2]);
});

import { createScreenLabelPickSession, pickScreenLabels, projectSinglePoint } from "../parser/render/labelLayout";

test("fused pickScreenLabels matches project -> occlude -> declutter with and without depth", () => {
  // Deterministic points covering inside, behind-camera, outside-frustum and depth-hidden cases.
  const n = 400;
  const pts = new Float32Array(n * 3);
  let seed = 1234567;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < n; i++) {
    pts[i * 3] = (rnd() - 0.5) * 5;
    pts[i * 3 + 1] = (rnd() - 0.5) * 5;
    pts[i * 3 + 2] = (rnd() - 0.5) * 5;
  }
  // A perspective matrix (w = z + 3) and an identity-like matrix with points near z = 0.
  const mats = [
    [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 1, 3],
    [0.5, 0, 0, 0, 0, 0.5, 0, 0, 0, 0, 0.5, 0, 0, 0, 0, 1],
  ];
  const tile = { left: 10, top: 20, width: 400, height: 300 };
  // A depth buffer with a few nearer patches so occlusion actually rejects points.
  const dw = 400, dh = 300;
  const depth = new Float32Array(dw * dh).fill(0.95);
  for (let i = 0; i < 3000; i++) depth[(i * 37) % depth.length] = -0.5;
  for (const matrix of mats) {
    for (const nearestFirst of [false, true]) {
      for (const useDepth of [false, true]) {
        const base = projectPoints(matrix, pts, tile);
        const hidden = useDepth ? occludedPoints(base, depth, dw, dh, 1, 300, 1e-3) : undefined;
        const expected = layoutLabels(base, tile, { maxLabels: 60, cell: 18, hidden, nearestFirst });
        const fused = pickScreenLabels(matrix, pts, tile, {
          maxLabels: 60,
          cell: 18,
          nearestFirst,
          ...(useDepth ? { depth: { depth, width: dw, height: dh, scale: 1, canvasCssHeight: 300, eps: 1e-3 } } : {}),
        });
        assert.deepEqual(fused.picked.map((p) => p.index), expected, `nearest=${nearestFirst} depth=${useDepth}`);
        for (const p of fused.picked) {
          assert.ok(Math.abs(p.x - base.x[p.index]) < 1e-4 && Math.abs(p.y - base.y[p.index]) < 1e-4);
        }
        if (useDepth) {
          const hiddenCount = [...hidden!].reduce((a, b) => a + b, 0);
          // The fused pass counts the hidden points it actually tests: the
          // nearest-first branch skips a farther point once a visible candidate
          // already wins its grid square.
          assert.ok(fused.occluded <= hiddenCount);
          if (!nearestFirst && expected.length === 60) assert.ok(fused.occluded > 0 || hiddenCount === 0);
        }
      }
    }
  }
  // Raw RGBA texels (vtk.js depth readback) must agree with a decoded depth map.
  const texels = new Uint8Array(dw * dh * 4);
  for (let i = 0; i < depth.length; i++) {
    const code = Math.round(((depth[i] + 1) / 2) * 65535);
    texels[i * 4] = code >> 8;
    texels[i * 4 + 1] = code & 255;
  }
  for (const nearestFirst of [false, true]) {
    const decoded = pickScreenLabels(mats[0], pts, tile, {
      maxLabels: 60,
      cell: 18,
      nearestFirst,
      depth: { depth, width: dw, height: dh, scale: 1, canvasCssHeight: 300, eps: 1e-3 },
    });
    const encoded = pickScreenLabels(mats[0], pts, tile, {
      maxLabels: 60,
      cell: 18,
      nearestFirst,
      depth: { texels, width: dw, height: dh, scale: 1, canvasCssHeight: 300, eps: 1e-3 },
    });
    assert.deepEqual(encoded.picked.map((p) => p.index), decoded.picked.map((p) => p.index));
    assert.equal(encoded.occluded, decoded.occluded);
  }
  const one = projectSinglePoint(mats[0], pts, 7, tile);
  const all = projectPoints(mats[0], pts, tile);
  assert.ok(Math.abs(one.x - all.x[7]) < 1e-5 && Math.abs(one.y - all.y[7]) < 1e-5 && one.inside === !!all.inside[7]);
});

test("incremental label pick session matches the one-shot pass at any step size", () => {
  const n = 900;
  const pts = new Float32Array(n * 3);
  let seed = 424242;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < n * 3; i++) pts[i] = (rnd() - 0.5) * 5;
  const matrix = [0.6, 0.2, 0, 0, -0.2, 0.6, 0, 0, 0, 0, 0.4, 0, 0.1, -0.2, 0.4, 3];
  const tile = { left: 5, top: 7, width: 320, height: 240 };
  const depth = new Float32Array(320 * 240).fill(0.9);
  for (let i = 0; i < 500; i++) depth[(i * 53) % depth.length] = -0.3;
  for (const nearestFirst of [false, true]) {
    for (const useDepth of [false, true]) {
      const opts = {
        maxLabels: 40,
        cell: 14,
        nearestFirst,
        ...(useDepth ? { depth: { depth, width: 320, height: 240, scale: 1, canvasCssHeight: 240, eps: 1e-3 } } : {}),
      };
      const expected = pickScreenLabels(matrix, pts, tile, opts);
      for (const chunk of [1, 7, 64, 1000]) {
        const session = createScreenLabelPickSession(matrix, pts, tile, opts);
        let guard = 0;
        while (!session.step(chunk)) {
          if (++guard > n + 5) assert.fail("chunked session never completed");
        }
        const got = session.result();
        assert.deepEqual(got.picked, expected.picked, `nearest=${nearestFirst} depth=${useDepth} chunk=${chunk}`);
        assert.equal(got.occluded, expected.occluded);
      }
    }
  }
});

import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

test("WASM label picker matches the TypeScript oracle on projected, occluded and nearest-first picks", { skip: !(isMdpaWasmAvailable() && loadMdpaWasm()?.WasmLabelPicker) }, () => {
  const Ctor = loadMdpaWasm()!.WasmLabelPicker!;
  const n = 1200;
  const pts = new Float32Array(n * 3);
  let seed = 987654321;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < n * 3; i++) pts[i] = (rnd() - 0.5) * 6;
  const matrix = [0.7, 0.1, 0, 0, -0.1, 0.7, 0, 0, 0, 0, 0.5, 0, 0.2, -0.1, 0.5, 4];
  const tile = { left: 12, top: 18, width: 640, height: 480 };
  const W = 640, H = 480;
  const texels = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    const code = ((i * 2654435761) >>> 0) % 65536;
    texels[i * 4] = code >> 8;
    texels[i * 4 + 1] = code & 255;
  }
  const picker = new Ctor(pts);
  try {
    for (const nearestFirst of [false, true]) {
      for (const depth of [false, true]) {
        const opts = {
          maxLabels: 90,
          cell: 16,
          nearestFirst,
          ...(depth ? { depth: { texels, width: W, height: H, scale: 1, canvasCssHeight: H, eps: 2e-3 } } : {}),
        };
        const expected = pickScreenLabels(matrix, pts, tile, opts);
        const res = picker.pick(
          Float64Array.from(matrix),
          tile.left,
          tile.top,
          tile.width,
          tile.height,
          opts.maxLabels,
          opts.cell,
          nearestFirst,
          depth ? texels : new Uint8Array(0),
          depth ? W : 0,
          depth ? H : 0,
          1,
          H,
          2e-3
        );
        try {
          const indices = res.indices();
          const xs = res.xs();
          const ys = res.ys();
          assert.deepEqual([...indices], expected.picked.map((p) => p.index), `nearest=${nearestFirst} depth=${depth}`);
          for (let i = 0; i < indices.length; i++) {
            assert.ok(Math.abs(xs[i] - expected.picked[i].x) < 1e-3 && Math.abs(ys[i] - expected.picked[i].y) < 1e-3);
          }
          assert.equal(res.occluded(), expected.occluded);
        } finally {
          res.free();
        }
      }
    }
  } finally {
    picker.free();
  }
  // Incremental mode (withCapacity + appendPoints) feeds centroid chunks while
  // a large mesh builds and must produce the same pick as the one-shot picker.
  const streamed = Ctor.withCapacity(pts.length);
  try {
    for (let start = 0; start < pts.length; start += 777) {
      streamed.appendPoints(pts.subarray(start, Math.min(pts.length, start + 777)));
    }
    const streamRes = streamed.pick(Float64Array.from(matrix), tile.left, tile.top, tile.width, tile.height, 90, 16, true, new Uint8Array(0), 0, 0, 1, H, 2e-3);
    try {
      const expected = pickScreenLabels(matrix, pts, tile, { maxLabels: 90, cell: 16, nearestFirst: true });
      assert.deepEqual([...streamRes.indices()], expected.picked.map((p) => p.index));
      assert.equal(streamRes.occluded(), expected.occluded);
    } finally {
      streamRes.free();
    }
  } finally {
    streamed.free();
  }
});
