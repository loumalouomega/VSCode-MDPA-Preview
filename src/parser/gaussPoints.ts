/**
 * Integration-point (Gauss-point) field representation, GiD ASCII `.post.res`
 * `GaussPoints` / `OnGaussPoints` parser, natural-to-world coordinate mapping,
 * and unsmoothed per-element mean reduction (roadmap item 47).
 *
 * Pure (no vscode/DOM/fs) — bundled into the webview and tested under Node.
 */

import type { EntityBlock, FieldData, FieldDimensions, MdpaModel } from "./types";

export interface GaussPointRule {
  /** Rule name from GiD `GaussPoints "<name>"` or synthesized (e.g. `"Internal"`). */
  name: string;
  /** GiD / element type (e.g. `"Triangle"`, `"Quadrilateral"`, `"Tetrahedra"`, `"Hexahedra"`). */
  elemType: string;
  /** Number of integration points per element. */
  pointsPerElement: number;
  /** Dimension of natural coordinates (1, 2, or 3). */
  naturalDim: number;
  /**
   * Natural coordinates per Gauss point, row-major with stride `naturalDim`
   * (length = `pointsPerElement * naturalDim`), when known.
   */
  naturalCoords?: number[];
}

export interface IntegrationPointField {
  variable: string;
  /** 1 = scalar, 3 = vector, 6 = symmetric tensor (GiD Matrix), etc. */
  components: number;
  rule: GaussPointRule;
  /** Element IDs in the order stored, length = N. */
  elementIds: Int32Array;
  /**
   * Raw GP values in row-major order:
   * length = elementIds.length * rule.pointsPerElement * components.
   */
  values: Float64Array;
  /**
   * World coordinates (x, y, z) for each GP in the same order:
   * length = elementIds.length * rule.pointsPerElement * 3.
   */
  coords?: Float32Array;
  dimensions?: FieldDimensions;
}

/**
 * Standard GiD / Kratos internal Gauss-point natural coordinates.
 * Coordinates follow GiD's local reference element conventions:
 * - Linear: xi in [-1, 1]
 * - Triangle: (xi, eta) in [0, 1]^2, xi + eta <= 1
 * - Quadrilateral: (xi, eta) in [-1, 1]^2
 * - Tetrahedra: (xi, eta, zeta) in [0, 1]^3, xi + eta + zeta <= 1
 * - Hexahedra: (xi, eta, zeta) in [-1, 1]^3
 */
export function standardGaussNaturalCoords(
  elemType: string,
  pointsPerElement: number
): { dim: number; coords: number[] } | undefined {
  const t = elemType.toLowerCase();
  if (t.startsWith("lin")) {
    if (pointsPerElement === 1) return { dim: 1, coords: [0] };
    if (pointsPerElement === 2) {
      const a = 1 / Math.sqrt(3);
      return { dim: 1, coords: [-a, a] };
    }
    if (pointsPerElement === 3) {
      const a = Math.sqrt(3 / 5);
      return { dim: 1, coords: [-a, 0, a] };
    }
    return undefined;
  }
  if (t.startsWith("tri")) {
    if (pointsPerElement === 1) return { dim: 2, coords: [1 / 3, 1 / 3] };
    if (pointsPerElement === 3) {
      return { dim: 2, coords: [1 / 6, 1 / 6, 2 / 3, 1 / 6, 1 / 6, 2 / 3] };
    }
    return undefined;
  }
  if (t.startsWith("quad")) {
    if (pointsPerElement === 1) return { dim: 2, coords: [0, 0] };
    if (pointsPerElement === 4) {
      const a = 1 / Math.sqrt(3);
      return { dim: 2, coords: [-a, -a, a, -a, a, a, -a, a] };
    }
    if (pointsPerElement === 9) {
      const b = Math.sqrt(3 / 5);
      const pts: number[] = [];
      for (const eta of [-b, 0, b]) {
        for (const xi of [-b, 0, b]) pts.push(xi, eta);
      }
      return { dim: 2, coords: pts };
    }
    return undefined;
  }
  if (t.startsWith("tet")) {
    if (pointsPerElement === 1) return { dim: 3, coords: [0.25, 0.25, 0.25] };
    if (pointsPerElement === 4) {
      const a = (5 - Math.sqrt(5)) / 20;
      const b = (5 + 3 * Math.sqrt(5)) / 20;
      return {
        dim: 3,
        coords: [a, a, a, b, a, a, a, b, a, a, a, b],
      };
    }
    return undefined;
  }
  if (t.startsWith("hex")) {
    if (pointsPerElement === 1) return { dim: 3, coords: [0, 0, 0] };
    if (pointsPerElement === 8) {
      const a = 1 / Math.sqrt(3);
      const pts: number[] = [];
      for (const zeta of [-a, a]) {
        for (const eta of [-a, a]) {
          for (const xi of [-a, a]) pts.push(xi, eta, zeta);
        }
      }
      return { dim: 3, coords: pts };
    }
    return undefined;
  }
  return undefined;
}

