import { validateRenderCapture } from "../captureLimits";
// The vtk.js implementation of the renderer boundary (webview/render/backend.ts).
//
// Every vtk.js call the webview makes now lives under webview/render/vtkjs/.
// The code here is main.ts's former scene plumbing moved behind the interfaces
// with the SAME calls in the SAME order — the renderer-boundary refactor is
// gated on pixel-identical parity captures (scripts/render-parity/), so this
// file is deliberately a transcription, not a redesign.

import "@kitware/vtk.js/Rendering/Profiles/Geometry";
// Registers the OpenGL peer. The Geometry profile does NOT include
// Glyph3DMapper, so without this a glyph actor is built and added to the
// renderer but draws nothing at all.
import "@kitware/vtk.js/Rendering/OpenGL/Glyph3DMapper";
// Same for the ray-cast impostor mappers (roadmap item 22 A).
import "@kitware/vtk.js/Rendering/OpenGL/SphereMapper";
import "@kitware/vtk.js/Rendering/OpenGL/StickMapper";
import vtkGenericRenderWindow from "@kitware/vtk.js/Rendering/Misc/GenericRenderWindow";
import macro from "@kitware/vtk.js/macros";
import vtkActor from "@kitware/vtk.js/Rendering/Core/Actor";
import type { TileRect } from "../../../src/parser/render/labelLayout";
import type { LightPlacement } from "../../../src/parser/render/lightMode";
import vtkPixelSpaceCallbackMapper from "@kitware/vtk.js/Rendering/Core/PixelSpaceCallbackMapper";
import "@kitware/vtk.js/Rendering/OpenGL/PixelSpaceCallbackMapper";
import { createPlaneWidget } from "./widgets";
import { createVolume } from "./volume";
import vtkLight from "@kitware/vtk.js/Rendering/Core/Light";
import vtkRenderer from "@kitware/vtk.js/Rendering/Core/Renderer";
import vtkMapper from "@kitware/vtk.js/Rendering/Core/Mapper";
import vtkGlyph3DMapper from "@kitware/vtk.js/Rendering/Core/Glyph3DMapper";
import vtkSphereMapper from "@kitware/vtk.js/Rendering/Core/SphereMapper";
import vtkStickMapper from "@kitware/vtk.js/Rendering/Core/StickMapper";
import vtkPolyData from "@kitware/vtk.js/Common/DataModel/PolyData";
import vtkDataArray from "@kitware/vtk.js/Common/Core/DataArray";
import vtkPlane from "@kitware/vtk.js/Common/DataModel/Plane";
import vtkHardwareSelector from "@kitware/vtk.js/Rendering/OpenGL/HardwareSelector";
import * as HardwareSelectorConstants from "@kitware/vtk.js/Rendering/OpenGL/HardwareSelector/Constants";
import { FieldAssociations } from "@kitware/vtk.js/Common/DataModel/DataSet/Constants";
import vtkPolyDataNormals from "@kitware/vtk.js/Filters/Core/PolyDataNormals";
import { computeFeatureNormalsW as computeFeatureNormals } from "../../wasmCore";
import vtkCellPicker from "@kitware/vtk.js/Rendering/Core/CellPicker";
import vtkArrowSource from "@kitware/vtk.js/Filters/Sources/ArrowSource";
import vtkSphereSource from "@kitware/vtk.js/Filters/Sources/SphereSource";
import vtkCylinderSource from "@kitware/vtk.js/Filters/Sources/CylinderSource";
import vtkCubeSource from "@kitware/vtk.js/Filters/Sources/CubeSource";
import { unitIBeamX } from "../../../src/parser/render/glyphSources";
import vtkInteractorStyleManipulator from "@kitware/vtk.js/Interaction/Style/InteractorStyleManipulator";
import vtkMouseCameraTrackballRotateManipulator from "@kitware/vtk.js/Interaction/Manipulators/MouseCameraTrackballRotateManipulator";
import vtkMouseCameraTrackballPanManipulator from "@kitware/vtk.js/Interaction/Manipulators/MouseCameraTrackballPanManipulator";
import vtkMouseCameraTrackballZoomManipulator from "@kitware/vtk.js/Interaction/Manipulators/MouseCameraTrackballZoomManipulator";

import type { PaneViewport } from "../../../src/parser/paneLayout";
import type {
  BackendCaps,
  Bounds6,
  CoincidentOffset,
  DisplayGeometry,
  GlyphSet,
  GridAxes,
  OrientationMarker,
  DepthSnapshot,
  PickHit,
  PropStyle,
  RegionPick,
  RCamera,
  RGB,
  RGeometry,
  RPlane,
  RProp,
  RPlaneWidget,
  RView,
  RVolume,
  RenderBackend,
  ScalarBar,
  ScalarColoring,
  Vec3,
  VolumeLattice,
} from "../backend";
import { decodeRegionCells } from "../../../src/parser/render/hardwareSelection";
import { ctfFromPoints } from "./colorTransfer";
import { setupScalarBar } from "./scalarBar";
import { setupGridAxes } from "./gridAxes";
import { ViewMarker } from "../orientationMarker";

