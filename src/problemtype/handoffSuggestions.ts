/**
 * Problemtype form suggestions from CAD-Preview's handoff manifest (roadmap item 72).
 *
 * Pure (no fs, no vscode): maps optional role hints and material hints in
 * `<mesh>.handoff.json` into suggested condition and material assignments for a
 * problemtype, without applying anything until the user clicks Apply or passes
 * `applyHandoffSuggestions: true` to `case_generate`.
 */

import type { MdpaModel } from "../parser/types";
import type { HandoffManifest, HandoffMaterial } from "./handoff";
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

function matchMaterialPreset(
  mat: HandoffMaterial,
  laws: MaterialLawSpec[],
  presets: MaterialPreset[]
): { preset: MaterialPreset; law: MaterialLawSpec } | undefined {
  const valid = presets.filter((p) => !p.error && laws.some((l) => presetFitsLaw(p, l.id)));
  if (mat.name) {
    const target = mat.name.trim().toLowerCase();
    const byName = valid.find(
      (p) => p.name.trim().toLowerCase() === target || p.id.trim().toLowerCase() === target
    );
    if (byName) {
      const law = laws.find((l) => presetFitsLaw(byName, l.id))!;
      return { preset: byName, law };
    }
  }
  // Match by values second (within 5% relative tolerance on provided properties)
  const checks: Array<{ key: string; val: number | undefined }> = [
    { key: "DENSITY", val: mat.density },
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

function findComputingPartName(manifest: HandoffManifest, model: MdpaModel): string | undefined {
  const domainPart = manifest.parts.find((p) => {
    if (!p.role) return false;
    const r = normalizeRole(p.role);
    return r === "domain" || r === "fluid" || r === "solid" || r === "body";
  });
  if (domainPart) return domainPart.name;
  const volSmp = model.subModelParts.find((s) => s.elementIds.length > 0);
  if (volSmp) return volSmp.path;
  return manifest.parts[0]?.name;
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

  const dim: 2 | 3 = model.is3D ? 3 : 2;
  const dimLaws = decl.materialLaws.filter((l) => l.domainSize === undefined || l.domainSize === dim);
  const lawsForMatch = dimLaws.length > 0 ? dimLaws : decl.materialLaws;

  for (const part of manifest.parts) {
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
          (a) => a.smpPath === part.name && a.conditionId === cond.id
        );
        if (!already) {
          suggestions.push({
            kind: "condition",
            part: part.name,
            role: part.role,
            conditionId: cond.id,
            values: { ...defaultConditionValues(cond), ...(mapping.values ?? {}) },
            description: `Assign ${cond.label || cond.id} to "${part.name}" (from CAD role "${part.role}").`,
          });
        }
      }
    }
    if (part.material && lawsForMatch.length > 0) {
      const alreadyMat = state.materials.some((m) => m.smpPath === part.name);
      if (!alreadyMat) {
        const s = buildMaterialSuggestion(part.name, part.material, lawsForMatch, presets);
        if (s) suggestions.push(s);
      }
    }
  }

  if (manifest.material && lawsForMatch.length > 0) {
    const targetPart = findComputingPartName(manifest, model);
    if (targetPart && !state.materials.some((m) => m.smpPath === targetPart) && !suggestions.some((s) => s.kind === "material" && s.part === targetPart)) {
      const s = buildMaterialSuggestion(targetPart, manifest.material, lawsForMatch, presets);
      if (s) suggestions.push(s);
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
    if (mat.density !== undefined && mat.density > 0) {
      const presetDensity = typeof resolved.values.DENSITY === "number" ? resolved.values.DENSITY : undefined;
      if (presetDensity !== undefined && presetDensity > 0) {
        const rel = Math.abs(mat.density - presetDensity) / presetDensity;
        if (rel > 0.01) {
          densityMismatch = {
            manifest: mat.density,
            preset: presetDensity,
            message: `CAD material density (${mat.density} kg/m³) differs from preset "${matched.preset.name}" (${presetDensity} kg/m³).`,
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
  if (mat.density !== undefined && "DENSITY" in values) values.DENSITY = mat.density;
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
