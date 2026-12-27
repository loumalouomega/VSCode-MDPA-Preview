// Identical deterministic inputs for the code-server and KKSS Electron probes.
import { closeSync, openSync, writeFileSync, writeSync } from "node:fs";
import { join } from "node:path";

export function plotFixtures(ws, { ROWS, CASES, N, STEPS, STEP_NODES }) {
  const csv = join(ws, "large.csv");
  {
    const fd = openSync(csv, "w");
    writeSync(fd, "t,a,b,c,d,e,f,g\n");
    for (let start = 0; start < ROWS; start += 10000) {
      let s = "";
      for (let i = start; i < Math.min(ROWS, start + 10000); i++)
        s += `${i},${i * 0.5},${i % 17},${i % 23},${i % 29},${i % 31},${i % 37},${i % 41}\n`;
      writeSync(fd, s);
    }
    closeSync(fd);
  }

  // A hex block with one nodal field: the mesh source plots it against node id.
  const mesh = join(ws, "grid.mdpa");
  if (CASES.includes("mesh")) {
    const idx = (i, j, k) => i + j * (N + 1) + k * (N + 1) * (N + 1) + 1;
    const fd = openSync(mesh, "w");
    writeSync(fd, "Begin Nodes\n");
    for (let k = 0; k <= N; k++) {
      let s = "";
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) s += `${idx(i, j, k)} ${i} ${j} ${k}\n`;
      writeSync(fd, s);
    }
    writeSync(fd, "End Nodes\nBegin Elements Element3D8N\n");
    let c = 1;
    for (let k = 0; k < N; k++) {
      let s = "";
      for (let j = 0; j < N; j++)
        for (let i = 0; i < N; i++)
          s += `${c++} 0 ${[idx(i, j, k), idx(i + 1, j, k), idx(i + 1, j + 1, k), idx(i, j + 1, k), idx(i, j, k + 1), idx(i + 1, j, k + 1), idx(i + 1, j + 1, k + 1), idx(i, j + 1, k + 1)].join(" ")}\n`;
      writeSync(fd, s);
    }
    writeSync(fd, "End Elements\nBegin NodalData PRESSURE\n");
    for (let n = 1, s = ""; n <= (N + 1) ** 3; n++) {
      s += `${n} 0 ${Math.sin(n * 0.01)}\n`;
      if (n % 10000 === 0 || n === (N + 1) ** 3) {
        writeSync(fd, s);
        s = "";
      }
    }
    writeSync(fd, "End NodalData\n");
    closeSync(fd);
  }
  // A VTK series of point clouds: the history source reads one node from every step.
  if (CASES.includes("history")) {
    let head = `# vtk DataFile Version 3.0\nhistory\nASCII\nDATASET UNSTRUCTURED_GRID\nPOINTS ${STEP_NODES} float\n`;
    for (let n = 0; n < STEP_NODES; n++) head += `${n % 100} ${Math.floor(n / 100)} 0\n`;
    head += `CELLS ${STEP_NODES} ${2 * STEP_NODES}\n`;
    for (let n = 0; n < STEP_NODES; n++) head += `1 ${n}\n`;
    head += `CELL_TYPES ${STEP_NODES}\n${"1\n".repeat(STEP_NODES)}POINT_DATA ${STEP_NODES}\nSCALARS TEMP float 1\nLOOKUP_TABLE default\n`;
    for (let step = 0; step < STEPS; step++) {
      let values = "";
      for (let n = 0; n < STEP_NODES; n++) values += `${(n + step) % 1000}\n`;
      writeFileSync(join(ws, `Main_0_${step}.vtk`), head + values);
    }
  }
  writeFileSync(
    join(ws, "small.mdpa"),
    "Begin Nodes\n1 0 0 0\n2 1 0 0\n3 0 1 0\nEnd Nodes\nBegin Elements Element2D3N\n1 0 1 2 3\nEnd Elements\n"
  );
  const recipes = {
    mesh: {
      version: 1,
      sources: [{ id: "m", type: "mesh", path: mesh, kind: "Nodes" }],
      series: [{ id: "s", source: "m", name: "Pressure", x: "Nodes:id", y: "field:Nodal:PRESSURE:0" }],
      presentation: { family: "line", title: "Scientific plot" },
    },
    history: {
      version: 1,
      sources: [{ id: "h", type: "history", path: join(ws, "Main_0_0.vtk"), kind: "Nodal", entityId: 5, variable: "TEMP" }],
      series: [{ id: "s", source: "h", name: "Temperature", x: "frame", y: "v0" }],
      presentation: { family: "line", title: "Scientific plot" },
    },
  };
  return { csv, mesh, recipes };
}
