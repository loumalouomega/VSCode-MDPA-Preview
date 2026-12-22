/** The built-in problemtype registry. */

import { ProblemtypeRuntime } from "../types";
import { structural } from "./structural";
import { fluid } from "./fluid";
import { convectionDiffusion } from "./convectionDiffusion";
import { potentialFlow } from "./potentialFlow";
import { shallowWater } from "./shallowWater";
import { compressibleFluid } from "./compressibleFluid";
import { embeddedFluid } from "./embeddedFluid";
import { rans } from "./rans";
import { twoFluids } from "./twoFluids";
import { freeSurface } from "./freeSurface";
import { buoyancy } from "./buoyancy";
import { fsi } from "./fsi";
import { cosim } from "./cosim";
import { conjugateHeatTransfer } from "./conjugateHeatTransfer";
import { thermoMechanical } from "./thermoMechanical";
import { flowgraph } from "./flowgraph";
import { optimization } from "./optimization";
import { romFluid, romPotentialFlow, romStructural, romThermal } from "./rom";
import { dem } from "./dem";
import { mpm } from "./mpm";
import { geomechanics } from "./geomechanics";

/**
 * Dropdown order within a family is declaration order here. The catalog groups
 * by `decl.family` (solids, fluids, thermal, coupled…), so the list below only
 * has to keep related problemtypes together.
 */
export const BUILTIN_PROBLEMTYPES: ProblemtypeRuntime[] = [
  structural,
  geomechanics,
  fluid,
  compressibleFluid,
  embeddedFluid,
  rans,
  twoFluids,
  freeSurface,
  potentialFlow,
  shallowWater,
  convectionDiffusion,
  buoyancy,
  conjugateHeatTransfer,
  thermoMechanical,
  fsi,
  cosim,
  romStructural,
  romThermal,
  romFluid,
  romPotentialFlow,
  optimization,
  dem,
  mpm,
  flowgraph,
];
