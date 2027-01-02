# Referencia de comandos

> Esta página es una traducción al español de la [versión en inglés](/reference/commands). El texto en inglés es la fuente de registro.

Cada comando que acepta la línea de comandos. La tabla siguiente se genera desde `COMMANDS` en `commandSpec.ts`; ejecute `npm run docs:reference` tras cambiarla.

<!-- BEGIN GENERATED: commands -->
### Operaciones

| Comando | Resumen | Parámetros | Ejemplo |
| --- | --- | --- | --- |
| `linearToQuadratic` | Insertar nodos medios laterales (elementos lineales a cuadráticos); round=true curva las aristas de las caras redondas | `round` (json) | `linearToQuadratic round=true` |
| `linearize` | Descartar nodos medios laterales (elementos cuadráticos a lineales) | — | `linearize` |
| `simplexify` | Dividir celdas hex/cuña/pirámide/cuad en tetraedros/triángulos | — | `simplexify` |
| `refine` | Subdividir celdas, todas o una selección; los hexaedros, cuadriláteros y cuñas junto a una selección se atan a ella en las variables de tie; round=true mantiene redondas las caras redondas | `levels` (int), `select` (json), `tie` (list), `round` (json) | `refine levels=1` |
| `removeOrphanNodes` | Eliminar nodos referenciados por ninguna celda, parte ni restricción | — | `removeOrphanNodes` |
| `mergeNodes` | Soldar nodos más cercanos que una tolerancia | `tolerance` (number, required) | `mergeNodes tolerance=1e-6` |
| `sewBorders` | Unir bordes abiertos de una malla de superficie cuyos nodos no coinciden; list=true solo enumera las parejas | `tolerance` (number), `fixed` (enum: first/second/middle), `pairs` (ids), `list` (bool) | `sewBorders tolerance=0.01` |
| `insertCrack` | Insertar una grieta plana en una malla de tetraedros: elementos más finos en el frente y nodos duplicados en las caras | `shape` (enum: ellipse/rectangle/straight, required), `center` (vec3, required), `normal` (vec3, required), `direction` (vec3), `a` (number), `b` (number), `size` (number), `radius` (number), `name` (string) | `insertCrack shape=ellipse center=0,0,0 normal=0,0,1 a=0.1 size=0.01` |
| `cutOut` | Recortar los elementos que toca una caja o un semiespacio, con sus cargas y apoyos, y poner las caras del corte en un SubModelPart | `kind` (enum: bbox/plane, required), `lo` (vec3), `hi` (vec3), `point` (vec3), `normal` (vec3), `name` (string) | `cutOut kind=bbox lo=0,0,0 hi=1,1,1 name=Cut` |
| `collapseSlivers` | Colapsar tetraedros/triángulos por debajo de fracción × el tamaño mediano por su arista más corta | `fraction` (number) | `collapseSlivers fraction=0.05` |
| `crop` | Conservar las celdas dentro de una caja o a un lado de un plano | `kind` (enum: bbox/plane, required), `lo` (vec3), `hi` (vec3), `point` (vec3), `normal` (vec3), `mode` (enum: all/any) | `crop kind=bbox lo=0,0,0 hi=1,1,1` |
| `renumber` | Compactar ids en corridas sin huecos | `target` (enum: all/nodes/entities), `start` (int) | `renumber target=all` |
| `addHangingNodeConstraints` | Atar cada nodo colgante de una malla hexaédrica/cuadrilátera a sus masters de arista o cara (restricciones) | `variables` (list) | `addHangingNodeConstraints variables=DISPLACEMENT_X,DISPLACEMENT_Y,DISPLACEMENT_Z` |
| `createConstraint` | Crear una restricción lineal master-slave | `slave` (int, required), `masters` (ids, required), `weights` (list, required), `variable` (string, required), `masterVariables` (list), `constant` (number), `part` (part) | `createConstraint slave=5 masters=1,2 weights=0.5,0.5 variable=DISPLACEMENT_X` |
| `deleteConstraint` | Eliminar restricciones por id | `ids` (ids, required) | `deleteConstraint ids=1,2` |
| `reorder` | Reordenar el almacenamiento de nodos (rcm, morton, hilbert) | `method` (enum: rcm/morton/hilbert, required) | `reorder method=rcm` |
| `partition` | Adjuntar un campo PARTITION_INDEX (descomposición de dominio) | `nparts` (int, required), `method` (enum: sfc/kahip/auto), `createParts` (bool) | `partition nparts=4` |
| `segment` | Etiquetar parches de superficie (SEGMENT_PATCH) por crecimiento de región entre aristas de rasgo | `featureAngle` (number), `normalTolerance` (number), `curvatureTolerance` (number), `minPatchCells` (int), `method` (enum: angle/primitive), `tolerance` (number), `part` (part), `createParts` (bool) | `segment featureAngle=30 method=angle` |
| `refinePatches` | Refinar SEGMENT_PATCH para que primitivas (plano, esfera, cilindro, cono, toro) expliquen cada parche | `tolerance` (number), `relative` (bool), `normalWeight` (number), `epsilon` (number), `featureAngle` (number), `maxIterations` (int), `minPatchCells` (int), `ransacSeed` (int), `types` (json), `allowSplit` (bool), `allowMerge` (bool), `createParts` (bool) | `refinePatches tolerance=0.001 maxIterations=10` |
| `scale` | Escalar sobre el origen (opcionalmente solo los nodos de un SubModelPart) | `sx` (number), `sy` (number), `sz` (number), `part` (part) | `scale sx=2 sy=2 sz=2` |
| `translate` | Trasladar la malla (opcionalmente solo los nodos de un SubModelPart) | `dx` (number), `dy` (number), `dz` (number), `part` (part) | `translate dx=1 dy=0 dz=0` |
| `rotate` | Rotar sobre un eje paralelo a x, y o z | `axis` (enum: x/y/z, required), `angle` (number), `cx` (number), `cy` (number), `cz` (number), `part` (part) | `rotate axis=z angle=90` |
| `applyDisplacement` | Mover cada nodo por escala × un campo vectorial Nodal (ids, bloques y partes sobreviven) | `variable` (string, required), `scale` (number) | `applyDisplacement variable=DISPLACEMENT scale=1` |
| `limitCheck` | Calcular SAFETY_FACTOR y UTILISATION desde un campo tensorial de tensiones y admisibles | `variable` (string, required), `layout` (json, required), `measure` (enum: vonMises/principalMax/tresca), `shear` (enum: tensor/engineering), `kind` (enum: Nodal/Elemental/Conditional), `allowables` (json), `propertiesAllowables` (json), `cap` (number), `safetyField` (string), `utilisationField` (string) | `limitCheck variable=CAUCHY_STRESS_TENSOR layout={"xx":0,"yy":1,"zz":2,"xy":3,"yz":4,"xz":5} allowables={"Beam":250e6} cap=15` |
| `plyFailure` | Índices de fallo por capa de tensión máxima / Tsai-Wu y factores de reserva desde un campo tensorial de tensiones | `variable` (string, required), `layout` (json, required), `angles` (list, required), `strengths` (json, required), `shear` (enum: tensor/engineering), `kind` (enum: Nodal/Elemental/Conditional), `prefix` (string) | `plyFailure variable=CAUCHY_STRESS_TENSOR layout={"xx":0,"yy":1,"zz":2,"xy":3,"yz":4,"xz":5} angles=[0,90] strengths=[{"Xt":1500000000,"Xc":1200000000,"Yt":50000000,"Yc":200000000,"S":70000000},{"Xt":1500000000,"Xc":1200000000,"Yt":50000000,"Yc":200000000,"S":70000000}]` |
| `transformField` | Reexpresar un campo vectorial o tensorial 3×3 en un marco cartesiano o cilíndrico | `variable` (string, required), `frame` (json, required), `layout` (json), `shear` (enum: tensor/engineering), `kind` (enum: Nodal/Elemental/Conditional), `output` (string) | `transformField variable=CAUCHY_STRESS_TENSOR frame={"type":"cylindrical","origin":[0,0,0],"axis":[0,0,1]} layout={"xx":0,"yy":1,"zz":2,"xy":3,"yz":4,"xz":5}` |
| `deleteSubModelPart` | Eliminar un SubModelPart y sus entidades | `path` (part, required) | `deleteSubModelPart path=Inlet` |
| `renameSubModelPart` | Renombrar un SubModelPart | `path` (part, required), `newName` (string, required) | `renameSubModelPart path=Inlet newName=Inflow` |
| `createSubModelPart` | Crear un SubModelPart vacío (parentPath "" = nivel superior) | `parentPath` (string, required), `name` (string, required) | `createSubModelPart parentPath="" name=Wall` |
| `moveSubModelPart` | Mover un SubModelPart bajo otro padre | `path` (part, required), `newParentPath` (string, required) | `moveSubModelPart path=Inlet newParentPath=Walls` |
| `mergeSubModelParts` | Fusionar un SubModelPart en otro | `sourcePath` (part, required), `targetPath` (part, required) | `mergeSubModelParts sourcePath=A targetPath=B` |
| `regionAlgebra` | Unión/intersección/diferencia de SubModelParts en uno nuevo | `operation` (enum: union/intersection/difference, required), `inputs` (list, required), `output` (string, required) | `regionAlgebra operation=union inputs=A,B output=AB` |
| `addSubModelPartEntities` | Agregar entidades (por id) a un SubModelPart | `path` (part, required), `kind` (enum: nodes/elements/conditions/geometries/constraints, required), `ids` (ids, required), `closure` (bool) | `addSubModelPartEntities path=Inlet kind=nodes ids=1,2,5-8` |
| `removeSubModelPartEntities` | Eliminar entidades (por id) de un SubModelPart | `path` (part, required), `kind` (enum: nodes/elements/conditions/geometries/constraints, required), `ids` (ids, required) | `removeSubModelPartEntities path=Inlet kind=nodes ids=1,2` |
| `createSubModelPartFromSelection` | Agrupar entidades (ids explícitos o una semilla de selección) en un SubModelPart | `parentPath` (string, required), `name` (string, required), `elements` (ids), `conditions` (ids), `geometries` (ids), `seed` (json) | `createSubModelPartFromSelection parentPath="" name=Picked elements=1,2,3` |
| `deleteEntities` | Eliminar elementos/conditions/geometrías por id | `elements` (ids), `conditions` (ids), `geometries` (ids) | `deleteEntities elements=1,2` |
| `setProperty` | Fijar un valor de Properties | `propertyId` (int, required), `name` (string, required), `value` (json, required) | `setProperty propertyId=1 name=YOUNG_MODULUS value=2.1e11` |
| `createProperty` | Crear un conjunto de Properties (opcionalmente con un valor) | `id` (int), `name` (string), `value` (json) | `createProperty id=5` |
| `cloneProperty` | Copiar un conjunto de Properties a un id nuevo | `propertyId` (int, required), `newId` (int) | `cloneProperty propertyId=1` |
| `deleteProperty` | Eliminar un conjunto de Properties sin referencias | `propertyId` (int, required) | `deleteProperty propertyId=3` |
| `assignProperty` | Apuntar celdas a un id de Properties (por SubModelPart o ids explícitos) | `propertyId` (int, required), `part` (part), `kind` (enum: Elements/Conditions/Geometries), `ids` (ids) | `assignProperty propertyId=2 part=Inlet` |
| `fieldCalc` | Calcular un campo nuevo desde una fórmula | `expr` (string, required), `location` (enum: Nodal/Elemental/Conditional, required), `output` (string, required) | `fieldCalc expr="x*2+y" location=Nodal output=F` |
| `averageField` | Mover un campo entre nodos y celdas promediando | `variable` (field, required), `direction` (enum: nodalToElemental/elementalToNodal, required), `target` (enum: Elements/Conditions), `output` (string) | `averageField variable=TEMPERATURE direction=nodalToElemental` |
| `renameField` | Renombrar un campo | `kind` (enum: Nodal/Elemental/Conditional, required), `variable` (field, required), `newName` (string, required), `onConflict` (enum: error/overwrite) | `renameField kind=Nodal variable=A newName=B` |
| `keepFields` | Conservar solo los campos listados | `variables` (list, required), `kind` (enum: Nodal/Elemental/Conditional) | `keepFields variables=A,B` |
| `dropFields` | Descartar los campos listados | `variables` (list, required), `kind` (enum: Nodal/Elemental/Conditional) | `dropFields variables=A,B` |
| `conditionField` | Acotar / normalizar / estandarizar un campo | `kind` (enum: Nodal/Elemental/Conditional, required), `variable` (field, required), `mode` (enum: clamp/normalize/standardize, required), `lo` (number), `hi` (number), `nanReplacement` (number), `scope` (enum: component/magnitude), `nanPolicy` (enum: ignore/replace/fail), `output` (string) | `conditionField kind=Nodal variable=T mode=clamp lo=0 hi=1` |
| `convertFieldUnits` | Convertir presión cinemática a Pa (densidad explícita) | `variable` (field, required), `density` (number), `densityField` (json), `kind` (enum: Nodal/Elemental/Conditional), `output` (string), `reference` (enum: gauge/absolute) | `convertFieldUnits variable=P density=1000` |
| `reduceField` | Registrar un escalar global (mín/máx/media/...) de un campo | `variable` (field, required), `kind` (enum: Nodal/Elemental/Conditional), `reduction` (enum: min/max/minAbs/maxAbs/mean/std/median/sum/count/q1/q3/iqr, required), `output` (string) | `reduceField variable=T reduction=max` |
| `writeMeshSizeFields` | Persistir NODAL_H / ELEMENT_H en la malla | `target` (enum: nodal/element/both, required) | `writeMeshSizeFields target=both` |
| `markComponents` | Escribir COMPONENT_INDEX (cuerpos conexos) | `output` (string), `fragmentFraction` (number) | `markComponents` |
| `fieldGradient` | Gradiente / divergencia / curl de un campo nodal | `variable` (field, required), `operator` (enum: gradient/divergence/curl/vorticity_magnitude/q_criterion/lambda2/strain_rate/green_lagrange/helicity), `method` (enum: green-gauss/least-squares), `output` (string) | `fieldGradient variable=T` |
| `fieldHessian` | Hessiano de un campo nodal escalar | `variable` (field, required), `method` (enum: green-gauss/least-squares), `output` (string) | `fieldHessian variable=T` |
| `estimateError` | Indicador de error Zienkiewicz-Zhu de un campo nodal (o preset structural stressError) | `variable` (field, required), `preset` (enum: zz/stressError), `marking` (enum: none/absolute/fraction/dorfler), `markingValue` (number), `output` (string), `materials` (json), `planeStrain` (bool), `cornerShareThreshold` (number) | `estimateError variable=T marking=fraction markingValue=0.3` |
| `sdfDistance` | Distancia con signo a una superficie (archivo, SubModelPart o la piel de la malla) | `path` (string), `part` (part), `skin` (bool), `sign` (enum: pseudonormal/winding/none), `band` (number), `output` (string) | `sdfDistance part=Wall` |
| `transferField` | Transferencia de campo preservando masa desde otro archivo de malla | `path` (string, required), `arrays` (list), `onConflict` (enum: error/overwrite/suffix), `fill` (number), `preserve` (enum: range/total) | `transferField path=other.vtu` |
| `compareField` | Campo de diferencia contra otro archivo de malla | `path` (string, required), `variable` (field, required), `kind` (enum: Nodal/Elemental/Conditional, required), `sourceVariable` (string), `correspondence` (enum: id/spatial), `output` (string), `atol` (number), `rtol` (number) | `compareField path=other.vtu variable=T kind=Nodal` |
| `smooth` | Suavizado Taubin / Laplaciano / ODT | `method` (enum: laplacian/taubin/odt), `iterations` (int), `lambda` (number), `mu` (number), `fixBoundary` (bool), `preserveFeatures` (bool), `featureAngle` (number), `guardInversion` (bool) | `smooth method=taubin iterations=10` |
| `repairSurface` | Corregir devanado, rellenar orificios, soldar una malla de superficie | `fixOrientation` (bool), `orientOutward` (bool), `fillHoles` (bool), `splitNonManifold` (bool), `maxHoleEdges` (int), `weldTolerance` (number), `fillStyle` (enum: fan/flat/curved) | `repairSurface fillHoles=true fillStyle=curved` |
| `repairLadder` | Escalera de reparación meshio++ 22.0.0 de varias rondas con diagnóstico | `maxRounds` (int), `weldTolerance` (number), `stitchTolerance` (number), `maxHoleEdges` (int), `maxHoleSize` (number), `fillStyle` (enum: fan/flat/curved), `resolveSelfIntersections` (bool), `removeIslands` (bool), `fallback` (enum: none/local/full), `fallbackCellSize` (number), `fallbackSharpEdges` (bool) | `repairLadder fallback=none maxHoleSize=0.1` |
| `repairStep` | Un solo paso de reparación meshio++ 22.0.0 | `step` (enum: splitNonManifold/fillHoles/fixCellOrientation/stitch/removeDegenerateFaces/resolveSelfIntersections/wrap), `maxHoleEdges` (int), `maxHoleSize` (number), `fillStyle` (enum: fan/flat/curved), `tolerance` (number), `tJunctions` (bool), `needleRatio` (number), `capAngle` (number), `cellSize` (number), `local` (bool) | `repairStep step=fillHoles maxHoleEdges=100` |
| `tessellate` | Dividir celdas curvas (cuadráticas) en triángulos/tetraedros lineales | `levels` (int) | `tessellate levels=2` |
| `curvature` | Campos de curvatura de superficie (media, gaussiana, principales) | `mean` (bool), `gaussian` (bool), `principal` (bool), `area` (bool), `includeBoundary` (bool), `dualArea` (enum: mixed-voronoi/barycentric), `outputPrefix` (string) | `curvature mean=true gaussian=true` |
| `thickness` | Grosor de pared (hacia dentro) o holgura (hacia fuera) por faceta de una malla de superficie, por trazado de rayos | `direction` (enum: auto/inward/outward), `maxDistance` (number), `threshold` (number), `output` (string), `method` (enum: ray/sphere/cone), `coneAngle` (number), `coneRays` (number), `twoSided` (bool), `maxNormalDeviation` (number) | `thickness direction=inward threshold=0.2 method=cone` |
| `untangle` | Mover nodos hasta que ninguna esquina de tetraedro / hexaedro esté invertida (conectividad conservada) | `fixBoundary` (bool), `frozenPart` (part), `rings` (int), `smooth` (bool), `maxSweeps` (int) | `untangle fixBoundary=true` |
| `morph` | Deformar la malla: la frontera sigue un campo de desplazamiento, el interior lo sigue armónicamente | `variable` (field, required), `fixBoundary` (bool), `constrainedPart` (part), `stiffening` (number), `steps` (int), `allowInverted` (bool), `tolerance` (number), `maxIterations` (int) | `morph variable=DISPLACEMENT steps=2` |
| `registerRigid` | Registrar la malla rígidamente sobre otra malla (ICP) y aplicar la transformación | `path` (string, required), `method` (enum: point_to_point/point_to_plane), `maxIterations` (int), `tolerance` (number), `maxDistance` (number), `part` (part) | `registerRigid path=scan.stl` |
| `flipNormals` | Invertir el devanado de cada celda de superficie, o de las de una parte | `part` (part) | `flipNormals part=Skin` |
| `removeIslands` | Eliminar piezas pequeñas desconectadas de una exploración bajo un umbral de diagonal, área o conteo de celdas | `connectivity` (enum: edge/point), `minDiagonal` (number), `minArea` (number), `minCells` (int), `relative` (bool), `dryRun` (bool) | `removeIslands minDiagonal=0.05 dryRun=true` |
| `offsetSurface` | Mover una superficie a lo largo de sus normales para que el plano de cada cara se desplace una distancia | `distance` (number, required), `smoothIterations` (int) | `offsetSurface distance=0.1` |
| `autoAlign` | Posar una exploración sobre su cara plana o eje cilíndrico mayor | `angleTolerance` (number), `subdivisions` (int), `rotateVectorData` (bool) | `autoAlign` |
| `deviation` | Desviación con signo de cada punto de exploración desde un archivo de referencia o primitiva ajustada, como el campo nodal DEVIATION | `path` (string), `primitive` (enum: plane/sphere/cylinder/cone/torus), `primitiveParams` (list), `tolerance` (number), `bins` (int), `maxNormalAngle` (number), `output` (string) | `deviation path=reference.stl tolerance=0.05` |
| `deviationRegions` | Agrupar celdas más allá de una tolerancia de un campo de desviación en SubModelParts de exceso / faltante | `tolerance` (number, required), `field` (string), `prefix` (string), `minArea` (number) | `deviationRegions tolerance=0.1` |
| `registerLandmarks` | Acuestar rígidamente puntos de referencia elegidos de esta malla sobre sus objetivos | `source` (list, required), `target` (list, required), `weights` (list) | `registerLandmarks source=0,0,0,1,0,0,0,1,0 target=1,0,0,2,0,0,1,1,0` |
| `denoiseSurface` | Remove surface noise keeping sharp features | `method` (enum: bilateral_normal), `normalIterations` (int), `vertexIterations` (int), `sigmaSpatial` (number), `sigmaNormal` (number), `fixBoundary` (bool), `guardFoldover` (bool) | `denoiseSurface normalIterations=5` |
| `smoothField` | Smooth a nodal field over a length | `variable` (string, required), `length` (number, required), `tolerance` (number), `maxIterations` (int), `output` (string) | `smoothField variable=PRESSURE length=0.1` |
| `deformFfd` | Morph with a control lattice | `moves` (string, required), `grid` (string), `degrees` (string), `part` (string), `onInversion` (string) | `deformFfd moves="1 0 0 0 0 0.1"` |
| `deformRbf` | Morph with radial basis functions | `movedParts` (string), `fixedParts` (string), `controls` (string), `kernel` (string), `radius` (number), `regularization` (number), `onInversion` (string) | `deformRbf controls="0 0 0 0 0 0.1\|1 1 1 0 0 0"` |
| `geodesicVoronoi` | Split a surface into geodesic regions | `seeds` (string, required), `createParts` (bool), `output` (string), `prefix` (string) | `geodesicVoronoi seeds="1 4"` |
| `fvmQuality` | Write finite-volume face quality fields | — | `fvmQuality` |
| `subdivideSurface` | Loop or Catmull-Clark subdivision of a surface | `scheme` (enum: loop/catmull_clark), `levels` (int), `creaseAngle` (number), `preserveBoundary` (bool) | `subdivideSurface levels=1` |
| `computeNormals` | Normales puntuales unitarias de una superficie como campo nodal | `weight` (enum: angle/area), `output` (string) | `computeNormals weight=area output=N` |
| `geodesicDistance` | Distancia geodésica sobre una superficie triangular desde nodos fuente o una parte | `sourceNodes` (ids), `sourcePart` (part), `timeFactor` (number), `tolerance` (number), `maxIterations` (int), `output` (string) | `geodesicDistance sourceNodes=1` |
| `laplacianEigenmodes` | Eigenmodos Laplace-Beltrami más bajos de una superficie triangular como campos nodales | `numModes` (int), `tolerance` (number), `maxIterations` (int), `output` (string) | `laplacianEigenmodes numModes=6` |
| `convertCoordinates` | Componentes cilíndricas / esféricas de campos nodales vectoriales y tensoriales | `arrays` (list, required), `system` (enum: cylindrical/spherical), `axis` (vec3), `origin` (vec3), `reference` (vec3), `inverse` (bool), `recordCoordinates` (bool) | `convertCoordinates arrays=VELOCITY system=cylindrical axis=0,0,1` |
| `prepareMetric` | Intersectar, normalizar, acotar y graduar campos de métrica para un adapt MMG | `arrays` (list, required), `output` (string), `targetVertices` (number), `norm` (number), `hmin` (number), `hmax` (number), `gradation` (number), `maxSweeps` (int) | `prepareMetric arrays=METRIC_H hmin=0.01 hmax=1` |
| `selectRegion` | Seleccionar celdas o puntos por caja, plano, esfera, datos, calidad, componente o un parche crecido en un SubModelPart | `name` (string, required), `kind` (enum: cell/point), `mode` (enum: all/any/centroid), `box` (json), `plane` (json), `sphere` (json), `where` (json), `quality` (json), `component` (int), `seed` (json), `featureAngle` (number), `normalTolerance` (number) | `selectRegion name=Top plane=[0,0,0,0,0,1] mode=centroid` |
| `projectToCad` | Mover nodos de superficie etiquetados CAD sobre el B-rep de un archivo .cad.json | `path` (string, required), `faceField` (string), `edgeField` (string), `maxDistance` (number), `trimSamples` (int), `movePart` (part), `pinPart` (part) | `projectToCad path=part.cad.json` |
| `shrinkwrap` | Proyectar nodos sobre una superficie objetivo (archivo, SubModelPart o piel) | `path` (string), `part` (part), `skin` (bool), `offset` (number), `blend` (number), `maxDistance` (number), `movePart` (part), `pinPart` (part), `normalWeight` (enum: angle/area), `recordDistance` (bool) | `shrinkwrap part=Wall` |
| `sobolevDeform` | Deformación suave de la malla desde un campo de desplazamiento | `variable` (field, required), `lengthScale` (number, required), `fixedPart` (part), `fixBoundary` (bool), `maxIterations` (int), `tolerance` (number) | `sobolevDeform variable=DISPLACEMENT lengthScale=0.1` |
| `surfaceRemesh` | Remallar una superficie en N cúmulos | `numClusters` (int), `metric` (enum: isotropic/quadric/anisotropic), `gradation` (number), `maxAnisotropy` (number), `preserveBoundary` (bool) | `surfaceRemesh numClusters=500` |
| `volumeMesh` | Generar una malla volumétrica tetraédrica desde una superficie | `cellSize` (number), `resolution` (string), `paddingRelative` (number), `warpFraction` (number), `maxTets` (int), `keepSurface` (bool) | `volumeMesh cellSize=0.1` |
| `optimizeVolume` | Voltear/reubicar para mejorar la calidad de tetraedros | `maxIterations` (int), `minImprovement` (number), `relocate` (bool), `flip` (bool), `preserveBoundary` (bool), `objective` (enum: energy/worst), `maxRingSize` (int) | `optimizeVolume objective=worst maxIterations=5` |
| `adaptVolume` | Adaptar tetraedros a un campo de tamaño graduado (colapsar/dividir/intercambiar/suavizar) | `hmin` (number), `hmax` (number), `hgrad` (number), `hausd` (number), `hausdRelative` (bool), `sizeArray` (field), `curvatureSizing` (bool), `featureAngle` (number), `cornerAngle` (number), `maxNormalDeviation` (number), `preserveBoundary` (bool), `preserveFeatures` (bool), `qualityMetric` (enum: min_dihedral/mean_ratio/amips), `qualityMin` (number), `maxIterations` (int), `targetMinDihedral` (number), `collapse` (bool), `split` (bool), `swap` (bool), `smooth` (bool), `boundarySizing` (enum: input/geometry) | `adaptVolume hmin=0.1 hmax=0.5 hgrad=1.3` |
| `adaptSurface` | Adaptar una superficie a un campo de tamaño graduado (colapsar/dividir/intercambiar/suavizar) | `hmin` (number), `hmax` (number), `hgrad` (number), `hausd` (number), `hausdRelative` (bool), `sizeArray` (field), `sizing` (enum: input/geometry), `minAngle` (number), `featureAngle` (number), `cornerAngle` (number), `maxNormalDeviation` (number), `preserveBoundary` (bool), `preserveFeatures` (bool), `maxIterations` (int), `collapse` (bool), `split` (bool), `swap` (bool), `smooth` (bool) | `adaptSurface hmin=0.1 hmax=0.5 hgrad=1.3` |
| `decimate` | Simplificar una superficie triangular o volumen tetraédrico por colapso de aristas, conservando ids, campos y partes supervivientes | `ratio` (number), `targetFaces` (int), `maxError` (number), `placement` (enum: optimal/midpoint/endpoint), `preserveBoundary` (bool), `preserveFeatures` (bool), `featureAngle` (number), `maxDeviation` (number), `coverage` (number), `maxFaces` (int), `frozenPart` (part), `mode` (enum: surface/volume) | `decimate ratio=0.5` |
| `remesh` | Remallado MMG (factor, hsiz, optimize, expr, aniso o wall) | `mode` (enum: factor/hsiz/optimize/expr/aniso/wall), `firstHeight` (number), `growth` (number), `tangentialSize` (number), `tangentialGrowth` (number), `maxAspect` (number), `factor` (number), `hsiz` (number), `sizeExpr` (string), `sizeParts` (json), `variable` (field), `method` (enum: green-gauss/least-squares), `distanceSurfacePath` (string), `distanceSurfacePart` (part), `distanceSurfaceSkin` (bool), `frozen` (json), `localSizes` (json), `hmin` (number), `hmax` (number), `hausd` (number), `hgrad` (number), `angleDetection` (number), `nosurf` (bool), `noinsert` (bool), `noswap` (bool), `nomove` (bool), `module` (enum: mmg3d/mmgs/mmg2d) | `remesh mode=factor factor=0.5` |
| `levelset` | División por level set MMG a lo largo de un isovalor de un campo nodal | `variable` (field, required), `isovalue` (number), `isosurf` (bool), `rmc` (number), `keepMaterials` (bool), `noSplit` (json), `baseRefs` (json), `hmin` (number), `hmax` (number), `hausd` (number), `hgrad` (number), `module` (enum: mmg3d/mmgs/mmg2d) | `levelset variable=SDF isovalue=0.1` |
| `mergeMesh` | Fusionar otros archivos de malla en este | `paths` (list, required), `weld` (bool), `tolerance` (number), `name` (string) | `mergeMesh paths=other.mdpa weld=true` |
| `mergePartitions` | Reassemble the other ranks of a distributed run into this mesh, by global ids | `paths` (list, required) | `mergePartitions paths=Fluid_1.mdpa,Fluid_2.mdpa` |
| `setElementRadius` | Fijar o escalar el RADIUS de elementos esfera | `value` (number, required), `mode` (enum: absolute/multiply, required), `target` (part) | `setElementRadius value=0.5 mode=absolute` |

