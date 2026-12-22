import { ViewMarker } from "../orientationMarker";
import { validateRenderCapture } from "../captureLimits";
// The VTK-wasm implementation of the renderer boundary (webview/render/backend.ts),
// roadmap item 12. Default renderer (`kratos.preview.renderer: "vtkwasm"`), with
// vtk.js retained as the legacy fallback.
//
// It talks to the NATIVE VTK session the pinned build exports
// (Module.vtkStandaloneSession: create / invoke / invokeAsync / destroy)
// rather than @kitware/vtk-wasm's Proxy layer — no method table, no Proxy
// allocation per call, and every convention below was measured against the
// pinned build in the Phase 0 gates (doc/vtk-wasm-migration.md):
//
// - Object arguments are `{Id}`. A flag must match its C++ parameter type
//   exactly: `vtkTypeBool`/int takes 0/1 and rejects a JS boolean, a real C++
//   `bool` takes only a JS boolean ("No suitable overload" otherwise), so
//   `call` encodes by VTK_WASM_BOOL_PARAM_METHODS.
// - An unknown method answers `null` and logs `ERR|…`; it never throws. Every
//   method used here is listed in src/parser/render/vtkWasmApiUsage.ts and the
//   asset build fails if the pinned binary lacks one.
// - A getter that returns a VTK object registers it with the session, and the
//   registration outlives the owner, so each such id is destroyed explicitly.
// - Typed arrays enter through `_malloc` + `HEAPU8.set` + `SetArray(ptr, n, 0)`
//   (VTK takes ownership and frees them), cells through
//   `vtkCellArray::SetData(offsets, connectivity)`.
// - A synchronous `invoke(rw, "Render")` never suspended on the WebGL path
//   (G0.7), and the drawing buffer is valid until the task yields, so capture
//   is render-then-copy in one task.
//
// What vtk.js provided and the C++ build does not is rebuilt in JS on top:
// the mouse camera control (cameraMath.ts transcribes vtk.js's manipulators),
// the shared orientation marker (orientationMarker.ts), and the beam cylinder along +X (glyphSources.ts).

import type { PaneViewport } from "../../../src/parser/paneLayout";
import type { ScalarBarOrientation } from "../../../src/parser/paneView";
import { legacyToOffsets } from "../../../src/parser/render/cellArrays";
import { computeFeatureNormalsW as computeFeatureNormals } from "../../wasmCore";
import { unitBoxX, unitCylinderX, unitIBeamX } from "../../../src/parser/render/glyphSources";
import type { TileRect } from "../../../src/parser/render/labelLayout";
import type { LightPlacement } from "../../../src/parser/render/lightMode";
import { VTK_WASM_BOOL_PARAM_METHODS } from "../../../src/parser/render/vtkWasmApiUsage";
import {
  WheelNormalizer,
  clippingRangeForBounds,
  resetCameraToBounds,
  scrollZoom,
  trackballPan,
  trackballRotate,
  zoomDrag,
  zoomDragScale,
  type CameraLens,
  type CameraPose,
} from "../../../src/parser/render/cameraMath";
import type {
  BackendCaps,
  Bounds6,
  CoincidentOffset,
  DisplayGeometry,
  GlyphSet,
  GridAxes,
  OrientationMarker,
  PickHit,
  RegionPick,
  PropStyle,
  RCamera,
  RGB,
  RGeometry,
  RPlane,
  RPlaneWidget,
  RProp,
  RView,
  RVolume,
  RenderBackend,
  ScalarBar,
  ScalarColoring,
  Vec3,
  VolumeLattice,
} from "../backend";
import { STICK_SHADER } from "../../../src/parser/render/stickShader";
import { decodeIdImage } from "../../../src/parser/render/hardwareSelection";
import { createWasmVolume } from "./volume";
import { createWasmPlaneWidget, type WasmWidgetPointerTarget } from "./widgets";

// --- The native session ------------------------------------------------------

interface NativeSession {
  create(cls: string): number;
  invoke(id: number, method: string, args: unknown[]): any;
  invokeAsync(id: number, method: string, args: unknown[]): Promise<any>;
  destroy(id: number): void;
  delete?(): void;
}

const UNINITIALIZED_BOUNDS: Bounds6 = [1, -1, 1, -1, 1, -1];
const LIGHT_THEMES = new Set(["light", "scientific"]);

function toNumbers(v: unknown): number[] {
  if (v == null) return [];
  if (Array.isArray(v)) return v.map(Number);
  if (ArrayBuffer.isView(v)) return Array.from(v as unknown as ArrayLike<number>, Number);
  if (typeof v === "object") return Object.values(v as Record<string, unknown>).map(Number);
  return [Number(v)];
}
const vec3 = (v: unknown): Vec3 => {
  const n = toNumbers(v);
  return [n[0] ?? 0, n[1] ?? 0, n[2] ?? 0];
};
const boundsOk = (b: number[]): boolean => b.length === 6 && b[0] <= b[1] && b[2] <= b[3] && b[4] <= b[5];

/**
 * Owns every session id the backend creates or receives from a getter, so a
 * disposed backend leaves nothing registered and a released object is never
 * destroyed twice.
 */
class Vtk {
  private readonly live = new Set<number>();
  private readonly errors: string[] = [];

  constructor(
    readonly M: any,
    readonly S: NativeSession,
    private readonly logged: () => string[]
  ) {}

  create(cls: string): number {
    const id = this.S.create(cls);
    if (!id) throw new Error(`VTK-wasm: cannot create ${cls}`);
    this.live.add(id);
    return id;
  }

  /**
   * Invoke synchronously. Flags are encoded per the invoker's rule: a JS
   * boolean for the methods whose parameter is a C++ `bool`, an integer for
   * every other flag (vtkTypeBool) — either mismatch is silently ignored.
   */
  call(id: number, method: string, ...args: unknown[]): any {
    const asBool = VTK_WASM_BOOL_PARAM_METHODS.has(method);
    return this.S.invoke(
      id,
      method,
      args.map((a) => (typeof a === "boolean" ? (asBool ? a : a ? 1 : 0) : asBool && typeof a === "number" ? a !== 0 : a))
    );
  }

  ref(id: number): { Id: number } {
    return { Id: id };
  }

  /** A getter's object: tracked so it is released, returned as an id. */
  child(id: number, method: string, ...args: unknown[]): number {
    const st = this.call(id, method, ...args);
    const cid = st && typeof st === "object" && "Id" in st ? Number(st.Id) : 0;
    if (!cid) throw new Error(`VTK-wasm: ${method} returned no object`);
    this.live.add(cid);
    return cid;
  }

  free(id: number | undefined): void {
    if (!id || !this.live.has(id)) return;
    this.live.delete(id);
    this.S.destroy(id);
  }

  /** Copies a typed array into the wasm heap as a VTK data array the object then owns. */
  upload(ta: Float32Array | Int32Array | Uint8Array, nComp: number, name = ""): number {
    const bytes = ta.byteLength;
    const ptr = this.M._malloc(Math.max(bytes, 4));
    if (!ptr) throw new Error(`VTK-wasm: malloc(${bytes}) failed`);
    this.M.HEAPU8.set(new Uint8Array(ta.buffer, ta.byteOffset, bytes), ptr);
    const arr = this.create(ta instanceof Float32Array ? "vtkFloatArray" : ta instanceof Uint8Array ? "vtkTypeUInt8Array" : "vtkTypeInt32Array");
    this.call(arr, "SetNumberOfComponents", nComp);
    if (name) this.call(arr, "SetName", name);
    this.call(arr, "SetArray", ptr, ta.length, 0);
    return arr;
  }

  buildPolyData(g: DisplayGeometry): { pd: number; owned: number[] } {
    return buildPolyData(this, g);
  }

  /** Session errors logged since the last call (the invoker logs instead of throwing). */
  drainErrors(): string[] {
    const fresh = this.logged().splice(0).filter((l) => l.includes("ERR|"));
    this.errors.push(...fresh);
    return fresh;
  }

  releaseAll(): void {
    for (const id of [...this.live].reverse()) {
      try {
        this.S.destroy(id);
      } catch {
        /* the session may already be gone */
      }
    }
    this.live.clear();
  }
}

// --- Geometry ----------------------------------------------------------------