class VtkJsCamera implements RCamera {
  constructor(readonly camera: any) {}
  getPosition(): Vec3 {
    return this.camera.getPosition();
  }
  setPosition(x: number, y: number, z: number): void {
    this.camera.setPosition(x, y, z);
  }
  getFocalPoint(): Vec3 {
    return this.camera.getFocalPoint();
  }
  setFocalPoint(x: number, y: number, z: number): void {
    this.camera.setFocalPoint(x, y, z);
  }
  getViewUp(): Vec3 {
    return this.camera.getViewUp();
  }
  setViewUp(x: number, y: number, z: number): void {
    this.camera.setViewUp(x, y, z);
  }
  getParallelProjection(): boolean {
    return this.camera.getParallelProjection();
  }
  setParallelProjection(on: boolean): void {
    this.camera.setParallelProjection(on);
  }
  getParallelScale(): number {
    return this.camera.getParallelScale();
  }
  setParallelScale(scale: number): void {
    this.camera.setParallelScale(scale);
  }
  getViewAngle(): number {
    return this.camera.getViewAngle();
  }
  getDistance(): number {
    return this.camera.getDistance();
  }
  getDirectionOfProjection(): Vec3 {
    return this.camera.getDirectionOfProjection();
  }
  azimuth(degrees: number): void {
    this.camera.azimuth(degrees);
  }
  elevation(degrees: number): void {
    this.camera.elevation(degrees);
  }
  dolly(factor: number): void {
    this.camera.dolly(factor);
  }
  orthogonalizeViewUp(): void {
    this.camera.orthogonalizeViewUp();
  }
}

class VtkJsGeometry implements RGeometry {
  constructor(
    readonly kind: "mesh" | "glyphs",
    readonly polyData: any,
    readonly data?: DisplayGeometry,
    readonly glyphs?: { set: GlyphSet; source: any }
  ) {}
  private smooth = new Map<number, any>();
  /**
   * The polydata with point normals attached, built once per feature angle.
   * At 180 degrees every cell at a point is averaged (vtk.js
   * `PolyDataNormals`); below that the points are split along hard edges by
   * `computeFeatureNormals` (display only, cell order unchanged).
   */
  smoothPolyData(angle = 180): any {
    const key = angle >= 180 ? 180 : angle;
    let out = this.smooth.get(key);
    if (!out) {
      if (key >= 180 || !this.polyData.getPolys().getNumberOfValues()) {
        const f: any = vtkPolyDataNormals.newInstance();
        f.setInputData(this.polyData);
        f.update();
        out = f.getOutputData();
      } else {
        out = splitNormalsPolyData(this.polyData, key);
      }
      this.smooth.set(key, out);
    }
    return out;
  }
  // vtk.js data objects are garbage collected with the mappers that reference
  // them; the scene code never deleted polydata explicitly, and removing a
  // layer already deletes every actor over it.
  dispose(): void {}
}

/** Builds the feature-angle smooth copy of `src` (points split along hard edges, normals attached). */
function splitNormalsPolyData(src: any, angle: number): any {
  const pts: Float32Array = src.getPoints().getData();
  const polys: Uint32Array = src.getPolys().getData();
  const r = computeFeatureNormals(pts, polys, angle);
  const pd = vtkPolyData.newInstance();
  pd.getPoints().setData(r.points, 3);
  pd.getPolys().setData(r.polys);
  const lines = src.getLines().getData();
  if (lines && lines.length > 0) pd.getLines().setData(lines);
  const verts = src.getVerts().getData();
  if (verts && verts.length > 0) pd.getVerts().setData(verts);
  const ps = src.getPointData().getScalars();
  if (ps) {
    const from: ArrayLike<number> = ps.getData();
    const to = new (from.constructor as { new (n: number): Float32Array })(r.pointSource.length);
    for (let i = 0; i < r.pointSource.length; i++) to[i] = from[r.pointSource[i]];
    pd.getPointData().setScalars(vtkDataArray.newInstance({ name: ps.getName(), numberOfComponents: 1, values: to }));
  }
  const cs = src.getCellData().getScalars();
  if (cs) pd.getCellData().setScalars(cs);
  pd.getPointData().setNormals(vtkDataArray.newInstance({ name: "Normals", numberOfComponents: 3, values: r.normals }));
  return pd;
}

