import {
  portalDefaults,
  geometry,
  actions,
  design,
  families,
  type Family,
  type Vec3,
  type Portal,
} from "../src/problemtype/sections/portal";
import { catalogue } from "../src/problemtype/sections/profile";
import { openDesigner } from "./sectionDesigner";

export function openPortalWizard(create: (params: Portal) => void) {
  const dialog = document.createElement("dialog");
  dialog.id = "industrial-portal";
  dialog.style.cssText =
    "padding:0;border:none;border-radius:12px;width:min(1080px,96vw);background:#122133;color:#edf5ff";
  const root = dialog.appendChild(document.createElement("div")).attachShadow({ mode: "open" });
  root.innerHTML = `<style>
 *{box-sizing:border-box}section{font:14px system-ui;display:grid;grid-template-columns:325px 1fr;grid-template-rows:auto auto 1fr auto;height:min(710px,92vh)}
 header,footer,nav{grid-column:1/-1;display:flex;align-items:center;gap:8px;padding:14px 20px}
 header{font-size:20px;font-weight:600}nav{background:#0d1929;padding:8px 18px;overflow:auto}
 aside{padding:10px 20px;overflow:auto}label{display:flex;align-items:center;justify-content:space-between;margin:10px 0;gap:6px}
 input,select,button{font:inherit;color:inherit;background:#20354b;border:1px solid #3e5671;border-radius:6px;padding:7px;min-width:0}
 button{cursor:pointer;white-space:nowrap}button:hover,button.active,#make{background:#11736e;border-color:#51cabb}
 input[type=number]{width:94px}input{accent-color:#52dccc}select{max-width:155px}
 main{min-width:0;min-height:0;background:#0b1725;display:flex;flex-direction:column;padding:16px}
 canvas{width:100%;min-height:0;flex:1}p{color:#b4cbe0;line-height:1.55}b{color:#61dbc6}
 output{color:#ffb079;overflow:auto;max-height:65px}#close, #make{margin-left:auto}footer{border-top:1px solid #2e455f}
 @media(max-width:740px){section{grid-template-columns:1fr;grid-template-rows:auto auto 1fr 32% auto}}
 </style><section><header>Industrial portal<button id="close">Close</button></header>
 <nav></nav><aside></aside><main><b></b><canvas width="1120" height="680"></canvas><div id="legend"></div></main>
 <footer><button id="load">Open recipe</button><button id="save">Save recipe</button><output></output><button id="make">Create project</button></footer></section>`;
  document.body.append(dialog);
  dialog.onclose = () => dialog.remove();
  dialog.showModal();
  const $ = (key: string) => root.querySelector<HTMLElement>(key)!;
  let p = structuredClone(portalDefaults),
    tab = 0;
  const aside = $("aside"),
    canvas = root.querySelector("canvas")!,
    c = canvas.getContext("2d")!;
  const colors = {
    Columns: "#64dbc9",
    Rafters: "#ffbf76",
    Ties: "#c6a9ff",
    Purlins: "#8ebcf2",
    Girts: "#7e96b4",
    Braces: "#fc8181",
  };
  const button = (parent: HTMLElement, name: string, click: () => void) => {
    const el = parent.appendChild(document.createElement("button"));
    el.textContent = name;
    el.onclick = click;
    return el;
  };
  const error = (e: unknown) => {
    $("output").textContent = String(e);
  };
  function preview() {
    c.clearRect(0, 0, 1120, 680);
    try {
      const g = geometry(p);
      error("");
      $("b").textContent =
        (p.spatial ? "3D hall · " + p.bays + " bays" : "2D interior frame") +
        "   /   " +
        g.nodes.length +
        " nodes   /   " +
        g.bars.length +
        " elements";
      const depth = p.spatial ? p.bays * p.spacing : 0,
        scale = Math.min(930 / (p.span + depth * 0.55), 475 / (p.height + p.rise + depth * 0.32));
      const xy = ([x, y, z]: Vec3) =>
        [
          560 + scale * (x - p.span / 2 + 0.55 * (z - depth / 2)),
          340 - scale * (y - (p.height + p.rise) / 2 + 0.32 * (z - depth / 2)),
        ] as const;
      const at = (i: number) => xy(g.nodes[i - 1]);
      for (const b of [...g.bars].reverse()) {
        c.lineWidth = b.frame ? 5 : 2;
        c.strokeStyle = colors[b.family];
        c.beginPath();
        c.moveTo(...at(b.a));
        c.lineTo(...at(b.b));
        c.stroke();
      }
      for (const i of g.supports) {
        const [x, y] = at(i);
        c.fillStyle = "#eff6ff";
        c.fillRect(x - 9, y, 18, 6);
      }
      c.font = "24px system-ui";
      c.fillStyle = "#dcecff";
      c.textAlign = "center";
      const [x, y] = at(1);
      c.fillText(p.span + " m", x + (scale * p.span) / 2, y + 48);
      c.fillText(p.height + " m", x - 40, y - (p.height * scale) / 2);
      if (depth)
        c.fillText(
          depth.toFixed(1) + " m",
          x + p.span * scale + 0.275 * scale * depth + 46,
          y - 0.16 * scale * depth + 22,
        );
      if (tab === 3) {
        c.fillStyle = "#ffbf76";
        for (const i of g.frames[0].filter(
          (_, j) =>
            j % p.division === 0 &&
            j >= p.wallPanels * p.division &&
            j < g.frames[0].length - p.wallPanels * p.division,
        )) {
          const [u, v] = at(i);
          c.fillText("↓", u, v - 10);
        }
      }
      $("#legend").replaceChildren();
      for (const family of new Set(g.bars.map((b) => b.family))) {
        const el = $("#legend").appendChild(document.createElement("span"));
        el.textContent = "● " + family + "   ";
        el.style.color = colors[family];
        el.style.marginRight = "10px";
      }
    } catch (e) {
      error(e);
    }
  }
  function label(text: string) {
    const l = aside.appendChild(document.createElement("label"));
    l.textContent = text;
    return l;
  }
  function field(key: keyof Portal, text: string) {
    const input = label(text).appendChild(document.createElement("input"));
    const flag = typeof p[key] === "boolean";
    input.type = flag ? "checkbox" : "number";
    input.step = "any";
    input.value = String(p[key]);
    input.checked = !!p[key];
    input.oninput = () => {
      Object.assign(p, { [key]: flag ? input.checked : input.valueAsNumber });
      if (flag) render();
      else preview();
    };
  }
  function note(text: string) {
    aside.appendChild(document.createElement("p")).textContent = text;
  }
  function render() {
    aside.replaceChildren();
    $("nav")
      .querySelectorAll("button")
      .forEach((el, i) => el.classList.toggle("active", i === tab));
    if (tab === 0) {
      field("spatial", "3D hall");
      field("span", "Clear span · m");
      field("height", "Left eave · m");
      field("rise", "Roof rise · m");
      field("ridge", "Ridge / span");
      note("Use 0.5 for a centred ridge or 1 for a mono-pitch roof.");
      if (p.spatial) field("bays", "Bays");
      field("spacing", p.spatial ? "Bay spacing · m" : "Tributary width · m");
      field("pinned", "Pinned bases");
    } else if (tab === 1) {
      field("roofPanels", "Intervals per slope");
      field("wallPanels", "Intervals per wall");
      field("division", "Elements per interval");
      if (p.spatial) field("braced", "End bay X bracing");
      field("haunch", "Haunch depth · m");
      note(
        "Rigid beam joints. Optional two-step haunch over two roof intervals. X braces carry tension and compression. The 2D model includes secondary member weight.",
      );
    } else if (tab === 2) {
      const grade = label("Steel grade").appendChild(document.createElement("select"));
      for (const value of ["S235", "S275", "S355"]) grade.add(new Option(value, value));
      grade.value = p.grade;
      grade.onchange = () => {
        p.grade = grade.value;
      };
      note("Grade is recorded for reference. Catalogue steels use the same elastic modulus.");
      for (const f of Object.keys(families) as Family[]) {
        if (f === "Braces" && (!p.braced || !p.spatial)) continue;
        const profile = (end: boolean) => {
          const src = end ? p.endSections : p.sections,
            v = src[f],
            row = label(end ? "End frames" : f);
          const s = row.appendChild(document.createElement("select"));
          if (end) s.add(new Option("Same", ""));
          for (const [name, shape] of catalogue) if (!shape.startsWith("RC")) s.add(new Option(name, name));
          if (typeof v === "object") s.add(new Option(v.name, "custom"));
          s.value = typeof v === "string" ? v : v ? "custom" : "";
          s.onchange = () => {
            if (s.value) src[f] = s.value;
            else delete src[f];
            render();
          };
          button(row, "Edit", () => {
            try {
              openDesigner(design({ ...p, rotate: [] }, (end ? "End" : "") + f), (value) => {
                src[f] = value;
                render();
              });
            } catch (e) {
              error(e);
            }
          });
        };
        profile(false);
        if (p.spatial && ["Columns", "Rafters"].includes(f)) profile(true);
        if (f !== "Braces") {
          const r = label("Rotate 90°").appendChild(document.createElement("input"));
          r.type = "checkbox";
          r.checked = p.rotate.includes(f);
          r.onchange = () => {
            p.rotate = p.rotate.filter((x) => x !== f);
            if (r.checked) p.rotate.push(f);
          };
        }
      }
    } else if (tab === 3) {
      note("Pressures in kN/m². Member self-weight is automatic. Roof live load and snow use horizontal area.");
      field("roof", "Roof dead");
      field("wall", "Wall dead");
      field("live", "Live");
      field("snow", "Snow");
      field("wind", "Wind");
      field("pressure", "Pressure coefficient");
      field("suction", "Suction magnitude");
      field("internal", "Internal coefficient");
    } else {
      field("drift", "Drift limit · H /");
      field("deflection", "Roof limit · L /");
      note(
        actions(p).length +
          " independent static cases. G permanent, Q live, S snow, SL/SR unbalanced snow, " +
          (p.spatial ? "WX and WZ" : "WX") +
          " wind in opposite directions.",
      );
      note("Illustrative SLS = G + variable and ULS = 1.35 G + 1.5 variable. No code, stability or connection checks.");
      note(
        "Generate and run the structural case, then open beam-results.jsonl in Section Designer. See portal-report.html for envelopes and service limits.",
      );
    }
    preview();
  }
  ["Geometry", "Framing", "Sections", "Loads", "Checks"].forEach((name, i) =>
    button($("nav"), i + 1 + "  " + name, () => {
      tab = i;
      render();
    }),
  );
  $("#close").onclick = () => dialog.close();
  $("#make").onclick = () => {
    try {
      geometry(p);
      create(structuredClone(p));
    } catch (e) {
      error(e);
    }
  };
  $("#save").onclick = () => {
    try {
      geometry(p);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([JSON.stringify(p, null, 2)]));
      a.download = "mesh.kratosportal.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch (e) {
      error(e);
    }
  };
  $("#load").onclick = () => {
    const file = document.createElement("input");
    file.type = "file";
    file.accept = ".json";
    file.onchange = async () => {
      try {
        const next = JSON.parse(await file.files![0].text());
        geometry(next);
        p = next;
        render();
      } catch (e) {
        error(e);
      }
    };
    file.click();
  };
  render();
}
