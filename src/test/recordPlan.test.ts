/**
 * recordPlan.ts — the video recorder's frame plan.
 *
 * The turntable's "closes the loop" property and the zero-padded frame names
 * are the two things that are silently wrong if you get them subtly off: a
 * duplicated 0°/360° frame only shows up as a stutter on repeat, and unpadded
 * names only misbehave once a recording passes ten frames.
 */

import assert from "node:assert/strict";
import test from "node:test";

import {
  DEFAULT_RECORD_SETTINGS,
  RecordSettings,
  buildRecordPlan,
  clampFps,
  clampFrames,
  describePlan,
  frameFileName,
} from "../parser/recordPlan";

function settings(over: Partial<RecordSettings> = {}): RecordSettings {
  return { ...DEFAULT_RECORD_SETTINGS, ...over };
}

test("a turntable closes the loop exactly, with no duplicated frame", () => {
  const plan = buildRecordPlan(settings({ source: "turntable", turntableFrames: 8 }), 0);
  assert.equal(plan.steps.length, 8);
  const deltas = plan.steps.map((s) => (s.kind === "turntable" ? s.azimuthDelta : NaN));
  // Every step is the same rotation...
  assert.deepEqual(new Set(deltas), new Set([45]));
  // ...and they sum to exactly one revolution, so frame 0 and the frame after
  // the last are the same view — the loop repeats seamlessly.
  assert.equal(
    deltas.reduce((a, b) => a + b, 0),
    360
  );
});

test("a turntable divides a full turn however many frames are asked for", () => {
  for (const n of [2, 3, 24, 48, 360]) {
    const plan = buildRecordPlan(settings({ source: "turntable", turntableFrames: n }), 0);
    assert.equal(plan.steps.length, n);
    const total = plan.steps.reduce(
      (a, s) => a + (s.kind === "turntable" ? s.azimuthDelta : 0),
      0
    );
    assert.ok(Math.abs(total - 360) < 1e-9, `${n} frames summed to ${total}`);
  }
});

test("a timeline visits every step once, in order", () => {
  const plan = buildRecordPlan(settings({ source: "timeline" }), 5);
  assert.deepEqual(
    plan.steps.map((s) => (s.kind === "timeline" ? s.frameIndex : -1)),
    [0, 1, 2, 3, 4]
  );
});

test("a timeline with nothing to play yields an empty plan, not a one-frame video", () => {
  // The caller reports this rather than producing a video of a single still.
  for (const n of [0, 1]) {
    const plan = buildRecordPlan(settings({ source: "timeline" }), n);
    assert.deepEqual(plan.steps, []);
    assert.equal(describePlan(plan), "Nothing to record.");
  }
  assert.equal(buildRecordPlan(settings({ source: "timeline" }), 2).steps.length, 2);
});

test("fps and frame counts are clamped rather than trusted", () => {
  assert.equal(clampFps(0), 1);
  assert.equal(clampFps(-5), 1);
  assert.equal(clampFps(1000), 60);
  assert.equal(clampFps(12.4), 12);
  assert.equal(clampFps(NaN), DEFAULT_RECORD_SETTINGS.fps);

  assert.equal(clampFrames(1), 2);
  assert.equal(clampFrames(99999), 720);
  assert.equal(clampFrames(NaN), DEFAULT_RECORD_SETTINGS.turntableFrames);
});

test("the plan carries the timing the player and the loop both need", () => {
  const plan = buildRecordPlan(settings({ source: "turntable", turntableFrames: 24, fps: 12 }), 0);
  assert.equal(plan.fps, 12);
  assert.equal(plan.frameIntervalMs, 1000 / 12);
  assert.equal(plan.durationSec, 2);
  assert.equal(describePlan(plan), "24 frames · 2.0s at 12 fps");
});

test("the plan is format-agnostic: mp4 rides the same steps as webm", () => {
  // Roadmap item 62b: MP4 changes only the mux, never the visit order.
  for (const format of ["webm", "mp4"] as const) {
    const plan = buildRecordPlan(settings({ source: "turntable", turntableFrames: 8, format }), 0);
    assert.equal(plan.format, format);
    assert.equal(plan.steps.length, 8);
  }
});

test("frame names are zero-padded so a glob sorts them correctly", () => {
  // The lexicographic trap: "_10" must not sort before "_2".
  const names = [2, 10].map((i) => frameFileName("beam", i, 100));
  assert.deepEqual(names, ["beam_0002.png", "beam_0010.png"]);
  assert.deepEqual([...names].sort(), names);
  // At least four digits, so ffmpeg's %04d works for any small recording.
  assert.equal(frameFileName("beam", 0, 3), "beam_0000.png");
  // ...and wider when the count needs it.
  assert.equal(frameFileName("beam", 5, 100000), "beam_00005.png");
});

import type { CameraState } from "../parser/cameraState";
import { interpolateCamera } from "../parser/cameraInterpolate";

const camA: CameraState = { position: [0, 0, 10], focalPoint: [0, 0, 0], viewUp: [0, 1, 0], parallelScale: 5 };
const camB: CameraState = { position: [10, 0, 0], focalPoint: [0, 0, 0], viewUp: [0, 1, 0], parallelScale: 5 };

test("a keyframe recording starts and ends exactly on the bookmarked cameras", () => {
  const plan = buildRecordPlan(settings({ source: "keyframes", fps: 10, keyframes: [camA, camB], keyframeSeconds: 2 }), 0);
  assert.equal(plan.steps.length, 21);
  const first = plan.steps[0], last = plan.steps[20];
  assert.ok(first.kind === "keyframes" && last.kind === "keyframes");
  if (first.kind === "keyframes" && last.kind === "keyframes") {
    assert.deepEqual(first.camera, camA);
    assert.deepEqual(last.camera, camB);
  }
});