function meshPolyData(g: DisplayGeometry): any {
  const pd = vtkPolyData.newInstance();
  pd.getPoints().setData(g.points, 3);
  if (g.polys) pd.getPolys().setData(g.polys);
  if (g.lines) pd.getLines().setData(g.lines);
  if (g.verts) pd.getVerts().setData(g.verts);
  if (g.pointScalars) {
    pd.getPointData().setScalars(
      vtkDataArray.newInstance({ name: g.pointScalars.name, numberOfComponents: 1, values: g.pointScalars.values })
    );
  } else if (g.cellScalars) {
    pd.getCellData().setScalars(
      vtkDataArray.newInstance({ name: g.cellScalars.name, numberOfComponents: 1, values: g.cellScalars.values })
    );
  }
  return pd;
}

function glyphSource(set: GlyphSet): any {
  switch (set.source.kind) {
    case "arrow":
      return vtkArrowSource.newInstance();
    case "sphere":
      return vtkSphereSource.newInstance({
        radius: 1,
        thetaResolution: set.source.resolution,
        phiResolution: set.source.resolution,
      });
    case "cylinderX":
      // A unit cylinder along +X: height 1 and radius 0.5 make a
      // [length, diameter, diameter] scale array read directly.
      return vtkCylinderSource.newInstance({
        height: 1,
        radius: 0.5,
        resolution: set.source.resolution,
        center: [0, 0, 0],
        direction: [1, 0, 0],
        capping: true,
      });
    case "boxX":
      return vtkCubeSource.newInstance({
        xLength: 1,
        yLength: 1,
        zLength: 1,
        center: [0, 0, 0],
      });
    case "iBeamX":
      // No vtk I-beam source exists: the unit section is polydata built by
      // `unitIBeamX`, handed to the mapper as input data (port 1) instead of
      // through an output port — see setGeometry.
      return { __iBeamPolyData: meshPolyData(unitIBeamX()) };
    case "impostorSphere":
    case "impostorStick":
      return undefined; // no source shape: the mapper draws the glyph itself
  }
}

/**
 * An actor whose bounds grow by the current shader deformation, so the camera's
 * near and far planes never cut a shape the buffers know nothing about.
 */
function newWarpableActor(reach: () => number): any {
  return macro.newInstance((publicAPI: any, model: any, initial: object) => {
    vtkActor.extend(publicAPI, model, initial);
    const base = publicAPI.getBounds;
    publicAPI.getBounds = () => {
      const b = base();
      const r = reach();
      return !b || r === 0 ? b : [b[0] - r, b[1] + r, b[2] - r, b[3] + r, b[4] - r, b[5] + r];
    };
  }, "vtkActor")();
}

/** `vertexMC` becomes the displaced position for everything vtk.js generates after its declaration. */
const WARP_VERTEX_SHADER = `attribute vec4 vertexMC;
attribute vec3 warpMC;
uniform vec3 warpScale;
vec4 warpedVertexMC() { return vec4(vertexMC.xyz + warpMC * warpScale, vertexMC.w); }
#define vertexMC warpedVertexMC()`;

class VtkJsProp implements RProp {
  private warp: { scale: number; largest: number } | undefined;
  readonly actor: any = newWarpableActor(() => (this.warp ? Math.abs(this.warp.scale) * this.warp.largest : 0));
  mapper: any;
  geometry: VtkJsGeometry | undefined;
  private coloring: ScalarColoring | undefined;
  private clip: VtkJsPlane | undefined;
  private offset: CoincidentOffset | undefined;

  constructor(private readonly registry: WeakMap<object, VtkJsProp>) {
    registry.set(this.actor, this);
  }

  setGeometry(geometry: RGeometry): void {
    const g = geometry as VtkJsGeometry;
    this.geometry = g;
    let mapper: any;
    if (g.kind === "glyphs" && g.glyphs) {
      const { set, source } = g.glyphs;
      if (set.source.kind === "impostorSphere") {
        mapper = vtkSphereMapper.newInstance();
        mapper.setScaleArray(set.scaleArray);
        mapper.setScaleFactor(set.scaleFactor);
        mapper.setInputData(g.polyData);
      } else if (set.source.kind === "impostorStick") {
        mapper = vtkStickMapper.newInstance();
        mapper.setScaleArray(set.scaleArray);
        mapper.setOrientationArray(set.orientationArray);
        mapper.setInputData(g.polyData);
      } else {
        mapper = vtkGlyph3DMapper.newInstance();
        mapper.setInputData(g.polyData, 0);
        if (set.source.kind === "iBeamX") {
          // Polydata, not a source algorithm: feed it as input data on port 1.
          mapper.setInputData((source as { __iBeamPolyData: unknown }).__iBeamPolyData, 1);
        } else {
          mapper.setInputConnection(source.getOutputPort(), 1);
        }
        if (set.orientationArray) {
          mapper.setOrientationArray(set.orientationArray);
          mapper.setOrientationModeToDirection();
        }
        // setScaleArray exists at runtime (macro.setGet) but is missing from vtk.js TS typedefs.
        mapper.setScaleArray(set.scaleArray);
        if (set.scaleMode === "components") mapper.setScaleModeToScaleByComponents();
        else mapper.setScaleModeToScaleByMagnitude();
        mapper.setScaleFactor(set.scaleFactor);
      }
    } else {
      mapper = vtkMapper.newInstance();
      mapper.setInputData(this.smoothShading ? g.smoothPolyData(this.smoothAngle) : g.polyData);
    }
    this.mapper = mapper;
    if (this.coloring) this.applyColoring(this.coloring);
    if (this.offset) this.applyOffset(this.offset);
    this.actor.setMapper(mapper);
    if (this.clip) mapper.addClippingPlane(this.clip.plane);
  }