/** Builds a vtkPolyData from plain display geometry; returns it and the ids it owns. */
function buildPolyData(vtk: Vtk, g: DisplayGeometry, pointNormals?: Float32Array): { pd: number; owned: number[] } {
  const owned: number[] = [];
  const pd = vtk.create("vtkPolyData");
  const pts = vtk.create("vtkPoints");
  const pa = vtk.upload(g.points, 3, "Points");
  vtk.call(pts, "SetData", vtk.ref(pa));
  vtk.call(pd, "SetPoints", vtk.ref(pts));
  owned.push(pts, pa);
  const nPoints = g.points.length / 3;
  for (const [cells, setter] of [
    [g.verts, "SetVerts"],
    [g.lines, "SetLines"],
    [g.polys, "SetPolys"],
  ] as const) {
    if (!cells || cells.length === 0) continue;
    const oc = legacyToOffsets(cells, nPoints);
    const o = vtk.upload(oc.offsets, 1);
    const c = vtk.upload(oc.connectivity, 1);
    const ca = vtk.create("vtkCellArray");
    vtk.call(ca, "SetData", vtk.ref(o), vtk.ref(c));
    vtk.call(pd, setter, vtk.ref(ca));
    owned.push(o, c, ca);
  }
  const attach = (scalars: DisplayGeometry["pointScalars"], getter: "GetPointData" | "GetCellData") => {
    if (!scalars) return;
    const arr = vtk.upload(scalars.values, 1, scalars.name);
    const attrs = vtk.child(pd, getter);
    vtk.call(attrs, "SetScalars", vtk.ref(arr));
    vtk.free(attrs);
    owned.push(arr);
  };
  if (g.pointScalars) attach(g.pointScalars, "GetPointData");
  else if (g.cellScalars) attach(g.cellScalars, "GetCellData");
  if (pointNormals && pointNormals.length === nPoints * 3) {
    const na = vtk.upload(pointNormals, 3, "Normals");
    const attrs = vtk.child(pd, "GetPointData");
    vtk.call(attrs, "SetNormals", vtk.ref(na));
    vtk.free(attrs);
    owned.push(na);
  }
  return { pd, owned };
}

class WasmGeometry implements RGeometry {
  private disposed = false;
  private smoothCache = new Map<number, { pd: number; owned: number[] }>();
  constructor(
    private readonly vtk: Vtk,
    readonly kind: "mesh" | "glyphs",
    readonly pd: number,
    private readonly owned: number[],
    readonly data?: DisplayGeometry,
    readonly glyphs?: { set: GlyphSet; source?: number }
  ) {}

  /**
   * Polydata with smooth point normals attached, cached per feature angle.
   * Mirrors VtkJsGeometry.smoothPolyData: >= 180 averages all incident faces
   * via vtkPolyDataNormals; < 180 splits hard edges via computeFeatureNormals.
   */
  smoothPolyData(angle = 180): number {
    const key = angle >= 180 ? 180 : angle;
    const existing = this.smoothCache.get(key);
    if (existing) return existing.pd;
    let entry: { pd: number; owned: number[] };
    const d = this.data;
    const polys = d?.polys;
    if (key >= 180 || !d || !polys || polys.length === 0) {
      const f = this.vtk.create("vtkPolyDataNormals");
      this.vtk.call(f, "SetInputData", this.vtk.ref(this.pd));
      this.vtk.call(f, "SetSplitting", 0);
      this.vtk.call(f, "SetComputePointNormals", 1);
      this.vtk.call(f, "Update");
      const out = this.vtk.child(f, "GetOutput");
      entry = { pd: out, owned: [f] };
    } else {
      const fn = computeFeatureNormals(d.points, polys, key);
      let pointScalars = d.pointScalars;
      if (pointScalars) {
        const remapped = new Float32Array(fn.pointSource.length);
        for (let i = 0; i < fn.pointSource.length; i++) remapped[i] = pointScalars.values[fn.pointSource[i]];
        pointScalars = { name: pointScalars.name, values: remapped };
      }
      entry = buildPolyData(
        this.vtk,
        {
          points: fn.points,
          verts: d.verts,
          lines: d.lines,
          polys: fn.polys,
          pointScalars,
          cellScalars: d.cellScalars,
        },
        fn.normals
      );
    }
    this.smoothCache.set(key, entry);
    return entry.pd;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const entry of this.smoothCache.values()) {
      for (const id of [...entry.owned].reverse()) this.vtk.free(id);
      this.vtk.free(entry.pd);
    }
    this.smoothCache.clear();
    // Mappers hold their own references, so releasing the session ids is safe
    // even while a prop still draws this geometry.
    for (const id of [...this.owned].reverse()) this.vtk.free(id);
    this.vtk.free(this.pd);
  }
}

/** The stick set's per-beam [length, radius] as the box instance's scale. */
function boxedSticks(set: GlyphSet): GlyphSet {
  return {
    ...set,
    arrays: set.arrays.map((a) => {
      if (a.name !== set.scaleArray) return a;
      const count = a.values.length / 2;
      const values = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        const diameter = 2 * a.values[i * 2 + 1];
        values.set([a.values[i * 2], diameter, diameter], i * 3);
      }
      return { ...a, values, components: 3 as const };
    }),
  };
}

function glyphSource(vtk: Vtk, set: GlyphSet): { pd: number; owned: number[] } {
  switch (set.source.kind) {
    case "arrow":
    case "sphere": {
      const src = vtk.create(set.source.kind === "arrow" ? "vtkArrowSource" : "vtkSphereSource");
      if (set.source.kind === "sphere") {
        vtk.call(src, "SetRadius", 1);
        vtk.call(src, "SetThetaResolution", set.source.resolution);
        vtk.call(src, "SetPhiResolution", set.source.resolution);
      }
      vtk.call(src, "Update");
      const out = vtk.child(src, "GetOutput");
      return { pd: out, owned: [src] };
    }
    case "cylinderX":
      return buildPolyData(vtk, unitCylinderX(set.source.resolution));
    case "boxX":
      return buildPolyData(vtk, unitBoxX());
    case "iBeamX":
      return buildPolyData(vtk, unitIBeamX());
    case "impostorStick":
      // The box the ray-cast cylinder is drawn inside (see stickShader.ts).
      return buildPolyData(vtk, unitBoxX());
    case "impostorSphere":
      // Spheres go to their own mapper and need no source.
      throw new Error("VTK-wasm has no glyph source for sphere impostors.");
  }
}

// --- Camera ------------------------------------------------------------------

class WasmCamera implements RCamera {
  constructor(
    private readonly vtk: Vtk,
    readonly id: number
  ) {}
  private get(m: string): Vec3 {
    return vec3(this.vtk.call(this.id, m));
  }
  getPosition(): Vec3 {
    return this.get("GetPosition");
  }
  setPosition(x: number, y: number, z: number): void {
    this.vtk.call(this.id, "SetPosition", x, y, z);
  }
  getFocalPoint(): Vec3 {
    return this.get("GetFocalPoint");
  }
  setFocalPoint(x: number, y: number, z: number): void {
    this.vtk.call(this.id, "SetFocalPoint", x, y, z);
  }
  getViewUp(): Vec3 {
    return this.get("GetViewUp");
  }
  setViewUp(x: number, y: number, z: number): void {
    this.vtk.call(this.id, "SetViewUp", x, y, z);
  }
  getParallelProjection(): boolean {
    return Number(this.vtk.call(this.id, "GetParallelProjection")) !== 0;
  }
  setParallelProjection(on: boolean): void {
    this.vtk.call(this.id, "SetParallelProjection", on);
  }
  getParallelScale(): number {
    return Number(this.vtk.call(this.id, "GetParallelScale"));
  }
  setParallelScale(scale: number): void {
    this.vtk.call(this.id, "SetParallelScale", scale);
  }
  getViewAngle(): number {
    return Number(this.vtk.call(this.id, "GetViewAngle"));
  }
  setViewAngle(angle: number): void {
    this.vtk.call(this.id, "SetViewAngle", angle);
  }
  getDistance(): number {
    return Number(this.vtk.call(this.id, "GetDistance"));
  }
  getDirectionOfProjection(): Vec3 {
    return this.get("GetDirectionOfProjection");
  }
  azimuth(degrees: number): void {
    this.vtk.call(this.id, "Azimuth", degrees);
  }
  elevation(degrees: number): void {
    this.vtk.call(this.id, "Elevation", degrees);
  }
  dolly(factor: number): void {
    this.vtk.call(this.id, "Dolly", factor);
  }
  orthogonalizeViewUp(): void {
    this.vtk.call(this.id, "OrthogonalizeViewUp");
  }
  pose(): CameraPose {
    return { position: this.getPosition(), focalPoint: this.getFocalPoint(), viewUp: this.getViewUp() };
  }
  setPose(p: CameraPose): void {
    this.setPosition(...p.position);
    this.setFocalPoint(...p.focalPoint);
    this.setViewUp(...p.viewUp);
  }
  lens(): CameraLens {
    const cr = toNumbers(this.vtk.call(this.id, "GetClippingRange"));
    return {
      parallelProjection: this.getParallelProjection(),
      parallelScale: this.getParallelScale(),
      viewAngle: this.getViewAngle(),
      clippingRange: [cr[0] ?? 0.01, cr[1] ?? 1000],
    };
  }
}

