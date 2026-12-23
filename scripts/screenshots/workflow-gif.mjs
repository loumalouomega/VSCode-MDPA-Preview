// Builds the README animation, images/workflow.gif, from the screenshots in
// images/ that the other capture scripts write. Run it after them.
//
//   NODE_PATH=/tmp/pw/node_modules npm run docs:workflow-gif   # needs ffmpeg on PATH
//
// Each step is one screenshot under a caption, held long enough to read, then a
// short fade to the next. `mark` frames the part the caption talks about, in
// percent of the picture shown.
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const IMAGES = path.join(ROOT, "images");
const OUT = path.join(IMAGES, "workflow.gif");

const WIDTH = 960;
const SHOT_HEIGHT = 710;
const CAPTION_HEIGHT = 62;
/** Seconds each step is held, and seconds of fade between two steps. */
const HOLD = 2.3;
const FADE = 0.2;
const FPS = 10;
/** Cuts the Explorer, the tab bar and the status bar off a full VS Code window, in percent. */
const VSCODE = { x: 21, y: 9, width: 79 };

const STEPS = [
  { text: "Open an MDPA mesh in VS Code", shot: "preview-overview", crop: VSCODE },
  { text: "Isolate the contact nodes in Layers", shot: "outline-isolate", crop: VSCODE },
  { text: "Scale and translate the mesh", shot: "edit-history", crop: VSCODE },
  { text: "Convert linear elements to quadratic elements", shot: "meshmod-quadratic", crop: VSCODE },
  { text: "Set the MMG remeshing size factor to 0.5", shot: "mmg-remesh", crop: VSCODE },
  { text: "Check element quality on the finer mesh", shot: "quality-panel", crop: VSCODE },
  { text: "Check face orientation with normal vectors", shot: "face-normals" },
  { text: "Refine a block from 8 to 64 hexahedra", shot: "op-refine" },
  { text: "Color the four mesh partitions by PARTITION_INDEX", shot: "op-partition" },
  { text: "Assign a material for structural analysis", shot: "problemtype" },
  { text: "Plot pressure contours on the mesh", shot: "field-contour", crop: VSCODE },
  { text: "Adjust the pressure isosurface with the slider", shot: "field-isosurface", crop: VSCODE },
];

function resolvePlaywright() {
  for (const candidate of ["playwright-core", path.join(process.env.NODE_PATH ?? "", "playwright-core")]) {
    try {
      return require(candidate);
    } catch {
      /* next */
    }
  }
  throw new Error("playwright-core not found: install it and pass NODE_PATH.");
}

function page({ text, shot, crop = { x: 0, y: 0, width: 100 }, mark }, index) {
  const png = fs.readFileSync(path.join(IMAGES, `${shot}.png`)).toString("base64");
  const scale = 100 / crop.width;
  const box = mark ? `<i style="left:${mark[0]}%;top:${mark[1]}%;width:${mark[2]}%;height:${mark[3]}%"></i>` : "";
  return `<!doctype html><meta charset="utf-8"><style>
    body { margin: 0; width: ${WIDTH}px; background: #111a22; font-family: "DejaVu Sans", sans-serif; font-weight: 700; }
    .caption { position: relative; height: ${CAPTION_HEIGHT}px; display: flex; align-items: center; font-size: 22px; color: #fff; }
    .count { width: 88px; padding-left: 22px; color: #56b6f7; }
    .bar { position: absolute; left: 0; bottom: 0; height: 4px; width: ${((index + 1) / STEPS.length) * 100}%; background: #56b6f7; }
    .shot { position: relative; width: ${WIDTH}px; height: ${SHOT_HEIGHT}px; overflow: hidden; background: #1e1e1e; }
    img { display: block; width: ${scale * 100}%; transform: translate(-${crop.x}%, -${crop.y}%); }
    i { position: absolute; box-sizing: border-box; border: 3px solid #56b6f7; border-radius: 6px; }
  </style><div class="caption"><span class="count">${String(index + 1).padStart(2, "0")}</span><span>${text}</span><span class="bar"></span></div>
  <div class="shot"><img src="data:image/png;base64,${png}">${box}</div>`;
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "workflow-gif-"));
const browser = await resolvePlaywright().chromium.launch({ args: ["--no-sandbox"] });
try {
  const tab = await browser.newPage({ viewport: { width: WIDTH, height: SHOT_HEIGHT + CAPTION_HEIGHT } });
  for (const [index, step] of STEPS.entries()) {
    await tab.setContent(page(step, index), { waitUntil: "load" });
    await tab.screenshot({ path: path.join(dir, `${index}.png`) });
  }
  const inputs = STEPS.flatMap((_, i) => ["-loop", "1", "-t", String(HOLD + FADE), "-r", String(FPS), "-i", path.join(dir, `${i}.png`)]);
  let last = "0:v";
  const fades = STEPS.slice(1).map((_, i) => {
    const chain = `[${last}][${i + 1}:v]xfade=transition=fade:duration=${FADE}:offset=${((i + 1) * HOLD).toFixed(2)}[f${i}]`;
    last = `f${i}`;
    return chain;
  });
  const palette = `[${last}]split[a][b];[a]palettegen=max_colors=112:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle`;
  const run = spawnSync("ffmpeg", ["-y", "-loglevel", "error", ...inputs, "-filter_complex", [...fades, palette].join(";"), "-loop", "0", OUT], { encoding: "utf8" });
  if (run.error) throw new Error(`ffmpeg could not start: ${run.error.message}`);
  if (run.status !== 0) throw new Error(`ffmpeg failed: ${run.stderr}`);
  console.log(`Wrote images/workflow.gif (${Math.round(fs.statSync(OUT).size / 1024)} KB)`);
} finally {
  await browser.close();
  fs.rmSync(dir, { recursive: true, force: true });
}