  setVisible(on: boolean): void {
    this.actor.setVisibility(on);
  }

  setPickable(on: boolean): void {
    this.actor.setPickable(on);
  }

  private smoothShading = false;
  private smoothAngle = 30;

  setStyle(s: PropStyle): void {
    const p = this.actor.getProperty();
    const angleChanged = s.smoothAngle !== undefined && s.smoothAngle !== this.smoothAngle;
    if (angleChanged) this.smoothAngle = s.smoothAngle as number;
    if ((s.smoothShading !== undefined && s.smoothShading !== this.smoothShading) || (angleChanged && this.smoothShading)) {
      if (s.smoothShading !== undefined) this.smoothShading = s.smoothShading;
      if (this.geometry?.kind === "mesh" && this.mapper) {
        this.mapper.setInputData(this.smoothShading ? this.geometry.smoothPolyData(this.smoothAngle) : this.geometry.polyData);
        if (this.smoothShading) p.setInterpolationToPhong();
        else p.setInterpolationToGouraud(); // vtk.js default
      }
    }
    if (s.color) p.setColor(s.color[0], s.color[1], s.color[2]);
    if (s.edgeVisible !== undefined) p.setEdgeVisibility(s.edgeVisible);
    if (s.edgeColor) p.setEdgeColor(s.edgeColor[0], s.edgeColor[1], s.edgeColor[2]);
    if (s.representation !== undefined) p.setRepresentation(s.representation);
    if (s.opacity !== undefined) p.setOpacity(s.opacity);
    if (s.pointSize !== undefined) p.setPointSize(s.pointSize);
    if (s.lineWidth !== undefined) p.setLineWidth(s.lineWidth);
    if (s.specular !== undefined) p.setSpecular(s.specular);
    if (s.ambient !== undefined) p.setAmbient(s.ambient);
    if (s.diffuse !== undefined) p.setDiffuse(s.diffuse);
    if (s.backfaceCulling !== undefined) p.setBackfaceCulling(s.backfaceCulling);
  }

  setColoring(coloring: ScalarColoring): void {
    this.coloring = coloring;
    if (coloring.kind === "flat") {
      const [r, g, b] = coloring.rgb;
      this.actor.getProperty().setColor(r, g, b);
    }
    if (this.mapper) this.applyColoring(coloring);
  }

  private applyColoring(c: ScalarColoring): void {
    const m = this.mapper;
    if (c.kind !== "mapped") {
      m.setScalarVisibility(false);
      return;
    }
    m.setLookupTable(ctfFromPoints(c.ctfPoints));
    m.setUseLookupTableScalarRange(true);
    m.setScalarRange(c.range[0], c.range[1]);
    m.setScalarVisibility(true);
    if (c.association === "point") m.setScalarModeToUsePointData();
    else m.setScalarModeToUseCellData();
    if (c.arrayName) m.setColorByArrayName(c.arrayName);
    else m.setInterpolateScalarsBeforeMapping(c.interpolateBeforeMapping);
  }

  setClipPlane(plane: RPlane | undefined): void {
    this.clip = plane as VtkJsPlane | undefined;
    if (!this.mapper) return;
    this.mapper.removeAllClippingPlanes();
    if (this.clip) this.mapper.addClippingPlane(this.clip.plane);
  }

  setCoincidentOffset(offset: CoincidentOffset): void {
    this.offset = offset;
    if (this.mapper) this.applyOffset(offset);
  }

  private applyOffset(o: CoincidentOffset): void {
    // Added at runtime by implementCoincidentTopologyMethods, absent from the TS stubs.
    const m = this.mapper;
    if (o.polygon) {
      m.setResolveCoincidentTopologyToPolygonOffset();
      m.setRelativeCoincidentTopologyPolygonOffsetParameters(o.polygon[0], o.polygon[1]);
    }
    if (o.line) {
      m.setResolveCoincidentTopologyToPolygonOffset();
      m.setRelativeCoincidentTopologyLineOffsetParameters(o.line[0], o.line[1]);
    }
  }