// --- Props and planes ----------------------------------------------------------

class WasmPlane implements RPlane {
  readonly id: number;
  private origin: Vec3 = [0, 0, 0];
  private normal: Vec3 = [0, 0, 1];
  constructor(private readonly vtk: Vtk) {
    this.id = vtk.create("vtkPlane");
  }
  setOrigin(o: Vec3): void {
    this.origin = [o[0], o[1], o[2]];
    this.vtk.call(this.id, "SetOrigin", o[0], o[1], o[2]);
  }
  setNormal(n: Vec3): void {
    this.normal = [n[0], n[1], n[2]];
    this.vtk.call(this.id, "SetNormal", n[0], n[1], n[2]);
  }
  getOrigin(): Vec3 {
    return [...this.origin] as Vec3;
  }
  getNormal(): Vec3 {
    return [...this.normal] as Vec3;
  }
  dispose(): void {
    this.vtk.free(this.id);
  }
}

class WasmProp implements RProp {
  readonly actor: number;
  private readonly property: number;
  private mapper = 0;
  private ctf = 0;
  geometry: WasmGeometry | undefined;
  private coloring: ScalarColoring | undefined;
  private clip: WasmPlane | undefined;
  private offset: CoincidentOffset | undefined;
  visible = true;
  pickable = true;
  /** What decides which pixels the prop covers, mirrored for the selection pass. */
  private shape: { representation?: number; pointSize?: number; lineWidth?: number } = {};
  private disposed = false;

  constructor(
    private readonly vtk: Vtk,
    private readonly registry: Map<number, WasmProp>
  ) {
    this.actor = vtk.create("vtkActor");
    this.property = vtk.create("vtkProperty");
    vtk.call(this.actor, "SetProperty", vtk.ref(this.property));
    registry.set(this.actor, this);
  }

  setGeometry(geometry: RGeometry): void {
    const g = geometry as WasmGeometry;
    this.geometry = g;
    const old = this.mapper;
    const vtk = this.vtk;
    let mapper: number;
    this.setStickShader(g.glyphs?.set.source.kind === "impostorStick");
    if (g.kind === "glyphs" && g.glyphs && g.glyphs.set.source.kind === "impostorSphere") {
      // One ray-cast sphere per point; the radius array is uploaded already
      // multiplied by the set's scale factor (the mapper has none).
      mapper = vtk.create("vtkOpenGLSphereMapper");
      vtk.call(mapper, "SetInputData", vtk.ref(g.pd));
      vtk.call(mapper, "SetScaleArray", g.glyphs.set.scaleArray);
    } else if (g.kind === "glyphs" && g.glyphs) {
      const { set } = g.glyphs;
      const source = g.glyphs.source!;
      mapper = vtk.create("vtkGlyph3DMapper");
      vtk.call(mapper, "SetInputData", vtk.ref(g.pd));
      vtk.call(mapper, "SetSourceData", 0, vtk.ref(source));
      if (set.orientationArray) {
        vtk.call(mapper, "SetOrient", true);
        vtk.call(mapper, "SetOrientationArray", set.orientationArray);
        vtk.call(mapper, "SetOrientationModeToDirection");
      } else {
        vtk.call(mapper, "SetOrient", false);
      }
      vtk.call(mapper, "SetScaling", true);
      vtk.call(mapper, "SetScaleArray", set.scaleArray);
      if (set.scaleMode === "components") vtk.call(mapper, "SetScaleModeToScaleByVectorComponents");
      else vtk.call(mapper, "SetScaleModeToScaleByMagnitude");
      vtk.call(mapper, "SetScaleFactor", set.scaleFactor);
    } else {
      mapper = vtk.create("vtkPolyDataMapper");
      vtk.call(mapper, "SetInputData", vtk.ref(this.smoothShading ? g.smoothPolyData(this.smoothAngle) : g.pd));
    }
    this.mapper = mapper;
    if (this.coloring) this.applyColoring(this.coloring);
    if (this.offset) this.applyOffset(this.offset);
    vtk.call(this.actor, "SetMapper", vtk.ref(mapper));
    if (this.clip) vtk.call(mapper, "AddClippingPlane", vtk.ref(this.clip.id));
    vtk.free(old);
  }

  private stickShader = false;

  /** Adds (or removes) the ray-cast cylinder code on this actor's shaders. */
  private setStickShader(on: boolean): void {
    if (on === this.stickShader) return;
    this.stickShader = on;
    const vtk = this.vtk;
    const shaders = vtk.child(this.actor, "GetShaderProperty");
    vtk.call(shaders, "ClearAllShaderReplacements");
    if (on) {
      for (const r of STICK_SHADER) {
        const method = r.stage === "vertex" ? "AddVertexShaderReplacement" : "AddFragmentShaderReplacement";
        vtk.call(shaders, method, r.tag, true, r.code, false);
      }
    }
    vtk.free(shaders);
  }

  setVisible(on: boolean): void {
    this.visible = on;
    this.vtk.call(this.actor, "SetVisibility", on);
  }

  setPickable(on: boolean): void {
    this.pickable = on;
    this.vtk.call(this.actor, "SetPickable", on);
  }

  private smoothShading = false;
  private smoothAngle = 30;

  setStyle(s: PropStyle): void {
    const p = this.property;
    const c = (m: string, ...a: unknown[]) => this.vtk.call(p, m, ...a);
    const angleChanged = s.smoothAngle !== undefined && s.smoothAngle !== this.smoothAngle;
    if (angleChanged) this.smoothAngle = s.smoothAngle as number;
    if ((s.smoothShading !== undefined && s.smoothShading !== this.smoothShading) || (angleChanged && this.smoothShading)) {
      if (s.smoothShading !== undefined) this.smoothShading = s.smoothShading;
      if (this.geometry?.kind === "mesh" && this.mapper) {
        this.vtk.call(this.mapper, "SetInputData", this.vtk.ref(this.smoothShading ? this.geometry.smoothPolyData(this.smoothAngle) : this.geometry.pd));
        // VTK_PHONG = 2, VTK_GOURAUD = 1
        c("SetInterpolation", this.smoothShading ? 2 : 1);
      }
    }
    if (s.color) c("SetColor", s.color[0], s.color[1], s.color[2]);
    if (s.edgeVisible !== undefined) c("SetEdgeVisibility", s.edgeVisible);
    if (s.edgeColor) c("SetEdgeColor", s.edgeColor[0], s.edgeColor[1], s.edgeColor[2]);
    if (s.representation !== undefined) c("SetRepresentation", (this.shape.representation = s.representation));
    if (s.opacity !== undefined) c("SetOpacity", s.opacity);
    if (s.pointSize !== undefined) c("SetPointSize", (this.shape.pointSize = s.pointSize));
    if (s.lineWidth !== undefined) c("SetLineWidth", (this.shape.lineWidth = s.lineWidth));
    if (s.specular !== undefined) c("SetSpecular", s.specular);
    if (s.ambient !== undefined) c("SetAmbient", s.ambient);
    if (s.diffuse !== undefined) c("SetDiffuse", s.diffuse);
    if (s.backfaceCulling !== undefined) c("SetBackfaceCulling", s.backfaceCulling);
  }

  setColoring(coloring: ScalarColoring): void {
    this.coloring = coloring;
    if (coloring.kind === "flat") {
      const [r, g, b] = coloring.rgb;
      this.vtk.call(this.property, "SetColor", r, g, b);
    }
    if (this.mapper) this.applyColoring(coloring);
  }

