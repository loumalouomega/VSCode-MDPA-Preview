/**
 * Problemtype form suggestions from CAD-Preview's handoff manifest (roadmap item 72).
 *
 * Pure (no fs, no vscode): maps optional role hints and material hints in
 * `<mesh>.handoff.json` into suggested condition and material assignments for a
 * problemtype, without applying anything until the user clicks Apply or passes
 * `applyHandoffSuggestions: true` to `case_generate`.
 */

import type { MdpaModel } from "../parser/types";
import type { HandoffManifest, HandoffMaterial, HandoffSection } from "./handoff";

/** Map a handoff section entry into beamSection.ts material field values (kept here so webview bundle stays Node-free). */
function handoffSectionToFields(sec: HandoffSection): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  if (sec.shape) out.sectionShape = sec.shape;
  if (sec.width !== undefined) out.sectionWidth = sec.width;
  if (sec.height !== undefined) out.sectionHeight = sec.height;
  if (sec.diameter !== undefined) out.sectionDiameter = sec.diameter;
  if (sec.wall !== undefined) out.sectionWall = sec.wall;
  if (!sec.shape || sec.shape === "custom") {
    if (sec.area !== undefined) out.CROSS_AREA = sec.area;
    if (sec.i22 !== undefined) out.I22 = sec.i22;
    if (sec.i33 !== undefined) out.I33 = sec.i33;
    if (sec.torsionalInertia !== undefined) out.TORSIONAL_INERTIA = sec.torsionalInertia;
  }
  return out;
}
import {
  BUILTIN_PRESETS,
  presetFitsLaw,
  resolvePresetValues,
  snapshotOf,
  type MaterialPreset,
  type MaterialPresetSnapshot,
} from "./materialCatalog";
import type {
  Assignment,
  CaseState,
  ConditionSpec,
  JsonValue,
  MaterialAssignment,
  MaterialLawSpec,
  ProblemtypeDeclaration,
} from "./types";

export interface HandoffConditionSuggestion {
  kind: "condition";
  part: string;
  role: string;
  conditionId: string;
  values: Record<string, JsonValue>;
  description: string;
}

export interface HandoffMaterialSuggestion {
  kind: "material";
  part: string;
  lawId: string;
  presetId?: string;
  presetName?: string;
  presetSnapshot?: MaterialPresetSnapshot;
  values: Record<string, JsonValue>;
  densityMismatch?: {
    manifest: number;
    preset: number;
    message: string;
  };
  description: string;
}

export type HandoffSuggestion = HandoffConditionSuggestion | HandoffMaterialSuggestion;

export interface UnusedHandoffRole {
  part: string;
  role: string;
  reason: string;
}

export interface HandoffSuggestionsReport {
  suggestions: HandoffSuggestion[];
  unusedRoles: UnusedHandoffRole[];
  summary: string;
}

interface RoleMapping {
  conditionId: string;
  values?: Record<string, JsonValue>;
}

const FLUID_ROLES: Record<string, RoleMapping> = {
  inlet: { conditionId: "inlet" },
  inflow: { conditionId: "inlet" },
  outlet: { conditionId: "outlet" },
  outflow: { conditionId: "outlet" },
  wall: { conditionId: "noSlip" },
  noslip: { conditionId: "noSlip" },
  no_slip: { conditionId: "noSlip" },
  slip: { conditionId: "slip" },
  symmetry: { conditionId: "slip" },
  domain: { conditionId: "parts" },
  fluid: { conditionId: "parts" },
  body: { conditionId: "parts" },
};