  setWarp(displacements: Float32Array): boolean {
    const input = this.mapper?.getInputData?.();
    if (this.geometry?.kind !== "mesh" || !input || displacements.length !== input.getPoints().getNumberOfPoints() * 3) return false;
    let largest = 0;
    for (let i = 0; i < displacements.length; i += 3) {
      largest = Math.max(largest, Math.hypot(displacements[i], displacements[i + 1], displacements[i + 2]));
    }
    const warp = { scale: 0, largest };
    this.warp = warp;
    input.getPointData().addArray(vtkDataArray.newInstance({ name: "warp", numberOfComponents: 3, values: displacements }));
    this.mapper.setCustomShaderAttributes(["warp"]);
    const props = this.mapper.getViewSpecificProperties();
    props.OpenGL = {
      ShaderReplacements: [
        { shaderType: "Vertex", originalValue: "attribute vec4 vertexMC;", replaceFirst: true, replacementValue: WARP_VERTEX_SHADER, replaceAll: false },
      ],
    };
    props.ShadersCallbacks = [{
      userData: undefined,
      callback: (_: unknown, cellBO: any) => {
        const program = cellBO.getProgram();
        if (!program.isUniformUsed("warpScale")) return;
        // Far-from-origin meshes are stored shifted and scaled; displacements only need the scale.
        const vbo = cellBO.getCABO();
        const k = vbo.getCoordShiftAndScaleEnabled() ? vbo.getCoordScale() : [1, 1, 1];
        program.setUniform3f("warpScale", warp.scale * k[0], warp.scale * k[1], warp.scale * k[2]);
      },
    }];
    this.mapper.modified();
    return true;
  }

  setWarpScale(scale: number): void {
    if (this.warp) this.warp.scale = scale;
  }

  getBounds(): Bounds6 | undefined {
    return this.actor.getBounds();
  }

  dispose(): void {
    this.registry.delete(this.actor);
    this.actor.delete();
  }
}

class VtkJsPlane implements RPlane {
  readonly plane: any = vtkPlane.newInstance();
  setOrigin(o: Vec3): void {
    this.plane.setOrigin(o);
  }
  setNormal(n: Vec3): void {
    this.plane.setNormal(n);
  }
  getOrigin(): Vec3 {
    return this.plane.getOrigin();
  }
  getNormal(): Vec3 {
    return this.plane.getNormal();
  }
  dispose(): void {
    this.plane.delete();
  }
}