  private applyColoring(c: ScalarColoring): void {
    const vtk = this.vtk;
    const m = this.mapper;
    if (c.kind !== "mapped") {
      vtk.call(m, "SetScalarVisibility", false);
      return;
    }
    const ctf = vtk.create("vtkColorTransferFunction");
    vtk.call(ctf, "SetColorSpaceToRGB");
    for (let i = 0; i + 3 < c.ctfPoints.length; i += 4) {
      vtk.call(ctf, "AddRGBPoint", c.ctfPoints[i], c.ctfPoints[i + 1], c.ctfPoints[i + 2], c.ctfPoints[i + 3]);
    }
    vtk.call(m, "SetLookupTable", vtk.ref(ctf));
    vtk.free(this.ctf);
    this.ctf = ctf;
    vtk.call(m, "SetUseLookupTableScalarRange", true);
    vtk.call(m, "SetScalarRange", c.range[0], c.range[1]);
    vtk.call(m, "SetScalarVisibility", true);
    vtk.call(m, "SetColorModeToMapScalars");
    if (c.arrayName) {
      vtk.call(m, "SetScalarModeToUsePointFieldData");
      vtk.call(m, "SelectColorArray", c.arrayName);
    } else {
      if (c.association === "point") vtk.call(m, "SetScalarModeToUsePointData");
      else vtk.call(m, "SetScalarModeToUseCellData");
      vtk.call(m, "SetInterpolateScalarsBeforeMapping", c.interpolateBeforeMapping);
    }
  }

  setClipPlane(plane: RPlane | undefined): void {
    this.clip = plane as WasmPlane | undefined;
    if (!this.mapper) return;
    this.vtk.call(this.mapper, "RemoveAllClippingPlanes");
    if (this.clip) this.vtk.call(this.mapper, "AddClippingPlane", this.vtk.ref(this.clip.id));
  }

  setCoincidentOffset(offset: CoincidentOffset): void {
    this.offset = offset;
    if (this.mapper) this.applyOffset(offset);
  }

  private applyOffset(o: CoincidentOffset, mapper = this.mapper): void {
    if (!o.polygon && !o.line) return;
    // vtk.js's static offsets (CoincidentTopologyHelper: polygon 2/0, line
    // 1/-1, point -2) apply to every primitive of a mapper that turned the
    // mode on, added to its own relative parameters.
    const [pf, pu] = o.polygon ?? [0, 0];
    const [lf, lu] = o.line ?? [0, 0];
    this.vtk.call(mapper, "SetRelativeCoincidentTopologyPolygonOffsetParameters", 2 + pf, pu);
    this.vtk.call(mapper, "SetRelativeCoincidentTopologyLineOffsetParameters", 1 + lf, -1 + lu);
    this.vtk.call(mapper, "SetRelativeCoincidentTopologyPointOffsetParameter", -2);
  }

  /** Cells a box or lasso can return: 0 for anything not selectable right now. */
  selectableCells(): number {
    const g = this.geometry;
    if (!this.visible || !this.pickable || g?.kind !== "mesh" || !g.data) return 0;
    const nPoints = g.data.points.length / 3;
    return [g.data.verts, g.data.lines, g.data.polys].reduce((n, c) => n + (c?.length ? legacyToOffsets(c, nPoints).offsets.length - 1 : 0), 0);
  }

  /**
   * A temporary unlit actor over the same cells that writes `first + cellId`
   * as the pixel colour; `byte` picks the low 24 bits (0) or the high ones (24).
   * The caller frees every returned id.
   */
  idActor(first: number, cells: number, shift: 0 | 24): { actor: number; owned: number[] } {
    const vtk = this.vtk;
    const data = (this.geometry as WasmGeometry).data as DisplayGeometry;
    const { pd, owned } = buildPolyData(vtk, { ...data, pointScalars: undefined, cellScalars: undefined });
    const colors = new Uint8Array(cells * 3);
    for (let c = 0; c < cells; c++) {
      const id = Math.floor((first + c) / 2 ** shift);
      colors[c * 3] = id & 255;
      colors[c * 3 + 1] = (id >>> 8) & 255;
      colors[c * 3 + 2] = (id >>> 16) & 255;
    }
    const arr = vtk.upload(colors, 3, "SelectionIds");
    const attrs = vtk.child(pd, "GetCellData");
    vtk.call(attrs, "SetScalars", vtk.ref(arr));
    vtk.free(attrs);
    const mapper = vtk.create("vtkPolyDataMapper");
    vtk.call(mapper, "SetInputData", vtk.ref(pd));
    vtk.call(mapper, "SetScalarModeToUseCellData");
    vtk.call(mapper, "SetColorModeToDirectScalars");
    vtk.call(mapper, "SetScalarVisibility", true);
    if (this.clip) vtk.call(mapper, "AddClippingPlane", vtk.ref(this.clip.id));
    if (this.offset) this.applyOffset(this.offset, mapper);
    const actor = vtk.create("vtkActor");
    const property = vtk.create("vtkProperty");
    vtk.call(property, "SetLighting", false);
    if (this.shape.representation !== undefined) vtk.call(property, "SetRepresentation", this.shape.representation);
    if (this.shape.pointSize !== undefined) vtk.call(property, "SetPointSize", this.shape.pointSize);
    if (this.shape.lineWidth !== undefined) vtk.call(property, "SetLineWidth", this.shape.lineWidth);
    vtk.call(actor, "SetProperty", vtk.ref(property));
    vtk.call(actor, "SetMapper", vtk.ref(mapper));
    return { actor, owned: [actor, property, mapper, arr, ...owned, pd] };
  }

  getBounds(): Bounds6 | undefined {
    const b = toNumbers(this.vtk.call(this.actor, "GetBounds"));
    return boundsOk(b) ? (b as Bounds6) : undefined;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.registry.delete(this.actor);
    this.vtk.free(this.actor);
    this.vtk.free(this.mapper);
    this.vtk.free(this.ctf);
    this.vtk.free(this.property);
  }
}

// --- Annotations ---------------------------------------------------------------

const VERTICAL_POSITION: [number, number] = [0.78, 0.08];
const VERTICAL_SIZE: [number, number] = [0.16, 0.62];
const HORIZONTAL_POSITION: [number, number] = [0.3, 0.1];
const HORIZONTAL_SIZE: [number, number] = [0.44, 0.12];

function labelRgb(theme: string): RGB {
  return LIGHT_THEMES.has(theme) ? [0x22 / 255, 0x22 / 255, 0x22 / 255] : [1, 1, 1];
}

function createScalarBar(vtk: Vtk, ren: number, theme: string): ScalarBar {
  const bar = vtk.create("vtkScalarBarActor");
  let ctf = 0;
  vtk.call(bar, "SetVisibility", false);
  vtk.call(bar, "SetDrawNanAnnotation", false);
  vtk.call(bar, "SetNumberOfLabels", 5);
  const place = (pos: [number, number], size: [number, number]) => {
    vtk.call(bar, "SetPosition", pos[0], pos[1]);
    vtk.call(bar, "SetPosition2", size[0], size[1]);
  };
  vtk.call(bar, "SetOrientationToVertical");
  place(VERTICAL_POSITION, VERTICAL_SIZE);
  const title = vtk.child(bar, "GetTitleTextProperty");
  const label = vtk.child(bar, "GetLabelTextProperty");
  // vtk.js draws 13 px axis and 11 px tick text; the C++ bar scales its text
  // to the bar unless told the font size is authoritative.
  vtk.call(bar, "SetUnconstrainedFontSize", true);
  const px = window.devicePixelRatio || 1;
  for (const tp of [title, label]) {
    vtk.call(tp, "SetBold", false);
    vtk.call(tp, "SetItalic", false);
    vtk.call(tp, "SetShadow", false);
  }
  vtk.call(title, "SetFontSize", Math.round(13 * px));
  vtk.call(label, "SetFontSize", Math.round(11 * px));
  const applyTheme = (t: string) => {
    for (const tp of [title, label]) vtk.call(tp, "SetColor", ...labelRgb(t));
  };
  applyTheme(theme);
  vtk.call(ren, "AddActor", vtk.ref(bar));
  return {
    setVisible: (v) => vtk.call(bar, "SetVisibility", v),
    configure(points: number[], text: string): void {
      const next = vtk.create("vtkColorTransferFunction");
      for (let i = 0; i + 3 < points.length; i += 4) vtk.call(next, "AddRGBPoint", points[i], points[i + 1], points[i + 2], points[i + 3]);
      vtk.call(bar, "SetLookupTable", vtk.ref(next));
      vtk.free(ctf);
      ctf = next;
      vtk.call(bar, "SetTitle", text);
    },
    setOrientation(o: ScalarBarOrientation): void {
      if (o === "horizontal") {
        vtk.call(bar, "SetOrientationToHorizontal");
        place(HORIZONTAL_POSITION, HORIZONTAL_SIZE);
      } else {
        vtk.call(bar, "SetOrientationToVertical");
        place(VERTICAL_POSITION, VERTICAL_SIZE);
      }
    },
    updateTheme: applyTheme,
    dispose(): void {
      vtk.call(ren, "RemoveActor", vtk.ref(bar));
      for (const id of [title, label, ctf, bar]) vtk.free(id);
    },
  };
}

