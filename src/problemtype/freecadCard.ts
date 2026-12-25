// A FreeCAD material card (.FCMat) as a material preset. Only what the user
// picks is read; no card values are shipped here.

import type { MaterialPreset } from "./materialCatalog";

export interface FreeCadCard {
  general: Record<string, string>;
  /** Parent card names, with their UUIDs. */
  parents: { name: string; uuid?: string }[];
  /** Properties by model name, in file order. */
  models: Record<string, Record<string, string>>;
}

/** The indented `key: value` subset the cards use; not a YAML engine. */
export function parseFreeCadCard(text: string): FreeCadCard {
  const card: FreeCadCard = { general: {}, parents: [], models: {} };
  let section = "";
  let group = "";
  for (const raw of text.split(/\r?\n/)) {
    const m = /^( *)([A-Za-z0-9_.+ ()-]+?):(?: +(.*))?$/.exec(raw);
    if (!m) continue;
    const depth = m[1].length;
    const key = m[2].trim();
    let value = (m[3] ?? "").trim();
    if (/^".*"$|^'.*'$/.test(value)) value = value.slice(1, -1);
    if (value === "''" || value === '""') value = "";
    if (depth === 0) section = key;
    else if (section === "General") card.general[key] = value;
    else if (section === "Inherits") {
      if (depth === 2) card.parents.push({ name: key });
      else if (key === "UUID" && card.parents.length) card.parents[card.parents.length - 1].uuid = value;
    } else if (section === "Models") {
      if (depth === 2) card.models[(group = key)] = {};
      else if (group && key !== "UUID") card.models[group][key] = value;
    }
  }
  return card;
}

/** Card property → preset variable, with each accepted unit's factor to SI. */
const MAPPING: Record<string, { id: string; unit: string; factors: Record<string, number> }> = {
  Density: { id: "DENSITY", unit: "kg/m³", factors: { "kg/m^3": 1, "g/cm^3": 1000, "t/mm^3": 1e12, "kg/mm^3": 1e9 } },
  YoungsModulus: { id: "YOUNG_MODULUS", unit: "Pa", factors: { Pa: 1, kPa: 1e3, MPa: 1e6, GPa: 1e9 } },
  PoissonRatio: { id: "POISSON_RATIO", unit: "", factors: { "": 1 } },
  ThermalConductivity: { id: "CONDUCTIVITY", unit: "W/(m·K)", factors: { "W/m/K": 1, "mW/mm/K": 1 } },
  SpecificHeat: { id: "SPECIFIC_HEAT", unit: "J/(kg·K)", factors: { "J/kg/K": 1, "kJ/kg/K": 1e3 } },
  ThermalExpansionCoefficient: {
    id: "THERMAL_EXPANSION_COEFFICIENT",
    unit: "1/K",
    factors: { "1/K": 1, "m/m/K": 1, "µm/m/K": 1e-6, "um/m/K": 1e-6 },
  },
  DynamicViscosity: { id: "DYNAMIC_VISCOSITY", unit: "Pa·s", factors: { "kg/m/s": 1, "Pa*s": 1, "Pa s": 1, "mPa*s": 1e-3 } },
  KinematicViscosity: { id: "KINEMATIC_VISCOSITY", unit: "m²/s", factors: { "m^2/s": 1, "mm^2/s": 1e-6 } },
};

/** Cards a card may inherit from: found by the caller beside the chosen file. */
export type CardLookup = (parent: { name: string; uuid?: string }) => FreeCadCard | undefined;

export function presetFromCard(
  card: FreeCadCard,
  fileName: string,
  lookup: CardLookup,
  userSource?: string
): { preset: MaterialPreset; warnings: string[] } {
  const warnings: string[] = [];
  const name = card.general.Name || fileName.replace(/\.fcmat$/i, "");

  // Parents first, so the card's own values win.
  const chain: FreeCadCard[] = [];
  const seen = new Set<FreeCadCard>();
  const walk = (c: FreeCadCard): void => {
    if (seen.has(c)) return;
    seen.add(c);
    for (const parent of c.parents) {
      const found = lookup(parent);
      if (found) walk(found);
      else warnings.push(`${name}: the parent card "${parent.name}" was not found beside it, so its values are missing.`);
    }
    chain.push(c);
  };
  walk(card);

  const values: Record<string, number> = {};
  const units: Record<string, string> = {};
  const unread = new Set<string>();
  for (const c of chain) {
    for (const [model, properties] of Object.entries(c.models)) {
      let used = false;
      for (const [property, text] of Object.entries(properties)) {
        const to = MAPPING[property];
        if (!to || !text) continue;
        used = true;
        const m = /^([-+]?[0-9]*[.,]?[0-9]+(?:[eE][-+]?[0-9]+)?)\s*(.*)$/.exec(text);
        const factor = m ? to.factors[m[2]] : undefined;
        if (!m || factor === undefined) {
          warnings.push(`${name}: ${property} "${text}" has a unit this reader does not know, so it is left out.`);
          continue;
        }
        values[to.id] = Number(Number(m[1].replace(",", ".")) * factor).valueOf();
        values[to.id] = Number(values[to.id].toPrecision(12));
        if (to.unit) units[to.id] = to.unit;
      }
      if (used) unread.delete(model);
      else if (model !== "Father") unread.add(model);
    }
  }
  if (unread.size) warnings.push(`${name}: nothing is read from ${[...unread].join(", ")}.`);
  if (Object.keys(values).length === 0) throw new Error(`${name} holds no density, elastic, thermal or fluid value.`);

  const { Author: author, License: license, ReferenceSource: reference, SourceURL: url } = card.general;
  const cited = userSource || reference || url || (author && license ? `FreeCAD material card "${name}" by ${author}` : "");
  if (!cited) {
    throw new Error(`${name} names no source (no reference, URL, or author with licence). Give one to import it.`);
  }
  const laws = [
    ...("YOUNG_MODULUS" in values ? ["linear_elastic_3d", "linear_elastic_plane_strain", "linear_elastic_plane_stress"] : []),
    ...("YOUNG_MODULUS" in values && "THERMAL_EXPANSION_COEFFICIENT" in values ? ["thermal_elastic_3d", "thermal_plane_strain", "thermal_plane_stress"] : []),
    ...("CONDUCTIVITY" in values && "SPECIFIC_HEAT" in values ? ["thermal"] : []),
    ...("DYNAMIC_VISCOSITY" in values || "KINEMATIC_VISCOSITY" in values ? ["newtonian_3d", "newtonian_2d"] : []),
  ];
  const note = [author && `Author: ${author}`, license && `Licence: ${license}`].filter(Boolean).join(". ");
  return {
    preset: {
      id: `freecad-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`,
      name,
      laws,
      values,
      units,
      source: { name: cited, ...(url ? { url } : {}), ...(note ? { note } : {}) },
      origin: "user",
    },
    warnings,
  };
}