class VtkJsView implements RView {
  private cam: VtkJsCamera | undefined;
  /** Normalised viewport, y from the BOTTOM (as vtk.js stores it). */
  viewport: [number, number, number, number] = [0, 0, 1, 1];
  canvas: HTMLCanvasElement | undefined;
  private depthProbe: { actor: any; texels?: Uint8Array; snapshot?: DepthSnapshot } | undefined;
  constructor(
    readonly renderer: any,
    private readonly renderWindow: any,
    private readonly onDispose: (v: VtkJsView) => void
  ) {}
  getActiveCamera(): RCamera {
    const c = this.renderer.getActiveCamera();
    if (!this.cam || this.cam.camera !== c) this.cam = new VtkJsCamera(c);
    return this.cam;
  }
  setViewport(x0: number, y0: number, x1: number, y1: number): void {
    this.viewport = [x0, y0, x1, y1];
    this.renderer.setViewport(x0, y0, x1, y1);
  }
  createPlaneWidget(onChange: (origin: Vec3, normal: Vec3) => void, onInteraction: (active: boolean) => void): RPlaneWidget {
    return createPlaneWidget(this.renderer, onChange, onInteraction);
  }
  createVolume(lattice: VolumeLattice): RVolume {
    return createVolume(this.renderer, lattice);
  }
  compositeMatrix(): number[] {
    const c = this.canvas;
    const [x0, y0, x1, y1] = this.viewport;
    const w = (c?.width ?? 1) * (x1 - x0);
    const h = (c?.height ?? 1) * (y1 - y0);
    const m = this.renderer.getActiveCamera().getCompositeProjectionMatrix(h > 0 ? w / h : 1, -1, 1);
    return Array.from(m as ArrayLike<number>);
  }
  depthSnapshot(on: boolean): DepthSnapshot | undefined {
    if (!on) {
      if (this.depthProbe) {
        this.renderer.removeActor(this.depthProbe.actor);
        this.depthProbe = undefined;
      }
      return undefined;
    }
    if (!this.depthProbe) {
      // A one-point prop whose only job is to have vtk.js hand us the depth
      // texels after its opaque pass; the per-point callback is not used.
      const probe: { actor: any; texels?: Uint8Array; snapshot?: DepthSnapshot } = { actor: undefined };
      const poly = vtkPolyData.newInstance();
      poly.getPoints().setData(new Float32Array(3), 3);
      const mapper = vtkPixelSpaceCallbackMapper.newInstance({
        useZValues: true,
        callback: (_coords: unknown, _cam: unknown, _aspect: unknown, depth: Uint8Array | null) => {
          if (depth) {
            probe.texels = depth;
            probe.snapshot = undefined;
          }
        },
      });
      mapper.setInputData(poly);
      probe.actor = vtkActor.newInstance();
      probe.actor.setMapper(mapper);
      probe.actor.getProperty().setOpacity(1);
      probe.actor.setPickable(false);
      this.renderer.addActor(probe.actor);
      this.depthProbe = probe;
      return undefined;
    }
    const probe = this.depthProbe;
    if (!probe.texels) return undefined;
    if (!probe.snapshot) {
      const c = this.canvas;
      const width = c?.width ?? 0;
      const height = c?.height ?? 0;
      if (probe.texels.length !== width * height * 4) return undefined;
      // Keep the RGBA depth texels raw: converting every pixel to a Float32Array
      // each rendered frame was a multi-millisecond cost inside the label pass.
      // Label occlusion compares the two RG bytes directly (labelLayout.ts).
      probe.snapshot = { texels: probe.texels, width, height };
    }
    return probe.snapshot;
  }
  setBackground(r: number, g: number, b: number): void {
    this.renderer.setBackground(r, g, b);
  }
  getBackground(): RGB {
    return this.renderer.getBackground();
  }
  private fixedLight: any;
  setLight(placement: LightPlacement | null): void {
    const r = this.renderer;
    if (this.fixedLight) {
      r.removeLight(this.fixedLight);
      this.fixedLight.delete?.();
      this.fixedLight = undefined;
    }
    if (!placement) {
      // Back to the renderer's own camera-following headlight.
      r.setAutomaticLightCreation(true);
      r.removeAllLights();
      r.createLight();
      return;
    }
    r.setAutomaticLightCreation(false);
    r.removeAllLights();
    const l = vtkLight.newInstance({ positional: placement.positional });
    l.setLightTypeToSceneLight();
    l.setPosition(...placement.position);
    l.setFocalPoint(...placement.focalPoint);
    r.addLight(l);
    this.fixedLight = l;
  }
  addProp(prop: RProp): void {
    this.renderer.addActor((prop as VtkJsProp).actor);
  }
  removeProp(prop: RProp): void {
    this.renderer.removeActor((prop as VtkJsProp).actor);
  }
  resetCamera(bounds?: Bounds6): void {
    if (bounds) this.renderer.resetCamera(bounds);
    else this.renderer.resetCamera();
  }
  resetCameraClippingRange(): void {
    this.renderer.resetCameraClippingRange();
  }
  computeVisiblePropBounds(): Bounds6 {
    return this.renderer.computeVisiblePropBounds();
  }
  createScalarBar(theme: string): ScalarBar {
    return setupScalarBar(this.renderer, theme);
  }
  createGridAxes(theme: string): GridAxes {
    return setupGridAxes(this.renderer, theme);
  }
  dispose(): void {
    this.renderWindow.removeRenderer(this.renderer);
    this.renderer.delete();
    this.onDispose(this);
  }
}

export interface VtkJsBackendOptions {
  container: HTMLElement;
  background: RGB;
}

