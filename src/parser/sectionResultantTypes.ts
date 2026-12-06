/**
 * Pure report types and CSV formatters for section resultants & stress linearisation
 * (roadmap item 53). Zero node/wasm/meshio imports so the webview can bundle them directly.
 */

export type SectionVec3 = [number, number, number];

export interface SectionPartResultant {
  part: string;
  polygonCount: number;
  area: number;
  centroid: SectionVec3;
  force: SectionVec3;
  moment: SectionVec3;
  normalForce: number;
  shearForce: number;
  torsionMoment: number;
  bendingMoment: number;
}

export interface SectionResultantReport {
  source: "solidStress" | "sectionForces";
  variable: string;
  origin: SectionVec3;
  normal: SectionVec3;
  referencePoint: SectionVec3;
  total: SectionPartResultant;
  byPart: SectionPartResultant[];
  equilibriumError: number;
}

export interface LinearizedTensorSummary {
  components: [number, number, number, number, number, number];
  vonMises: number;
}

export interface StressLinearizationSample {
  distance: number;
  position: SectionVec3;
  totalVonMises: number;
  membraneVonMises: number;
  bendingVonMises: number;
  peakVonMises: number;
}

export interface StressLinearizationReport {
  variable: string;
  path: [SectionVec3, SectionVec3];
  length: number;
  sampleCount: number;
  covered: number;
  uncovered: number;
  localAxes: [SectionVec3, SectionVec3, SectionVec3];
  membrane: LinearizedTensorSummary;
  bendingAtStart: LinearizedTensorSummary;
  membranePlusBendingStart: LinearizedTensorSummary;
  membranePlusBendingEnd: LinearizedTensorSummary;
  peakMaxVonMises: number;
  totalMaxVonMises: number;
  samples: StressLinearizationSample[];
}

export function sectionResultantToCsv(r: SectionResultantReport): string {
  const header = [
    "part",
    "polygons",
    "area",
    "cx",
    "cy",
    "cz",
    "fx",
    "fy",
    "fz",
    "mx",
    "my",
    "mz",
    "normal_force",
    "shear_force",
    "torsion_moment",
    "bending_moment",
  ];
  const rows = [r.total, ...r.byPart].map((b) =>
    [
      JSON.stringify(b.part),
      b.polygonCount,
      b.area,
      ...b.centroid,
      ...b.force,
      ...b.moment,
      b.normalForce,
      b.shearForce,
      b.torsionMoment,
      b.bendingMoment,
    ].join(",")
  );
  return [header.join(","), ...rows].join("\n") + "\n";
}

export function stressLinearizationToCsv(r: StressLinearizationReport): string {
  const header = [
    "distance",
    "x",
    "y",
    "z",
    "total_von_mises",
    "membrane_von_mises",
    "bending_von_mises",
    "peak_von_mises",
  ];
  const rows = r.samples.map((s) =>
    [s.distance, ...s.position, s.totalVonMises, s.membraneVonMises, s.bendingVonMises, s.peakVonMises].join(",")
  );
  return [header.join(","), ...rows].join("\n") + "\n";
}
