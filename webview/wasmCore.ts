/**
 * The Rust core in the webview (roadmap item 87, Phase 4). The pure TypeScript
 * geometry modules stay the oracle and the fallback: until the `--target web`
 * build has been fetched and compiled — or if the CSP, the fetch or the module
 * refuses, or a call traps — every wrapper below runs the TypeScript path.
 */

import initWasm, { initSync, WasmBeamDrawing, WasmBeamLocalAxes, WasmBeamStats, WasmDefaultBeamRadius, WasmDefaultSphereRadius, WasmDeformOutline, WasmDetectLattice, WasmDisplayBuilder, WasmExplode, WasmFeatureNormals, WasmFieldHistogram, WasmGeomMesh, WasmIsoExtractor, WasmLabelPicker, WasmMeshNormals, WasmPartMeasures, WasmShellCells, WasmShellSlab, WasmSphereStats, WasmSurfaceDefects, WasmThresholdCells } from "../src/parser/wasm/mdpa-core-web/mdpa_core";
import { beamDrawingKernel, beamLocalAxesKernel, beamStatsKernel, defaultBeamRadiusKernel, defaultSphereRadiusKernel, deformOutlineKernel, detectLatticeKernel, displayKernel, explodeKernel, featureNormalsKernel, fieldHistogramKernel, isoKernel, meshNormalsKernel, newGeomMesh, partMeasuresKernel, qualityKernel, shellCellsKernel, shellSlabKernel, sizeKernel, sphereStatsKernel, surfaceDefectsWith, thresholdCellsKernel } from "../src/parser/geomKernels";
import type { BeamDrawingCtor, BeamLocalAxesCtor, BeamStatsCtor, DefaultBeamRadiusCtor, DefaultSphereRadiusCtor, DefectsWalkerCtor, DeformOutlineCtor, DetectLatticeCtor, DisplayBuilderCtor, ExplodeCtor, FeatureNormalsCtor, FieldHistogramCtor, GeomMeshCtor, IsoExtractorCtor, MeshNormalsCtor, PartMeasuresCtor, ShellCellsCtor, ShellSlabCtor, SphereStatsCtor, ThresholdCellsCtor } from "../src/parser/geomKernels";
import { BuildDisplayGeometryOptions, Cell, FieldAttach, PreparedNodes, buildDisplayGeometry } from "../src/parser/render/displayGeometry";
import { BuiltDisplayGeometry } from "../src/parser/render/types";
import { FieldData, MdpaModel } from "../src/parser/types";
import { QualityReport, computeMeshQuality } from "../src/parser/meshQuality";
import { MeshSizeResult, computeMeshSize } from "../src/parser/meshSize";
import { SurfaceDefects, surfaceDefects } from "../src/parser/surfaceDefects";
import { IsoSurfaceResult, computeIsoSurface } from "../src/parser/isoSurface";
import { PickScreenLabelsOptions, ScreenLabelPick, TileRect, pickScreenLabels } from "../src/parser/render/labelLayout";
import { computeMeshNormals, type MeshNormals } from "../src/parser/meshNormals";
import { computePartMeasures, type MeasureOptions, type PartMeasures } from "../src/parser/partMeasures";
import { computeFieldHistogram as computeFieldHistogramWithKernel, computeFieldHistogramTs, type FieldHistogram } from "../src/parser/fieldHistogram";
import { thresholdCells as thresholdCellsWithKernel, thresholdCellsTs, type ThresholdResult, type ThresholdRule } from "../src/parser/thresholdCells";
import { sphereStats as sphereStatsWithKernel, sphereStatsTs, type SphereStats } from "../src/parser/sphereElements";
import { defaultSphereRadius as defaultSphereRadiusWithKernel, defaultSphereRadiusTs } from "../src/parser/sphereElements";
import { beamStats as beamStatsWithKernel, beamStatsTs, defaultBeamRadius as defaultBeamRadiusWithKernel, defaultBeamRadiusTs, type BeamStats } from "../src/parser/beamElements";
import { beamLocalAxes as beamLocalAxesWithKernel, beamLocalAxesTs, buildBeamDrawing as buildBeamDrawingWithKernel, buildBeamDrawingTs, type BeamAxesOptions, type BeamDrawing, type BeamDrawingOptions, type BeamLocalAxesResult } from "../src/parser/render/sections";
import { detectLattice as detectLatticeWithKernel, detectLatticeTs, type Lattice } from "../src/parser/render/imageLattice";
import { computeFeatureNormals as computeFeatureNormalsWithKernel, computeFeatureNormalsTs, type FeatureNormalsResult } from "../src/parser/render/featureNormals";
import { deformOutlineLines as deformOutlineLinesWithKernel, deformOutlineLinesTs, type DeformOutline, type DeformOutlineOptions } from "../src/parser/render/deformOutline";
import { explodeExpand as explodeExpandWithKernel, explodeExpandTs, type ExplodeResult, type ExplodeSpec } from "../src/parser/render/explodeDisplay";
import { shellCells as shellCellsWithKernel, shellCellsTs, type ShellCell } from "../src/parser/render/sections";
import { buildShellSlab as buildShellSlabWithKernel, buildShellSlabTs, type CoordOf as ShellSlabCoordOf, type SlabOptions } from "../src/parser/render/shellSlab";
import type { DisplayGeometry } from "../src/parser/render/types";
import type { FieldComponent } from "../src/parser/fieldScalars";

