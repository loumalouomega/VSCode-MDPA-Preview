import { displayVector } from "../../src/parser/render/upAxis";
import { displayAxis } from "./displayAxis";
import type { OrientationMarker, RView, Vec3 } from "./backend";
import { NavigationCube } from "kkss-common/navigationCube";

/** One transparent marker shared by both VTK backends. It lives inside
 * render-root so the same transforms apply to the model and the marker. */
export class ViewMarker implements OrientationMarker {
  private readonly cube = new NavigationCube();
  private readonly overlay = document.createElement("canvas");

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly getView: () => RView,
    private readonly onSnap: (normal: Vec3, up?: Vec3) => void,
  ) {
    const overlay = this.overlay;
    overlay.setAttribute("aria-hidden", "true");
    overlay.className = "navigation-cube";
    canvas.after(overlay);
    canvas.addEventListener("pointerdown", this.onDown, true);
  }

  sync = (): void => {
    const camera = this.getView().getActiveCamera();
    const [x, y, z] = camera.getDirectionOfProjection();
    // Downsample once per pose. Browser scaling of an accelerated canvas
    // can otherwise lose the small, angled lettering at 1x display scale.
    const size = Math.round(112 * (window.devicePixelRatio || 1));
    if (!this.cube.draw(displayVector([-x, -y, -z], displayAxis), displayVector(camera.getViewUp(), displayAxis)) && this.overlay.width === size) return;
    if (this.overlay.width !== size) this.overlay.width = this.overlay.height = size;
    const ctx = this.overlay.getContext("2d")!;
    ctx.clearRect(0, 0, size, size);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(this.cube.canvas, 0, 0, size, size);
  };

  private readonly onDown = (ev: PointerEvent): void => {
    const r = this.overlay.getBoundingClientRect();
    const x = (ev.clientX - r.left) / r.width;
    const y = (ev.clientY - r.top) / r.height;
    if (x < 0 || x > 1 || y < 0 || y > 1) return;
    this.sync();
    const target = this.cube.pick(x, y);
    if (!target) return;
    ev.stopImmediatePropagation();
    ev.preventDefault();
    this.onSnap(target.direction, target.up);
  };

  updateTheme(): void {
    this.sync();
  }

  /** Compose the same orientation into screenshots and recording frames. */
  capture(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    this.sync();
    const scale = Math.min(
      width / (this.canvas.clientWidth || width),
      height / (this.canvas.clientHeight || height),
    );
    const size = Math.min(112 * scale, width, height);
    ctx.drawImage(this.cube.canvas, 8 * scale, 8 * scale, size, size);
  }

  image(): string {
    const out = document.createElement("canvas");
    out.width = this.canvas.width;
    out.height = this.canvas.height;
    const ctx = out.getContext("2d")!;
    ctx.drawImage(this.canvas, 0, 0);
    this.capture(ctx, out.width, out.height);
    return out.toDataURL("image/png");
  }

  dispose(): void {
    this.canvas.removeEventListener("pointerdown", this.onDown, true);
    this.overlay.remove();
  }
}