function createGridAxes(vtk: Vtk, ren: number, camera: number, theme: string): GridAxes {
  const ax = vtk.create("vtkCubeAxesActor");
  vtk.call(ax, "SetCamera", vtk.ref(camera));
  vtk.call(ax, "SetXTitle", "X");
  vtk.call(ax, "SetYTitle", "Y");
  vtk.call(ax, "SetZTitle", "Z");
  vtk.call(ax, "SetDrawXGridlines", true);
  vtk.call(ax, "SetDrawYGridlines", true);
  vtk.call(ax, "SetDrawZGridlines", true);
  // One labelled axis per direction on the outer silhouette, like vtk.js;
  // static edges labels all twelve and the 3D labels are sized in screen
  // units (default 10), which reads far larger than vtk.js's 2D text.
  vtk.call(ax, "SetFlyModeToOuterEdges");
  vtk.call(ax, "SetScreenSize", 6);
  vtk.call(ax, "SetVisibility", false);
  const texts: number[] = [];
  for (let i = 0; i < 3; i++) texts.push(vtk.child(ax, "GetTitleTextProperty", i), vtk.child(ax, "GetLabelTextProperty", i));
  const lines = ["X", "Y", "Z"].flatMap((a) => [vtk.child(ax, `Get${a}AxesLinesProperty`), vtk.child(ax, `Get${a}AxesGridlinesProperty`)]);
  const applyTheme = (t: string) => {
    const dark = !LIGHT_THEMES.has(t);
    for (const tp of texts) vtk.call(tp, "SetColor", ...labelRgb(t));
    const grid: RGB = dark ? [0.45, 0.45, 0.45] : [0.35, 0.35, 0.35];
    for (const lp of lines) vtk.call(lp, "SetColor", ...grid);
  };
  applyTheme(theme);
  vtk.call(ren, "AddActor", vtk.ref(ax));
  return {
    setVisible: (v) => vtk.call(ax, "SetVisibility", v),
    updateBounds: (b) => vtk.call(ax, "SetBounds", b[0], b[1], b[2], b[3], b[4], b[5]),
    updateTheme: applyTheme,
    dispose(): void {
      vtk.call(ren, "RemoveActor", vtk.ref(ax));
      for (const id of [...texts, ...lines, ax]) vtk.free(id);
    },
  };
}

// --- Views -----------------------------------------------------------------------

class WasmView implements RView {
  readonly ren: number;
  readonly camera: WasmCamera;
  viewport: [number, number, number, number] = [0, 0, 1, 1];
  private background: RGB = [0, 0, 0];
  readonly props = new Set<WasmProp>();
  readonly widgets = new Set<WasmWidgetPointerTarget>();
  private fixedLight = 0;

  constructor(
    private readonly vtk: Vtk,
    private readonly rw: number,
    private readonly canvas: HTMLCanvasElement,
    private readonly renderNow: () => void,
    private readonly onDispose: (v: WasmView) => void
  ) {
    this.ren = vtk.create("vtkRenderer");
    const cam = vtk.create("vtkCamera");
    this.camera = new WasmCamera(vtk, cam);
    vtk.call(this.ren, "SetActiveCamera", vtk.ref(cam));
    vtk.call(this.ren, "SetLayer", 0);
    // Translucency stays on the C++ default order-independent pass (vtk.js's
    // design too). Depth peeling is refused on WebGL2 ("Built in Dual Depth
    // Peeling is not supported on ES3", measured), and plain blending would
    // be draw-order dependent. Known cost, measured in parity scene b07: a
    // translucent wireframe coplanar with an opaque overlay is dropped.
    vtk.call(rw, "AddRenderer", vtk.ref(this.ren));
  }
  getActiveCamera(): RCamera {
    return this.camera;
  }
  setViewport(x0: number, y0: number, x1: number, y1: number): void {
    this.viewport = [x0, y0, x1, y1];
    this.vtk.call(this.ren, "SetViewport", x0, y0, x1, y1);
  }
  setBackground(r: number, g: number, b: number): void {
    this.background = [r, g, b];
    this.vtk.call(this.ren, "SetBackground", r, g, b);
  }
  getBackground(): RGB {
    return [...this.background] as RGB;
  }
  createVolume(lattice: VolumeLattice): RVolume {
    return createWasmVolume(this.vtk, this.ren, this.renderNow, lattice);
  }
  createPlaneWidget(onChange: (origin: Vec3, normal: Vec3) => void, onInteraction: (active: boolean) => void): RPlaneWidget {
    return createWasmPlaneWidget(
      this.vtk,
      {
        ren: this.ren,
        compositeMatrix: () => this.compositeMatrix(),
        directionOfProjection: () => this.camera.getDirectionOfProjection(),
        registerWidget: (w) => this.widgets.add(w),
        unregisterWidget: (w) => this.widgets.delete(w),
      },
      this.renderNow,
      onChange,
      onInteraction
    );
  }
  compositeMatrix(): number[] {
    const [x0, y0, x1, y1] = this.viewport;
    const w = this.canvas.width * (x1 - x0);
    const h = this.canvas.height * (y1 - y0);
    const aspect = h > 0 ? w / h : 1;
    const mat = this.vtk.child(this.camera.id, "GetCompositeProjectionTransformMatrix", aspect, -1, 1);
    const data = toNumbers(this.vtk.call(mat, "GetData"));
    this.vtk.free(mat);
    return data.length === 16 ? data : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  }
  depthSnapshot(): undefined {
    // Depth readback via vtkRenderWindow::GetZbufferData is in maySuspend;
    // returning undefined lets labelLayout declutter projected labels without
    // forcing a synchronous GPU depth stall.
    return undefined;
  }
  setLight(placement: LightPlacement | null): void {
    const vtk = this.vtk;
    if (this.fixedLight) {
      vtk.call(this.ren, "RemoveLight", vtk.ref(this.fixedLight));
      vtk.free(this.fixedLight);
      this.fixedLight = 0;
    }
    if (!placement) {
      vtk.call(this.ren, "SetAutomaticLightCreation", 1);
      vtk.call(this.ren, "RemoveAllLights");
      vtk.call(this.ren, "CreateLight");
      return;
    }
    vtk.call(this.ren, "SetAutomaticLightCreation", 0);
    vtk.call(this.ren, "RemoveAllLights");
    const l = vtk.create("vtkLight");
    vtk.call(l, "SetLightTypeToSceneLight");
    vtk.call(l, "SetPositional", placement.positional ? 1 : 0);
    vtk.call(l, "SetPosition", placement.position[0], placement.position[1], placement.position[2]);
    vtk.call(l, "SetFocalPoint", placement.focalPoint[0], placement.focalPoint[1], placement.focalPoint[2]);
    vtk.call(this.ren, "AddLight", vtk.ref(l));
    this.fixedLight = l;
  }
  /** Every prop added to this view, in insertion order. */
  allProps(): Iterable<WasmProp> {
    return this.props;
  }
  addProp(prop: RProp): void {
    const p = prop as WasmProp;
    this.props.add(p);
    this.vtk.call(this.ren, "AddActor", this.vtk.ref(p.actor));
  }
  removeProp(prop: RProp): void {
    const p = prop as WasmProp;
    this.props.delete(p);
    this.vtk.call(this.ren, "RemoveActor", this.vtk.ref(p.actor));
  }
  resetCamera(bounds?: Bounds6): void {
    const b = bounds ?? this.computeVisiblePropBounds();
    if (!boundsOk(b)) return;
    // vtk.js pins the view angle to 30 degrees on every reset.
    this.camera.setViewAngle(30);
    const r = resetCameraToBounds(this.camera.pose(), 30, b);
    this.camera.setPose(r.pose);
    // vtk.js resets the clipping range against the SAME bounds, so framing
    // one element (Find) clips away what lies far in front of or behind it.
    const range = clippingRangeForBounds(r.pose, { ...this.camera.lens(), viewAngle: 30 }, b);
    this.vtk.call(this.camera.id, "SetClippingRange", range[0], range[1]);
    this.camera.setParallelScale(r.parallelScale);
  }
  resetCameraClippingRange(): void {
    this.vtk.call(this.ren, "ResetCameraClippingRange");
  }
  computeVisiblePropBounds(): Bounds6 {
    const out: Bounds6 = [...UNINITIALIZED_BOUNDS] as Bounds6;
    for (const p of this.props) {
      if (!p.visible) continue;
      const b = p.getBounds();
      if (!b) continue;
      for (let i = 0; i < 6; i += 2) {
        out[i] = Math.min(out[i], b[i]);
        out[i + 1] = Math.max(out[i + 1], b[i + 1]);
      }
    }
    return out;
  }
  createScalarBar(theme: string): ScalarBar {
    return createScalarBar(this.vtk, this.ren, theme);
  }
  createGridAxes(theme: string): GridAxes {
    return createGridAxes(this.vtk, this.ren, this.camera.id, theme);
  }
  dispose(): void {
    if (this.fixedLight) {
      this.vtk.call(this.ren, "RemoveLight", this.vtk.ref(this.fixedLight));
      this.vtk.free(this.fixedLight);
      this.fixedLight = 0;
    }
    this.widgets.clear();
    this.vtk.call(this.rw, "RemoveRenderer", this.vtk.ref(this.ren));
    this.vtk.free(this.ren);
    this.vtk.free(this.camera.id);
    this.onDispose(this);
  }
}