const STRUCTURAL_ROLES: Record<string, RoleMapping> = {
  fixed: { conditionId: "displacement", values: { is_fixed: [true, true, true], value: [0, 0, 0] } },
  fixedsupport: { conditionId: "displacement", values: { is_fixed: [true, true, true], value: [0, 0, 0] } },
  fixed_support: { conditionId: "displacement", values: { is_fixed: [true, true, true], value: [0, 0, 0] } },
  support: { conditionId: "displacement", values: { is_fixed: [true, true, true], value: [0, 0, 0] } },
  clamp: { conditionId: "displacement", values: { is_fixed: [true, true, true], value: [0, 0, 0] } },
  clamped: { conditionId: "displacement", values: { is_fixed: [true, true, true], value: [0, 0, 0] } },
  displacement: { conditionId: "displacement" },
  pressure: { conditionId: "surfacePressure" },
  load: { conditionId: "surfaceLoad" },
  forceload: { conditionId: "pointLoad" },
  domain: { conditionId: "parts" },
  solid: { conditionId: "parts" },
  body: { conditionId: "parts" },
};

const CONVECTION_DIFFUSION_ROLES: Record<string, RoleMapping> = {
  temperature: { conditionId: "temperature" },
  isothermal: { conditionId: "temperature" },
  heatflux: { conditionId: "heatFlux" },
  heat_flux: { conditionId: "heatFlux" },
  flux: { conditionId: "heatFlux" },
  convection: { conditionId: "thermalFace" },
  thermalface: { conditionId: "thermalFace" },
  wall: { conditionId: "thermalFace" },
  domain: { conditionId: "parts" },
  solid: { conditionId: "parts" },
  fluid: { conditionId: "parts" },
  body: { conditionId: "parts" },
};

const ROLE_TABLE_BY_PT: Record<string, Record<string, RoleMapping>> = {
  fluid: FLUID_ROLES,
  rans: FLUID_ROLES,
  compressibleFluid: {
    wall: { conditionId: "noSlip" },
    noslip: { conditionId: "noSlip" },
    slip: { conditionId: "slip" },
    symmetry: { conditionId: "slip" },
    domain: { conditionId: "parts" },
    fluid: { conditionId: "parts" },
  },
  twoFluids: {
    inlet: { conditionId: "twoFluidsInlet" },
    outlet: { conditionId: "outlet" },
    wall: { conditionId: "noSlip" },
    noslip: { conditionId: "noSlip" },
    slip: { conditionId: "slip" },
    symmetry: { conditionId: "slip" },
    domain: { conditionId: "parts" },
    fluid: { conditionId: "parts" },
  },
  potentialFlow: {
    farfield: { conditionId: "farField" },
    wall: { conditionId: "body2d" },
    domain: { conditionId: "parts" },
  },
  shallowWater: {
    inlet: { conditionId: "imposedFlowRate" },
    outlet: { conditionId: "imposedFreeSurface" },
    slip: { conditionId: "slip" },
    wall: { conditionId: "slip" },
    domain: { conditionId: "parts" },
  },
  structural: STRUCTURAL_ROLES,
  convectionDiffusion: CONVECTION_DIFFUSION_ROLES,
  buoyancy: { ...FLUID_ROLES, ...CONVECTION_DIFFUSION_ROLES },
  conjugateHeatTransfer: { ...FLUID_ROLES, ...CONVECTION_DIFFUSION_ROLES },
  thermoMechanical: {
    fixed: { conditionId: "s_displacement", values: { is_fixed: [true, true, true], value: [0, 0, 0] } },
    fixedsupport: { conditionId: "s_displacement", values: { is_fixed: [true, true, true], value: [0, 0, 0] } },
    fixed_support: { conditionId: "s_displacement", values: { is_fixed: [true, true, true], value: [0, 0, 0] } },
    support: { conditionId: "s_displacement", values: { is_fixed: [true, true, true], value: [0, 0, 0] } },
    clamp: { conditionId: "s_displacement", values: { is_fixed: [true, true, true], value: [0, 0, 0] } },
    clamped: { conditionId: "s_displacement", values: { is_fixed: [true, true, true], value: [0, 0, 0] } },
    displacement: { conditionId: "s_displacement" },
    pressure: { conditionId: "s_surfacePressure" },
    load: { conditionId: "s_surfaceLoad" },
    forceload: { conditionId: "s_pointLoad" },
    temperature: { conditionId: "t_temperature" },
    isothermal: { conditionId: "t_temperature" },
    heatflux: { conditionId: "t_heatFlux" },
    heat_flux: { conditionId: "t_heatFlux" },
    flux: { conditionId: "t_heatFlux" },
    convection: { conditionId: "t_thermalFace" },
    thermalface: { conditionId: "t_thermalFace" },
    wall: { conditionId: "t_thermalFace" },
    domain: { conditionId: "s_parts" },
    solid: { conditionId: "s_parts" },
    body: { conditionId: "s_parts" },
  },
  embeddedFluid: FLUID_ROLES,
  fsi: {
    ...FLUID_ROLES,
    ...STRUCTURAL_ROLES,
    fluidinterface: { conditionId: "fluidInterface" },
    structureinterface: { conditionId: "structureInterface" },
  },
  cosim: {
    ...FLUID_ROLES,
    ...STRUCTURAL_ROLES,
    fluidinterface: { conditionId: "fluidInterface" },
    structureinterface: { conditionId: "structureInterface" },
  },
};