### Historial

| Comando | Resumen | Parámetros | Ejemplo |
| --- | --- | --- | --- |
| `undo` | Deshacer la última operación | — | `undo` |
| `redo` | Rehacer la última operación deshecha | — | `redo` |
| `clear` | Limpiar todo el historial de operaciones | — | `clear` |
| `revert` | Revertir el historial a N operaciones aplicadas | `index` (int, required) | `revert 2` |
| `reapply` | Reaplicar las operaciones que un paso de línea temporal omitió | — | `reapply` |
| `saveOps` | Guardar las operaciones aplicadas como una receta JSON | — | `saveOps` |
| `loadOps` | Cargar y reproducir una receta JSON | — | `loadOps` |
| `cancel` | Cancelar la operación en curso | — | `cancel` |

### Vista

| Comando | Resumen | Parámetros | Ejemplo |
| --- | --- | --- | --- |
| `reset` | Encuadrar toda la malla | — | `reset` |
| `view` | Ajustar la cámara a una vista estándar | `name` (enum: right/left/top/bottom/front/back/iso, required) | `view top` |
| `layout` | Dividir la ventana gráfica en 1, 2 o 4 paneles | `id` (enum: 1x1/1x2/2x1/2x2, required) | `layout 1x2` |
| `wireframe` | Visualización alámbrica | `state` (enum: on/off) | `wireframe` |
| `edges` | Dibujar aristas de celda | `state` (enum: on/off) | `edges` |
| `grid` | Retícula de ejes del cubo | `state` (enum: on/off) | `grid` |
| `nodeIds`, `nodeids` | Etiquetas de ids de nodo | `state` (enum: on/off) | `nodeIds` |
| `elementIds`, `elementids` | Etiquetas de ids de elemento en los centroides de celda | `state` (enum: on/off) | `elementIds` |
| `conditionIds`, `conditionids` | Etiquetas de ids de condición en los centroides de celda | `state` (enum: on/off) | `conditionIds` |
| `lod` | Vista previa de superficie de nivel de detalle | `state` (enum: on/off) | `lod` |
| `editConstraints`, `mpc` | Crear e inspeccionar restricciones multipunto (MPC) | — | `editConstraints` |
| `constraintLinks` | Dibujar enlaces slave→master de las restricciones multipunto | `state` (enum: on/off) | `constraintLinks` |
| `flatParts` | Lista plana de SubModelParts en el esquema | `state` (enum: on/off) | `flatParts` |
| `ortho`, `parallelProjection` | Proyección paralela (ortográfica) | `state` (enum: on/off) | `ortho` |
| `pan` | Modo de desplazamiento para el botón izquierdo del ratón | `state` (enum: on/off) | `pan` |
| `clip` | Plano de recorte del panel enfocado | `state` (enum: on/off), `axis` (enum: x/y/z/free), `pos` (number), `normal` (vec3), `flip` (bool) | `clip on axis=x pos=0.5` |
| `labels` | Etiquetar nodos, elementos o conditions por id, id de Properties, SubModelPart o el campo activo | `target` (enum: node/element/condition), `source` (enum: id/propertyId/smp/field), `state` (enum: on/off) | `labels target=element source=id` |
| `mirror` | Espejo de solo vista de la malla sobre un plano alineado a ejes (nada se escribe) | `state` (enum: on/off), `axis` (enum: x/y/z), `side` (enum: min/max), `at` (number) | `mirror axis=x side=min` |
| `revolve` | Revolución de solo vista de un resultado axisimétrico 2D sobre el eje x o y (nada se escribe) | `state` (enum: on/off), `axis` (enum: x/y), `start` (number), `sweep` (number), `layers` (int) | `revolve axis=y sweep=360 layers=36` |
| `sector` | Repetición de solo vista de un sector de simetría cíclica sobre el eje x, y o z (nada se escribe) | `state` (enum: on/off), `axis` (enum: x/y/z), `copies` (int), `angle` (number) | `sector axis=z copies=6` |
| `mode` | Animación de forma modal: barrer un campo vectorial como scale · sin φ · mode (solo visualización) | `state` (enum: on/off), `vector` (string), `phase` (number), `frames` (int) | `mode on vector=DISPLACEMENT frames=24` |
| `viewTemplate` | Guardar la vista actual como plantilla nombrada, aplicar una a este resultado, o listarlas (archivos bajo .kratos/recipes/views) | `action` (enum: save/apply/list, required), `name` (string), `description` (string), `keepRanges` (bool), `overwrite` (bool) | `viewTemplate save Thermal` |
| `explode` | Vista explotada de solo vista: cada SubModelPart superior se aleja del centro del modelo (nada se escribe) | `state` (enum: on/off), `factor` (number), `axis` (enum: x/y/z) | `explode factor=1.5 axis=z` |
| `timeExtrude` | Extrusión espacio-temporal de solo vista de una serie planar: apilar fotogramas a lo largo de +z escalados por el tiempo físico (nada se escribe) | `state` (enum: on/off), `scale` (number), `stride` (int) | `timeExtrude scale=1` |
| `opacity` | Opacidad global del modelo (0..1) | `value` (number, required) | `opacity 0.6` |
| `theme` | Tema de escena por nombre | `name` (string, required) | `theme dark` |
| `find` | Localizar y resaltar una entidad por id | `type` (enum: Node/Element/Condition/Geometry, required), `id` (int, required) | `find Element 12` |
| `screenshot` | Guardar una captura de la ventana gráfica | — | `screenshot` |

