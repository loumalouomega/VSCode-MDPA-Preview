/**
 * Field histogram backing the Field panel's colour-range picker (roadmap item
 * 94). Pure: no vscode/DOM/vtk, so it is Node-testable; the webview's
 * `fieldPanel.ts` draws it on a canvas and turns drags into range overrides.
 *
 * Count unit: one value per field ROW (a node for Nodal fields, an entity for
 * Elemental/Conditional ones) for the selected component (magnitude for
 * vectors when picked). Non-finite values are gaps — excluded and counted,
 * never zero. This is deliberately NOT the threshold overlay's cell rule (a
 * cell passes when all/any of its nodes are in range): the histogram counts
 * the values the range maps, the overlay counts the cells it keeps, and the
 * two agree only when every value is covered.
 */

import { FieldData } from "./types";
import { FieldComponent, componentScalar, computeFieldRange } from "./fieldScalars";

export interface FieldHistogram {
  /** Bin edges in field units, length `counts.length + 1`. */
  edges: number[];
  /** Values per bin. */
  counts: number[];
  /** Data [min, max] the bins span (the component's range). */
  min: number;
  max: number;
  /** Finite values counted. */
  total: number;
  /** Non-finite values skipped. */
  gaps: number;
}

export interface FieldHistogramKernel {
  compute(field: FieldData, component: FieldComponent, nBins: number): FieldHistogram;
}

function histogramBinCount(bins: number): number {
  return Math.max(1, Math.min(200, Math.floor(bins) || 40));
}

/**
 * Bins one component of a field into `bins` equal-width bins over its data
 * range. A constant (or empty) range yields a single bin holding every finite
 * value rather than a divide-by-zero.
 */
export function computeFieldHistogram(
  field: FieldData,
  component: FieldComponent = "mag",
  bins = 40,
  kernel?: FieldHistogramKernel
): FieldHistogram {
  if (!kernel) return computeFieldHistogramTs(field, component, bins);
  return kernel.compute(field, component, histogramBinCount(bins));
}

export function computeFieldHistogramTs(
  field: FieldData,
  component: FieldComponent = "mag",
  bins = 40
): FieldHistogram {
  const nBins = histogramBinCount(bins);
  const [min, max] = computeFieldRange(field, component);
  let total = 0;
  let gaps = 0;
  if (!(max > min)) {
    for (let i = 0; i < field.ids.length; i++) {
      const s = componentScalar(field, i, component);
      if (Number.isFinite(s)) total++;
      else gaps++;
    }
    return { edges: [min, max], counts: [total], min, max, total, gaps };
  }
  const counts = new Array<number>(nBins).fill(0);
  const width = (max - min) / nBins;
  for (let i = 0; i < field.ids.length; i++) {
    const s = componentScalar(field, i, component);
    if (!Number.isFinite(s)) {
      gaps++;
      continue;
    }
    total++;
    let b = Math.floor((s - min) / width);
    if (b < 0) b = 0;
    if (b >= nBins) b = nBins - 1;
    counts[b]++;
  }
  const edges = Array.from({ length: nBins + 1 }, (_, i) => min + (width * i));
  edges[nBins] = max;
  return { edges, counts, min, max, total, gaps };
}

/** Values strictly below `lo` and strictly above `hi` (the range ends are inclusive). */
export function outsideCounts(
  field: FieldData,
  component: FieldComponent,
  lo: number,
  hi: number
): { below: number; above: number } {
  let below = 0;
  let above = 0;
  for (let i = 0; i < field.ids.length; i++) {
    const s = componentScalar(field, i, component);
    if (!Number.isFinite(s)) continue;
    if (s < lo) below++;
    else if (s > hi) above++;
  }
  return { below, above };
}

/** Fraction of the data range a value sits at, for drag mapping (0 at min, 1 at max). */
export function valueFraction(min: number, max: number, value: number): number {
  if (!(max > min)) return 0;
  return (value - min) / (max - min);
}