function normalizeRole(role: string): string {
  return role.trim().toLowerCase().replace(/[\s-]+/g, "_");
}

function defaultConditionValues(cond: ConditionSpec): Record<string, JsonValue> {
  const out: Record<string, JsonValue> = {};
  for (const f of cond.fields) {
    if (f.default !== undefined) out[f.id] = f.default;
  }
  return out;
}

function defaultLawValues(law: MaterialLawSpec): Record<string, JsonValue> {
  const out: Record<string, JsonValue> = {};
  for (const f of law.variables) {
    if (f.default !== undefined) out[f.id] = f.default;
  }
  return out;
}

/** CAD-Preview stores PartMaterial density in g/cm³ (mass arithmetic in the CAD); case presets are kg/m³. */
function densityKgM3(density: number | undefined): number | undefined {
  if (density === undefined || !Number.isFinite(density) || density <= 0) return undefined;
  // A hand-written manifest may already use kg/m³ (>= 50); CAD-Preview's table is 1–9 g/cm³.
  return density < 50 ? density * 1000 : density;
}

/** The leading material word, so CAD's "water" or "Water (20 °C)" finds the catalogue's "Water (liquid, 20 °C)". */
function materialBase(name: string): string {
  return name.trim().toLowerCase().replace(/\(.*$/, "").replace(/[\s_-]+/g, " ").trim();
}

function presetDensity(p: MaterialPreset): number | undefined {
  const v = p.values.DENSITY;
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : undefined;
}

function matchMaterialPreset(
  mat: HandoffMaterial,
  laws: MaterialLawSpec[],
  presets: MaterialPreset[]
): { preset: MaterialPreset; law: MaterialLawSpec } | undefined {
  const valid = presets.filter((p) => !p.error && laws.some((l) => presetFitsLaw(p, l.id)));
  const kgM3 = densityKgM3(mat.density);
  if (mat.name) {
    const target = mat.name.trim().toLowerCase();
    const base = materialBase(mat.name);
    const candidates = valid.filter(
      (p) =>
        p.name.trim().toLowerCase() === target ||
        p.id.trim().toLowerCase() === target ||
        materialBase(p.name) === base ||
        materialBase(p.id) === base
    );
    if (candidates.length > 0) {
      // Several catalogue rows share a base name (water at 20/40/60/80 °C plus
      // the GiD default); pick the closest density when the manifest states one.
      let pick = candidates[0];
      if (kgM3 !== undefined) {
        let bestRel = Infinity;
        for (const p of candidates) {
          const pd = presetDensity(p);
          if (pd === undefined) continue;
          const rel = Math.abs(pd - kgM3) / Math.max(pd, kgM3);
          if (rel < bestRel) {
            bestRel = rel;
            pick = p;
          }
        }
      }
      const law = laws.find((l) => presetFitsLaw(pick, l.id));
      if (law) return { preset: pick, law };
    }
  }
  // Match by values second (within 5% relative tolerance on provided properties)
  const checks: Array<{ key: string; val: number | undefined }> = [
    { key: "DENSITY", val: kgM3 },
    { key: "YOUNG_MODULUS", val: mat.youngModulus },
    { key: "VISCOSITY", val: mat.kinematicViscosity },
    { key: "DYNAMIC_VISCOSITY", val: mat.viscosity },
    { key: "CONDUCTIVITY", val: mat.conductivity },
  ].filter((c) => c.val !== undefined && c.val > 0);
  if (checks.length === 0) return undefined;

  let best: { preset: MaterialPreset; law: MaterialLawSpec; score: number } | undefined;
  for (const p of valid) {
    let matched = 0;
    let errSum = 0;
    for (const c of checks) {
      const pv = p.values[c.key];
      if (typeof pv !== "number" || !Number.isFinite(pv) || pv <= 0) continue;
      const rel = Math.abs(pv - c.val!) / Math.max(Math.abs(pv), Math.abs(c.val!));
      if (rel <= 0.05) {
        matched++;
        errSum += rel;
      }
    }
    if (matched > 0 && (!best || matched > best.score || (matched === best.score && errSum < best.score))) {
      const law = laws.find((l) => presetFitsLaw(p, l.id))!;
      best = { preset: p, law, score: matched - errSum };
    }
  }
  return best ? { preset: best.preset, law: best.law } : undefined;
}

/** All SubModelPart paths in a model, for matching a manifest Part to the sanitized MDPA name. */
function allSubModelPartPaths(model: MdpaModel): Set<string> {
  const out = new Set<string>();
  const walk = (p: MdpaModel["subModelParts"][number]): void => {
    out.add(p.path);
    p.children.forEach(walk);
  };
  model.subModelParts.forEach(walk);
  return out;
}

/** The sanitized name CAD-Preview's MDPA writer emits for a Part ("Far field" -> "Far_field"). */
function sanitizePartName(name: string): string {
  let base = name.replace(/[^A-Za-z0-9_]/g, "_");
  if (base === "" || !/^[A-Za-z_]/.test(base)) base = `Part_${base}`;
  return base;
}

/** Maps each manifest Part name to the SubModelPart path that actually exists in the mesh. */
function resolveHandoffPaths(manifest: HandoffManifest, model: MdpaModel): Map<string, string> {
  const paths = allSubModelPartPaths(model);
  const used = new Set<string>();
  const resolved = new Map<string, string>();
  for (const part of manifest.parts) {
    if (paths.has(part.name)) {
      resolved.set(part.name, part.name);
      used.add(part.name);
      continue;
    }
    const base = sanitizePartName(part.name);
    let candidate = base;
    if (!paths.has(candidate) || used.has(candidate)) {
      for (let suffix = 2; suffix <= manifest.parts.length + 1; suffix++) {
        const next = `${base}_${suffix}`;
        if (paths.has(next) && !used.has(next)) {
          candidate = next;
          break;
        }
      }
    }
    resolved.set(part.name, candidate);
    used.add(candidate);
  }
  return resolved;
}

function modelPartByPath(model: MdpaModel, path: string): MdpaModel["subModelParts"][number] | undefined {
  const walk = (p: MdpaModel["subModelParts"][number]): MdpaModel["subModelParts"][number] | undefined => {
    if (p.path === path) return p;
    for (const child of p.children) {
      const found = walk(child);
      if (found) return found;
    }
    return undefined;
  };
  for (const p of model.subModelParts) {
    const found = walk(p);
    if (found) return found;
  }
  return undefined;
}

function findComputingPartName(
  manifest: HandoffManifest,
  model: MdpaModel,
  pathOf: (name: string) => string
): string | undefined {
  const domainPart = manifest.parts.find((p) => {
    if (!p.role) return false;
    const r = normalizeRole(p.role);
    return r === "domain" || r === "fluid" || r === "solid" || r === "body";
  });
  if (domainPart) return pathOf(domainPart.name);
  const volumePart = manifest.parts.find((p) => {
    if (p.subModelPart && p.subModelPart.volumeCellCount > 0) return true;
    const smp = modelPartByPath(model, pathOf(p.name));
    return !!smp && smp.elementIds.length > 0;
  });
  if (volumePart) return pathOf(volumePart.name);
  const volSmp = model.subModelParts.find((s) => s.elementIds.length > 0);
  if (volSmp) return volSmp.path;
  return manifest.parts[0] ? pathOf(manifest.parts[0].name) : undefined;
}

export function suggestHandoffAssignments(
  manifest: HandoffManifest | undefined,
  decl: ProblemtypeDeclaration,
  model: MdpaModel,
  state: CaseState,
  presets: MaterialPreset[] = BUILTIN_PRESETS
): HandoffSuggestionsReport {
  if (!manifest) {
    return { suggestions: [], unusedRoles: [], summary: "" };
  }
  const suggestions: HandoffSuggestion[] = [];
  const unusedRoles: UnusedHandoffRole[] = [];
  const roleTable = ROLE_TABLE_BY_PT[decl.id] ?? {};
  const condById = new Map(decl.conditions.map((c) => [c.id, c]));
  const resolvedPaths = resolveHandoffPaths(manifest, model);
  const pathOf = (name: string): string => resolvedPaths.get(name) ?? name;

  const dim: 2 | 3 = model.is3D ? 3 : 2;
  const dimLaws = decl.materialLaws.filter((l) => l.domainSize === undefined || l.domainSize === dim);
  const lawsForMatch = dimLaws.length > 0 ? dimLaws : decl.materialLaws;
  const computingPart = findComputingPartName(manifest, model, pathOf);

  for (const part of manifest.parts) {
    const partPath = resolvedPaths.get(part.name) ?? part.name;
    if (part.role) {
      const norm = normalizeRole(part.role);
      const compact = norm.replace(/_/g, "");
      const mapping = roleTable[norm] ?? roleTable[compact];
      const cond = mapping ? condById.get(mapping.conditionId) : undefined;
      if (!mapping || !cond) {
        unusedRoles.push({
          part: part.name,
          role: part.role,
          reason: `Problemtype "${decl.id}" has no condition mapped for role "${part.role}".`,
        });
      } else {
        const already = state.assignments.some(
          (a) => (a.smpPath === partPath || a.smpPath === part.name) && a.conditionId === cond.id
        );
        if (!already) {
          suggestions.push({
            kind: "condition",
            part: partPath,
            role: part.role,
            conditionId: cond.id,
            values: { ...defaultConditionValues(cond), ...(mapping.values ?? {}) },
            description: `Assign ${cond.label || cond.id} to "${partPath}" (from CAD role "${part.role}").`,
          });
        }
      }
    }
    if (part.material && lawsForMatch.length > 0) {
      // A boundary Part's material hint is not a volume material; only assign
      // it when the Part is the computing volume (or carries no surface-only role).
      const smp = modelPartByPath(model, partPath);
      const surfaceOnly = !!smp && smp.elementIds.length === 0 && smp.conditionIds.length > 0;
      const targetPart = surfaceOnly ? computingPart : partPath;
      if (targetPart) {
        const alreadyMat = state.materials.some(
          (m) => m.smpPath === targetPart || (targetPart === partPath && m.smpPath === part.name)
        );
        if (!alreadyMat && !suggestions.some((s) => s.kind === "material" && s.part === targetPart)) {
          const s = buildMaterialSuggestion(targetPart, part.material, lawsForMatch, presets);
          if (s) suggestions.push(s);
        }
      }
    }
  }

  // A volume Part with no role (the common CAD export: the body is just a
  // Part) still has to become the problemtype's computing part. Suggest the
  // single parts condition when the role table did not already map one.
  const singlePartsCondition = decl.domains && decl.domains.length > 0 ? undefined : decl.partsCondition;
  if (singlePartsCondition && computingPart) {
    const cond = condById.get(singlePartsCondition);
    const hasParts = state.assignments.some(
      (a) => a.conditionId === singlePartsCondition && (a.smpPath === computingPart || a.smpPath === manifest.parts.find((p) => resolvedPaths.get(p.name) === computingPart)?.name)
    ) || suggestions.some((s) => s.kind === "condition" && s.conditionId === singlePartsCondition && s.part === computingPart);
    if (cond && !hasParts) {
      const source = manifest.parts.find((p) => (resolvedPaths.get(p.name) ?? p.name) === computingPart);
      // Keep legacy manifests (no roles/materials/subModelPart sizes) silent:
      // only a Part the manifest itself describes as carrying volume becomes
      // the computing part suggestion.
      const smp = source ? modelPartByPath(model, computingPart) : undefined;
      const hasVolume = !!smp && smp.elementIds.length > 0;
      if (source && (hasVolume || (source.subModelPart?.volumeCellCount ?? 0) > 0)) {
        suggestions.push({
          kind: "condition",
          part: computingPart,
          role: source?.role ?? "volume",
          conditionId: singlePartsCondition,
          values: defaultConditionValues(cond),
          description: `Assign ${cond.label || cond.id} to "${computingPart}" (the exported volume).`,
        });
      }
    }
  }

  if (manifest.material && lawsForMatch.length > 0) {
    const targetPart = computingPart;
    if (targetPart && !state.materials.some((m) => m.smpPath === targetPart) && !suggestions.some((s) => s.kind === "material" && s.part === targetPart)) {
      const s = buildMaterialSuggestion(targetPart, manifest.material, lawsForMatch, presets);
      if (s) suggestions.push(s);
    }
  }

  // Beam cross-section table from CAD-Preview handoff (roadmap item 129).
  const sectionEntries: Array<{ part: string; section: HandoffSection }> = [];
  for (const sec of manifest.sections ?? []) {
    if (sec.part) sectionEntries.push({ part: sec.part, section: sec });
  }
  for (const p of manifest.parts) {
    if (p.section) sectionEntries.push({ part: p.name, section: p.section });
  }
  if (sectionEntries.length > 0 && lawsForMatch.length > 0) {
    const beamLaw =
      lawsForMatch.find((l) => l.variables.some((v) => v.id === "sectionShape")) ?? lawsForMatch[0];
    for (const entry of sectionEntries) {
      const secFields = handoffSectionToFields(entry.section);
      if (Object.keys(secFields).length === 0) continue;
      const existing = suggestions.find((s) => s.kind === "material" && s.part === entry.part);
      if (existing && existing.kind === "material") {
        existing.values = { ...existing.values, ...secFields };
        existing.description += ` Section: ${entry.section.shape ?? "custom"}.`;
      } else if (!state.materials.some((m) => m.smpPath === entry.part)) {
        const values = { ...defaultLawValues(beamLaw), ...secFields };
        suggestions.push({
          kind: "material",
          part: entry.part,
          lawId: beamLaw.id,
          values,
          description: `Assign ${entry.section.shape ?? "custom"} beam section (${beamLaw.name || beamLaw.id}) to "${entry.part}".`,
        });
      }
    }
  }

  const summary =
    suggestions.length > 0
      ? `${suggestions.length} assignment${suggestions.length === 1 ? "" : "s"} suggested by the CAD model`
      : "";
  return { suggestions, unusedRoles, summary };
}

function buildMaterialSuggestion(
  part: string,
  mat: HandoffMaterial,
  laws: MaterialLawSpec[],
  presets: MaterialPreset[]
): HandoffMaterialSuggestion | undefined {
  const matched = matchMaterialPreset(mat, laws, presets);
  if (matched) {
    const resolved = resolvePresetValues(matched.law, matched.preset);
    let densityMismatch: HandoffMaterialSuggestion["densityMismatch"];
    const manifestDensity = densityKgM3(mat.density);
    if (manifestDensity !== undefined) {
      const presetDensity = typeof resolved.values.DENSITY === "number" ? resolved.values.DENSITY : undefined;
      if (presetDensity !== undefined && presetDensity > 0) {
        const rel = Math.abs(manifestDensity - presetDensity) / presetDensity;
        if (rel > 0.01) {
          densityMismatch = {
            manifest: manifestDensity,
            preset: presetDensity,
            message: `CAD material density (${manifestDensity} kg/m³) differs from preset "${matched.preset.name}" (${presetDensity} kg/m³).`,
          };
        }
      }
    }
    return {
      kind: "material",
      part,
      lawId: matched.law.id,
      presetId: matched.preset.id,
      presetName: matched.preset.name,
      presetSnapshot: snapshotOf(matched.preset, resolved.values),
      values: resolved.values,
      ...(densityMismatch ? { densityMismatch } : {}),
      description: `Assign material "${matched.preset.name}" (${matched.law.name || matched.law.id}) to "${part}".`,
    };
  }
  // Fallback: map explicit manifest values directly to the first law
  const law = laws[0];
  if (!law) return undefined;
  const values = defaultLawValues(law);
  const fallbackDensity = densityKgM3(mat.density);
  if (fallbackDensity !== undefined && "DENSITY" in values) values.DENSITY = fallbackDensity;
  if (mat.youngModulus !== undefined && "YOUNG_MODULUS" in values) values.YOUNG_MODULUS = mat.youngModulus;
  if (mat.poissonRatio !== undefined && "POISSON_RATIO" in values) values.POISSON_RATIO = mat.poissonRatio;
  if (mat.viscosity !== undefined && "DYNAMIC_VISCOSITY" in values) values.DYNAMIC_VISCOSITY = mat.viscosity;
  if (mat.kinematicViscosity !== undefined && "VISCOSITY" in values) values.VISCOSITY = mat.kinematicViscosity;
  if (mat.conductivity !== undefined && "CONDUCTIVITY" in values) values.CONDUCTIVITY = mat.conductivity;
  if (mat.specificHeat !== undefined && "SPECIFIC_HEAT" in values) values.SPECIFIC_HEAT = mat.specificHeat;
  if (mat.values) {
    for (const [k, v] of Object.entries(mat.values)) {
      if (k in values) values[k] = v;
    }
  }
  return {
    kind: "material",
    part,
    lawId: law.id,
    values,
    description: `Assign CAD material${mat.name ? ` "${mat.name}"` : ""} (${law.name || law.id}) to "${part}".`,
  };
}

export function applyHandoffSuggestions(
  state: CaseState,
  decl: ProblemtypeDeclaration,
  report: HandoffSuggestionsReport
): { state: CaseState; applied: HandoffSuggestion[]; skipped: string[] } {
  const assignments: Assignment[] = state.assignments.slice();
  const materials: MaterialAssignment[] = state.materials.slice();
  const applied: HandoffSuggestion[] = [];
  const skipped: string[] = [];

  for (const s of report.suggestions) {
    if (s.kind === "condition") {
      if (!decl.conditions.some((c) => c.id === s.conditionId)) {
        skipped.push(`${s.part}: unknown condition "${s.conditionId}"`);
        continue;
      }
      if (assignments.some((a) => a.smpPath === s.part && a.conditionId === s.conditionId)) {
        skipped.push(`${s.part}: "${s.conditionId}" already assigned`);
        continue;
      }
      assignments.push({
        conditionId: s.conditionId,
        smpPath: s.part,
        values: { ...s.values },
      });
      applied.push(s);
    } else {
      if (!decl.materialLaws.some((l) => l.id === s.lawId)) {
        skipped.push(`${s.part}: unknown material law "${s.lawId}"`);
        continue;
      }
      if (materials.some((m) => m.smpPath === s.part)) {
        skipped.push(`${s.part}: material already assigned`);
        continue;
      }
      materials.push({
        smpPath: s.part,
        lawId: s.lawId,
        values: { ...s.values },
        ...(s.presetSnapshot ? { preset: s.presetSnapshot } : {}),
      });
      applied.push(s);
    }
  }

  return {
    state: { ...state, assignments, materials },
    applied,
    skipped,
  };
}