### Paneles

| Comando | Resumen | Parámetros | Ejemplo |
| --- | --- | --- | --- |
| `quality` | Panel de calidad de malla | `state` (enum: on/off) | `quality` |
| `field` | Panel de visualización de campos | `state` (enum: on/off) | `field` |
| `inspect` | Modo Inspect de clic-para-sondear | `state` (enum: on/off) | `inspect` |
| `selection` | Panel de conjuntos de selección | `state` (enum: on/off) | `selection` |
| `plots` | Panel de gráficos científicos | `state` (enum: on/off) | `plots` |
| `plotField` | Graficar un histograma del campo mostrado en el panel Field | — | `plotField` |
| `meshSize` | Panel de tamaño de malla | `state` (enum: on/off) | `meshSize` |
| `spheres` | Panel de renderizado esfera/partícula | `state` (enum: on/off) | `spheres` |
| `beams` | Panel de renderizado de vigas | `state` (enum: on/off) | `beams` |
| `beamDesigner` | Design a beam section and inspect Timoshenko results | — | `beamDesigner` |
| `shells` | Panel de losa de secciones de lámina | `state` (enum: on/off) | `shells` |
| `axes` | Panel de ejes locales | `state` (enum: on/off) | `axes` |
| `normals` | Superposición de normales de cara | `state` (enum: on/off) | `normals` |
| `integrals` | Panel de integrales de campo | `state` (enum: on/off) | `integrals` |
| `streamlines` | Panel de streamlines | `state` (enum: on/off) | `streamlines` |
| `flowBalance` | Panel de balance de flujo de frontera | `state` (enum: on/off) | `flowBalance` |
| `modeAnimation` | Panel de animación de modos (barrido de forma modal y vistas complejas real/imaginaria) | `state` (enum: on/off) | `modeAnimation` |
| `crackIntensity` | Panel de intensidad de tensiones (K a lo largo del frente de una grieta insertada) | `state` (enum: on/off) | `crackIntensity` |
| `recoverFlux` | Panel de flujo recuperado (tracción desde reacciones nodales) | `state` (enum: on/off) | `recoverFlux` |
| `sectionResultant` | Panel de resultante de sección y linealización de tensiones | `state` (enum: on/off) | `sectionResultant` |
| `loadCombine` | Panel de combinaciones de casos de carga y envolventes | `state` (enum: on/off) | `loadCombine` |
| `aleQuality` | Panel de calidad de malla ALE (calidad por elemento de la malla deformada por fotograma) | `state` (enum: on/off) | `aleQuality` |
| `shapeHistory` | Panel de historial de forma (contorno de frontera sobre una corrida, coloreado por tiempo) | `state` (enum: on/off) | `shapeHistory` |
| `linkPreviews` | Vincular dos vistas previas | `state` (enum: on/off) | `linkPreviews` |
| `compareSplit` | Comparar una segunda malla en un panel dividido | `state` (enum: on/off) | `compareSplit` |
| `exportReport` | Inspector del informe de exportación | `state` (enum: on/off) | `exportReport` |
| `dataTable` | Tabla de datos de nodos/entidades | `state` (enum: on/off) | `dataTable` |
| `record` | Grabador de video/secuencia de fotogramas | `state` (enum: on/off) | `record` |
| `lighting` | Controles de iluminación | `state` (enum: on/off) | `lighting` |
| `shapeCut` | Panel de corte redondo o de caja (cilindro, esfera o caja, con el cilindro desenrollado) | `state` (enum: on/off) | `shapeCut` |
| `volume` | Vista de volumen de una retícula regular | `state` (enum: on/off) | `volume` |
| `propertiesEditor` | Editor de Properties | `state` (enum: on/off) | `propertiesEditor` |
| `bookmarks` | Marcadores de cámara | `state` (enum: on/off) | `bookmarks` |