void initWasm; // default export is the async initializer we deliberately do not use

let ready = false;
let retired = false;

export function wasmCoreActive(): boolean {
  return ready && !retired;
}

export async function initWasmCore(baseUri: string | undefined): Promise<void> {
  if (!baseUri || ready || typeof WebAssembly === "undefined") return;
  try {
    const res = await fetch(`${baseUri}/mdpa_core_bg.wasm`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    initSync({ module: await res.arrayBuffer() });
    ready = true;
  } catch (err) {
    console.warn("[mdpa-core] webview WASM unavailable, using TypeScript:", err instanceof Error ? err.message : err);
  }
}

function guarded<T>(run: () => T, fallback: () => T): T {
  if (!wasmCoreActive()) return fallback();
  try {
    return run();
  } catch (err) {
    // A trapped instance's allocator is not trustworthy: stop using it.
    retired = true;
    console.warn("[mdpa-core] WASM fault, using TypeScript from now on:", err instanceof Error ? err.message : err);
    return fallback();
  }
}

export function computeMeshQualityW(model: MdpaModel): QualityReport {
  return guarded(
    () => {
      const mesh = newGeomMesh(WasmGeomMesh as unknown as GeomMeshCtor, model);
      try {
        return computeMeshQuality(model, qualityKernel(mesh));
      } finally {
        mesh.free();
      }
    },
    () => computeMeshQuality(model)
  );
}

export function computeMeshSizeW(model: MdpaModel): MeshSizeResult {
  return guarded(
    () => {
      const mesh = newGeomMesh(WasmGeomMesh as unknown as GeomMeshCtor, model);
      try {
        return computeMeshSize(model, sizeKernel(mesh));
      } finally {
        mesh.free();
      }
    },
    () => computeMeshSize(model)
  );
}

export function computeIsoSurfaceW(model: MdpaModel, field: FieldData, isoValue: number): IsoSurfaceResult {
  return guarded(
    () => computeIsoSurface(model, field, isoValue, isoKernel(WasmIsoExtractor as unknown as IsoExtractorCtor)),
    () => computeIsoSurface(model, field, isoValue)
  );
}

export function buildDisplayGeometryW(
  prep: PreparedNodes,
  cells: Cell[],
  attach?: FieldAttach,
  opts?: BuildDisplayGeometryOptions
): BuiltDisplayGeometry | null {
  return guarded(
    () =>
      buildDisplayGeometry(
        prep,
        cells,
        attach,
        opts,
        displayKernel(WasmDisplayBuilder as unknown as DisplayBuilderCtor)
      ),
    () => buildDisplayGeometry(prep, cells, attach, opts)
  );
}

export function surfaceDefectsW(model: MdpaModel): SurfaceDefects {
  return guarded(
    () => surfaceDefectsWith(WasmSurfaceDefects as unknown as DefectsWalkerCtor, model),
    () => surfaceDefects(model)
  );
}


/** Wasm-backed projection/occlusion/declutter for one fixed point array (roadmap item 60). */
export interface ScreenLabelPickerW {
  pick(matrix: ArrayLike<number>, tile: TileRect, o: PickScreenLabelsOptions): { picked: ScreenLabelPick[]; occluded: number };
  free(): void;
}

/** Feeds point chunks into a Rust label picker while the centroid build runs. */
export interface ScreenLabelPickerStreamW {
  /** Appends points [startPoint, endPoint) of `xyz`; false when the WASM handle failed and was freed. */
  append(xyz: Float32Array, startPoint: number, endPoint: number): boolean;
  finish(points: Float32Array): ScreenLabelPickerW;
  cancel(): void;
}

type WasmLabelPickerInstance = InstanceType<typeof WasmLabelPicker>;

function wrapScreenLabelPicker(handle: WasmLabelPickerInstance, points: Float32Array, release: () => void): ScreenLabelPickerW {
  let freed = false;
  return {
    pick(matrix, tile, o) {
      const d = o.depth;
      // The Rust kernel compares raw RGBA texels; if a backend ever supplies
      // only a decoded Float32Array depth map, keep the TypeScript oracle.
      if (freed || retired || (d?.depth && !d.texels)) return pickScreenLabels(matrix, points, tile, o);
      try {
        const mat = matrix instanceof Float64Array ? matrix : Array.from(matrix as ArrayLike<number>);
        const res = handle.pick(
          mat,
          tile.left,
          tile.top,
          tile.width,
          tile.height,
          o.maxLabels,
          o.cell,
          !!o.nearestFirst,
          d?.texels ?? new Uint8Array(0),
          d?.width ?? 0,
          d?.height ?? 0,
          d?.scale ?? 1,
          d?.canvasCssHeight ?? 0,
          d?.eps ?? 0
        );
        try {
          const indices = res.indices();
          const xs = res.xs();
          const ys = res.ys();
          const picked: ScreenLabelPick[] = new Array(indices.length);
          for (let i = 0; i < indices.length; i++) picked[i] = { index: indices[i], x: xs[i], y: ys[i] };
          return { picked, occluded: res.occluded() };
        } finally {
          res.free();
        }
      } catch (err) {
        retired = true;
        release();
        freed = true;
        console.warn("[mdpa-core] label picker fault, using TypeScript from now on:", err instanceof Error ? err.message : err);
        return pickScreenLabels(matrix, points, tile, o);
      }
    },
    free() {
      if (freed) return;
      freed = true;
      release();
    },
  };
}

/**
 * Creates a Rust picker that holds the xyz triples once, so a camera move
 * over a million cells scans them in one bulk call with no per-point JS work.
 * Returns null when the WASM core is unavailable or lacks the picker.
 */
export function createScreenLabelPickerW(points: Float32Array): ScreenLabelPickerW | null {
  if (!wasmCoreActive() || !WasmLabelPicker) return null;
  try {
    const handle = new WasmLabelPicker(points);
    let released = false;
    return wrapScreenLabelPicker(handle, points, () => {
      if (released) return;
      released = true;
      try { handle.free(); } catch { /* already released with the instance */ }
    });
  } catch (err) {
    console.warn("[mdpa-core] label picker unavailable, using TypeScript:", err instanceof Error ? err.message : err);
    return null;
  }
}

/**
 * Reserves the WASM point buffer and appends chunks as centroids are built, so
 * no single label frame copies the whole million-cell coordinate array.
 */
export function createScreenLabelPickerStreamW(totalValues: number): ScreenLabelPickerStreamW | null {
  if (!wasmCoreActive() || typeof WasmLabelPicker?.withCapacity !== "function") return null;
  try {
    const handle = WasmLabelPicker.withCapacity(totalValues);
    let closed = false;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      try { handle.free(); } catch { /* already released with the instance */ }
    };
    return {
      append(xyz, startPoint, endPoint) {
        if (closed || retired) return false;
        try {
          if (endPoint > startPoint) handle.appendPoints(xyz.subarray(startPoint * 3, endPoint * 3));
          return true;
        } catch (err) {
          retired = true;
          closed = true;
          release();
          console.warn("[mdpa-core] label picker append fault, using TypeScript from now on:", err instanceof Error ? err.message : err);
          return false;
        }
      },
      finish(points) {
        if (closed) {
          // Should not happen; the caller only finishes an open stream. Return a
          // safe wrapper whose first pick falls back to the TypeScript oracle.
          return wrapScreenLabelPicker(handle, points, () => {});
        }
        closed = true;
        return wrapScreenLabelPicker(handle, points, release);
      },
      cancel() {
        if (closed) return;
        closed = true;
        release();
      },
    };
  } catch (err) {
    console.warn("[mdpa-core] label picker stream unavailable, using TypeScript:", err instanceof Error ? err.message : err);
    return null;
  }
}

