/**
 * Follower camera (roadmap item 91): pure camera translation that keeps a
 * tracked node at the same screen point while the timeline steps.
 *
 * Following translates the camera's position and focal point by the node's
 * deformed-position delta between frames; orientation (view-up) and distance
 * are unchanged, so the node stays at the same screen point. View-only and
 * never persisted.
 *
 * Pure: no vscode/DOM/vtk, so it is Node-testable.
 */

export type Vec3 = [number, number, number];

/** The camera translation that keeps the node fixed on screen. */
export function followTranslation(previous: Vec3, current: Vec3): Vec3 {
  return [current[0] - previous[0], current[1] - previous[1], current[2] - previous[2]];
}

/** Applies a translation to a camera position/focal point pair. */
export function translateCamera(
  position: Vec3,
  focalPoint: Vec3,
  delta: Vec3
): { position: Vec3; focalPoint: Vec3 } {
  return {
    position: [position[0] + delta[0], position[1] + delta[1], position[2] + delta[2]],
    focalPoint: [focalPoint[0] + delta[0], focalPoint[1] + delta[1], focalPoint[2] + delta[2]],
  };
}
