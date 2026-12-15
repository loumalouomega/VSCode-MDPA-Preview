// Interactive 3D clip-plane handle for the VTK-wasm backend (RPlaneWidget).
// Drawn as three non-pickable native VTK actors (translucent plane quad,
// border outline, normal arrow) and driven by canvas pointer events through
// the pure ray/drag math in src/parser/render/planeWidgetDrag.ts — the same
// pattern as the orientation marker and trackball camera in backend.ts.

import {
  clampOriginToBounds,
  closestLineParam,
  dragRotateNormal,
  hitTestPlaneWidget,
  planeWidgetFrame,
  planeWidgetGeometries,
  unitVec3,
  unprojectRay,
  type PlaneWidgetHit,
} from "../../../src/parser/render/planeWidgetDrag";
import type { Bounds6, DisplayGeometry, Vec3 } from "../../../src/parser/render/types";
import type { RPlaneWidget } from "../backend";
import type { WasmVolumeHost } from "./volume";

export interface WasmWidgetPointerTarget {
  isVisible(): boolean;
  tryBeginDrag(nx: number, ny: number): boolean;
  moveDrag(nx: number, ny: number): void;
  endDrag(): void;
}

export interface WasmWidgetViewHost {
  readonly ren: number;
  compositeMatrix(): number[];
  directionOfProjection(): Vec3;
  registerWidget(w: WasmWidgetPointerTarget): void;
  unregisterWidget(w: WasmWidgetPointerTarget): void;
}

interface ActorSlot {
  actor: number;
  mapper: number;
  prop: number;
  pd?: number;
  owned: number[];
}

