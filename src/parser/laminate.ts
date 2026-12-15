/**
 * Laminate ply parsing (roadmap item 96).
 *
 * One row per ply, `;`-separated: `thickness,angleDeg,E1,E2,nu12,G12` —
 * thickness in the mesh length unit, angle in degrees, moduli in Pa.
 * E3 defaults to E2, ν23/ν13 to 0, transverse shears to G12 (stated here so
 * the generated sub-properties are complete). Pure module.
 */

export interface PlyRow {
  thickness: number;
  angleDeg: number;
  E1: number;
  E2: number;
  E3: number;
  nu12: number;
  nu23: number;
  nu13: number;
  G12: number;
  G13: number;
  G23: number;
}

/** Parses the ply table text; refusals name the row. */
export function parsePlyRows(text: string): PlyRow[] {
  const rows: PlyRow[] = [];
  const lines = text.split(";").map((s) => s.trim()).filter((s) => s.length > 0);
  if (lines.length === 0) throw new Error("the laminate table is empty — give at least one ply row `thickness,angle,E1,E2,nu12,G12`.");
  lines.forEach((line, i) => {
    const parts = line.split(",").map((s) => Number(s.trim()));
    if (parts.length !== 6 || parts.some((v) => !Number.isFinite(v))) {
      throw new Error(`ply row ${i + 1} ("${line}") is not 6 numbers: thickness,angle,E1,E2,nu12,G12.`);
    }
    const [thickness, angleDeg, E1, E2, nu12, G12] = parts;
    if (!(thickness > 0)) throw new Error(`ply row ${i + 1}: thickness must be positive.`);
    if (!(E1 > 0) || !(E2 > 0) || !(G12 > 0)) throw new Error(`ply row ${i + 1}: E1, E2 and G12 must be positive.`);
    rows.push({ thickness, angleDeg, E1, E2, E3: E2, nu12, nu23: 0, nu13: 0, G12, G13: G12, G23: G12 });
  });
  return rows;
}

/** Layer mid-plane z coordinates (from the bottom face, -total/2 offset) and total thickness. */
export function plyZCoordinates(plies: readonly PlyRow[]): { z: number[]; total: number } {
  const total = plies.reduce((a, p) => a + p.thickness, 0);
  const z: number[] = [];
  let acc = -total / 2;
  for (const p of plies) {
    z.push(acc + p.thickness / 2);
    acc += p.thickness;
  }
  return { z, total };
}
