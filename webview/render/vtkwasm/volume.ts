// Image-data volume, orthogonal slices, and marching-cubes iso surfaces for
// the VTK-wasm backend (RVolume). Mirrors webview/render/vtkjs/volume.ts over
// the native VTK C++ session and frees every handle (including getter-returned
// properties and point-data objects) in dispose() per G0.10.

import { boundingBoxGeometry } from "../../../src/parser/render/planeWidgetDrag";
import type { Bounds6, DisplayGeometry } from "../../../src/parser/render/types";
import type { RVolume, VolumeLattice, VolumeMode } from "../backend";

const MAX_ISO = 4;

export interface WasmVolumeHost {
  create(cls: string): number;
  call(id: number, method: string, ...args: unknown[]): unknown;
  child(id: number, getter: string, ...args: unknown[]): number;
  ref(id: number): { Id: number };
  upload(ta: Float32Array | Int32Array, nComp: number, name?: string): number;
  free(id: number | undefined): void;
  buildPolyData(g: DisplayGeometry): { pd: number; owned: number[] };
}

export function createWasmVolume(
  vtk: WasmVolumeHost,
  ren: number,
  renderNow: () => void,
  lattice: VolumeLattice
): RVolume {
  const image = vtk.create("vtkImageData");
  vtk.call(image, "SetDimensions", lattice.dims[0], lattice.dims[1], lattice.dims[2]);
  vtk.call(image, "SetSpacing", lattice.spacing[0], lattice.spacing[1], lattice.spacing[2]);
  vtk.call(image, "SetOrigin", lattice.origin[0], lattice.origin[1], lattice.origin[2]);
  const scalars = vtk.upload(lattice.values, 1, lattice.name);
  const pdAttr = vtk.child(image, "GetPointData");
  vtk.call(pdAttr, "SetScalars", vtk.ref(scalars));
  vtk.free(pdAttr);

  const ctf = vtk.create("vtkColorTransferFunction");
  vtk.call(ctf, "SetColorSpaceToRGB");
  const opacity = vtk.create("vtkPiecewiseFunction");

  // --- volume ---
  const volMapper = vtk.create("vtkGPUVolumeRayCastMapper");
  vtk.call(volMapper, "SetInputData", vtk.ref(image));
  vtk.call(volMapper, "SetSampleDistance", Math.max(1e-9, 0.7 * Math.min(...lattice.spacing)));
  vtk.call(volMapper, "SetAutoAdjustSampleDistances", 1);
  const volume = vtk.create("vtkVolume");
  const volProp = vtk.create("vtkVolumeProperty");
  vtk.call(volProp, "SetRGBTransferFunction", 0, vtk.ref(ctf));
  vtk.call(volProp, "SetScalarOpacity", 0, vtk.ref(opacity));
  vtk.call(volProp, "SetInterpolationTypeToLinear");
  vtk.call(volProp, "SetShade", 0, 0);
  vtk.call(volume, "SetMapper", vtk.ref(volMapper));
  vtk.call(volume, "SetProperty", vtk.ref(volProp));

  // --- orthogonal slices ---
  const slices = [0, 1, 2].map((axis) => {
    const mapper = vtk.create("vtkImageSliceMapper");
    vtk.call(mapper, "SetInputData", vtk.ref(image));
    vtk.call(mapper, "SetOrientation", axis);
    const prop = vtk.create("vtkImageProperty");
    vtk.call(prop, "SetLookupTable", vtk.ref(ctf));
    vtk.call(prop, "SetUseLookupTableScalarRange", 1);
    vtk.call(prop, "SetInterpolationTypeToLinear");
    const actor = vtk.create("vtkImageSlice");
    vtk.call(actor, "SetMapper", vtk.ref(mapper));
    vtk.call(actor, "SetProperty", vtk.ref(prop));
    return { actor, mapper, prop, visible: true };
  });

  // --- bounding-box outline ---
  const rawBounds = vtk.call(image, "GetBounds") as number[] | null;
  const boxBounds: Bounds6 =
    Array.isArray(rawBounds) && rawBounds.length >= 6
      ? [rawBounds[0], rawBounds[1], rawBounds[2], rawBounds[3], rawBounds[4], rawBounds[5]]
      : [
          lattice.origin[0],
          lattice.origin[0] + Math.max(0, lattice.dims[0] - 1) * lattice.spacing[0],
          lattice.origin[1],
          lattice.origin[1] + Math.max(0, lattice.dims[1] - 1) * lattice.spacing[1],
          lattice.origin[2],
          lattice.origin[2] + Math.max(0, lattice.dims[2] - 1) * lattice.spacing[2],
        ];
  const outlineGeo = vtk.buildPolyData(boundingBoxGeometry(boxBounds));
  const outlineMapper = vtk.create("vtkPolyDataMapper");
  vtk.call(outlineMapper, "SetInputData", vtk.ref(outlineGeo.pd));
  vtk.call(outlineMapper, "SetScalarVisibility", 0);
  const outlineProp = vtk.create("vtkProperty");
  vtk.call(outlineProp, "SetColor", 0.8, 0.8, 0.8);
  const outlineActor = vtk.create("vtkActor");
  vtk.call(outlineActor, "SetMapper", vtk.ref(outlineMapper));
  vtk.call(outlineActor, "SetProperty", vtk.ref(outlineProp));
  vtk.call(outlineActor, "SetPickable", 0);

  // --- iso surfaces ---
  interface IsoEntry {
    actor: number;
    mapper: number;
    prop: number;
    filter: number;
    output: number;
  }
  let iso: IsoEntry[] = [];
  let isoValues: number[] = [];
  let mode: VolumeMode = "off";
  const added = new Set<number>();

  const show = (propId: number, on: boolean): void => {
    if (on && !added.has(propId)) {
      vtk.call(ren, "AddViewProp", vtk.ref(propId));
      added.add(propId);
    } else if (!on && added.has(propId)) {
      vtk.call(ren, "RemoveViewProp", vtk.ref(propId));
      added.delete(propId);
    }
  };

  const clearIso = (): void => {
    for (const e of iso) {
      show(e.actor, false);
      vtk.free(e.actor);
      vtk.free(e.prop);
      vtk.free(e.mapper);
      vtk.free(e.output);
      vtk.free(e.filter);
    }
    iso = [];
  };

  const buildIso = (): void => {
    clearIso();
    for (const v of isoValues.slice(0, MAX_ISO)) {
      const filter = vtk.create("vtkFlyingEdges3D");
      vtk.call(filter, "SetInputData", vtk.ref(image));
      vtk.call(filter, "SetValue", 0, v);
      vtk.call(filter, "SetComputeNormals", 1);
      vtk.call(filter, "Update");
      const output = vtk.child(filter, "GetOutput");
      const mapper = vtk.create("vtkPolyDataMapper");
      vtk.call(mapper, "SetInputData", vtk.ref(output));
      vtk.call(mapper, "SetScalarVisibility", 0);
      const prop = vtk.create("vtkProperty");
      const col = vtk.call(ctf, "GetColor", v) as number[] | null;
      if (Array.isArray(col) && col.length >= 3) vtk.call(prop, "SetColor", col[0], col[1], col[2]);
      else vtk.call(prop, "SetColor", 0.8, 0.8, 0.8);
      const actor = vtk.create("vtkActor");
      vtk.call(actor, "SetMapper", vtk.ref(mapper));
      vtk.call(actor, "SetProperty", vtk.ref(prop));
      vtk.call(actor, "SetPickable", 0);
      iso.push({ actor, mapper, prop, filter, output });
    }
  };

  const apply = (): void => {
    show(volume, mode === "volume");
    for (const s of slices) show(s.actor, mode === "slices" && s.visible);
    if (mode === "contour") {
      if (iso.length === 0 && isoValues.length > 0) buildIso();
      for (const e of iso) show(e.actor, true);
    } else {
      for (const e of iso) show(e.actor, false);
    }
    show(outlineActor, mode !== "off");
    renderNow();
  };

  let disposed = false;
  return {
    bounds: () => [...boxBounds] as Bounds6,
    setMode(m: VolumeMode): void {
      if (disposed) return;
      mode = m;
      apply();
    },
    setColoring(ctfPoints: number[], _range: [number, number]): void {
      if (disposed) return;
      vtk.call(ctf, "RemoveAllPoints");
      for (let i = 0; i + 3 < ctfPoints.length; i += 4) {
        vtk.call(ctf, "AddRGBPoint", ctfPoints[i], ctfPoints[i + 1], ctfPoints[i + 2], ctfPoints[i + 3]);
      }
      if (iso.length) buildIso();
      apply();
    },
    setOpacity(flat: number[]): void {
      if (disposed) return;
      vtk.call(opacity, "RemoveAllPoints");
      for (let i = 0; i + 1 < flat.length; i += 2) {
        vtk.call(opacity, "AddPoint", flat[i], flat[i + 1]);
      }
      renderNow();
    },
    setSlices(index: [number, number, number], visible: [boolean, boolean, boolean]): void {
      if (disposed) return;
      slices.forEach((s, axis) => {
        const idx = Math.max(0, Math.min(lattice.dims[axis] - 1, Math.round(index[axis])));
        vtk.call(s.mapper, "SetSliceNumber", idx);
        s.visible = visible[axis];
        vtk.call(s.actor, "SetVisibility", visible[axis] ? 1 : 0);
      });
      apply();
    },
    setIsoValues(values: number[]): void {
      if (disposed) return;
      isoValues = values.slice(0, MAX_ISO);
      if (mode === "contour") buildIso();
      else clearIso();
      apply();
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      show(volume, false);
      show(outlineActor, false);
      for (const s of slices) show(s.actor, false);
      clearIso();
      vtk.free(outlineActor);
      vtk.free(outlineProp);
      vtk.free(outlineMapper);
      for (const id of [...outlineGeo.owned].reverse()) vtk.free(id);
      vtk.free(outlineGeo.pd);
      for (const s of slices) {
        vtk.free(s.actor);
        vtk.free(s.prop);
        vtk.free(s.mapper);
      }
      vtk.free(volume);
      vtk.free(volProp);
      vtk.free(volMapper);
      vtk.free(opacity);
      vtk.free(ctf);
      vtk.free(scalars);
      vtk.free(image);
    },
  };
}