export function createWasmPlaneWidget(
  vtk: WasmVolumeHost,
  view: WasmWidgetViewHost,
  renderNow: () => void,
  onChange: (origin: Vec3, normal: Vec3) => void,
  onInteraction: (active: boolean) => void
): RPlaneWidget {
  let origin: Vec3 = [0, 0, 0];
  let normal: Vec3 = [1, 0, 0];
  let bounds: Bounds6 = [-1, 1, -1, 1, -1, 1];
  let visible = false;
  let disposed = false;

  const makeSlot = (color: [number, number, number], opacity: number, lineWidth?: number): ActorSlot => {
    const mapper = vtk.create("vtkPolyDataMapper");
    vtk.call(mapper, "SetScalarVisibility", 0);
    const prop = vtk.create("vtkProperty");
    vtk.call(prop, "SetColor", color[0], color[1], color[2]);
    vtk.call(prop, "SetOpacity", opacity);
    vtk.call(prop, "SetLighting", false);
    if (lineWidth !== undefined) vtk.call(prop, "SetLineWidth", lineWidth);
    const actor = vtk.create("vtkActor");
    vtk.call(actor, "SetMapper", vtk.ref(mapper));
    vtk.call(actor, "SetProperty", vtk.ref(prop));
    vtk.call(actor, "SetPickable", 0);
    vtk.call(actor, "SetVisibility", 0);
    vtk.call(view.ren, "AddActor", vtk.ref(actor));
    return { actor, mapper, prop, owned: [] };
  };

  const quadSlot = makeSlot([0.25, 0.65, 1.0], 0.22);
  const borderSlot = makeSlot([0.35, 0.78, 1.0], 0.95, 2);
  const arrowSlot = makeSlot([1.0, 0.55, 0.15], 1.0, 3);
  const slots = [quadSlot, borderSlot, arrowSlot];

  const uploadSlot = (slot: ActorSlot, g: DisplayGeometry): void => {
    const built = vtk.buildPolyData(g);
    vtk.call(slot.mapper, "SetInputData", vtk.ref(built.pd));
    for (const id of [...slot.owned].reverse()) vtk.free(id);
    if (slot.pd !== undefined) vtk.free(slot.pd);
    slot.pd = built.pd;
    slot.owned = built.owned;
  };

  const rebuild = (): void => {
    const frame = planeWidgetFrame(origin, normal, bounds);
    const geoms = planeWidgetGeometries(frame);
    uploadSlot(quadSlot, geoms.quad);
    uploadSlot(borderSlot, geoms.border);
    uploadSlot(arrowSlot, geoms.arrow);
  };
  rebuild();

  let activeDrag:
    | {
        mode: PlaneWidgetHit;
        startOrigin: Vec3;
        startNormal: Vec3;
        startS: number;
        tipStart: Vec3;
        viewDir: Vec3;
      }
    | undefined;

  const pointerTarget: WasmWidgetPointerTarget = {
    isVisible: () => visible && !disposed,
    tryBeginDrag(nx: number, ny: number): boolean {
      if (!visible || disposed) return false;
      const mat = view.compositeMatrix();
      const ray = unprojectRay(mat, nx, ny);
      if (!ray) return false;
      const frame = planeWidgetFrame(origin, normal, bounds);
      const hit = hitTestPlaneWidget(ray, frame);
      if (!hit) return false;
      const startS = closestLineParam(ray, frame.origin, frame.normal) ?? 0;
      const tipStart: Vec3 = [
        frame.origin[0] + frame.normal[0] * frame.arrowLen,
        frame.origin[1] + frame.normal[1] * frame.arrowLen,
        frame.origin[2] + frame.normal[2] * frame.arrowLen,
      ];
      activeDrag = {
        mode: hit,
        startOrigin: [...frame.origin],
        startNormal: [...frame.normal],
        startS,
        tipStart,
        viewDir: view.directionOfProjection(),
      };
      onInteraction(true);
      return true;
    },
    moveDrag(nx: number, ny: number): void {
      if (!activeDrag || disposed) return;
      const ray = unprojectRay(view.compositeMatrix(), nx, ny);
      if (!ray) return;
      if (activeDrag.mode === "translate") {
        const s = closestLineParam(ray, activeDrag.startOrigin, activeDrag.startNormal);
        if (s === undefined) return;
        const delta = s - activeDrag.startS;
        const next: Vec3 = [
          activeDrag.startOrigin[0] + activeDrag.startNormal[0] * delta,
          activeDrag.startOrigin[1] + activeDrag.startNormal[1] * delta,
          activeDrag.startOrigin[2] + activeDrag.startNormal[2] * delta,
        ];
        origin = clampOriginToBounds(next, activeDrag.startNormal, bounds);
      } else {
        const nextN = dragRotateNormal(ray, activeDrag.startOrigin, activeDrag.tipStart, activeDrag.viewDir);
        if (!nextN) return;
        normal = nextN;
      }
      rebuild();
      onChange([...origin] as Vec3, [...normal] as Vec3);
      renderNow();
    },
    endDrag(): void {
      if (!activeDrag) return;
      activeDrag = undefined;
      if (!disposed) {
        onChange([...origin] as Vec3, [...normal] as Vec3);
        onInteraction(false);
      }
    },
  };
  view.registerWidget(pointerTarget);

  return {
    setPlane(o: Vec3, n: Vec3): void {
      if (disposed) return;
      origin = [...o];
      normal = unitVec3(n);
      rebuild();
    },
    setBounds(b: Bounds6): void {
      if (disposed) return;
      bounds = [...b];
      rebuild();
    },
    setVisible(v: boolean): void {
      if (disposed) return;
      visible = v;
      for (const s of slots) vtk.call(s.actor, "SetVisibility", v ? 1 : 0);
      renderNow();
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      activeDrag = undefined;
      view.unregisterWidget(pointerTarget);
      for (const s of slots) {
        vtk.call(view.ren, "RemoveActor", vtk.ref(s.actor));
        vtk.free(s.actor);
        vtk.free(s.prop);
        vtk.free(s.mapper);
        for (const id of [...s.owned].reverse()) vtk.free(id);
        if (s.pd !== undefined) vtk.free(s.pd);
      }
    },
  };
}