export function computeMeshNormalsW(model: MdpaModel): MeshNormals {
  return guarded(
    () => computeMeshNormals(model, meshNormalsKernel(WasmMeshNormals as unknown as MeshNormalsCtor)),
    () => computeMeshNormals(model)
  );
}

export function computePartMeasuresW(model: MdpaModel, options: MeasureOptions = {}): PartMeasures {
  return guarded(
    () => computePartMeasures(model, options, partMeasuresKernel(WasmPartMeasures as unknown as PartMeasuresCtor)),
    () => computePartMeasures(model, options)
  );
}

export function computeFieldHistogramW(
  field: FieldData,
  component: FieldComponent = "mag",
  bins = 40
): FieldHistogram {
  return guarded(
    () =>
      computeFieldHistogramWithKernel(
        field,
        component,
        bins,
        fieldHistogramKernel(WasmFieldHistogram as unknown as FieldHistogramCtor)
      ),
    () => computeFieldHistogramTs(field, component, bins)
  );
}

export function thresholdCellsW(
  model: MdpaModel,
  field: FieldData,
  component: FieldComponent,
  range: [number, number],
  rule: ThresholdRule = "all"
): ThresholdResult {
  return guarded(
    () =>
      thresholdCellsWithKernel(
        model,
        field,
        component,
        range,
        rule,
        thresholdCellsKernel(WasmThresholdCells as unknown as ThresholdCellsCtor)
      ),
    () => thresholdCellsTs(model, field, component, range, rule)
  );
}