// --- The backend ----------------------------------------------------------------------

export interface VtkWasmBackendOptions {
  container: HTMLElement;
  background: RGB;
  /** URL of the directory holding vtkWebAssembly.mjs/.wasm (a webview resource URI). */
  base: string;
}

export async function createVtkWasmBackend(opts: VtkWasmBackendOptions): Promise<RenderBackend> {
  // Absolute, so the module import and locateFile agree whatever the page's base.
  const base = new URL(opts.base.replace(/\/+$/, "") + "/", document.baseURI).href.replace(/\/$/, "");
  // A real dynamic import: the glue is an ES module served from the extension's
  // media root, loaded under the nonce'd CSP (verified: nonce propagation
  // covers import()). esbuild leaves a non-literal specifier alone.
  const glue = await import(/* @vite-ignore */ `${base}/vtkWebAssembly.mjs`);
  const logged: string[] = [];
  // The session reports a bad call by LOGGING (`ERR|…`) and answering null, so
  // its error lines are surfaced on the console (capped) instead of vanishing.
  let surfaced = 0;
  const onLog = (s: unknown): void => {
    const line = String(s);
    logged.push(line);
    if (logged.length > 500) logged.splice(0, logged.length - 500);
    if (surfaced < 50 && /ERR\||error/i.test(line)) {
      surfaced++;
      console.warn(`VTK-wasm: ${line}`);
    }
  };
  const M: any = await glue.default({
    locateFile: (f: string) => `${base}/${f}`,
    print: onLog,
    printErr: onLog,
  });
  // The standalone session must not resize or restyle our canvas behind our back.
  M._setDefaultExpandVTKCanvasToContainer?.(0);
  M._setDefaultInstallHTMLResizeObserver?.(0);
  const session: NativeSession = new M.vtkStandaloneSession();
  const vtk = new Vtk(M, session, () => logged);

  const canvas = document.createElement("canvas");
  canvas.id = "vtk-wasm-canvas";
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  canvas.style.display = "block";
  canvas.tabIndex = -1;
  opts.container.appendChild(canvas);
  const key = "!vtk-wasm-canvas";
  M.specialHTMLTargets[key] = canvas;

  // Coincident topology, reproduced per mapper as vtk.js does it. vtk.js
  // turns polygon offset on only for the mappers that ask (the cut cap and
  // its edges) and gives those its static offsets plus theirs; the C++ mode
  // and statics are process-wide, with no invoker entry. So the mode is
  // switched on and the statics ZEROED once through the deserializer (any
  // mapper's state keys set the statics — measured), and each mapper that
  // asks carries vtk.js's statics folded into its RELATIVE parameters
  // (applyOffset). A mapper that asks for nothing then gets exactly zero,
  // which is vtk.js's "off".
  {
    const probe = vtk.create("vtkPolyDataMapper");
    (session as unknown as { set(id: number, state: object): void }).set(probe, {
      ResolveCoincidentTopology: 1,
      ResolveCoincidentTopologyPolygonOffsetParameters: [0, 0],
      ResolveCoincidentTopologyLineOffsetParameters: [0, 0],
      ResolveCoincidentTopologyPointOffsetParameter: 0,
    });
    vtk.free(probe);
  }

  const rw = vtk.create("vtkWebAssemblyOpenGLRenderWindow");
  vtk.call(rw, "SetCanvasSelector", key);
  vtk.call(rw, "SetAlphaBitPlanes", 1);
  vtk.call(rw, "SetNumberOfLayers", 2);

  const views = new Map<number, WasmView>();
  const viewOrder: WasmView[] = [];
  const forget = (v: WasmView): void => {
    views.delete(v.ren);
    const i = viewOrder.indexOf(v);
    if (i >= 0) viewOrder.splice(i, 1);
    if (poked === v) poked = undefined;
  };
  const makeView = (): WasmView => {
    const v = new WasmView(vtk, rw, canvas, () => renderNow(), forget);
    views.set(v.ren, v);
    viewOrder.push(v);
    return v;
  };
  const firstView = makeView();
  firstView.setBackground(...opts.background);

  const propRegistry = new Map<number, WasmProp>();
  const picker = vtk.create("vtkCellPicker");
  vtk.call(picker, "SetPickClippingPlanes", 1);
  // Picking is two-stage. vtk.js picks with a tolerance of 2.5% of the view
  // diagonal, which on a dense surface lets a NEIGHBOURING triangle win and
  // reports clicks just off a silhouette as hits (measured against an exact
  // ray cast over the double arch: at 1e-6 the C++ picker found the true
  // front cell on 23/23 hits and missed exactly the 17 empty clicks; at 0.025
  // only 12/23 were the true cell). So the exact pick runs first and vtk.js's
  // tolerance is the fallback — which keeps lines and points (no area to
  // hit exactly) pickable and keeps vtk.js's forgiveness near edges.
  const PICK_TOLERANCES = [1e-6, 0.025];

  const caps: BackendCaps = {
    syncRender: true,
    sphereImpostors: true,
    stickImpostors: true,
    hardwareSelection: true,
    displayFilters: true,
    lightModes: true,
    gpuLabels: true,
    gpuWarp: false,
    gpuWarpReason: "not implemented for the VTK-wasm renderer; each step rebuilds the surface",
    volume: true,
    widgets: true,
  };
  let disposed = false;

  // --- Size ---------------------------------------------------------------
  const dpr = (): number => window.devicePixelRatio || 1;
  const cssRect = (): DOMRect => canvas.getBoundingClientRect();
  const resize = (): void => {
    // The same arithmetic as vtk.js's GenericRenderWindow.resize.
    const dims = opts.container.getBoundingClientRect();
    const w = Math.max(1, Math.floor(dims.width * dpr()));
    const h = Math.max(1, Math.floor(dims.height * dpr()));
    if (canvas.width === w && canvas.height === h) return;
    // Resizing a canvas clears it, so a size change is followed by a draw
    // (vtk.js's GenericRenderWindow.resize does the same).
    canvas.width = w;
    canvas.height = h;
    vtk.call(rw, "SetSize", w, h);
    if (sizedOnce) renderNow();
    sizedOnce = true;
  };
  let sizedOnce = false;

  // --- Which view is under the pointer ------------------------------------
  let poked: WasmView | undefined;
  /** Display position of a pointer event: CSS pixels, bottom-left origin. */
  const displayPos = (e: MouseEvent): [number, number] => {
    const r = cssRect();
    return [e.clientX - r.left, r.height - (e.clientY - r.top)];
  };
  const viewAt = (pos: [number, number]): WasmView | undefined => {
    const r = cssRect();
    if (r.width <= 0 || r.height <= 0) return undefined;
    const x = pos[0] / r.width;
    const y = pos[1] / r.height;
    for (let i = viewOrder.length - 1; i >= 0; i--) {
      const [x0, y0, x1, y1] = viewOrder[i].viewport;
      if (x >= x0 && x <= x1 && y >= y0 && y <= y1) return viewOrder[i];
    }
    return undefined;
  };
  const viewportCss = (v: WasmView): [number, number] => {
    const r = cssRect();
    return [Math.max(1, r.width * (v.viewport[2] - v.viewport[0])), Math.max(1, r.height * (v.viewport[3] - v.viewport[1]))];
  };

  // --- Rendering ------------------------------------------------------------
  let marker: ViewMarker | undefined;
  let asyncRenderPending = false;
  const renderNow = (): void => {
    if (disposed) return;
    marker?.sync();
    if (caps.syncRender) {
      try {
        vtk.call(rw, "Render");
        return;
      } catch (e) {
        // A build that suspends inside Render cannot be driven synchronously;
        // switch to the async path for the rest of the session.
        caps.syncRender = false;
        console.warn(`VTK-wasm: synchronous Render failed (${(e as Error)?.message ?? e}); rendering asynchronously.`);
      }
    }
    if (asyncRenderPending) return;
    asyncRenderPending = true;
    void session.invokeAsync(rw, "Render", []).finally(() => {
      asyncRenderPending = false;
    });
  };

  // Camera interaction renders at most once per animation frame.
  let frameQueued = false;
  const requestRender = (): void => {
    if (frameQueued) return;
    frameQueued = true;
    requestAnimationFrame(() => {
      frameQueued = false;
      renderNow();
    });
  };

  // --- Mouse camera control (vtk.js manipulator transcription) ------------------
  let mode: "rotate" | "pan" = "rotate";
  let navPreset: "default" | "fusion" | "touchpad" = "default";
  type Drag = { view: WasmView; kind: "rotate" | "pan" | "zoom"; last: [number, number]; zoomScale: number; pointerId: number };
  let drag: Drag | undefined;
  let widgetDrag: { view: WasmView; widget: WasmWidgetPointerTarget; pointerId: number } | undefined;
  const wheel = new WheelNormalizer();
  const noModifiers = (e: MouseEvent): boolean => !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey;
  const ndcInView = (view: WasmView, pos: [number, number]): [number, number] | undefined => {
    const r = cssRect();
    if (r.width <= 0 || r.height <= 0) return undefined;
    const [x0, y0, x1, y1] = view.viewport;
    const vw = (x1 - x0) * r.width;
    const vh = (y1 - y0) * r.height;
    if (vw <= 0 || vh <= 0) return undefined;
    const nx = ((pos[0] - x0 * r.width) / vw) * 2 - 1;
    const ny = ((pos[1] - y0 * r.height) / vh) * 2 - 1;
    return [nx, ny];
  };

  const onPointerDown = (e: PointerEvent): void => {
    const pos = displayPos(e);
    const view = viewAt(pos);
    poked = view;
    if (!view || drag || widgetDrag) return;
    if (e.button === 0 && noModifiers(e) && view.widgets.size > 0) {
      const ndc = ndcInView(view, pos);
      if (ndc) {
        for (const w of view.widgets) {
          if (w.isVisible() && w.tryBeginDrag(ndc[0], ndc[1])) {
            widgetDrag = { view, widget: w, pointerId: e.pointerId };
            try {
              canvas.setPointerCapture(e.pointerId);
            } catch {
              /* synthetic events have no capturable pointer */
            }
            return;
          }
        }
      }
    }
    let kind: Drag["kind"] | undefined;
    if (navPreset === "fusion" && e.button === 1 && e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
      kind = "rotate";
    } else if (navPreset === "touchpad" && e.button === 0 && e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
      kind = "pan";
    } else if (noModifiers(e)) {
      kind = e.button === 0 ? mode : e.button === 1 ? "pan" : e.button === 2 ? "zoom" : undefined;
    }
    if (!kind) return;
    const zoomScale = kind === "zoom" ? zoomDragScale(view.camera.lens(), viewportCss(view)[1]) : 0;
    drag = { view, kind, last: pos, zoomScale, pointerId: e.pointerId };
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic events have no capturable pointer */
    }
  };
  const onPointerMove = (e: PointerEvent): void => {
    const pos = displayPos(e);
    if (widgetDrag) {
      if (e.pointerId !== widgetDrag.pointerId) return;
      const ndc = ndcInView(widgetDrag.view, pos);
      if (ndc) widgetDrag.widget.moveDrag(ndc[0], ndc[1]);
      return;
    }
    if (!drag) {
      poked = viewAt(pos) ?? poked;
      return;
    }
    if (e.pointerId !== drag.pointerId) return;
    const { view, last } = drag;
    const cam = view.camera;
    const size = viewportCss(view);
    if (drag.kind === "rotate") {
      cam.setPose(trackballRotate(cam.pose(), last[0] - pos[0], last[1] - pos[1], size));
      view.resetCameraClippingRange();
    } else if (drag.kind === "pan") {
      cam.setPose(trackballPan(cam.pose(), cam.lens(), last, pos, size[1]));
      view.resetCameraClippingRange();
    } else {
      const r = zoomDrag(cam.pose(), cam.lens(), last[1] - pos[1], drag.zoomScale);
      if ("parallelScale" in r) cam.setParallelScale(r.parallelScale);
      else {
        cam.setPose(r.pose);
        view.resetCameraClippingRange();
      }
    }
    drag.last = pos;
    requestRender();
  };
  const endDrag = (e: PointerEvent): void => {
    if (widgetDrag && e.pointerId === widgetDrag.pointerId) {
      const w = widgetDrag.widget;
      widgetDrag = undefined;
      w.endDrag();
      return;
    }
    if (drag && e.pointerId === drag.pointerId) drag = undefined;
  };
  const onWheel = (e: WheelEvent): void => {
    const view = viewAt(displayPos(e));
    if (!view || !noModifiers(e)) return;
    e.preventDefault();
    poked = view;
    const spin = wheel.normalize(e.deltaY, e.deltaMode, performance.now());
    if (!spin) return;
    const cam = view.camera;
    const r = scrollZoom(cam.lens(), spin);
    if ("parallelScale" in r) cam.setParallelScale(r.parallelScale);
    else {
      cam.dolly(r.dolly);
      view.resetCameraClippingRange();
    }
    requestRender();
  };
  const onContextMenu = (e: Event): void => e.preventDefault();
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("contextmenu", onContextMenu);

  resize();

  const backend: RenderBackend = {
    kind: "vtkwasm",
    caps,
    canvas,
    firstView,
    createView(vp: PaneViewport): RView {
      const v = makeView();
      v.setViewport(...vp);
      return v;
    },
    createGeometry(data: DisplayGeometry): RGeometry {
      const { pd, owned } = buildPolyData(vtk, data);
      return new WasmGeometry(vtk, "mesh", pd, owned, data);
    },
    createGlyphGeometry(input: GlyphSet): RGeometry {
      const set = input.source.kind === "impostorStick" ? boxedSticks(input) : input;
      const pd = vtk.create("vtkPolyData");
      const pts = vtk.create("vtkPoints");
      const pa = vtk.upload(set.anchors, 3, "Points");
      vtk.call(pts, "SetData", vtk.ref(pa));
      vtk.call(pd, "SetPoints", vtk.ref(pts));
      const owned = [pts, pa];
      const pointData = vtk.child(pd, "GetPointData");
      const impostor = set.source.kind === "impostorSphere";
      for (const a of set.arrays) {
        const values = impostor && a.name === set.scaleArray && set.scaleFactor !== 1 ? a.values.map((v) => v * set.scaleFactor) : a.values;
        const arr = vtk.upload(values, a.components, a.name);
        if (a.role === "vectors") vtk.call(pointData, "SetVectors", vtk.ref(arr));
        else if (a.role === "scalars") vtk.call(pointData, "SetScalars", vtk.ref(arr));
        else vtk.call(pointData, "AddArray", vtk.ref(arr));
        owned.push(arr);
      }
      vtk.free(pointData);
      let source: number | undefined;
      if (!impostor) {
        const src = glyphSource(vtk, set);
        owned.push(...src.owned, src.pd);
        source = src.pd;
      }
      return new WasmGeometry(vtk, "glyphs", pd, owned, undefined, { set, source });
    },
    createProp(): RProp {
      return new WasmProp(vtk, propRegistry);
    },
    createPlane(): RPlane {
      return new WasmPlane(vtk);
    },
    pick(view: RView, cssX: number, cssYFromBottom: number): PickHit<RProp> | undefined {
      const r = cssRect();
      const sx = r.width > 0 ? canvas.width / r.width : 1;
      const sy = r.height > 0 ? canvas.height / r.height : 1;
      let hit = 0;
      for (const tol of PICK_TOLERANCES) {
        vtk.call(picker, "SetTolerance", tol);
        hit = Number(vtk.call(picker, "Pick", cssX * sx, cssYFromBottom * sy, 0, vtk.ref((view as WasmView).ren)));
        if (hit) break;
      }
      if (!hit) return undefined;
      // GetActor answers with the actor's state; its Id is one of OUR actors
      // (already registered), so it is looked up and never released here.
      const st = vtk.call(picker, "GetActor");
      const prop = st && typeof st === "object" && "Id" in st ? propRegistry.get(Number(st.Id)) : undefined;
      if (!prop) return undefined;
      return { prop, cellId: Number(vtk.call(picker, "GetCellId")), position: vec3(vtk.call(picker, "GetPickPosition")) };
    },
    selectRegion(view, region, inside): RegionPick<RProp>[] {
      const v = view as WasmView;
      const r = cssRect();
      const sx = r.width > 0 ? canvas.width / r.width : 1;
      const sy = r.height > 0 ? canvas.height / r.height : 1;
      // Clamped to the pane: outside its viewport the buffer still holds the
      // other panes' last frame, whose colours would decode as ids.
      const [left, bottom, right, top] = v.viewport;
      const x0 = Math.max(Math.round(left * canvas.width), Math.floor(Math.min(region.left, region.right) * sx));
      const x1 = Math.min(Math.round(right * canvas.width) - 1, Math.floor(Math.max(region.left, region.right) * sx));
      const y0 = Math.max(Math.round(bottom * canvas.height), Math.floor(Math.min(region.bottom, region.top) * sy));
      const y1 = Math.min(Math.round(top * canvas.height) - 1, Math.floor(Math.max(region.bottom, region.top) * sy));
      if (x1 < x0 || y1 < y0 || !caps.syncRender) return [];
      const props: WasmProp[] = [];
      const starts: number[] = [];
      const counts: number[] = [];
      let next = 1; // 0 is the background
      for (const p of v.allProps()) {
        const cells = p.selectableCells();
        if (!cells) continue;
        props.push(p);
        starts.push(next);
        counts.push(cells);
        next += cells;
      }
      if (!props.length) return [];
      const w = x1 - x0 + 1;
      const h = y1 - y0 + 1;
      const copy = document.createElement("canvas");
      copy.width = w;
      copy.height = h;
      const ctx = copy.getContext("2d", { willReadFrequently: true });
      if (!ctx) return [];
      // A renderer of its own holding only the id actors, so overlays, axes,
      // scalar bars and widgets cannot hide a cell or write a false id.
      const ren = vtk.create("vtkRenderer");
      vtk.call(ren, "SetActiveCamera", vtk.ref(v.camera.id));
      vtk.call(ren, "SetViewport", ...v.viewport);
      vtk.call(ren, "SetBackground", 0, 0, 0);
      // No multisample resolve: a blended edge pixel is the average of two ids,
      // which is a third cell's id.
      const samples = Number(vtk.call(rw, "GetMultiSamples"));
      vtk.call(rw, "SetMultiSamples", 0);
      for (const other of viewOrder) vtk.call(rw, "RemoveRenderer", vtk.ref(other.ren));
      vtk.call(rw, "AddRenderer", vtk.ref(ren));
      const pass = (shift: 0 | 24): Uint8ClampedArray => {
        const temp = props.map((p, i) => p.idActor(starts[i], counts[i], shift));
        for (const t of temp) vtk.call(ren, "AddActor", vtk.ref(t.actor));
        try {
          vtk.call(rw, "Render");
          // Same task as the draw: the drawing buffer is not preserved.
          ctx.drawImage(canvas, x0, canvas.height - 1 - y1, w, h, 0, 0, w, h);
          return ctx.getImageData(0, 0, w, h).data;
        } finally {
          for (const t of temp) {
            vtk.call(ren, "RemoveActor", vtk.ref(t.actor));
            for (const id of t.owned) vtk.free(id);
          }
        }
      };
      let cells: Map<number, Set<number>>;
      try {
        const low = pass(0);
        const high = next > 0x1000000 ? pass(24) : undefined;
        cells = decodeIdImage(
          { width: w, height: h, low, high },
          starts,
          counts,
          inside ? (x, y) => inside((x0 + x + 0.5) / sx, (y0 + y + 0.5) / sy) : undefined
        );
      } finally {
        vtk.call(rw, "RemoveRenderer", vtk.ref(ren));
        vtk.free(ren);
        for (const other of viewOrder) vtk.call(rw, "AddRenderer", vtk.ref(other.ren));
        vtk.call(rw, "SetMultiSamples", samples);
        renderNow();
      }
      return [...cells].map(([index, ids]) => ({ prop: props[index], cellIds: [...ids] }));
    },
    worldToDisplay(view: RView, x: number, y: number, z: number): [number, number] {
      const ren = (view as WasmView).ren;
      vtk.call(ren, "SetWorldPoint", x, y, z, 1);
      vtk.call(ren, "WorldToDisplay");
      const d = toNumbers(vtk.call(ren, "GetDisplayPoint"));
      const r = cssRect();
      const sx = r.width > 0 ? canvas.width / r.width : dpr();
      const sy = r.height > 0 ? canvas.height / r.height : dpr();
      return [(d[0] ?? 0) / sx, (canvas.height - (d[1] ?? 0)) / sy];
    },
    viewTile(view: RView): TileRect {
      const [x0, y0, x1, y1] = (view as WasmView).viewport;
      const r = cssRect();
      return { left: x0 * r.width, top: (1 - y1) * r.height, width: (x1 - x0) * r.width, height: (y1 - y0) * r.height };
    },
    pokedView(): RView | undefined {
      return poked;
    },
    setInteractionMode(m: "rotate" | "pan"): void {
      mode = m;
    },
    setNavPreset(p: "default" | "fusion" | "touchpad"): void {
      navPreset = p;
    },
    createOrientationMarker(getView: () => RView, onSnap: (normal: Vec3, up?: Vec3) => void, theme: string): OrientationMarker {
      marker?.dispose();
      marker = new ViewMarker(canvas, getView, onSnap);
      return marker;
    },
    resize,
    render: renderNow,
    captureFrame(ctx, width, height, background): void {
      if (!caps.syncRender) throw new Error("This renderer cannot capture synchronously.");
      validateRenderCapture(canvas, width, height);
      const size = [canvas.width, canvas.height];
      const backgrounds = viewOrder.map(v => ({ v, rgb: v.getBackground(), alpha: Number(vtk.call(v.ren, "GetBackgroundAlpha")) }));
      vtk.drainErrors();
      try {
        canvas.width = width; canvas.height = height;
        vtk.call(rw, "SetSize", width, height);
        if (background) for (const { v } of backgrounds) {
          v.setBackground(background[0], background[1], background[2]);
          vtk.call(v.ren, "SetBackgroundAlpha", background[3]);
        }
        vtk.call(rw, "Render");
        const errors = vtk.drainErrors();
        if (errors.length) throw new Error(`Capture failed: ${errors.join("; ")}`);
        ctx.drawImage(canvas, 0, 0);
        marker?.capture(ctx, width, height);
      } finally {
        for (const { v, rgb, alpha } of backgrounds) {
          v.setBackground(...rgb);
          vtk.call(v.ren, "SetBackgroundAlpha", alpha);
        }
        canvas.width = size[0]; canvas.height = size[1];
        vtk.call(rw, "SetSize", ...size);
        renderNow();
      }
    },
    async captureImage(): Promise<string> {
      renderNow();
      // Same task as the draw: the drawing buffer is not preserved (G0.7).
      return marker?.image() ?? canvas.toDataURL("image/png");
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", endDrag);
      canvas.removeEventListener("pointercancel", endDrag);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("contextmenu", onContextMenu);
      marker?.dispose();
      vtk.releaseAll();
      try {
        session.delete?.();
      } catch {
        /* already gone */
      }
      delete M.specialHTMLTargets[key];
      canvas.remove();
    },
  };
  return backend;
}
