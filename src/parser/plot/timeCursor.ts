/** Physical-time matching shared by the read-only run cursor and linked review.
 * Exact matching selects equal times; nearest is tolerance-bound. Equal-distance
 * ties (including roundoff-equal ties) select nothing. No unit conversion or
 * interpolation happens here. */
export type PlotTimeMatchMethod = "exact" | "nearest";

export interface PlotTimeMatch {
  matched: boolean;
  index?: number;
  diagnostic?: string;
}

export function matchPlotTime(times: readonly number[], time: number, method: PlotTimeMatchMethod, tolerance: number): PlotTimeMatch {
  if (!Number.isFinite(time) || !Number.isFinite(tolerance) || tolerance < 0) {
    return { matched: false, diagnostic: "Time matching needs a finite time and a nonnegative tolerance." };
  }
  const candidates = times
    .map((value, index) => ({ value, index, distance: Math.abs(value - time) }))
    .filter((candidate) => method === "exact" ? candidate.distance === 0 : candidate.distance <= tolerance)
    .sort((a, b) => a.distance - b.distance || a.index - b.index);
  if (!candidates.length) {
    return { matched: false, diagnostic: "No physical time matched within the chosen rule/tolerance; no frame was selected." };
  }
  if (candidates.length > 1) {
    const [a, b] = candidates;
    const roundoff = 4 * Number.EPSILON * Math.max(Math.abs(time), Math.abs(a.value), Math.abs(b.value), a.distance, b.distance);
    if (Math.abs(a.distance - b.distance) <= roundoff) {
      return { matched: false, diagnostic: "Nearest physical-time match is ambiguous (equal distance within floating-point roundoff); no frame was selected." };
    }
  }
  return { matched: true, index: candidates[0].index };
}