/**
 * Evaluates linear Lagrange shape functions at natural coordinates `nat`
 * for an element with `stride` corner nodes.
 */
function evalCornerShapeWeights(elemType: string, stride: number, nat: readonly number[]): number[] | undefined {
  const t = elemType.toLowerCase();
  const xi = nat[0] ?? 0;
  const eta = nat[1] ?? 0;
  const zeta = nat[2] ?? 0;

  if (t.startsWith("lin") || stride === 2) {
    return [0.5 * (1 - xi), 0.5 * (1 + xi)];
  }
  if (t.startsWith("tri") || stride === 3) {
    return [1 - xi - eta, xi, eta];
  }
  if (t.startsWith("quad") || stride === 4) {
    if (t.startsWith("tet")) {
      return [1 - xi - eta - zeta, xi, eta, zeta];
    }
    return [
      0.25 * (1 - xi) * (1 - eta),
      0.25 * (1 + xi) * (1 - eta),
      0.25 * (1 + xi) * (1 + eta),
      0.25 * (1 - xi) * (1 + eta),
    ];
  }
  if (t.startsWith("tet")) {
    return [1 - xi - eta - zeta, xi, eta, zeta];
  }
  if (t.startsWith("hex") || stride === 8) {
    return [
      0.125 * (1 - xi) * (1 - eta) * (1 - zeta),
      0.125 * (1 + xi) * (1 - eta) * (1 - zeta),
      0.125 * (1 + xi) * (1 + eta) * (1 - zeta),
      0.125 * (1 - xi) * (1 + eta) * (1 - zeta),
      0.125 * (1 - xi) * (1 - eta) * (1 + zeta),
      0.125 * (1 + xi) * (1 - eta) * (1 + zeta),
      0.125 * (1 + xi) * (1 + eta) * (1 + zeta),
      0.125 * (1 - xi) * (1 + eta) * (1 + zeta),
    ];
  }
  return undefined;
}

/**
 * Computes world `(x, y, z)` coordinates for each Gauss point of each element
 * in `elementIds` using the model's node coordinates and element connectivity.
 */
