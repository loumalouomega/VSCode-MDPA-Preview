/**
 * The plan for a recording: which frames to visit, and what to call them.
 *
 * Pure (no vscode/DOM/vtk), because it is the only part of the video recorder
 * that can be unit-tested — browser rendering and encoding are exercised by the
 * recording webview harness. Everything decidable therefore lives here.
 */

import type { CameraState } from "./cameraState";
import { interpolateCamera } from "./cameraInterpolate";
import { modePhases } from "./render/modeAnimation";

/** Where the frames come from. */
export type RecordSource = "timeline" | "turntable" | "keyframes" | "mode";

/** What the recording is saved as. */
export type RecordFormat = "webm" | "png" | "gif" | "mp4";

export interface RecordSettings {
  source: RecordSource;
  format: RecordFormat;
  /** Playback rate of the produced video, and the pacing of the capture loop. */
  fps: number;
  /** Turntable only: how many frames make up one full revolution. */
  turntableFrames: number;
  /** Inclusive, one-based source positions. An omitted end means all steps. */
  firstStep?: number;
  lastStep?: number;
  stride?: number;
  /** Keyframes only: ordered cameras (at least two) and the seconds each segment takes. */
  keyframes?: CameraState[];
  keyframeSeconds?: number;
  /** Keyframes only: inclusive one-based bookmark range (roadmap item 71f). */
  firstKeyframe?: number;
  lastKeyframe?: number;
  /** Keyframes only: extra hold frames repeated at each keyframe (roadmap item 71f). */
  pauseFrames?: number;
  /**
   * Keyframes only (roadmap item 62 tail): advance the timeline steadily
   * across `firstStep`..`lastStep` over the whole flight, pauses included,
   * so the camera move plays over the time series instead of one frame.
   */
  advanceTimeline?: boolean;
}

export const DEFAULT_RECORD_SETTINGS: RecordSettings = {
  source: "turntable",
  format: "webm",
  fps: 12,
  turntableFrames: 48,
};

const MIN_FPS = 1;
const MAX_FPS = 60;
const MIN_FRAMES = 2;
const MAX_FRAMES = 720;

export interface TimelineStep {
  kind: "timeline";
  /** The frame index to request from the host. */
  frameIndex: number;
}

export interface TurntableStep {
  kind: "turntable";
  /** Degrees to rotate the camera BEFORE capturing this frame. */
  azimuthDelta: number;
}

export interface KeyframeStep {
  kind: "keyframes";
  /** The camera to apply BEFORE capturing this frame. */
  camera: CameraState;
  /** Timeline frame to show (roadmap item 62 tail); absent unless advancing. */
  frameIndex?: number;
}

export interface ModeStep {
  kind: "mode";
  /** The mode-shape phase (radians) to apply BEFORE capturing this frame. */
  phase: number;
}

export type RecordStep = TimelineStep | TurntableStep | KeyframeStep | ModeStep;

export interface RecordPlan {
  source: RecordSource;
  format: RecordFormat;
  fps: number;
  steps: RecordStep[];
  /** Milliseconds of video one captured frame represents. */
  frameIntervalMs: number;
  /** Playback duration of the result, in seconds. */
  durationSec: number;
}

export function clampFps(fps: number): number {
  if (!Number.isFinite(fps)) return DEFAULT_RECORD_SETTINGS.fps;
  return Math.min(MAX_FPS, Math.max(MIN_FPS, Math.round(fps)));
}

export function clampFrames(frames: number): number {
  if (!Number.isFinite(frames)) return DEFAULT_RECORD_SETTINGS.turntableFrames;
  return Math.min(MAX_FRAMES, Math.max(MIN_FRAMES, Math.round(frames)));
}

/**
 * Builds the step list.
 *
 * A turntable emits exactly `n` equal rotations of `360/n` degrees, so the last
 * frame lands one step BEFORE the start and the loop closes seamlessly — a
 * frame at both 0° and 360° would show the same image twice and stutter on
 * repeat.
 *
 * A timeline visits every step once, in order. `availableFrames` is the
 * timeline's own length; a series of one (or none) yields an empty plan rather
 * than a one-frame video, and the caller reports that instead of recording.
 */