export function sphereStatsW(model: MdpaModel): SphereStats {
  return guarded(
    () =>
      sphereStatsWithKernel(
        model,
        sphereStatsKernel(WasmSphereStats as unknown as SphereStatsCtor)
      ),
    () => sphereStatsTs(model)
  );
}

export function defaultSphereRadiusW(model: MdpaModel): number {
  return guarded(
    () =>
      defaultSphereRadiusWithKernel(
        model,
        defaultSphereRadiusKernel(
          WasmDefaultSphereRadius as unknown as DefaultSphereRadiusCtor
        )
      ),
    () => defaultSphereRadiusTs(model)
  );
}

export function beamStatsW(model: MdpaModel): BeamStats {
  return guarded(
    () =>
      beamStatsWithKernel(
        model,
        beamStatsKernel(WasmBeamStats as unknown as BeamStatsCtor)
      ),
    () => beamStatsTs(model)
  );
}

export function defaultBeamRadiusW(model: MdpaModel): number {
  return guarded(
    () =>
      defaultBeamRadiusWithKernel(
        model,
        defaultBeamRadiusKernel(
          WasmDefaultBeamRadius as unknown as DefaultBeamRadiusCtor
        )
      ),
    () => defaultBeamRadiusTs(model)
  );
}

export function buildBeamDrawingW(
  model: MdpaModel,
  opts: BeamDrawingOptions = {}
): BeamDrawing {
  return guarded(
    () =>
      buildBeamDrawingWithKernel(
        model,
        opts,
        beamDrawingKernel(WasmBeamDrawing as unknown as BeamDrawingCtor)
      ),
    () => buildBeamDrawingTs(model, opts)
  );
}

export function beamLocalAxesW(
  model: MdpaModel,
  opts: BeamAxesOptions = {}
): BeamLocalAxesResult {
  return guarded(
    () =>
      beamLocalAxesWithKernel(
        model,
        opts,
        beamLocalAxesKernel(WasmBeamLocalAxes as unknown as BeamLocalAxesCtor)
      ),
    () => beamLocalAxesTs(model, opts)
  );
}

export function detectLatticeW(
  model: MdpaModel,
  maxPoints = 64_000_000
): Lattice | undefined {
  return guarded(
    () =>
      detectLatticeWithKernel(
        model,
        maxPoints,
        detectLatticeKernel(WasmDetectLattice as unknown as DetectLatticeCtor)
      ),
    () => detectLatticeTs(model, maxPoints)
  );
}

export function computeFeatureNormalsW(
  points: Float32Array,
  polys: Uint32Array,
  featureDeg: number
): FeatureNormalsResult {
  return guarded(
    () =>
      computeFeatureNormalsWithKernel(
        points,
        polys,
        featureDeg,
        featureNormalsKernel(WasmFeatureNormals as unknown as FeatureNormalsCtor)
      ),
    () => computeFeatureNormalsTs(points, polys, featureDeg)
  );
}

export function shellCellsW(model: MdpaModel): { cells: ShellCell[]; skipped: number } {
  return guarded(
    () =>
      shellCellsWithKernel(
        model,
        shellCellsKernel(WasmShellCells as unknown as ShellCellsCtor)
      ),
    () => shellCellsTs(model)
  );
}

export function buildShellSlabW(
  cells: readonly ShellCell[],
  fallbackCoordOf: ShellSlabCoordOf,
  opts: SlabOptions = {}
): { geometry: DisplayGeometry; skipped: number } {
  return guarded(
    () =>
      buildShellSlabWithKernel(
        cells,
        fallbackCoordOf,
        opts,
        shellSlabKernel(WasmShellSlab as unknown as ShellSlabCtor)
      ),
    () => buildShellSlabTs(cells, fallbackCoordOf, opts)
  );
}

export function deformOutlineLinesW(
  cells: readonly Cell[],
  prep: PreparedNodes,
  opts: DeformOutlineOptions = {}
): DeformOutline {
  return guarded(
    () =>
      deformOutlineLinesWithKernel(
        cells,
        prep,
        opts,
        deformOutlineKernel(WasmDeformOutline as unknown as DeformOutlineCtor)
      ),
    () => deformOutlineLinesTs(cells, prep, opts)
  );
}

export function explodeExpandW(model: MdpaModel, spec: ExplodeSpec): ExplodeResult {
  return guarded(
    () =>
      explodeExpandWithKernel(
        model,
        spec,
        explodeKernel(WasmExplode as unknown as ExplodeCtor)
      ),
    () => explodeExpandTs(model, spec)
  );
}