export function computeGaussWorldCoords(
  model: Pick<MdpaModel, "nodeIds" | "coords" | "blocks">,
  rule: GaussPointRule,
  elementIds: Int32Array
): Float32Array | undefined {
  const nGp = rule.pointsPerElement;
  if (nGp <= 0 || elementIds.length === 0) return undefined;

  let natCoords = rule.naturalCoords;
  let natDim = rule.naturalDim;
  if (!natCoords || natCoords.length < nGp * natDim) {
    const std = standardGaussNaturalCoords(rule.elemType, nGp);
    if (std) {
      natCoords = std.coords;
      natDim = std.dim;
    }
  }

  const nodeIndex = new Map<number, number>();
  for (let i = 0; i < model.nodeIds.length; i++) {
    nodeIndex.set(model.nodeIds[i], i);
  }

  const elemLookup = new Map<number, { block: EntityBlock; row: number }>();
  for (const block of model.blocks) {
    if (block.kind !== "Elements") continue;
    for (let r = 0; r < block.count; r++) {
      elemLookup.set(block.entityIds[r], { block, row: r });
    }
  }

  const out = new Float32Array(elementIds.length * nGp * 3);
  for (let e = 0; e < elementIds.length; e++) {
    const entry = elemLookup.get(elementIds[e]);
    if (!entry) continue;
    const { block, row } = entry;
    const stride = block.stride;
    const connBase = row * stride;

    // Fallback centroid when natural coordinates or shape functions are unavailable.
    let cx = 0;
    let cy = 0;
    let cz = 0;
    let validNodes = 0;
    for (let k = 0; k < stride; k++) {
      const ni = nodeIndex.get(block.connectivity[connBase + k]);
      if (ni === undefined) continue;
      cx += model.coords[ni * 3];
      cy += model.coords[ni * 3 + 1];
      cz += model.coords[ni * 3 + 2];
      validNodes++;
    }
    if (validNodes > 0) {
      cx /= validNodes;
      cy /= validNodes;
      cz /= validNodes;
    }

    for (let g = 0; g < nGp; g++) {
      const dst = (e * nGp + g) * 3;
      if (!natCoords || natDim <= 0) {
        out[dst] = cx;
        out[dst + 1] = cy;
        out[dst + 2] = cz;
        continue;
      }
      const nat = natCoords.slice(g * natDim, (g + 1) * natDim);
      const weights = evalCornerShapeWeights(rule.elemType, stride, nat);
      if (!weights) {
        out[dst] = cx;
        out[dst + 1] = cy;
        out[dst + 2] = cz;
        continue;
      }
      let x = 0;
      let y = 0;
      let z = 0;
      const nCorner = Math.min(weights.length, stride);
      for (let k = 0; k < nCorner; k++) {
        const ni = nodeIndex.get(block.connectivity[connBase + k]);
        if (ni === undefined) continue;
        const w = weights[k];
        x += w * model.coords[ni * 3];
        y += w * model.coords[ni * 3 + 1];
        z += w * model.coords[ni * 3 + 2];
      }
      out[dst] = x;
      out[dst + 1] = y;
      out[dst + 2] = z;
    }
  }
  return out;
}

/**
 * Reduces an `IntegrationPointField` to an unsmoothed per-element mean `FieldData`
 * (kind `"Elemental"`). Each element's value is the arithmetic mean of its own
 * integration points; no values are ever averaged across neighbouring elements.
 */
export function integrationFieldMeanPerElement(field: IntegrationPointField): FieldData {
  const nElem = field.elementIds.length;
  const nGp = Math.max(1, field.rule.pointsPerElement);
  const c = field.components;
  const values = new Float64Array(nElem * c);
  for (let e = 0; e < nElem; e++) {
    const elemBase = e * nGp * c;
    const dstBase = e * c;
    for (let k = 0; k < c; k++) {
      let sum = 0;
      let count = 0;
      for (let g = 0; g < nGp; g++) {
        const v = field.values[elemBase + g * c + k];
        if (Number.isFinite(v)) {
          sum += v;
          count++;
        }
      }
      values[dstBase + k] = count > 0 ? sum / count : NaN;
    }
  }
  return {
    kind: "Elemental",
    variable: field.variable,
    components: c,
    ids: new Int32Array(field.elementIds),
    values,
    ...(field.dimensions ? { dimensions: field.dimensions } : {}),
  };
}

/**
 * Returns the integration-point values for a single element ID as an array of
 * per-GP tuples (length = `pointsPerElement`), or `undefined` if the element
 * is not present in the field.
 */