export function buildRecordPlan(settings: RecordSettings, availableFrames: number): RecordPlan {
  const fps = clampFps(settings.fps);
  const steps: RecordStep[] = [];
  if (settings.source === "timeline") {
    const count = Math.max(0, Math.floor(availableFrames));
    const first = settings.firstStep ?? 1, last = settings.lastStep ?? count, stride = settings.stride ?? 1;
    if (count > 1 && (![first, last, stride].every(Number.isInteger) || first < 1 || last > count || last < first || stride < 1)) throw new Error("Choose a valid step range and positive integer stride.");
    for (let i = first - 1; count > 1 && i < last; i += stride) {
      steps.push({ kind: "timeline", frameIndex: i });
    }
    if (count < 2) steps.length = 0;
  } else if (settings.source === "keyframes") {
    const all = settings.keyframes ?? [];
    const first = settings.firstKeyframe ?? 1;
    const last = settings.lastKeyframe ?? all.length;
    const pause = settings.pauseFrames ?? 0;
    if (all.length >= 2 && (![first, last, pause].every(Number.isInteger) || first < 1 || last > all.length || last < first || pause < 0)) {
      throw new Error("Choose a valid keyframe range and a non-negative pause.");
    }
    const cams = all.slice(first - 1, last);
    const seconds = Number.isFinite(settings.keyframeSeconds) && (settings.keyframeSeconds as number) > 0 ? (settings.keyframeSeconds as number) : 2;
    if (cams.length >= 2) {
      const perSegment = Math.max(1, Math.round(seconds * fps));
      if (perSegment * (cams.length - 1) + pause * cams.length + 1 > MAX_FRAMES) throw new Error(`Keyframes would need more than ${MAX_FRAMES} frames; shorten the segments, lower the fps or the pause.`);
      for (let seg = 0; seg < cams.length - 1; seg++) {
        for (let hold = 0; hold < pause; hold++) steps.push({ kind: "keyframes", camera: interpolateCamera(cams[seg], cams[seg + 1], 0) });
        for (let k = 0; k < perSegment; k++) steps.push({ kind: "keyframes", camera: interpolateCamera(cams[seg], cams[seg + 1], k / perSegment) });
      }
      for (let hold = 0; hold < pause; hold++) steps.push({ kind: "keyframes", camera: interpolateCamera(cams[cams.length - 2], cams[cams.length - 1], 1) });
      steps.push({ kind: "keyframes", camera: interpolateCamera(cams[cams.length - 2], cams[cams.length - 1], 1) });
      if (settings.advanceTimeline) {
        // Spread firstStep..lastStep evenly over every captured frame (pauses
        // hold their frame too); the first frame is firstStep and the last is
        // lastStep exactly, so endpoints never drift by rounding.
        const count = Math.max(0, Math.floor(availableFrames));
        const f = settings.firstStep ?? 1, l = settings.lastStep ?? count;
        if (count < 2 || ![f, l].every(Number.isInteger) || f < 1 || l > count || l < f) throw new Error("Advancing the timeline needs a valid step range over at least two steps.");
        const span = l - f;
        steps.forEach((s, i) => {
          if (s.kind === "keyframes") s.frameIndex = f - 1 + Math.round((i * span) / Math.max(1, steps.length - 1));
        });
      }
    }
  } else if (settings.source === "mode") {
    // One period at `turntableFrames` phases; the frame after the last would repeat the first, so the loop closes.
    for (const phase of modePhases(clampFrames(settings.turntableFrames))) steps.push({ kind: "mode", phase });
  } else {
    const n = clampFrames(settings.turntableFrames);
    const delta = 360 / n;
    for (let i = 0; i < n; i++) steps.push({ kind: "turntable", azimuthDelta: delta });
  }
  return {
    source: settings.source,
    format: settings.format,
    fps,
    steps,
    frameIntervalMs: 1000 / fps,
    durationSec: steps.length / fps,
  };
}

/**
 * The file name for one frame of a PNG sequence.
 *
 * Zero-padded to a fixed width so a shell glob and ffmpeg's `%04d` both order
 * them correctly — `_10.png` sorting before `_2.png` is the same lexicographic
 * trap `latestResultFile` exists to avoid.
 */
export function frameFileName(stem: string, index: number, total: number): string {
  const width = Math.max(4, String(Math.max(total - 1, 0)).length);
  return `${stem}_${String(index).padStart(width, "0")}.png`;
}

/** A human summary for the panel, so the cost is visible before starting. */
export function describePlan(plan: RecordPlan): string {
  if (plan.steps.length === 0) return "Nothing to record.";
  const secs = plan.durationSec;
  const pretty = secs < 10 ? secs.toFixed(1) : String(Math.round(secs));
  return `${plan.steps.length} frames · ${pretty}s at ${plan.fps} fps`;
}