test("fewer than two keyframes give an empty plan", () => {
  assert.equal(buildRecordPlan(settings({ source: "keyframes", keyframes: [camA] }), 0).steps.length, 0);
  assert.equal(buildRecordPlan(settings({ source: "keyframes" }), 0).steps.length, 0);
});

test("keyframe range subsets the bookmarks exactly (roadmap item 71f)", () => {
  const camC: CameraState = { position: [0, 10, 0], focalPoint: [0, 0, 0], viewUp: [0, 1, 0], parallelScale: 5 };
  const plan = buildRecordPlan(settings({ source: "keyframes", fps: 10, keyframes: [camA, camB, camC], keyframeSeconds: 1, firstKeyframe: 2, lastKeyframe: 3 }), 0);
  assert.equal(plan.steps.length, 11);
  const first = plan.steps[0], last = plan.steps[10];
  assert.ok(first.kind === "keyframes" && last.kind === "keyframes");
  if (first.kind === "keyframes" && last.kind === "keyframes") {
    assert.deepEqual(first.camera, camB);
    assert.deepEqual(last.camera, camC);
  }
  assert.throws(() => buildRecordPlan(settings({ source: "keyframes", keyframes: [camA, camB], firstKeyframe: 2, lastKeyframe: 1 }), 0), /valid keyframe range/);
  assert.throws(() => buildRecordPlan(settings({ source: "keyframes", keyframes: [camA, camB], lastKeyframe: 3 }), 0), /valid keyframe range/);
});

test("keyframe pause holds each keyframe for pause+1 frames (roadmap item 71f)", () => {
  const plan = buildRecordPlan(settings({ source: "keyframes", fps: 10, keyframes: [camA, camB], keyframeSeconds: 1, pauseFrames: 3 }), 0);
  // 3 holds + 10 segment steps + 3 holds + final = 17.
  assert.equal(plan.steps.length, 17);
  const at = (i: number): CameraState | undefined => {
    const s = plan.steps[i];
    return s?.kind === "keyframes" ? s.camera : undefined;
  };
  assert.deepEqual(at(0), camA);
  assert.deepEqual(at(2), camA);
  assert.deepEqual(at(3), camA); // first travel step is still keyframe A (k=0)
  assert.ok((at(4)?.position[0] ?? 0) > 0); // then the camera moves
  assert.deepEqual(at(16), camB);
  assert.throws(() => buildRecordPlan(settings({ source: "keyframes", keyframes: [camA, camB], pauseFrames: -1 }), 0), /non-negative pause/);
});

test("interpolation keeps a constant distance and does not swing through the model", () => {
  const mid = interpolateCamera(camA, camB, 0.5);
  assert.ok(Math.abs(Math.hypot(...mid.position) - 10) < 1e-9);
  assert.ok(Math.abs(mid.position[0] - 10 * Math.SQRT1_2) < 1e-9);
  assert.ok(Math.abs(Math.hypot(...mid.viewUp) - 1) < 1e-9);
});

test("antipodal cameras interpolate without NaN", () => {
  const back: CameraState = { ...camA, position: [0, 0, -10] };
  for (const t of [0.1, 0.5, 0.9]) {
    const c = interpolateCamera(camA, back, t);
    assert.ok([...c.position, ...c.viewUp].every(Number.isFinite));
    assert.ok(Math.abs(Math.hypot(...c.position) - 10) < 1e-9);
  }
});

test("advancing the timeline spreads the step range across the whole flight (roadmap item 62 tail)", () => {
  // 10 fps x 2 s = 20 segment steps + final = 21 captured frames over steps 1..5.
  const plan = buildRecordPlan(settings({ source: "keyframes", fps: 10, keyframes: [camA, camB], keyframeSeconds: 2, advanceTimeline: true }), 5);
  assert.equal(plan.steps.length, 21);
  const frames = plan.steps.map((s) => (s.kind === "keyframes" ? s.frameIndex : undefined));
  assert.equal(frames[0], 0);
  assert.equal(frames[20], 4);
  for (let i = 1; i < frames.length; i++) assert.ok((frames[i] ?? -1) >= (frames[i - 1] ?? -1), "monotone");
  // Sub-range honoured exactly at both ends.
  const sub = buildRecordPlan(settings({ source: "keyframes", fps: 10, keyframes: [camA, camB], keyframeSeconds: 2, advanceTimeline: true, firstStep: 2, lastStep: 4 }), 5);
  const subFrames = sub.steps.map((s) => (s.kind === "keyframes" ? s.frameIndex : undefined));
  assert.equal(subFrames[0], 1);
  assert.equal(subFrames[subFrames.length - 1], 3);
  // Without advancing, steps carry no frameIndex (the flight stays on one frame).
  const still = buildRecordPlan(settings({ source: "keyframes", fps: 10, keyframes: [camA, camB], keyframeSeconds: 2 }), 5);
  assert.ok(still.steps.every((s) => s.kind !== "keyframes" || s.frameIndex === undefined));
  // Refusals by name: fewer than two steps, out-of-range ends, inverted range.
  assert.throws(() => buildRecordPlan(settings({ source: "keyframes", keyframes: [camA, camB], advanceTimeline: true }), 1), /at least two steps/);
  assert.throws(() => buildRecordPlan(settings({ source: "keyframes", keyframes: [camA, camB], advanceTimeline: true, lastStep: 9 }), 5), /valid step range/);
  assert.throws(() => buildRecordPlan(settings({ source: "keyframes", keyframes: [camA, camB], advanceTimeline: true, firstStep: 4, lastStep: 2 }), 5), /valid step range/);
});