export function integrationValuesForElement(
  field: IntegrationPointField,
  elementId: number
): { gpIndex: number; coords?: [number, number, number]; value: number[] }[] | undefined {
  let found = -1;
  for (let i = 0; i < field.elementIds.length; i++) {
    if (field.elementIds[i] === elementId) {
      found = i;
      break;
    }
  }
  if (found < 0) return undefined;
  const nGp = field.rule.pointsPerElement;
  const c = field.components;
  const out: { gpIndex: number; coords?: [number, number, number]; value: number[] }[] = [];
  for (let g = 0; g < nGp; g++) {
    const vBase = (found * nGp + g) * c;
    const value: number[] = [];
    for (let k = 0; k < c; k++) value.push(field.values[vBase + k]);
    let coords: [number, number, number] | undefined;
    if (field.coords) {
      const cBase = (found * nGp + g) * 3;
      coords = [field.coords[cBase], field.coords[cBase + 1], field.coords[cBase + 2]];
    }
    out.push({ gpIndex: g, coords, value });
  }
  return out;
}

function unquote(s: string): string {
  const t = s.trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
    return t.slice(1, -1);
  }
  return t;
}

function tokenizeQuoted(line: string): string[] {
  const tokens: string[] = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line)) !== null) {
    tokens.push(m[1] ?? m[2] ?? m[3]);
  }
  return tokens;
}

function resultComponentsForType(resultType: string): number {
  const t = resultType.toLowerCase();
  if (t === "scalar") return 1;
  if (t === "vector") return 3;
  if (t === "matrix") return 6;
  if (t === "plaindeformationmatrix") return 4;
  if (t === "mainmatrix") return 6;
  if (t === "localaxes") return 3;
  return 1;
}

function naturalDimForElemType(elemType: string): number {
  const t = elemType.toLowerCase();
  if (t.startsWith("lin")) return 1;
  if (t.startsWith("tri") || t.startsWith("quad")) return 2;
  return 3;
}

/**
 * Parses `GaussPoints` rules and `Result ... OnGaussPoints` blocks from a GiD
 * ASCII `.post.res` file. When multiple steps are present for the same
 * `(variable, rule)` pair, the latest step (or matching `targetStep` if given)
 * is returned, matching how a single-frame `MdpaModel` holds one step's fields.
 */