### Archivos

| Comando | Resumen | Parámetros | Ejemplo |
| --- | --- | --- | --- |
| `open` | Abrir una malla (diálogo de archivo del host, o una ruta) | `file` (string) | `open meshes/a.vtu` |
| `save` | Guardar al formato fuente | — | `save` |
| `saveAs` | Save As (diálogo de archivo del host, o una ruta) | `to` (string), `overwrite` (bool) | `saveAs to=copy.vtu` |
| `reload` | Recargar desde disco y reproducir las operaciones | — | `reload` |
| `export` | Exportar a un formato (diálogo de guardado del host) | `format` (ext, required), `to` (string), `overwrite` (bool), `outputFormat` (string) | `export vtu to=out/a.vtu` |
| `exportPart` | Exportar un SubModelPart | `format` (ext, required), `path` (part, required), `to` (string), `overwrite` (bool) | `exportPart vtu Inlet to=inlet.vtu` |
| `exportSkin` | Exportar la piel de frontera | `format` (ext), `to` (string), `overwrite` (bool) | `exportSkin stl to=skin.stl` |
| `exportPartitions` | Exportar un archivo por partición | — | `exportPartitions` |
| `splitMesh` | Dividir en componentes/tipos/campos | — | `splitMesh` |
| `simplify` | Exportar una copia de superficie simplificada | — | `simplify` |
| `tessellateCurved` | Exportar una copia lineal de las celdas curvas | — | `tessellateCurved` |
| `sampleGrid` | Muestrear a una retícula / voxelización / volumen SDF | — | `sampleGrid` |
| `kernelOp` | Extruir, revolucionar, reflejar, capa límite, tetrahedralizar o comprobar la malla abierta (malla nueva) | — | `kernelOp` |
| `octreeMesh` | Escribir una malla volumétrica octree tetraédrica/hexaédrica de la superficie | — | `octreeMesh` |
| `cadSurface` | Triangular las caras del B-rep CAD abierto | — | `cadSurface` |
| `generateMesh` | Escribir una malla procedural (rectángulo, caja, esfera, …) | — | `generateMesh` |
| `exportTable` | Exportar la tabla de datos como CSV/XLSX | `format` (enum: .csv/.xlsx, required), `kind` (enum: Nodes/Elements/Conditions/Geometries, required), `membership` (bool), `submodelpart` (part), `nodeColumns` (bool) | `exportTable .csv Nodes` |
| `saveProblem` | Guardar el archivo de problema (.kratosproblem.zip) | `to` (string), `overwrite` (bool) | `saveProblem to=case.kratosproblem.zip` |
| `loadProblem` | Cargar un archivo de problema | `file` (string), `into` (string) | `loadProblem case.kratosproblem.zip into=unpacked` |

### Ayuda

| Comando | Resumen | Parámetros | Ejemplo |
| --- | --- | --- | --- |
| `help`, `?` | Mostrar el uso de un comando (o un resumen) | `command` (string) | `help translate` |
| `list` | Listar comandos (opcionalmente de una categoría) | `category` (string) | `list operation` |
<!-- END GENERATED: commands -->
