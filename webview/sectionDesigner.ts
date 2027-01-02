import { readDxf, writeDxf } from "../src/sections/dxf";
import {
  catalogue,
  profile,
  shapes,
  combine,
  ellipse,
  rectangle,
  loops,
  reinforcement,
  steel,
  validate,
  type Point,
  type Section,
} from "../src/sections/profile";
import type { Analysis } from "../src/sections/analysis";
import { drawFrame, type Pick } from "./beamFrame";
import {
  frameSamples,
  signGuide,
  releaseHint,
  extrema,
  type FrameSample,
  paths,
  readRun,
  stations,
  stress,
  type Member,
} from "../src/sections/results";
import workerSource from "./sectionWorker.worker-source";
import { colour, sweep } from "./sectionView";
import { nominal } from "./nominal";
import { drawSteel, pickMember, steelPanel, STEEL_PANEL_HTML, type SteelPick } from "./steelPanel";

const fmt = (x: number) => (Math.abs(x) < 1e-12 ? "0" : Number(x.toPrecision(5)).toString());
const colours = ["#389bbc", "#e69b45", "#9474dd", "#42b789", "#cc6981"];
export function openDesigner(initial?: Section, apply?: (s: Section, a: Analysis) => void) {
  const dialog = document.createElement("dialog");
  dialog.style.cssText =
    "width:96vw;height:92vh;padding:0;border:none;border-radius:10px;background:#111b27;color:#edf5fc";
  const host = document.createElement("div");
  host.style.height = "100%";
  dialog.append(host);
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `<style>
 *{box-sizing:border-box}main{display:grid;height:100%;grid-template:52px minmax(0,1fr) 40px/minmax(195px,22%) 1fr minmax(185px,21%);font:13px/1.5 system-ui;color:#c5d6e7}
 header,footer,nav,.row{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
 header,footer{grid-column:1/-1;background:#1a293a;padding:0 12px;overflow:auto}b{color:#fff;font-size:15px;margin-right:auto}
 aside{padding:0 14px 16px;overflow:auto}h3{font-size:11px;letter-spacing:1.4px;text-transform:uppercase;margin:16px 0 8px;color:#75dcd1}
 input,select,button,textarea{background:#203349;color:#edf5fc;font:inherit;border:1px solid #3b5068;border-radius:5px;padding:5px 7px;min-width:0;max-width:100%}
 button,select{cursor:pointer}button:hover,button.active{background:#335376;border-color:#76dcd1}button:disabled{opacity:.5;cursor:default}
 .primary{background:#74dfcf;color:#102031;font-weight:600}.primary:hover{color:white}
 label{display:flex;justify-content:space-between;align-items:center;gap:5px;margin:6px 0}label input,label select{width:53%}
 section{display:flex;flex-direction:column;background:#0b141f;overflow:hidden}canvas{width:100%;flex:1;min-height:0;cursor:crosshair;touch-action:none}
 nav{padding:10px}small,#hint{color:#9aaec5}#hint{padding:9px 14px}#status{margin-right:auto;max-width:75%;overflow:auto;max-height:39px}
 #props div,#steelDetails div,#steelSymbols div{display:flex;justify-content:space-between;font-variant-numeric:tabular-nums;padding:3px 0;border-bottom:1px solid #223449}
 #library,#filter,#name,#media,#field{width:100%}#library{margin:6px 0}#library option{padding:2px 6px}
 #steelDetails div,#steelSymbols div{gap:10px}#steelDetails p{margin:6px 0}#steelDetails small,#steelSymbols small{display:block;margin:4px 0}#steelMembers,#steelCombinations{width:100%}#steelCombinations{resize:vertical}#steelSide button{display:block;margin:6px 0}
 .row>*{flex:1}#run{padding:0 10px 8px}#run select{max-width:48%}#run input{width:65px}#run input[type=range]{width:100%}
 #frameTools:not([hidden]),#motionTools:not([hidden]){display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap}
 #run{display:flex;align-items:center;flex-wrap:wrap;gap:6px}#run[hidden]{display:none}
 #run nav{width:100%;padding:0 0 4px}#run #field{width:auto}#run #step,#run #path{max-width:38%}
 #run #quantity{order:1}#run #frameTools{order:2}#run #station{order:3}#run button.active{background:#74dfcf;color:#102031}
 </style><main><header><b>Section Designer</b><button id="undo">Undo</button><button id="redo">Redo</button><button id="open">Open section</button><button id="save">Save</button><button id="results">Open results</button><button id="image">PNG</button><button id="close">Close</button></header>
 <aside><h3>Profile library</h3><input id="filter" placeholder="Find a profile…" aria-label="Find a profile"><select id="library" size="4" aria-label="Profiles"></select><small id="nominal"></small>
 <h3>Dimensions · mm</h3><input id="name" aria-label="Section name">
 <label>Shape<select id="shape"></select></label><label>Width / Ø<input id="b" value="100" type="number"></label><label>Height<input id="h" value="200" type="number"></label><label>Web / wall<input id="t" value="5.6" type="number"></label><label>Flange<input id="f" value="8.5" type="number"></label>
 <button id="create">Replace profile</button>
 <h3>Materials</h3><select id="media" aria-label="Active material"></select><label>Name<input id="material"></label><label>E · MPa<input id="E" type="number"></label><label>ν<input id="nu" type="number" step=".01"></label><label>ρ · kg/m³<input id="density" type="number"></label>
 <div class="row"><button id="add">New</button><button id="update">Update</button></div>
 <label>Region<select id="region"></select></label><button id="assign">Assign material</button>
 <h3>Sketch · mm</h3><label>Operation<select id="mode"><option>add</option><option>insert</option><option>cut</option><option>intersect</option></select></label>
 <label>Snap<input id="snap" type="number" value="5"></label><label>Centre z<input id="z" type="number" value="0"></label><label>Centre y<input id="y" type="number" value="0"></label>
 <label>Width / Ø<input id="width" type="number" value="20"></label><label>Height<input id="height" type="number" value="20"></label><div class="row"><button id="rect">Rectangle</button><button id="oval">Ellipse</button></div>
 <label>Bar count<input id="count" type="number" value="2"></label><label>Pitch<input id="pitch" type="number" value="50"></label><button id="bars">Insert row of bars</button>
 <label>Angle · °<input id="angle" type="number" value="90"></label><button id="rotate">Rotate</button> <button id="mirror">Mirror z</button> <button id="move">Shift by z,y</button></aside>
 <section><nav><button id="sketch">Section</button><button id="mesh">Triangles</button><button id="finish">Close polygon</button><button id="clear">Clear</button></nav>
 <div id="run" hidden><nav><button id="diagram">Diagram</button><button id="ribbons">Frame</button><button id="motion">Displacement</button><button id="steel">Steel check</button><button id="cut">Stress</button><button id="sweep">3D</button><button id="csv">CSV</button></nav>
 <select id="scope" hidden aria-label="Member filter"></select> <select id="step" aria-label="Step"></select> <select id="path" aria-label="Path"></select>
 <div id="frameTools" hidden><button id="low">Min</button> <button id="high">Max</button> <label style="display:inline">Ribbon × <input id="gain" type="number" value="1" min="0" max="10" step=".25"></label></div>
 <div id="motionTools" hidden><button id="play">Animate</button> <button id="auto">Auto scale</button> <select id="speed" aria-label="Animation speed"><option value=".5">½ speed</option><option value="1" selected>Normal speed</option><option value="2">Double speed</option></select></div>
 <select id="quantity" aria-label="Diagram"></select> <select id="field" aria-label="Field"></select> <span id="multiple">×</span> <input id="scale" type="number" value="100" aria-label="Deformation scale"><input id="station" type="range" min="0" aria-label="Station"></div>
 <canvas></canvas><div id="hint"></div></section>
 <aside><div id="sectionSide"><h3>Mesh · mm</h3><label>Spacing<input id="size" type="number" step="any"></label><button id="refine">Refine ×2</button> <button id="export">Export JSON</button> <button id="dxf">DXF</button>
 <div id="props"></div></div><div id="steelSide" hidden>${STEEL_PANEL_HTML}</div></aside>
 <footer><span id="status"></span><button class="primary" id="apply">Apply to beam</button></footer></main>`;
  document.body.append(dialog);
  dialog.showModal();
  const get = (id: string) => root.getElementById(id) as HTMLInputElement;
  const number = (id: string) => get(id).valueAsNumber;
  const canvas = root.querySelector("canvas")!,
    c = canvas.getContext("2d")!;
  const message = (v: unknown) => (get("status").textContent = String(v));
  const safe = (fn: () => void) => () => {
    try {
      fn();
    } catch (e) {
      message(e);
    }
  };
  const click = (id: string, fn: () => void) => (get(id).onclick = safe(fn));
  const options = (id: string, labels: readonly string[]) =>
    get(id).replaceChildren(...labels.map((v, i) => new Option(v, String(i))));
  const history: Section[] = [],
    future: Section[] = [];
  let s = initial ?? profile("I", 100, 200, 5.6, 8.5, "IPE 200"),
    a: Analysis | undefined,
    worker: Worker | undefined;
  let draft: Point[] = [],
    showMesh = true,
    view = "sketch",
    zoom = 1,
    origin: Point = [0, 0],
    factor = 1;
  let run: ReturnType<typeof readRun> | undefined,
    chains: Member[][] = [],
    rows: ReturnType<typeof stations> = [],
    yaw = -0.48,
    pitch = 0.38;
  let steelRun: typeof run,
    runName = "";
  let samples: FrameSample[] = [],
    picks: Pick[] = [],
    tick = 0,
    phase = 1;
  function stop() {
    cancelAnimationFrame(tick);
    tick = 0;
    phase = 1;
    get("play").textContent = "Animate";
  }
  click("play", () => {
    if (tick) {
      stop();
      draw();
      return;
    }
    get("play").textContent = "Stop";
    let last = performance.now(),
      angle = 0;
    function animate(now: number) {
      angle += (now - last) * 0.002 * Number(get("speed").value);
      last = now;
      phase = (1 + Math.cos(angle)) / 2;
      draw();
      if (view === "motion" && dialog.open) tick = requestAnimationFrame(animate);
    }
    tick = requestAnimationFrame(animate);
  });
  click("auto", () => {
    let peak = 0;
    const lo = [Infinity, Infinity, Infinity],
      hi = lo.map(() => -Infinity);
    for (const chain of chains)
      for (const m of chain) {
        for (const node of m.nodes) {
          peak = Math.max(peak, Math.hypot(...node.u));
          node.x.forEach((v, i) => {
            lo[i] = Math.min(lo[i], v);
            hi[i] = Math.max(hi[i], v);
          });
        }
      }
    const length = 0.12 * Math.hypot(...hi.map((v, i) => v - lo[i]));
    get("scale").value = String(peak ? Number((length / peak).toPrecision(3)) : 1);
    draw();
  });
  const url = URL.createObjectURL(new Blob([workerSource], { type: "text/javascript" }));
  function close() {
    dialog.close();
  }
  dialog.onclose = () => {
    stop();
    worker?.terminate();
    URL.revokeObjectURL(url);
    observer.disconnect();
    dialog.remove();
  };
  dialog.onkeydown = (e) => e.stopPropagation();
  click("close", close);
  function material() {
    const m = s.materials[+get("media").value];
    for (const key of ["E", "density", "nu"] as const) get(key).value = String(m[key]);
    get("material").value = m.name;
  }
  function solve() {
    worker?.terminate();
    a = undefined;
    get("props").replaceChildren();
    get("apply").disabled = true;
    get("name").value = s.name;
    get("size").value = String(s.size);
    options(
      "media",
      s.materials.map((m) => m.name),
    );
    options(
      "region",
      s.regions.map((r, i) => i + 1 + " · " + s.materials[r.material].name),
    );
    material();
    get("undo").disabled = !history.length;
    get("redo").disabled = !future.length;
    draw();
    message("Meshing and solving…");
    worker = new Worker(url);
    worker.onerror = (e) => message(e.message);
    worker.onmessage = ({ data }) => {
      if (data.error) {
        message(data.error);
        return;
      }
      a = data.analysis as Analysis;
      get("apply").disabled = false;
      message(s.name + "   ·   " + a.points.length + " nodes   ·   " + a.cells.length + " triangles");
      const p = a.properties;
      for (const [group, keys] of Object.entries({
        "Geometry · mm": "A perimeter cy cz ey ez shearY shearZ r2 r3",
        "Inertia · mm⁴": "I22 I33 I23 Imax Imin J polar",
        "Modulus · mm³": "W22 W33",
        "Shear · mm²": "Ay Az",
        "Stiffness · N, mm": "EA EI22 EI33 EI23 GJ GAy GAz",
        "Other · °, kg/m, mm⁶": "principalAngle massPerLength Cw ky kz",
      })) {
        const title = document.createElement("h3");
        title.textContent = group;
        get("props").append(title);
        for (const key of keys.split(" ")) {
          const line = document.createElement("div"),
            value = document.createElement("span");
          value.textContent = fmt(p[key as keyof typeof p]);
          line.append(key, value);
          get("props").append(line);
        }
      }
      draw();
    };
    worker.postMessage(s);
  }
  function change(next: Section, record = true) {
    validate(next);
    if (record) {
      history.push(s);
      if (history.length > 50) history.shift();
      future.length = 0;
    }
    s = next;
    draft = [];
    zoom = 1;
    view = "sketch";
    run = undefined;
    rows = [];
    samples = [];
    chains = [];
    get("run").hidden = true;
    solve();
  }
  click("undo", () => {
    if (history.length) {
      future.push(s);
      change(history.pop()!, false);
    }
  });
  click("redo", () => {
    if (future.length) {
      history.push(s);
      change(future.pop()!, false);
    }
  });
  get("apply").hidden = !apply;
  click("apply", () => {
    if (a && apply) {
      apply(s, a);
      close();
    }
  });
  options("shape", shapes);
  get("shape").value = String(shapes.indexOf("I"));
  function library() {
    get("library").replaceChildren(
      ...catalogue.flatMap(([name], i) =>
        name.toLowerCase().includes(get("filter").value.toLowerCase()) ? [new Option(name, String(i))] : [],
      ),
    );
  }
  library();
  get("filter").oninput = library;
  get("library").onchange = safe(() => {
    const i = +get("library").value,
      [name, shape, b, h, t, f] = catalogue[i];
    get("shape").value = String(shapes.indexOf(shape));
    for (const [key, v] of Object.entries({ b, h, t, f })) get(key).value = String(v);
    change(profile(shape, b, h, t, f, name));
    get("nominal").textContent = "Ideal · A, I22, I33, J (mm) " + nominal[i].map(fmt).join(" / ");
  });
  click("create", () =>
    change(profile(shapes[+get("shape").value], number("b"), number("h"), number("t"), number("f"))),
  );
  get("name").onchange = () => change({ ...s, name: get("name").value });
  get("size").onchange = safe(() => change({ ...s, size: number("size") }));
  click("refine", () => change({ ...s, size: s.size / 2 }));
  get("media").onchange = material;
  const active = () => +get("media").value;
  click("add", () => {
    change({ ...s, materials: [...s.materials, { ...steel, name: "Material " + (s.materials.length + 1) }] });
    get("media").value = String(s.materials.length - 1);
    material();
  });
  click("update", () => {
    const id = active();
    change({
      ...s,
      materials: s.materials.map((m, i) =>
        i === id ? { name: get("material").value, E: number("E"), density: number("density"), nu: number("nu") } : m,
      ),
    });
    get("media").value = String(id);
    material();
  });
  click("assign", () =>
    change({ ...s, regions: s.regions.map((r, i) => (i === +get("region").value ? { ...r, material: active() } : r)) }),
  );
  const append = (points: Point[]) =>
    change(combine(s, points, active(), get("mode").value as Parameters<typeof combine>[3]));
  click("finish", () => append(draft));
  click("clear", () => {
    draft = [];
    draw();
  });
  for (const [id, shape] of [
    ["rect", rectangle],
    ["oval", ellipse],
  ] as const)
    click(id, () => append(shape(number("width"), number("height"), number("z"), number("y"))));
  click("bars", () => {
    const n = number("count");
    if (!Number.isInteger(n) || n < 1 || n > 100) throw Error("Choose 1–100 bars");
    change(
      reinforcement(
        s,
        Array.from({ length: n }, (_, i) => [number("z") + (i - (n - 1) / 2) * number("pitch"), number("y")]),
        number("width"),
        active(),
      ),
    );
  });
  for (const action of ["move", "mirror", "rotate"])
    click(action, () => {
      const r = (number("angle") * Math.PI) / 180;
      const map = ([x, y]: Point): Point =>
        action === "move"
          ? [x + number("z"), y + number("y")]
          : action === "mirror"
            ? [-x, y]
            : [x * Math.cos(r) - y * Math.sin(r), x * Math.sin(r) + y * Math.cos(r)];
      change({
        ...s,
        regions: s.regions.map((region) => ({
          ...region,
          outline: region.outline.map(map),
          holes: region.holes?.map((h) => h.map(map)),
        })),
      });
    });
  function download(name: string, data: string) {
    const link = document.createElement("a");
    link.download = name;
    link.href = data.startsWith("data:image/") ? data : URL.createObjectURL(new Blob([data], { type: "text/plain" }));
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }
  click("save", () => download(s.name + ".kratossection.json", JSON.stringify(s, null, 2)));
  click("export", () => {
    if (a)
      download(
        s.name + ".properties.json",
        JSON.stringify({ section: s, properties: a.properties, SI: a.variables }, null, 2),
      );
  });
  click("dxf", () => download(s.name + ".dxf", writeDxf(s)));
  click("image", () => download(s.name + ".png", canvas.toDataURL()));
  for (const results of [true, false])
    click(results ? "results" : "open", () => {
      const file = document.createElement("input");
      file.type = "file";
      file.accept = results ? ".jsonl" : ".json,.dxf";
      file.onchange = async () => {
        try {
          const text = await file.files![0].text();
          if (!results) {
            change(file.files![0].name.toLowerCase().endsWith(".dxf") ? readDxf(text) : JSON.parse(text));
            return;
          }
          run = readRun(text);
          runName = file.files![0].name;
          scopes = ["All members", ...new Set(run.frames[0].members.flatMap(tags))];
          options("scope", scopes);
          get("scope").hidden = scopes.length === 1;
          options(
            "step",
            run.frames.map((f) => f.case ?? (f.peak ? "Earthquake peaks" : "Step " + f.step + " · " + fmt(f.time) + " s")),
          );
          get("step").value = String(run.frames.length - 1);
          options(
            "quantity",
            run.labels.map((l) => l + (l === "N" || l.startsWith("V") ? " · N" : " · N·m")),
          );
          options("field", ["σx · MPa", "τ · MPa", "von Mises · MPa", "εx"]);
          get("run").hidden = false;
          view = "diagram";
          step();
        } catch (e) {
          message(e);
        }
      };
      file.click();
    });
  let scopes: string[] = [];
  function tags(m: ReturnType<typeof readRun>["frames"][number]["members"][number]) {
    return m.group ? [m.group, m.frame ? "Frame " + m.frame : "Bay " + m.bay] : [];
  }
  const guide = (q: number): string => (run!.frames[+get("step").value].peak ? "Largest value in the earthquake, with either sign" : signGuide(run!.labels[q]));
  function visibleMembers() {
    const index = +get("scope").value;
    return run!.frames[+get("step").value].members.filter(m => !index || tags(m).includes(scopes[index]));
  }
  get("scope").onchange = step;
  function step() {
    stop();
    chains = paths(visibleMembers());
    samples = frameSamples(chains);
    options(
      "path",
      chains.map((p) => "Elements " + p[0].element + " → " + p[p.length - 1].element),
    );
    path();
  }
  function path(index = 0) {
    rows = stations(chains[+get("path").value]);
    get("station").max = String(rows.length - 1);
    get("station").value = String(index);
    station();
  }
  function station() {
    const design = run!.header.sections[rows[number("station")].member.property - 1].design;
    if (design && design !== s) {
      history.push(s);
      future.length = 0;
      s = design;
      draft = [];
      solve();
    } else draw();
  }
  get("step").onchange = step;
  get("path").onchange = () => path();
  function pick(sample: FrameSample) {
    get("path").value = String(sample.path);
    path(sample.index);
  }
  click("low", () => pick(extrema(samples, +get("quantity").value).min));
  click("high", () => pick(extrema(samples, +get("quantity").value).max));
  get("station").oninput = station;
  for (const id of ["field", "quantity", "scale", "gain"]) get(id).oninput = draw;
  click("csv", () =>
    download(
      "beam.csv",
      [
        "element,station_m," + run!.labels.join(","),
        ...rows.map((r) => [r.member.element, r.station, ...r.values].join(",")),
      ].join("\n"),
    ),
  );
  for (const id of ["sketch", "cut", "diagram", "ribbons", "motion", "sweep"])
    click(id, () => {
      view = id;
      draw();
    });
  let steelPicks: SteelPick[] = [];
  const steelSide = steelPanel(root, draw, download, message);
  click("steel", () => {
    view = "steel";
    if (run && steelRun !== run) {
      steelRun = run;
      steelSide.open(run, runName);
    } else draw();
  });
  click("mesh", () => {
    showMesh = !showMesh;
    draw();
  });
  const hint = (text: string) => (get("hint").textContent = text);
  function draw() {
    if (view !== "motion" && tick) stop();
    get("motionTools").hidden = view !== "motion";
    get("frameTools").hidden = view !== "ribbons";
    get("quantity").hidden = !["diagram", "ribbons"].includes(view);
    get("field").hidden = !["cut", "sweep"].includes(view);
    get("scale").hidden = get("multiple").hidden = !["motion", "sweep"].includes(view);
    const steel = view === "steel";
    get("station").hidden = get("path").hidden = get("csv").hidden = view === "motion" || steel;
    get("scope").hidden = steel || scopes.length < 2;
    get("step").hidden = steel;
    get("steelSide").hidden = !steel;
    get("sectionSide").hidden = steel;
    get("csv").title = "Export selected path";
    for (const id of ["finish", "clear"]) get(id).hidden = view !== "sketch";
    get("mesh").hidden = !["cut", "sketch"].includes(view);
    picks = [];
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    c.setLineDash([]);
    if (!w || !h) return;
    c.fillStyle = "#0b141f";
    c.fillRect(0, 0, w, h);
    c.lineWidth = 1;
    c.font = "12px system-ui";
    for (const id of ["sketch", "diagram", "ribbons", "motion", "cut", "sweep", "steel", "mesh"])
      get(id).classList.toggle("active", id === "mesh" ? showMesh : view === id);
    if (steel && run) {
      steelPicks = steelSide.report ? drawSteel(c, run.frames[0].members, steelSide.report, steelSide.selected, yaw, pitch) : [];
      hint(steelSide.problem || "Largest utilisation of each member · dashed members are not checked · click a member · drag to orbit");
      return;
    }
    const row = rows[number("station")],
      field = +get("field").value;
    const at = row ? "Element " + row.member.element + " · s = " + fmt(row.station) + " m · " : "";
    if ((view === "ribbons" || view === "motion") && row) {
      const q = +get("quantity").value,
        motion = view === "motion";
      const current = samples.find((r) => r.path === +get("path").value && r.index === number("station"))!;
      picks = drawFrame(
        c,
        visibleMembers(),
        samples,
        current,
        q,
        motion ? "|u|" : run!.labels[q],
        yaw,
        pitch,
        Math.max(0, Math.min(10, number("gain") || 0)),
        number("scale") || 0,
        phase,
      );
      hint(
        motion
          ? "Dashed reference · colour shows solved nodal magnitude · motion scales this step only"
          : at + guide(q) + releaseHint(row.member) + " · click to inspect · drag to orbit · extrema across all paths",
      );
      return;
    }
    if (view === "diagram" && row) {
      const q = +get("quantity").value,
        vs = rows.map((r) => r.values[q]),
        max = Math.max(...vs),
        min = Math.min(...vs);
      const X = (x: number) =>
        30 + ((w - 60) * (x - rows[0].station)) / (rows[rows.length - 1].station - rows[0].station || 1);
      const Y = (v: number) => h / 2 - (v * 0.39 * h) / (Math.max(Math.abs(min), Math.abs(max)) || 1);
      c.fillStyle = "#abc1d5";
      c.fillRect(20, h / 2, w - 40, 1);
      c.fillText("min " + fmt(min) + "     max " + fmt(max), 25, 24);
      c.strokeStyle = "#74dfcf";
      c.lineWidth = 2;
      c.beginPath();
      rows.forEach((r, i) => {
        const x = X(r.station),
          y = Y(vs[i]);
        if (rows[i - 1]?.member !== r.member) c.moveTo(x, y);
        else c.lineTo(x, y);
        c.fillStyle = "#44c2ba40";
        c.fillRect(x - 2, h / 2, 4, y - h / 2);
      });
      c.stroke();
      c.fillStyle = "#ffcb78";
      c.fillRect(X(row.station) - 1, 32, 2, h - 64);
      hint(
        at +
          run!.labels[q] +
          " = " +
          fmt(row.values[q]) +
          (run!.labels[q].startsWith("M") || run!.labels[q] === "T" ? " N·m" : " N") +
          " · " +
          row.member.source +
          " · " +
          guide(q) + releaseHint(row.member),
      );
      return;
    }
    const signed = field === 0 || field === 3;
    function legend(limit: number) {
      for (let i = 0; i < 140; i++) {
        c.fillStyle = colour(signed ? i / 70 - 1 : i / 140, 1, signed);
        c.fillRect(18 + i, h - 28, 1, 9);
      }
      c.fillStyle = "white";
      c.fillText((signed ? fmt(-limit) : "0") + " … " + fmt(limit), 170, h - 20);
    }
    if (view !== "sketch" && row) {
      if (!run!.header.sections[row.member.property - 1].design) {
        hint("No saved profile for this material. Diagrams remain available.");
        return;
      }
      if (!a) {
        hint("Waiting for section analysis…");
        return;
      }
      if (view === "sweep") {
        const chain = chains[+get("path").value];
        if (chain.some((m) => m.property !== row.member.property)) {
          hint("Select a single-section path for the 3D view.");
          return;
        }
        const limit = sweep(c, a, chain, number("scale") || 0, yaw, pitch, field);
        legend(limit);
        hint(
          "Drag to orbit · nodal displacements and rotations × " +
            (number("scale") || 0) +
            " · nearest midspan sample per element",
        );
        return;
      }
    }
    const points = s.regions.flatMap((r) => r.outline),
      xs = points.map((p) => p[0]),
      ys = points.map((p) => p[1]);
    const x = Math.min(...xs),
      y = Math.min(...ys),
      b = Math.max(...xs) - x,
      d = Math.max(...ys) - y;
    factor = 0.76 * zoom * Math.min(w / b, h / d);
    origin = [w / 2 - (x + b / 2) * factor, h / 2 + (y + d / 2) * factor];
    const X = (v: number) => origin[0] + v * factor,
      Y = (v: number) => origin[1] - v * factor;
    const trace = (p: Point[], closed = true) => {
      p.forEach(([u, v], i) => (i ? c.lineTo(X(u), Y(v)) : c.moveTo(X(u), Y(v))));
      if (closed) c.closePath();
    };
    const grid = Math.pow(10, Math.ceil(Math.log10(15 / factor))) * factor;
    c.fillStyle = "#263649";
    for (let i = origin[0] % grid; i < w; i += grid)
      for (let j = origin[1] % grid; j < h; j += grid) c.fillRect(i, j, 1.5, 1.5);
    const stressValues = view === "cut" && a ? a.cells.map((_, i) => stress(a!, i, row.values)[field]) : [];
    const limit = Math.max(0, ...stressValues.map(Math.abs));
    for (const r of s.regions) {
      c.beginPath();
      for (const ring of loops(r)) trace(ring);
      c.fillStyle = colours[r.material % colours.length];
      c.fill("evenodd");
      c.strokeStyle = "#bfedef";
      c.stroke();
    }
    if (a && (showMesh || stressValues.length))
      a.cells.forEach(({ ids }, i) => {
        c.beginPath();
        trace(ids.map((k) => a!.points[k]));
        if (stressValues.length) {
          c.fillStyle = c.strokeStyle = colour(stressValues[i], limit, signed);
          c.fill();
          c.stroke();
        }
        if (showMesh) {
          c.strokeStyle = "#0c253a60";
          c.stroke();
        }
      });
    if (a) {
      const { ey, ez } = a.properties;
      c.fillStyle = "#fff";
      c.fillRect(X(ez) - 8, Y(ey) - 1, 16, 2);
      c.fillRect(X(ez) - 1, Y(ey) - 8, 2, 16);
    }
    if (stressValues.length) {
      legend(limit);
      hint(at + "elastic recovery · triangle centres");
      return;
    }
    c.strokeStyle = "#ffca78";
    c.lineWidth = 2;
    c.beginPath();
    trace(draft, false);
    c.stroke();
    c.fillStyle = "#ffca78";
    for (const [u, v] of draft) c.fillRect(X(u) - 3, Y(v) - 3, 6, 6);
    c.fillStyle = "#c1d9e8";
    c.fillText("↑ y    z →     " + fmt(b) + " × " + fmt(d) + " mm", 16, 24);
    hint(
      draft.length
        ? draft.length + " vertices · last [z, y] = " + draft[draft.length - 1].join(", ")
        : "Click to sketch · scroll to zoom · + elastic centroid · ideal profiles, sharp corners",
    );
  }
  let dragging = false,
    travel = 0;
  canvas.onpointerup = (e) => {
    if (view === "steel" && travel <= 5) {
      steelSide.select(pickMember(steelPicks, e.offsetX, e.offsetY));
      return;
    }
    if (view !== "ribbons" || travel > 5) return;
    let nearest: Pick | undefined,
      d = 14;
    for (const p of picks) {
      const r = Math.hypot(e.offsetX - p.point[0], e.offsetY - p.point[1]);
      if (r < d) {
        nearest = p;
        d = r;
      }
    }
    if (nearest) pick(nearest.sample);
  };
  canvas.onpointerdown = (e) => {
    if (["sweep", "ribbons", "motion", "steel"].includes(view)) {
      travel = 0;
      dragging = true;
      canvas.setPointerCapture(e.pointerId);
      return;
    }
    if (view === "diagram") {
      const target =
        rows[0].station + ((e.offsetX - 30) / (canvas.width - 60)) * (rows[rows.length - 1].station - rows[0].station);
      get("station").value = String(
        rows.reduce((k, r, i) => (Math.abs(r.station - target) < Math.abs(rows[k].station - target) ? i : k), 0),
      );
      station();
      return;
    }
    if (view !== "sketch") return;
    const snap = number("snap") || 1;
    draft.push([
      Math.round((e.offsetX - origin[0]) / factor / snap) * snap,
      Math.round((origin[1] - e.offsetY) / factor / snap) * snap,
    ]);
    draw();
  };
  canvas.onpointermove = (e) => {
    if (dragging) {
      travel += Math.hypot(e.movementX, e.movementY);
      yaw += e.movementX * 0.01;
      pitch += e.movementY * 0.01;
      draw();
    }
  };
  canvas.onlostpointercapture = () => {
    dragging = false;
  };
  canvas.onwheel = (e) => {
    e.preventDefault();
    zoom = Math.max(0.15, Math.min(10, zoom * Math.exp(-0.001 * e.deltaY)));
    draw();
  };
  const observer = new ResizeObserver(draw);
  observer.observe(canvas);
  solve();
}
