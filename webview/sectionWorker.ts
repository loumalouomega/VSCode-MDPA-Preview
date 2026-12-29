import { createCommon } from "kkss-common/web";
import { analyse } from "../src/sections/analysis";
import type { Section } from "../src/sections/profile";

// Blob workers have no resource base URL. Decode the embedded bytes only
// when the bounding grid is large enough to justify a batch.
declare const __KKSS_COMMON_WASM__: string;
let common: ReturnType<typeof createCommon> | undefined;
async function areaKernel(section: Section) {
  try {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const region of section.regions) for (const [x, y] of region.outline) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    if ((x1 - x0) * (y1 - y0) < 5000 * section.size ** 2) return;
    common ??= createCommon(Uint8Array.from(atob(__KKSS_COMMON_WASM__), c => c.charCodeAt(0)));
    return (await common).signedDoubleAreas;
  } catch {
    // The synchronous section solver owns input validation and the fallback.
    return undefined;
  }
}

self.onmessage = async ({ data }) => {
  try {
    self.postMessage({ analysis: analyse(data, await areaKernel(data)) });
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
