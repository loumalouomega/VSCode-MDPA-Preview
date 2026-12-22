/**
 * OpenFOAM Lagrangian particle clouds (roadmap item 115): `<time>/lagrangian/<cloud>/`,
 * read by meshio++'s `readOpenfoamCloud`.
 *
 * A cloud is opened through a 0-byte `<case>/<cloud>.foamcloud` marker, the same
 * convention as `.foam`: a custom editor binds to a file, not to a folder. The
 * particles become one-node cells with their parcel data as Nodal fields, and
 * the diameter `d` also as `RADIUS`, which the Sphere elements panel draws.
 *
 * Only the case's own reconstructed directories are read (not `processorN/`).
 */
import * as fs from "node:fs";
import * as path from "node:path";

import { readOpenfoamCloudModel } from "./meshio";
import type { MeshioInputFile } from "./meshio";
import { listOpenFoamTimes, listOpenFoamTimesSync, readFoamFile, type OpenFoamTimeDir } from "./openfoamCase";
import type { FieldData, MdpaModel } from "./types";

/** The files `positions`/`coordinates` marks a cloud directory; the mesh files a barycentric read needs. */
const POSITION_FILES = ["positions", "coordinates"];
const MESH_FILES = ["points", "faces", "owner", "neighbour", "boundary"];
const SOURCE_EXT = /\.gz$/;

export const cloudNameOf = (markerPath: string): string => path.basename(markerPath).replace(/\.foamcloud$/i, "");

const cloudDir = (caseDir: string, time: string, cloud: string): string => path.join(caseDir, time, "lagrangian", cloud);

const holdsCloud = (dir: string): boolean =>
  POSITION_FILES.some((f) => fs.existsSync(path.join(dir, f)) || fs.existsSync(path.join(dir, `${f}.gz`)));

/** Every cloud of a case, with the time directories that hold it. */
export function listOpenFoamClouds(caseDir: string): { name: string; times: string[] }[] {
  const out = new Map<string, string[]>();
  for (const t of listOpenFoamTimesSync(caseDir)) {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(path.join(caseDir, t.name, "lagrangian"), { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      if (!e.isDirectory() || !holdsCloud(cloudDir(caseDir, t.name, e.name))) continue;
      const times = out.get(e.name);
      if (times) times.push(t.name);
      else out.set(e.name, [t.name]);
    }
  }
  return [...out].map(([name, times]) => ({ name, times })).sort((a, b) => a.name.localeCompare(b.name));
}

/** The time directories holding one cloud, ascending. */
export async function openFoamCloudTimes(markerPath: string): Promise<OpenFoamTimeDir[]> {
  const caseDir = path.dirname(markerPath);
  const cloud = cloudNameOf(markerPath);
  return (await listOpenFoamTimes(caseDir)).filter((t) => holdsCloud(cloudDir(caseDir, t.name, cloud)));
}

/** Total size and change stamp of the cloud's files (the marker itself is empty and never changes). */
export async function openFoamCloudStamp(markerPath: string): Promise<{ bytes: number; stamp: string }> {
  const caseDir = path.dirname(markerPath);
  const cloud = cloudNameOf(markerPath);
  let bytes = 0;
  const parts: string[] = [];
  for (const t of await openFoamCloudTimes(markerPath)) {
    const dir = cloudDir(caseDir, t.name, cloud);
    for (const name of (await fs.promises.readdir(dir)).sort()) {
      const st = await fs.promises.stat(path.join(dir, name));
      if (!st.isFile()) continue;
      bytes += st.size;
      parts.push(`${t.name}/${name}:${st.mtimeMs}:${st.size}`);
    }
  }
  return { bytes, stamp: parts.join("|") };
}

function collect(caseDir: string, time: string, cloud: string): MeshioInputFile[] {
  const files: MeshioInputFile[] = [];
  const add = (dir: string, name: string, staged: string): void => {
    const data = readFoamFile(dir, name);
    if (data) files.push({ name: staged, data });
  };
  const dir = cloudDir(caseDir, time, cloud);
  for (const name of new Set(fs.readdirSync(dir).map((n) => n.replace(SOURCE_EXT, "")))) {
    if (fs.statSync(path.join(dir, name), { throwIfNoEntry: false })?.isDirectory()) continue;
    add(dir, name, `${time}/lagrangian/${cloud}/${name}`);
  }
  for (const name of MESH_FILES) add(path.join(caseDir, "constant", "polyMesh"), name, `constant/polyMesh/${name}`);
  return files;
}

/** `d` (diameter) also as `RADIUS`, the variable the particle rendering reads. */
function withRadius(model: MdpaModel): MdpaModel {
  const d = model.fields.find((f) => f.kind === "Nodal" && f.variable === "d" && f.components === 1);
  if (!d || model.fields.some((f) => f.variable === "RADIUS")) return model;
  const radius: FieldData = { kind: "Nodal", variable: "RADIUS", components: 1, ids: d.ids.slice(), values: d.values.map((v) => v / 2) };
  return { ...model, fields: [...model.fields, radius] };
}

export async function readOpenFoamCloudFile(markerPath: string, timeStep?: number): Promise<MdpaModel> {
  const caseDir = path.dirname(markerPath);
  const cloud = cloudNameOf(markerPath);
  const times = await openFoamCloudTimes(markerPath);
  if (times.length === 0) {
    const known = listOpenFoamClouds(caseDir).map((c) => c.name);
    throw new Error(
      `No time directory of "${caseDir}" holds a Lagrangian cloud "${cloud}".` +
        (known.length ? ` The case has: ${known.join(", ")}.` : " The case has no Lagrangian cloud.")
    );
  }
  const step = timeStep ?? 0;
  if (!(step >= 0 && step < times.length)) throw new Error(`Time step ${step} is out of range: the cloud has ${times.length}.`);
  const files = collect(caseDir, times[step].name, cloud);
  const diagnostics: MdpaModel["diagnostics"] = [];
  const model = await readOpenfoamCloudModel(cloud, files, diagnostics);
  const read = new Set([...model.fields.map((f) => f.variable), ...POSITION_FILES]);
  const skipped = [...new Set(files.filter((f) => f.name.includes("/lagrangian/")).map((f) => path.posix.basename(f.name)))].filter((n) => !read.has(n));
  if (skipped.length) {
    model.diagnostics.push({ line: 0, message: `OpenFOAM cloud: ${skipped.join(", ")} not read (the reader takes per-parcel lists only, not uniform or non-numeric files).` });
  }
  return withRadius(model);
}