export function createVtkJsBackend(opts: VtkJsBackendOptions): RenderBackend {
  const grw: any = vtkGenericRenderWindow.newInstance({ background: opts.background });
  grw.setContainer(opts.container);
  const renderWindow: any = grw.getRenderWindow();
  const apiRW: any = grw.getApiSpecificRenderWindow ? grw.getApiSpecificRenderWindow() : grw.getOpenGLRenderWindow();
  // The canvas is created synchronously by grw.setContainer().
  const canvas = opts.container.querySelector("canvas") as HTMLCanvasElement;

  let marker: ViewMarker | undefined;
  let markerSubscription: { unsubscribe(): void } | undefined;
  const propRegistry = new WeakMap<object, VtkJsProp>();
  const views = new Map<any, VtkJsView>();
  const forget = (v: VtkJsView): void => {
    views.delete(v.renderer);
  };
  const wrap = (r: any): VtkJsView => {
    const v = new VtkJsView(r, renderWindow, forget);
    v.canvas = canvas;
    views.set(r, v);
    return v;
  };
  const firstView = wrap(grw.getRenderer());

  // --- Interactor style ---------------------------------------------------
  // vtk.js routes each event to the renderer under the pointer and normalizes
  // drags by that renderer's own viewport, so split panes need no input gate.
  const istyle = vtkInteractorStyleManipulator.newInstance();
  const rotateManip = vtkMouseCameraTrackballRotateManipulator.newInstance({ button: 1 });
  const panManipLeft = vtkMouseCameraTrackballPanManipulator.newInstance({ button: 1 });
  const panManipLeftShift = vtkMouseCameraTrackballPanManipulator.newInstance({ button: 1, shift: true });
  const panManipMiddle = vtkMouseCameraTrackballPanManipulator.newInstance({ button: 2 });
  const rotateManipMiddleShift = vtkMouseCameraTrackballRotateManipulator.newInstance({ button: 2, shift: true });
  const zoomManip = vtkMouseCameraTrackballZoomManipulator.newInstance({ scrollEnabled: true, dragEnabled: false });
  const zoomManipRight = vtkMouseCameraTrackballZoomManipulator.newInstance({ button: 3 });
  let curMode: "rotate" | "pan" = "rotate";
  let curPreset: "default" | "fusion" | "touchpad" = "default";
  const applyInteractor = (): void => {
    istyle.removeAllMouseManipulators();
    istyle.addMouseManipulator(curMode === "rotate" ? rotateManip : panManipLeft);
    if (curPreset === "touchpad") istyle.addMouseManipulator(panManipLeftShift);
    istyle.addMouseManipulator(panManipMiddle);
    if (curPreset === "fusion") istyle.addMouseManipulator(rotateManipMiddleShift);
    istyle.addMouseManipulator(zoomManip);
    istyle.addMouseManipulator(zoomManipRight);
  };
  const setMode = (mode: "rotate" | "pan"): void => {
    curMode = mode;
    applyInteractor();
  };
  const setNavPreset = (preset: "default" | "fusion" | "touchpad"): void => {
    curPreset = preset;
    applyInteractor();
  };
  applyInteractor();
  grw.getInteractor().setInteractorStyle(istyle);
  grw.resize();

  const cellPicker = vtkCellPicker.newInstance();
  let hardwareSelector: any;
  const caps: BackendCaps = { syncRender: true, sphereImpostors: true, stickImpostors: true, hardwareSelection: true, displayFilters: true, lightModes: true, gpuLabels: true, gpuWarp: true, widgets: true, volume: true };

  return {
    kind: "vtkjs",
    caps,
    canvas,
    firstView,
    createView(vp: PaneViewport): RView {
      const r: any = vtkRenderer.newInstance();
      renderWindow.addRenderer(r);
      r.setViewport(...vp);
      return wrap(r);
    },
    createGeometry(data: DisplayGeometry): RGeometry {
      return new VtkJsGeometry("mesh", meshPolyData(data), data);
    },
    createGlyphGeometry(set: GlyphSet): RGeometry {
      const pd = vtkPolyData.newInstance();
      pd.getPoints().setData(set.anchors, 3);
      for (const a of set.arrays) {
        const arr = vtkDataArray.newInstance({ name: a.name, numberOfComponents: a.components, values: a.values });
        if (a.role === "vectors") pd.getPointData().setVectors(arr);
        else if (a.role === "scalars") pd.getPointData().setScalars(arr);
        else pd.getPointData().addArray(arr);
      }
      return new VtkJsGeometry("glyphs", pd, undefined, { set, source: glyphSource(set) });
    },
    createProp(): RProp {
      return new VtkJsProp(propRegistry);
    },
    createPlane(): RPlane {
      return new VtkJsPlane();
    },
    pick(view: RView, cssX: number, cssYFromBottom: number): PickHit<RProp> | undefined {
      // The picker works in the render window's own pixels, and
      // GenericRenderWindow sizes the canvas at CSS size x devicePixelRatio.
      const cr = canvas.getBoundingClientRect();
      const sx = cr.width > 0 ? canvas.width / cr.width : 1;
      const sy = cr.height > 0 ? canvas.height / cr.height : 1;
      cellPicker.pick([cssX * sx, cssYFromBottom * sy, 0], (view as VtkJsView).renderer);
      // vtkPicker.getMapper() is never populated by pick() in this vtk.js
      // version — getActors() IS, sorted closest-first.
      const actor = cellPicker.getActors()[0];
      if (!actor?.getMapper()) return undefined;
      const prop = propRegistry.get(actor);
      if (!prop) return undefined;
      const positions: Vec3[] = cellPicker.getPickedPositions();
      return { prop, cellId: cellPicker.getCellId(), position: positions.length ? positions[0] : [0, 0, 0] };
    },
    selectRegion(view, region, inside): RegionPick<RProp>[] {
      const renderer = (view as VtkJsView).renderer;
      const cr = canvas.getBoundingClientRect();
      const sx = cr.width > 0 ? canvas.width / cr.width : 1;
      const sy = cr.height > 0 ? canvas.height / cr.height : 1;
      const x0 = Math.max(0, Math.floor(Math.min(region.left, region.right) * sx));
      const x1 = Math.min(canvas.width - 1, Math.floor(Math.max(region.left, region.right) * sx));
      const y0 = Math.max(0, Math.floor(Math.min(region.bottom, region.top) * sy));
      const y1 = Math.min(canvas.height - 1, Math.floor(Math.max(region.bottom, region.top) * sy));
      if (x1 < x0 || y1 < y0) return [];
      hardwareSelector ??= vtkHardwareSelector.newInstance();
      const sel: any = hardwareSelector;
      sel.setFieldAssociation(FieldAssociations.FIELD_ASSOCIATION_CELLS);
      sel.attach(apiRW, renderer);
      sel.setArea(x0, y0, x1, y1);
      // Only pickable props take part: an overlay in front of a layer would
      // otherwise hide it from the id buffer, and cube axes, glyph layers and
      // the like are not selectable anyway. `pick` ignores them the same way.
      const hidden: any[] = [];
      for (const a of renderer.getActors()) {
        const mine = propRegistry.get(a);
        if (a.getVisibility() && !(mine && a.getPickable())) {
          a.setVisibility(false);
          hidden.push(a);
        }
      }
      let ok = false;
      try {
        ok = sel.captureBuffers();
      } finally {
        for (const a of hidden) a.setVisibility(true);
      }
      if (!ok) return [];
      const pass = (n: number) => sel.getPixelBuffer(n);
      const { ACTOR_PASS, ID_LOW24, ID_HIGH24 } = HardwareSelectorConstants.PassTypes;
      const actorPass = pass(ACTOR_PASS);
      const lowPass = pass(ID_LOW24);
      const highPass = pass(ID_HIGH24);
      const props: any[] = sel.get("props").props;
      const cells = decodeRegionCells(
        {
          width: x1 - x0 + 1,
          height: y1 - y0 + 1,
          actor: actorPass,
          low24: lowPass,
          high24: highPass ?? undefined,
        },
        props.length,
        inside ? (x, y) => inside((x0 + x + 0.5) / sx, (y0 + y + 0.5) / sy) : undefined
      );
      sel.releasePixBuffers();
      const out: RegionPick<RProp>[] = [];
      for (const [index, ids] of cells) {
        const prop = propRegistry.get(props[index]);
        if (prop) out.push({ prop, cellIds: [...ids] });
      }
      return out;
    },
    viewTile(view: RView): TileRect {
      const [x0, y0, x1, y1] = (view as VtkJsView).viewport;
      const r = canvas.getBoundingClientRect();
      return { left: x0 * r.width, top: (1 - y1) * r.height, width: (x1 - x0) * r.width, height: (y1 - y0) * r.height };
    },
    worldToDisplay(view: RView, x: number, y: number, z: number): [number, number] {
      const size = apiRW.getSize();
      const dpr = window.devicePixelRatio || 1;
      const disp = apiRW.worldToDisplay(x, y, z, (view as VtkJsView).renderer);
      return [disp[0] / dpr, (size[1] - disp[1]) / dpr];
    },
    pokedView(): RView | undefined {
      return views.get(grw.getInteractor().getCurrentRenderer());
    },
    setInteractionMode: setMode,
    setNavPreset,
    createOrientationMarker(getView: () => RView, onSnap: (normal: Vec3, up?: Vec3) => void, theme: string): OrientationMarker {
      markerSubscription?.unsubscribe();
      marker?.dispose();
      marker = new ViewMarker(canvas, getView, onSnap);
      // The interactor also renders directly while dragging and zooming.
      markerSubscription = grw.getInteractor().onRenderEvent(marker.sync);
      return marker;
    },
    resize(): void {
      grw.resize();
    },
    render(): void {
      marker?.sync();
      renderWindow.render();
    },
    captureFrame(ctx, width, height, background): void {
      validateRenderCapture(canvas, width, height);
      const size = [...apiRW.getSize()];
      const backgrounds = [...views.values()].map(v => [v.renderer, [...v.renderer.getBackground()]] as const);
      try {
        apiRW.setSize(width, height);
        if (background) backgrounds.forEach(([r]) => r.setBackground(...background));
        renderWindow.render();
        ctx.drawImage(canvas, 0, 0);
        marker?.capture(ctx, width, height);
      } finally {
        backgrounds.forEach(([r, bg]) => r.setBackground(...bg));
        apiRW.setSize(...size);
        renderWindow.render();
      }
    },
    async captureImage(): Promise<string> {
      renderWindow.render();
      return marker?.image() ?? canvas.toDataURL("image/png");
    },
    dispose(): void {
      markerSubscription?.unsubscribe();
      marker?.dispose();
      grw.delete();
    },
  };
}
