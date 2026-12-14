/**
 * Built-in DEM cluster shapes (roadmap item 69, increment 4): small
 * `.clu` definitions copied verbatim from GiDInterface's DEM app
 * (`apps/DEM/clusters/`, BSD-licensed Kratos data — the same files GiD ships
 * beside a case). Generate writes the chosen shape beside the case as an
 * extra file; the number of sub-spheres is the file's own business.
 *
 * Pure data: no vscode / DOM / fs imports, so the generator stays
 * Node-testable and the written `.clu` is hashed into the preparation
 * record like every other generated file.
 */

export interface DemClusterShape {
  id: string;
  label: string;
  fileName: string;
  content: string;
}

export const DEM_CLUSTER_SHAPES: DemClusterShape[] = [
  {
    id: "singlespherecluster3D",
    label: "Single sphere",
    fileName: "singlespherecluster3D.clu",
    content: "//\n//   Cluster Name: \"ballast1cluster3Dred\"\n//   Author: Joaquin Irazabal\n//   Date:   2016-10-26\n//\n\nName\nballast1cluster3Dred\n\nBegin centers_and_radii\n0.0 0.0 0.0 0.5\nEnd centers_and_radii\n\nParticle_center_and_diameter\n0.0 0.0 0.0 1.0\n\nSize\n1.0\n\nVolume\n0.523598667\n\nInertia per unit mass\n0.1\n0.1\n0.1\n",
  },
  {
    id: "beadcluster3D",
    label: "Bead (5 in a line)",
    fileName: "beadcluster3D.clu",
    content: "//\n//   Cluster Name: \"beadcluster3D\"\n//   Author: Joaquin Irazabal\n//   Date:   2018-02-15\n//\n\nName\nbeadcluster3D\n\nBegin centers_and_radii\n-0.4 0.0 0.0 0.1\n-0.2 0.0 0.0 0.1\n0.0 0.0 0.0 0.1\n0.2 0.0 0.0 0.1\n0.4 0.0 0.0 0.1\nEnd centers_and_radii\n\nParticle_center_and_diameter // Needed by the mesher, KRATOS skips it. Centre of the cluster and distance between the farthest points\n0.0 0.0 0.0 1.0\n\nSize\n1.0\n\nVolume\n0.03141592\n\nInertia per unit mass\n0.005\n0.085833333\n0.085833333\n",
  },
  {
    id: "capsulecluster3D",
    label: "Capsule",
    fileName: "capsulecluster3D.clu",
    content: "//\n// Cluster Name:        \"capsulecluster3D\"\n// Author:              Salva Latorre\n// Date:                $Date: 2016-9-5\n//\n\nName\ncapsulecluster3D\n\nBegin centers_and_radii\n-0.4650 0.0 0.0 0.35\n-0.2325 0.0 0.0 0.35\n0.0 0.0 0.0 0.35\n0.2325 0.0 0.0 0.35\n0.4650 0.0 0.0 0.35\nEnd centers_and_radii\n\nParticle_center_and_diameter  //Needed by the mesher, KRATOS skips it\n0.000000 0.000000 0.000000 1.630000\n\nSize\n1.630000\n\nVolume\n0.89541\n\nInertia per unit mass\n0.06125 // 54.9223\n0.319 // 326.3578\n0.319 // 326.3578\n",
  },
  {
    id: "soybean3cluster3D",
    label: "Soybean (3 lobes)",
    fileName: "soybean3cluster3D.clu",
    content: "//\n//   Cluster Name:        \"soybean3cluster3D\"\n//   Author:              Miguel Angel Celigueta - Salva Latorre\n//   Date:                $Date: 2016-4-28\n//\n\nName\nsoybean3cluster3D\n\nBegin centers_and_radii  \n 0.0  0.0  0.0 1.715\n 1.0  0.0  0.0 1.425\n-1.0  0.0  0.0 1.425\nEnd centers_and_radii\n\nParticle_center_and_diameter  //Needed by the mesher, KRATOS skips it\n0.000000 0.000000 0.000000 4.850000\n\nSize\n4.850000\n\nVolume\n30.6783119968\n\nInertia per unit mass\n1.25437\n2.535125\n2.613005         \n",
  },
  {
    id: "tetrahedral3D",
    label: "Tetrahedral (4)",
    fileName: "tetrahedral3D.clu",
    content: "//\n//   Cluster Name: \"tetrahedral3D\"\n//   Author: Joaquin Irazabal\n//   Date:   2019-11-04\n//\n\nName\nRound_robin_test_Particle\n\nBegin centers_and_radii\n-4.2758e-06  0.0005292  0.0018230 0.0031\n-0.0015465  -0.0010421 -0.0003600 0.0031\n 0.0015535  -0.0010334 -0.0003553 0.0031\n-2.6753e-06  0.0015465 -0.0011044 0.0031\nEnd centers_and_radii\n\nParticle_center_and_diameter\n-0.0003695 -3.1822e-06 0.0009011 0.0100\n\nSize\n0.0100\n\nVolume\n3.322e-07\n\nInertia per unit mass\n7.745e-06\n7.745e-06\n7.745e-06\n",
  },
  {
    id: "linecluster3D",
    label: "Line (10)",
    fileName: "linecluster3D.clu",
    content: "//\n//   Cluster Name:        \"linecluster3D\"\n//   Author:              Miguel Angel Celigueta - Salva Latorre\n//   Date:                $Date: 2016-4-28\n//\n\nName\nlinecluster3D\n\nBegin centers_and_radii        \n-0.45   0.0   0.0   0.1\n-0.35   0.0   0.0   0.1\n-0.25   0.0   0.0   0.1\n-0.15   0.0   0.0   0.1\n-0.05   0.0   0.0   0.1\n 0.05   0.0   0.0   0.1\n 0.15   0.0   0.0   0.1\n 0.25   0.0   0.0   0.1\n 0.35   0.0   0.0   0.1\n 0.45   0.0   0.0   0.1\nEnd centers_and_radii\n\nParticle_center_and_diameter  //Needed by the mesher, KRATOS skips it\n0.000000 0.000000 0.000000 1.100000\n\nSize\n1.100000\n\nVolume\n0.0345575\n\nInertia per unit mass\n0.005\n0.01\n0.01\n",
  },
];

export function demClusterShape(id: string): DemClusterShape | undefined {
  return DEM_CLUSTER_SHAPES.find((s) => s.id === id);
}

/** The cluster material law id (shared by dem.ts and the generator's extra-file refs). */
export const DEM_CLUSTER_LAW = "clusterMaterial";
/** The enum value selecting a user-supplied `.clu` file instead of a library shape. */
export const DEM_CLUSTER_CUSTOM = "custom";

/** The file name a cluster file path is written under beside the case. */
export function demClusterBaseName(filePath: string): string {
  const parts = filePath.split(/[\\/]/);
  return parts[parts.length - 1] ?? filePath;
}