export function parseGidPostResGaussPoints(
  text: string,
  model?: Pick<MdpaModel, "nodeIds" | "coords" | "blocks">,
  targetStepIndex?: number
): IntegrationPointField[] {
  const lines = text.split(/\r?\n/);
  const rules = new Map<string, GaussPointRule>();
  const fieldsByKey = new Map<string, IntegrationPointField>();
  const seenSteps: number[] = [];

  let i = 0;
  while (i < lines.length) {
    const raw = lines[i].trim();
    if (!raw || raw.startsWith("#")) {
      i++;
      continue;
    }

    // GaussPoints "<name>" Elemtype <type> [ "<meshName>" ]
    if (/^GaussPoints\b/i.test(raw)) {
      const toks = tokenizeQuoted(raw);
      const name = toks[1] ?? "GaussPoints";
      let elemType = "Triangle";
      for (let t = 2; t < toks.length - 1; t++) {
        if (toks[t].toLowerCase() === "elemtype") {
          elemType = toks[t + 1];
          break;
        }
      }
      let pointsPerElement = 1;
      let givenCoords: number[] | undefined;
      let readingCoords = false;
      const natDim = naturalDimForElemType(elemType);
      i++;
      while (i < lines.length) {
        const sub = lines[i].trim();
        if (!sub || sub.startsWith("#")) {
          i++;
          continue;
        }
        if (/^End\s+GaussPoints\b/i.test(sub)) {
          i++;
          break;
        }
        if (/^Number\s+Of\s+Gauss\s+Points\s*:/i.test(sub)) {
          const n = Number(sub.split(":")[1]?.trim());
          if (Number.isFinite(n) && n > 0) pointsPerElement = Math.floor(n);
          readingCoords = false;
        } else if (/^Natural\s+Coordinates\s*:/i.test(sub)) {
          const kind = sub.split(":")[1]?.trim().toLowerCase() ?? "";
          if (kind === "given") {
            givenCoords = [];
            readingCoords = true;
          } else {
            readingCoords = false;
          }
        } else if (/^Nodes\s+Included\b/i.test(sub)) {
          readingCoords = false;
        } else if (readingCoords && givenCoords) {
          const nums = sub.split(/\s+/).map(Number).filter(Number.isFinite);
          for (let d = 0; d < natDim && d < nums.length; d++) {
            givenCoords.push(nums[d]);
          }
        }
        i++;
      }
      const std = !givenCoords ? standardGaussNaturalCoords(elemType, pointsPerElement) : undefined;
      rules.set(name, {
        name,
        elemType,
        pointsPerElement,
        naturalDim: std ? std.dim : natDim,
        naturalCoords: givenCoords ?? std?.coords,
      });
      continue;
    }

    // Result "<name>" "<analysis>" <step> <type> OnGaussPoints "<gpName>"
    if (/^Result\b/i.test(raw)) {
      const toks = tokenizeQuoted(raw);
      const variable = toks[1] ?? "";
      const step = Number(toks[3]);
      const resultType = toks[4] ?? "Scalar";
      const location = (toks[5] ?? "").toLowerCase();
      const gpName = unquote(toks[6] ?? "");

      if (Number.isFinite(step) && !seenSteps.includes(step)) {
        seenSteps.push(step);
      }

      if (location !== "ongausspts" && location !== "ongausspoints") {
        // Skip non-Gauss-point Result block (e.g. OnNodes) cleanly.
        i++;
        while (i < lines.length && !/^End\s+Values\b/i.test(lines[i].trim())) i++;
        i++;
        continue;
      }

      const rule = rules.get(gpName) ?? {
        name: gpName || "GaussPoints",
        elemType: "Cell",
        pointsPerElement: 1,
        naturalDim: 3,
      };
      const components = resultComponentsForType(resultType);
      const nGp = rule.pointsPerElement;

      i++;
      // Advance to Values
      while (i < lines.length && !/^Values\b/i.test(lines[i].trim()) && !/^End\s+Values\b/i.test(lines[i].trim())) {
        i++;
      }
      if (i < lines.length && /^Values\b/i.test(lines[i].trim())) i++;

      const elemIds: number[] = [];
      const flatVals: number[] = [];
      let currentVals: number[] = [];
      let currentId: number | undefined;

      while (i < lines.length) {
        const vline = lines[i].trim();
        if (/^End\s+Values\b/i.test(vline)) {
          i++;
          break;
        }
        if (!vline || vline.startsWith("#")) {
          i++;
          continue;
        }
        const parts = vline.split(/\s+/).map(Number);
        if (parts.length > 0 && Number.isFinite(parts[0])) {
          // If we haven't started an element yet, first token is elementId, rest are GP 0 values.
          if (currentId === undefined) {
            currentId = Math.trunc(parts[0]);
            currentVals = parts.slice(1, 1 + components);
            while (currentVals.length < components) currentVals.push(0);
          } else {
            // Subsequent GP line for the same element.
            const gpVals = parts.slice(0, components);
            while (gpVals.length < components) gpVals.push(0);
            currentVals.push(...gpVals);
          }
          if (currentVals.length >= nGp * components) {
            elemIds.push(currentId);
            for (let k = 0; k < nGp * components; k++) flatVals.push(currentVals[k]);
            currentId = undefined;
            currentVals = [];
          }
        }
        i++;
      }

      const stepIdx = Number.isFinite(step) ? seenSteps.indexOf(step) : 0;
      if (targetStepIndex === undefined || stepIdx === targetStepIndex) {
        const elementIds = Int32Array.from(elemIds);
        const values = Float64Array.from(flatVals);
        const coords = model ? computeGaussWorldCoords(model, rule, elementIds) : undefined;
        fieldsByKey.set(`${variable}|${rule.name}`, {
          variable,
          components,
          rule,
          elementIds,
          values,
          ...(coords ? { coords } : {}),
        });
      }
      continue;
    }

    i++;
  }

  return Array.from(fieldsByKey.values());
}
