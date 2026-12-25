/**
 * The problemtype data model: a JSON-able declaration (rendered as sidebar
 * forms by the webview) plus host-only imperative hooks, normalized into a
 * ProblemtypeRuntime that the case generator consumes regardless of whether
 * the problemtype was authored in TypeScript (built-ins), workspace JS, or
 * Python (pyodide).
 *
 * Pure module: no vscode / DOM / vtk.js imports so it stays Node-testable.
 */

// Type-only, and `materialCatalog.ts` imports this file the same way: the
// snapshot shape is a data contract the catalog and the case file both speak.
import type { MaterialPresetSnapshot } from "./materialCatalog";

export type JsonValue = string | number | boolean | null | JsonValue[] | { [k: string]: JsonValue };
export type JsonObject = { [k: string]: JsonValue };

/**
 * Field kinds. The first six are scalar form inputs. The rest exist for
 * collections (see `CollectionSpec`) and the setups built on them:
 * - `ref`: the name of an entry of the collection `refCollection` (an
 *   objective naming a response). Stored as the entry's name string.
 * - `smp` / `smpList`: one / several SubModelPart paths (slash-separated, as the
 *   outline names them). Stored as a string / string array.
 * - `numberList` / `stringList`: a free-length list, typed as comma-separated text.
 * - `caseValue`: the ADDRESS of one numeric value elsewhere in the case (a
 *   section field, an assignment field, a material variable; see `caseAddress.ts`).
 *   Stored as the address string. Only valid inside a collection entry type.
 */
export type FieldType =
  | "number"
  | "int"
  | "string"
  | "bool"
  | "enum"
  | "vector3"
  | "ref"
  | "smp"
  | "smpList"
  | "numberList"
  | "stringList"
  | "caseValue";

/** One `visibleWhen` condition on another field of the same form. */
export interface VisibleRule {
  field: string;
  equals?: JsonValue;
  oneOf?: JsonValue[];
}

/**
 * A mesh field a declaration expects the OPEN MESH to carry (a nodal `DISTANCE`
 * for an embedded solver, say). Advisory by design: preflight reports it as a
 * warning and Generate neither writes nor refuses on it, because the field may
 * legitimately arrive another way (a file named in the form, a restart).
 */
export interface FieldRequirement {
  variable: string;
  /** 1 = scalar, 3 = vector. Any width when absent. */
  components?: 1 | 3;
  /** Association the field must live on. Any when absent. */
  kind?: import("../parser/types").FieldBlockKind;
  /** Overrides the default sentence in the finding. */
  message?: string;
}

/** A requirement that only applies while its form values satisfy `when` (all rules). */
export interface SectionFieldRequirement extends FieldRequirement {
  when?: VisibleRule | VisibleRule[];
}

export interface FieldSpec {
  id: string;
  label: string;
  type: FieldType;
  default?: JsonValue;
  /** Choices when type is "enum". */
  options?: { value: string; label?: string }[];
  /**
   * Show this field only when another field of the same form has a value:
   * `equals` for one value, `oneOf` for any of several (`equals` wins when both
   * are given). An array of rules means all of them must hold.
   */
  visibleWhen?: VisibleRule | VisibleRule[];
  /**
   * The unit this field's value is entered in, e.g. `"kg/m³"` or `"Pa·s"`.
   * Material presets convert into it (`materialCatalog.ts`); when it is absent
   * the unit is read from the label's brackets, then from a well-known Kratos
   * variable id, and a value whose unit cannot be established is never
   * converted — it is either an exact match or a refusal.
   */
  unit?: string;
  help?: string;
  /** vector3 whose empty component is `null`: that direction is left free. */
  freeable?: boolean;
  /**
   * Id of one of the owning section's `groups`: the field is drawn inside that
   * collapsible sub-group instead of loose at the top of the section. Purely
   * presentational — the saved value stays at `values[section][field]`, so
   * regrouping a field never invalidates an existing case file.
   */
  group?: string;
  /** Advisory bounds for number/int inputs (the form clamps nothing it cannot explain). */
  min?: number;
  max?: number;
  step?: number;
  /** Draw the field under the section's collapsed "Advanced" group. */
  advanced?: boolean;
  /**
   * The assignment's value may be a Kratos function of x, y, z, t (roadmap
   * item 56): a text that does not resolve against the case parameters is
   * passed through as a string the solver parses. Only the fields whose
   * process provably takes a function carry the flag; elsewhere a free
   * x/y/z/t symbol keeps item 27's unknown-symbol refusal.
   */
  temporal?: boolean;
  /**
   * The assignment's value may be a time table (`{"table": "t,v; …"}` pairs
   * text), written as Kratos' `{name: "csv_table", filename, …}` value object
   * beside a generated CSV. Only the nodal value processes accept one —
   * Kratos' by-direction and field processes take a constant or a function —
   * so the flag marks exactly those fields and the item's refusals name the
   * others.
   */
  table?: boolean;
  /**
   * A time table consumed by the SOLVER rather than a boundary process
   * (roadmap item 103: the structural dynamic solver's `time_step_table`).
   * Renders the same pairs grid, but `resolveStateTables` leaves the marker
   * alone — no CSV is generated and no `csv_table` process value is written;
   * the problemtype's generator parses it instead. Only meaningful together
   * with `table: true`.
   */
  solverTable?: boolean;
  /** For `type: "ref"`: the id of the collection whose entry names are the choices. */
  refCollection?: string;
}

/** A presentational sub-group of a section's fields (GiD's nested containers). */
export interface FieldGroupSpec {
  id: string;
  label: string;
  /** A toolbar icon id (`src/toolbarIcons.ts`); unknown ids draw no icon. */
  icon?: string;
  /** Start collapsed (default: expanded). */
  collapsed?: boolean;
}

export interface SectionSpec {
  id: string;
  label: string;
  fields: FieldSpec[];
  /** Optional collapsible sub-groups, in display order. */
  groups?: FieldGroupSpec[];
  /** A toolbar icon id drawn on the section header (default: the problemtype logo). */
  icon?: string;
  /** Mesh fields the section's current values need; see `FieldRequirement`. */
  requiresFields?: SectionFieldRequirement[];
}

/**
 * Which ProjectParameters `processes` list an assignment lands in. The three
 * GiD-standard lists are always emitted (possibly empty); a problemtype may
 * also target custom lists (e.g. ShallowWater's boundary_conditions_process_list).
 */
export type ProcessList =
  | "constraints_process_list"
  | "loads_process_list"
  | "list_other_processes"
  | (string & {});

/**
 * One formulation's block names, for `FormulationMeshNaming.names`:
 * - a string with `{dim}` / `{nodes}` is a template ("SpringDamperElement{dim}D",
 *   "Membrane{dim}D{nodes}N"); without them it is that exact name at every
 *   shape ("CableElement3D2N");
 * - an object lists the exact name per domain size → nodes per cell
 *   ({3: {3: "ShellThinElementCorotational3D3N", 4: "…"}}). A shape the table
 *   does not list is one the formulation has no element for, so adapting such
 *   a block is refused — renaming it would invent a type Kratos lacks.
 */
export type MeshNamingEntry = string | { [dim: number]: { [nodes: number]: string } };

/**
 * Mesh names picked by a form field: the value of `field` (an enum of element
 * formulations, say) selects the entry under `names`. A value without an entry
 * keeps the legacy meaning — the value itself is a base name.
 */
export interface FormulationMeshNaming {
  field: string;
  names: { [value: string]: MeshNamingEntry };
}

/**
 * Expected mdpa block naming for the solver: per-kind target base name; the
 * final block name is `${base}${domainSize}D${nodesPerCell}N`. A plain string
 * applies to both domain sizes; the object form differs per size. Strings may
 * be "$field:<id>" (resolved against the flattened form values), letting e.g.
 * the structural formulation pick SmallDisplacementElement vs
 * TotalLagrangianElement. The `FormulationMeshNaming` form adds a per-value
 * table for formulations whose names no single base can describe.
 */
export interface MeshNamingSpec {
  elements?: string | { 2?: string; 3?: string } | FormulationMeshNaming;
  conditions?: string | { 2?: string; 3?: string } | FormulationMeshNaming;
}

/**
 * One block kind's resolved naming for a case (see `resolveMeshNaming`).
 * Exactly one of the three name sources is set:
 * - `base`: every shape is named `${base}${dim}D${nodes}N`;
 * - `template`: `{dim}`/`{nodes}` substituted per shape (verbatim without them);
 * - `shapes`: the only names the formulation has, keyed "3D4N" (the GiD
 *   convention) — a shape missing from the map has no name at all.
 * `source` is the field value (or base) the names came from, for messages.
 */
export interface ResolvedMeshKind {
  base?: string;
  template?: string;
  shapes?: { [shape: string]: string };
  source?: string;
}

/** The resolved meshNaming of a case, one entry per block kind (see `resolveMeshNaming`). */
export interface ResolvedMeshNaming {
  elements?: ResolvedMeshKind;
  conditions?: ResolvedMeshKind;
}

/** Hint for the SubModelPart picker; purely advisory in v1. */
export type ConditionTarget = "nodes" | "surface" | "volume" | "any";

/**
 * Which GiD-style tree branch a condition is listed under: the Conditions card
 * groups its picker and its applied rows by this. When a condition does not
 * say, `conditionCategory()` (layout.ts) derives it from the process list.
 */
export type ConditionCategory = "initial" | "constraints" | "loads" | "other";

/** The catalog's grouping of problemtypes in the dropdown. */
export type ProblemtypeFamily =
  | "solid"
  | "fluid"
  | "thermal"
  | "coupled"
  | "particles"
  | "reduced"
  | "optimization"
  | "workflow";

/**
 * One kind of entry a collection accepts: an optimization response may be a
 * mass or a strain energy, each with its own settings.
 */
export interface CollectionEntryTypeSpec {
  id: string;
  label: string;
  /** A toolbar icon id; unknown ids draw no icon. */
  icon?: string;
  help?: string;
  /** The entry's own settings. Ids are unique within the entry type. */
  fields: FieldSpec[];
  /**
   * The entry applies to SubModelParts (a control's design region). Absent
   * means the entry takes no parts. `min` defaults to 0, `max` to unlimited.
   */
  parts?: { label: string; target: ConditionTarget; min?: number; max?: number };
}

/** A default entry seeded into a fresh case (parts are never seeded: a default cannot know the mesh). */
export interface CollectionDefault {
  name: string;
  type: string;
  values?: Record<string, JsonValue>;
}

/**
 * A repeatable list of NAMED entries, each of one of several types. This is the
 * shape optimization setups (responses, controls, constraints) and ROM
 * parameter spaces have, and that sections and conditions cannot express: the
 * entries are referred to by name from elsewhere (`FieldSpec.refCollection`).
 */
export interface CollectionSpec {
  id: string;
  label: string;
  icon?: string;
  help?: string;
  entryTypes: CollectionEntryTypeSpec[];
  /** Fewest / most entries Generate accepts. */
  min?: number;
  max?: number;
  defaults?: CollectionDefault[];
}

/** One entry of a collection as the case stores it. */
export interface CollectionEntry {
  /** Unique within the collection; a valid identifier (`isValidEntryName`). */
  name: string;
  /** One of the collection's `entryTypes` ids. */
  type: string;
  /** Slash-separated SubModelPart paths. */
  parts: string[];
  values: Record<string, JsonValue>;
}

/** A collection entry as hooks see it: defaults merged in, parts also dotted. */
export interface ResolvedCollectionEntry extends CollectionEntry {
  /** `parts` as Kratos dotted model-part names under the root model part. */
  modelParts: string[];
}

export interface ConditionSpec {
  id: string;
  label: string;
  list: ProcessList;
  target: ConditionTarget;
  fields: FieldSpec[];
  /**
   * Declarative process entry `{ python_module, kratos_module, process_name, Parameters }`.
   * String leaves equal to "$path" (dotted model-part name of the assigned
   * SubModelPart), "$root" (the root model-part name) or "$field:<id>" (the
   * assignment's value for that field, any JSON type) are resolved by the core.
   * Imperative override: hooks.buildProcess.
   */
  processTemplate: JsonObject;
  help?: string;
  /** Tree branch (see `ConditionCategory`); derived from `list` when absent. */
  category?: ConditionCategory;
  /** A toolbar icon id drawn on the condition's rows; unknown ids draw none. */
  icon?: string;
  /**
   * The assignment only MARKS a SubModelPart (an FSI interface, say) for the
   * solver settings the problemtype's hooks derive: it is listed and validated
   * like any condition but emits no process entry.
   */
  noProcess?: boolean;
  /** Mesh fields every assignment of this condition expects; see `FieldRequirement`. */
  requiresFields?: FieldRequirement[];
  /**
   * Load emission: assigning the condition synthesizes the Kratos conditions
   * the load needs from the part's own entities into a sibling SubModelPart
   * (`<part name><sibling>` under the same parent), and the process targets
   * the sibling. Point and moment loads re-emit the part's nodes as one-node
   * conditions; a moving load re-emits its line entities as
   * `MovingLoadCondition`s. Meshes that already carry the conditions need no
   * emission, but targeting the sibling is unconditional, so the documents
   * never depend on what the mesh happened to contain.
   */
  emit?: ConditionEmitSpec;
}

/**
 * How one load condition's Kratos conditions are synthesized (see
 * `emitLoadConditions`): the sibling suffix, which part entities become
 * conditions, and which condition family they become.
 */
export interface ConditionEmitSpec {
  /** Suffix of the sibling part (`Support` + `"PointLoad"`). */
  sibling: string;
  /** The part entities re-emitted as conditions: its nodes, or its line entities. */
  source: "nodes" | "lines";
  /** Which Kratos condition family to emit. */
  family: "point" | "moment" | "moving";
  /**
   * Values field holding the element formulation (default none). A value
   * starting with `"Axisym"` selects `axisymmetricPoint` for the 2D point
   * family; coupled problemtypes prefix it when they prefix their fields.
   */
  formulationField?: string;
  /** 2D point-load name for axisymmetric formulations (`AxisymPointLoadCondition2D1N`). */
  axisymmetricPoint?: string;
  /**
   * Base name of the emitted 1N conditions (`PointLoadCondition`): the
   * imaginary point load emits `ImaginaryPointLoadCondition` blocks instead.
   */
  pointName?: string;
}

/**
 * One physics domain of a coupled problemtype (GiD's FSI / CHT apps write one
 * mesh and one materials file per physics, plus ONE ProjectParameters; a
 * `sharedMesh` problemtype — roadmap item 68 — writes one mesh for all
 * domains instead). Each domain owns some conditions and some material laws;
 * Generate slices the source mesh by the SubModelParts assigned in the domain
 * and writes `<stem>_<mdpaSuffix>.mdpa` for it (the shared case mesh when
 * `sharedMesh` is set, where the suffix names no file).
 */
export interface DomainSpec {
  id: string;
  label: string;
  /** Root model part of this domain's mesh, e.g. "FluidModelPart". */
  modelPartName: string;
  /** The domain's mesh file is `<stem>_<mdpaSuffix>.mdpa`. */
  mdpaSuffix: string;
  /** Materials file of this domain; omit for a domain without materials. */
  materialsFileName?: string;
  /** The Parts-style condition whose assignments name this domain's computing parts. */
  partsCondition: string;
  /** Every condition this domain owns (its parts condition included). */
  conditionIds: string[];
  /** Conditions that need at least one assignment; Generate refuses without. */
  required?: { conditionId: string; message: string }[];
  /** Mesh block naming expected by this domain's solver. */
  meshNaming?: MeshNamingSpec;
  /**
   * Load interface of a coupled problemtype (only CoSimulation, today): the
   * assigned SubModelPart of `conditionId` stays the coupling destination,
   * while one 1-node point condition per interface node is emitted into a
   * sibling SubModelPart, so a transferred POINT_LOAD is assembled (the
   * interface face itself carries a surface condition reading PRESSURE /
   * SURFACE_LOAD). See `interfacePointLoad.ts` for why the sibling must not be
   * the interface part itself.
   */
  pointLoadInterface?: { conditionId: string };
}

export interface MaterialLawSpec {
  id: string;
  /** Kratos constitutive-law name; empty string omits the constitutive_law block. */
  name: string;
  variables: FieldSpec[];
  /** Restrict the law to one domain size (e.g. plane-strain laws). */
  domainSize?: 2 | 3;
  /** The `DomainSpec` this law belongs to (coupled problemtypes only). */
  domain?: string;
  /**
   * Kratos application the law's name (or the factory it configures) comes
   * from — `ConstitutiveLawsApplication` for the CLApp factories. A materials
   * file carries no module path, so the document scan cannot see it: Generate
   * requires the application of every law an assignment actually uses.
   */
  application?: string;
  /**
   * Materials-form heading the law is listed under (the picker's `<optgroup>`).
   * Laws without one are listed first, in declaration order.
   */
  group?: string;
  /**
   * Extra keys of the generated `constitutive_law` block, written as they are:
   * the ConstitutiveLawsApplication factories' settings (`law_type`,
   * `yield_surface`, `plastic_potential`). `name` stays the law's own name.
   */
  parameters?: JsonObject;
  /**
   * Offer the law only while the case values satisfy these rules (an element
   * formulation or solver whose constitutive law set this law belongs to). The
   * form hides it; Generate refuses an assignment that still names it, so the
   * laws never silently change meaning when the setup does.
   */
  when?: VisibleRule | VisibleRule[];
  /**
   * Property tables the law reads (e.g. a temperature–viscosity table): each
   * names the generated `Tables` entry and the law variable holding the
   * `input,output; …` pairs text. Table variables are not written to
   * `Variables` — Kratos would reject the unknown variable.
   */
  tables?: { id: string; inputVariable: string; outputVariable: string; dataField: string }[];
  /**
   * Laminate law (roadmap item 96): the named field holds the ply table
   * (`thickness,angle,E1,E2,nu12,G12; …`); Generate computes the layer
   * vectors and per-ply sub-properties the composite law reads.
   */
  laminate?: { pliesField: string };
}

export interface OutputSpec {
  /** Default nodal_solution_step_data_variables for vtk_output. */
  nodalDefaults: string[];
  /** Default gauss_point_variables_extrapolated_to_nodes. */
  gaussDefaults?: string[];
}

export interface ProblemtypeDeclaration {
  id: string;
  name: string;
  description?: string;
  /**
   * Optional logo: the id of a toolbar icon (src/toolbarIcons.ts) shown on the
   * problemtype's forms — e.g. "ptStructural". Unknown ids fall back to the
   * generic "problemtype" glyph, so user problemtypes may name any built-in icon.
   */
  icon?: string;
  /** Catalog grouping (`<optgroup>`); absent entries are listed under "Other". */
  family?: ProblemtypeFamily;
  /**
   * Optional alternate editor for this problemtype. The default (undefined)
   * renders the declarative sidebar forms. `"flowgraph"` instead embeds the
   * Kratos Flowgraph node editor in a split pane (the sidebar forms are hidden);
   * see webview/flowgraphPane.ts + src/flowgraphController.ts.
   */
  view?: "flowgraph";
  /** e.g. "KratosMultiphysics.StructuralMechanicsApplication.structural_mechanics_analysis" */
  analysisStage: string;
  /** Root model part, e.g. "Structure" | "FluidModelPart" | "ThermalModelPart". */
  modelPartName: string;
  /** e.g. "StructuralMaterials.json" */
  materialsFileName: string;
  /**
   * The solver's primary document, written next to the mesh. Absent means
   * "ProjectParameters.json", which every single-physics problemtype uses; a
   * problemtype whose primary document has another shape (a CoSimulation config)
   * names its own.
   */
  primaryDocumentName?: string;
  /** The driver script the run launches. Absent means "MainKratos.py". */
  driverScriptName?: string;
  /**
   * Every solver JSON document this problemtype writes, primary first,
   * excluding the materials files and the driver (roadmap item 80). The
   * Additional settings card offers one box per document, and a case may only
   * patch these names. Absent means just the primary document.
   */
  solverDocuments?: string[];
  /**
   * Which shipped driver a problemtype without a `mainScript` hook gets:
   * `"standard"` (MainKratos.py with the cooperative stop, the default), `"fsi"`
   * (FsiAnalysis, recording coupling iterations) or `"cosim"`
   * (CoSimulationAnalysis reading `primaryDocumentName`, recording coupling
   * iterations). Plain data, so a Python or JS problemtype can name the same
   * driver text the built-in uses.
   */
  driverTemplate?: DriverTemplate;
  /**
   * Kratos applications the case needs beyond what the generator can see: the
   * analysis stage's application and every application named in the generated
   * documents (`kratos_module`, `"LinearSolversApplication.sparse_lu"`…) are
   * found automatically. An entry may carry a `when` rule over the section
   * values (MeshMovingApplication only when ALE is on). The driver checks the
   * union before running and the run path probes it before launching.
   */
  applications?: RequiredApplication[];
  /**
   * Plain Python modules the case needs beyond Kratos applications (roadmap
   * item 77: TensorFlow for ANN ROM training), with the same optional `when`
   * rules. They ride to GeneratedCase.pythonModules, the preparation record,
   * and the launch probe, which reports them by name like missing applications.
   */
  pythonDependencies?: RequiredApplication[];
  domainSizes: (2 | 3)[];
  /** Problem-data + solver-settings forms. Field ids must be unique across sections. */
  sections: SectionSpec[];
  conditions: ConditionSpec[];
  materialLaws: MaterialLawSpec[];
  /**
   * Id of the "Parts / body" pseudo-condition: its assignments name the domain
   * SubModelParts (drives materials and e.g. the fluid volume_model_part_name)
   * and emit no process entry.
   */
  partsCondition?: string;
  /**
   * Physics domains of a coupled problemtype. When present, every domain has its
   * own parts condition, mesh file and materials file (unless `sharedMesh`
   * below), and the generator builds each condition's process against its
   * domain's model part (`$path` resolves to the domain's `modelPartName`).
   * `partsCondition` is then only the first domain's, kept for callers that
   * know one domain.
   */
  domains?: DomainSpec[];
  /**
   * The domains share ONE mesh file instead of sliced per-domain files
   * (roadmap item 68: the thermo-mechanical solver imports one mdpa into the
   * structural model part and clones it into the thermal one on shared
   * nodes). Each domain keeps its own model part, conditions and materials
   * file, and both domains' contexts carry the same `mdpaStem`; the single
   * mesh is adapted/emitted once under the top-level `meshNaming`. Requires
   * at least two domains.
   */
  sharedMesh?: boolean;
  /**
   * Coupling interfaces of a coupled problemtype: pairs of `noProcess`
   * conditions, one per domain (fluid side, structure side). Generate pairs
   * their assignments by order and refuses a count mismatch, a side without
   * boundary cells of the right dimension, or a pair that does not overlap.
   */
  couplingInterfaces?: CouplingInterfaceSpec[];
  /**
   * Extra mesh files the solver reads beside the main one (roadmap item 69:
   * the DEM stage reads `<problem_name>DEM.mdpa`, `<problem_name>DEM_FEM_boundary.mdpa`
   * and friends). Generate slices the parts assigned to `conditionIds` into
   * `<stem><tag>.mdpa`; a file whose conditions have no assignment is skipped
   * (the DEM stage treats a missing file as "not found. Continuing.").
   */
  splitMeshFiles?: SplitMeshFileSpec[];
  /**
   * Nodal scalar fields whose sign the solver reads the other way round: when the
   * rule holds, the case mesh is written with the field negated (the user's file is
   * never touched). Embedded Fluid uses it for DISTANCE.
   */
  caseMeshNegate?: { variable: string; when?: VisibleRule | VisibleRule[] }[];
  /** Write the case mesh with boundary Conditions ordered like their element's edge or face. */
  caseMeshOrientBoundary?: boolean;
  /** Repeatable named-entry lists (see `CollectionSpec`), drawn as the "Setup" stage. */
  collections?: CollectionSpec[];
  /**
   * The element/condition block names this solver expects in the mdpa. When
   * set, Generate writes an adapted `<stem>_case.mdpa` copy whenever the
   * mesh's names differ and points input_filename at it.
   */
  meshNaming?: MeshNamingSpec;
  output: OutputSpec;
}

/**
 * One split mesh file of a problemtype whose solver reads several `.mdpa`
 * inputs derived from one problem name (roadmap item 69, DEM). The parts are
 * sliced from the assignments of `conditionIds`; `blockNames` renames the
 * slice's blocks by shape key ("3D1N", "3D3N"), and with
 * `flipElementsToConditions` the slice's element blocks become conditions
 * (a DEM wall's surface cells are read as `RigidFace*` conditions).
 */
export interface SplitMeshFileSpec {
  id: string;
  label: string;
  /** File tag appended to the case stem: the file is `<stem><tag>.mdpa`. */
  tag: string;
  /** Condition ids whose assignments name the parts sliced into this file. */
  conditionIds: string[];
  /** Exact solver block name per shape key, per block kind. */
  blockNames?: { elements?: { [shape: string]: string }; conditions?: { [shape: string]: string } };
  /** Emit the slice's element blocks as conditions (DEM FEM walls). */
  flipElementsToConditions?: boolean;
  /**
   * Drop blocks whose shape has no declared name instead of refusing, and
   * prune the slice to the nodes/entities that remain (DEM particles: the
   * seeded spheres sit in the part beside the background volume cells they
   * were seeded into, and only the spheres belong in the file).
   */
  dropUnnamedBlocks?: boolean;
  /**
   * Derive a Nodal `RADIUS` field from an Elemental one (DEM spheres: the
   * seeded mesh carries the radius per element, the DEM reader wants it per
   * node). An existing Nodal `RADIUS` is kept; neither present refuses.
   */
  nodalRadiusFromElemental?: boolean;
  /**
   * `SubModelPartData` rows stamped onto each sliced part from its assignment
   * (roadmap item 69, DEM inlets): one row per line, resolved per part.
   */
  smpData?: SplitMeshSmpDataLine[];
  /**
   * Keep the parts' listed nodes even when no block references them (DEM
   * inlets: an injector is a bare node with data and no elements).
   */
  keepListedNodes?: boolean;
}

/**
 * One `SubModelPartData` row a split file stamps onto each of its parts
 * (roadmap item 69, DEM inlets). The value comes from the part's assignment
 * field (`field`, falling back to the field's declared default) or from the
 * literal `value` / `valueByDim` (per-dimension, e.g. element types); the
 * literal `"$partName"` resolves to the part's own leaf name (IDENTIFIER).
 */
export interface SplitMeshSmpDataLine {
  key: string;
  field?: string;
  value?: JsonValue;
  valueByDim?: { 2?: JsonValue; 3?: JsonValue };
  /**
   * Emit this line only while the assignment's `when.field` value (field
   * default when unset) is non-empty (`notEmpty`) or equals `equals`. Lines
   * sharing a key are tried in order and the first emitted wins, so a
   * conditional line can shadow a default for the same key (DEM inlet
   * clusters: `ELEMENT_TYPE` is `Cluster3D` only while a shape is set).
   */
  when?: { field: string; notEmpty?: boolean; equals?: JsonValue };
  /** Appended to the resolved string value (e.g. a shape id plus ".clu"). */
  suffix?: string;
  /**
   * How a non-string value is spelled: `bool01` (true→1, false→0),
   * `vector3bracket` (`[3] (x, y, z)`); default `raw` (booleans still 1/0,
   * arrays still bracketed — the DEM reader's spelling).
   */
  format?: "raw" | "bool01" | "vector3bracket" | "basename";
}

/** One coupling interface: the label refusals use and its two side conditions. */
export interface CouplingInterfaceSpec {
  label: string;
  sides: [string, string];
}

/** A required Kratos application, optionally only when a rule over the values holds. */
/** The shipped drivers a declaration can name (see `ProblemtypeDeclaration.driverTemplate`). */
export type DriverTemplate = "standard" | "fsi" | "cosim";

export type RequiredApplication = string | { application: string; when?: VisibleRule | VisibleRule[] };

/** One condition applied to one SubModelPart with its parameter values. */
export interface Assignment {
  conditionId: string;
  /** Slash-separated SubModelPart path as used by the outline tree. */
  smpPath: string;
  values: Record<string, JsonValue>;
  /** Where the `direction` value was read from: the assigned part's normal or
   * edge, and the vector written then (a later hand edit differs from it). */
  directionFrom?: { kind: "normal" | "edge"; vector: number[]; reversed?: true };
  /** Present only when switched off; an assignment without it is on. */
  enabled?: false;
}

export interface MaterialAssignment {
  smpPath: string;
  lawId: string;
  values: Record<string, JsonValue>;
  /**
   * The catalog row this material was filled from, snapshotted: `values` are
   * the RESOLVED numbers (units converted, kinematic viscosity derived), so a
   * case keeps working — and keeps saying where it got them — after the library
   * entry is edited or deleted. Absent on a material typed by hand, and on
   * every case written before the catalog existed.
   */
  preset?: MaterialPresetSnapshot;
}

export interface OutputState {
  format: "ascii" | "binary";
  controlType: "step" | "time";
  interval: number;
  nodalVariables: string[];
  /** Kratos `gauss_point_variables_in_elements` written to `vtk_output` as unsmoothed CellData (roadmap item 47). */
  gaussInElements?: string[];
  /**
   * Extensions (`".xdmf"`, `".exo"`, …) the finished run's `vtk_output` frames are
   * also converted to through meshio++. Absent or empty means no conversion.
   */
  exportFormats?: string[];
  /** Folder for the converted files, relative to the case folder (default `converted`). */
  exportFolder?: string;
}

/**
 * Restart options (roadmap item 29). `save` makes the run write Kratos restart
 * files; `from` starts it from another run's restart. `inputFilename` is the
 * previous run's restart stem relative to the new case folder, filled by
 * `resolveRestartSource` (restartFile.ts) — a state that names `from` without it
 * is refused at generation rather than guessed.
 */
export interface RestartState {
  save?: { frequency: number; controlType: "step" | "time"; keep?: number };
  from?: { runDirectory: string; label?: number; inputFilename?: string };
}

/**
 * One contact pair of the structural problemtype (roadmap item 55). The slave
 * side carries (or is) the interface the formulation ties to; the master side
 * is what it presses against. Settings the user leaves unset are not written —
 * Kratos' contact processes `ValidateAndAssignDefaults` the rest, so the
 * generated document stays small and stays valid across Kratos versions.
 */
export interface ContactPairState {
  /** Slave side: a SubModelPart path (its dotted name enters `contact_model_part`). */
  slave: string;
  /** Master side: a SubModelPart path (its dotted name enters `assume_master_slave`). */
  master: string;
  /** The formulation Kratos' ContactStructuralMechanicsApplication offers. */
  formulation: "tie" | "frictionless" | "frictional" | "penalty";
  /** Coulomb coefficient of a frictional pair (ALM or penalty); unset = 0. */
  frictionCoefficient?: number;
  /** The variable a mesh-tying pair ties (default DISPLACEMENT, Kratos' own default). */
  tieVariable?: string;
  /** Static condensation of the tying constraints (`consider_static_condensation`). */
  staticCondensation?: boolean;
  /** Contact search radius factor (`search_parameters.search_factor`); unset = Kratos' 3.5. */
  searchFactor?: number;
}

/** Contact authoring (roadmap item 55). Absent = no contact. */
export interface ContactState {
  /** 1–10 pairs: Kratos' contact processes index them "0".."9". */
  pairs: ContactPairState[];
}

/**
 * One stage of a multi-stage analysis (roadmap item 57). The stages share the
 * mesh, the materials and the SubModelPart assignments; a stage owns what
 * differs — the analysis (solver/analysis type), its time span, which
 * conditions are active in it, and its output cadence. Absent fields inherit
 * the case's. The generated project runs the stages through Kratos'
 * `SequentialOrchestrator` on one shared Model.
 */
export interface StageState {
  /** The stage's name in the project file; default `stage_<n>`, slugified. */
  label?: string;
  /**
   * The solver this stage uses: absent = the case's. Structural static/dynamic,
   * convection-diffusion transient/stationary, fluid the solver strategy
   * (see `stageChoices` in multistage.ts).
   */
  solverType?: string;
  /** Linearity of this stage (the fluid's time scheme): absent = the case's. */
  analysisType?: string;
  /** This stage's time span; absent = 0 / the case's end. */
  startTime?: number;
  endTime?: number;
  /**
   * The condition ids active in this stage; absent = every assignment is
   * active. The Parts pseudo-condition is always active: it marks the
   * computing domain, it emits no process.
   */
  activeConditions?: string[];
  /** This stage's output cadence; absent = the case's output settings. */
  output?: { controlType: "step" | "time"; interval: number };
}

/** MPI variant of the case (roadmap item 32). Absent = OpenMP. */
export interface ParallelState {
  type: "mpi";
  /** Read the mdpa on every rank and partition it in memory (Kratos `partition_in_memory`). */
  partitionInMemory?: boolean;
  /**
   * The distributed linear solver for every serial choice: `amgcl` (default; keeps
   * a Krylov method), `amesos` (Trilinos direct, Klu) or `multi_level` (ML).
   */
  solver?: "amgcl" | "amesos" | "multi_level";
}

/** The user's whole case setup — persisted as `<stem>.kratoscase.json`. */
export interface CaseState {
  /** Restart saving / starting from another run (roadmap item 29). */
  restart?: RestartState;
  /** MPI/Trilinos variant (roadmap item 32). */
  parallel?: ParallelState;
  /** Structural contact pairs (roadmap item 55). */
  contact?: ContactState;
  /** Ordered stages of a multi-stage analysis (roadmap item 57). */
  stages?: StageState[];
  /** Pickle each stage's state between stages (the orchestrator's own checkpointing) for resuming an interrupted run. */
  stageCheckpoints?: boolean;
  /** Optional explicit Kratos output-process settings, preserved by headless workflows. */
  outputProcesses?: JsonObject;
  /**
   * Additional solver settings (roadmap item 80): document name → raw JSON
   * text, merged last into that document with RFC 7386 JSON Merge Patch rules.
   * Kept as text so a half-typed value survives; empty entries are dropped.
   */
  additionalSettings?: Record<string, string>;
  version: 1;
  problemtypeId: string;
  /** sectionId → fieldId → value. */
  values: Record<string, Record<string, JsonValue>>;
  assignments: Assignment[];
  materials: MaterialAssignment[];
  output: OutputState;
  /** collectionId → entries, for a problemtype that declares `collections`. */
  collections?: Record<string, CollectionEntry[]>;
  /**
   * Case parameters (`name = expression`), usable by name in any numeric field
   * (roadmap item 27). A numeric field may hold an expression string such as
   * `10[mm]` or `2*L`; generated documents only ever contain resolved numbers.
   */
  parameters?: { name: string; expr: string }[];
}

/**
 * Plain-data context handed to every hook. Deliberately JSON-able (no model,
 * no functions) so the exact same object can cross into a node:vm sandbox or a
 * pyodide interpreter.
 */
export interface GenContext {
  /** mdpa file name without extension — model_import_settings.input_filename. */
  mdpaStem: string;
  domainSize: 2 | 3;
  modelPartName: string;
  materialsFileName: string;
  /** All section field values flattened (defaults merged in). */
  values: Record<string, JsonValue>;
  assignments: Assignment[];
  materials: MaterialAssignment[];
  /** Dotted model-part names of the Parts pseudo-condition assignments. */
  partsModelParts: string[];
  /** Dotted model-part names of every non-Parts assignment. */
  skinModelParts: string[];
  /** Slash-separated SubModelPart paths available in the mesh. */
  subModelParts: string[];
  /**
   * The case's output settings (format, control, nodal variables). A composed
   * problemtype that writes its own participant documents passes them on, so each
   * document keeps the case's output choice. Absent on a context built by hand.
   */
  output?: CaseState["output"];
  /**
   * Per-domain contexts of a coupled problemtype, keyed by `DomainSpec.id`: the
   * domain's own model part, mesh stem, materials file and assignment lists.
   * Absent for a single-physics problemtype.
   */
  domains?: Record<string, DomainContext>;
  /** collectionId → entries with defaults merged in; `{}` when none are declared. */
  collections?: Record<string, ResolvedCollectionEntry[]>;
  /**
   * SubModelPart path → undeformed length/area/volume of its cells, present only
   * when an assignment asks for a total force (roadmap item 42).
   */
  partMeasures?: Record<string, import("../parser/partMeasures").Measure | null>;
  /** Condition centres and areas of the faces that carry a remote load. */
  remoteFaces?: Record<string, import("./remoteLoad").FaceQuadrature>;
  /** Mixed-variable LinearMasterSlaveConstraint rows to recreate at runtime (Kratos MDPA reader quirk). */
  constraintRepair?: import("./constraintsDriver").ConstraintRepairBlock[];
}

/** A `GenContext` narrowed to one physics domain (no nesting). */
export type DomainContext = Omit<GenContext, "domains">;

/** Host-only imperative hooks; never serialized, may be async (pyodide). */
export interface ProblemtypeHooks {
  /** Builds solver_settings (model_import/material_import blocks included). */
  solverSettings(values: Record<string, JsonValue>, ctx: GenContext): JsonObject | Promise<JsonObject>;
  /**
   * Overrides the default template resolution for a single assignment.
   * Return undefined/null to fall back to the declarative processTemplate.
   */
  buildProcess?(
    cond: ConditionSpec,
    a: Assignment,
    ctx: GenContext
  ): JsonObject | undefined | null | Promise<JsonObject | undefined | null>;
  /** Last-chance mutation of the assembled ProjectParameters document. */
  postProcess?(projectParameters: JsonObject, ctx: GenContext): JsonObject | Promise<JsonObject>;
  /**
   * Augments one assignment's material `Variables` object with properties the
   * law schema does not declare (solver-read properties such as the modal
   * harmonic strategy's RAYLEIGH_ALPHA/BETA and SYSTEM_DAMPING_RATIO, which
   * it reads from the model part's Properties, not the solver settings).
   */
  materialProperties?(ctx: GenContext | DomainContext, assignment: MaterialAssignment, variables: Record<string, JsonValue>): void;
  /**
   * Replaces the materials document `buildMaterials` would write (roadmap
   * item 69: the DEM materials schema — deduplicated materials, pair
   * relations and an assignation table — is not the per-SubModelPart
   * properties shape). Throwing refuses Generate with the message; the
   * returned document is written under `materialsFileName` and hashed into
   * the preparation record like any other.
   */
  materialsDocument?(ctx: GenContext, warnings?: string[]): JsonObject | Promise<JsonObject>;
  /** Replaces the default MainKratos.py text. */
  mainScript?(ctx: GenContext): string | Promise<string>;
  /**
   * Extra files written next to the case (e.g. a second materials file). The
   * already-built materials document is passed so a file can be derived from it.
   */
  extraFiles?(
    ctx: GenContext,
    materials: JsonObject
  ): { name: string; content: string }[] | Promise<{ name: string; content: string }[]>;
  /**
   * Problems that make the case ungeneratable (a coupling interface with no
   * counterpart…), returned as messages naming what to fix. Generate refuses on
   * any; `case_validate` lists them. Return an empty array when the case is fine.
   */
  validate?(ctx: GenContext): string[] | Promise<string[]>;
}

export type ProblemtypeSource = "builtin" | "js" | "py";

/** What the generator consumes, whatever the authoring language. */
export interface ProblemtypeRuntime {
  decl: ProblemtypeDeclaration;
  source: ProblemtypeSource;
  solverSettings(values: Record<string, JsonValue>, ctx: GenContext): Promise<JsonObject>;
  buildProcess(cond: ConditionSpec, a: Assignment, ctx: GenContext): Promise<JsonObject>;
  postProcess(projectParameters: JsonObject, ctx: GenContext): Promise<JsonObject>;
  materialProperties?(ctx: GenContext | DomainContext, assignment: MaterialAssignment, variables: Record<string, JsonValue>): void;
  mainScript(ctx: GenContext): Promise<string>;
  extraFiles(ctx: GenContext, materials: JsonObject): Promise<{ name: string; content: string }[]>;
  validate(ctx: GenContext): Promise<string[]>;
  /** The custom materials document hook, when the problemtype declares one. */
  materialsDocument?(ctx: GenContext, warnings?: string[]): Promise<JsonObject | undefined>;
}

/** One path an additional-settings patch changed (roadmap item 80). */
export interface AdditionalSettingsChange {
  /** The solver document the path belongs to. */
  document: string;
  /** Dotted path into the document, e.g. `solver_settings.echo_level`. */
  path: string;
  action: "set" | "remove";
  /** True when the unpatched document already had this path (Generate also writes it). */
  existing: boolean;
  /** The new value for a `set`; absent for a `remove`. */
  value?: JsonValue;
}

/** The additional-settings changes applied to a generated case. */
export interface AdditionalSettingsReport {
  documents: { name: string; changes: AdditionalSettingsChange[] }[];
}

/** A path a case's additional settings override; returned by preflight. */
export interface AdditionalSettingsOverride {
  document: string;
  path: string;
  action: "set" | "remove";
}

export interface GeneratedCase {
  /** Pretty-printed ProjectParameters.json text. */
  projectParameters: string;
  /** Pretty-printed materials file text. */
  materials: string;
  /** The materials file name (decl.materialsFileName). */
  materialsFileName: string;
  /** MainKratos.py text. */
  mainScript: string;
  /** Further files to write beside the case: other domains' materials, hook-provided files. */
  extraFiles: { name: string; content: string }[];
  warnings: string[];
  /** The file name `projectParameters` is written under (the declaration's, else ProjectParameters.json). */
  primaryDocumentName: string;
  /** The file name `mainScript` is written under and the run launches (else MainKratos.py). */
  driverScriptName: string;
  /** The Kratos applications the case needs (sorted); the driver checks them first. */
  applications: string[];
  /** Plain Python modules the case needs (roadmap item 77); absent when none. */
  pythonModules?: string[];
  /** Total-force loads and the measure each was divided by (roadmap item 42); absent when none. */
  loadMeasures?: import("./totalLoad").LoadMeasure[];
  /** Applied additional-settings changes (roadmap item 80); absent when none. */
  additionalSettings?: AdditionalSettingsReport;
  /**
   * Physics-based recommended element size (roadmap item 33), when a rule
   * applies to this case; absent otherwise. Advice only — no generated file
   * changes. Callers publish it into the handoff manifest beside the mesh.
   */
  recommendedSize?: import("./sizeAdvice").SizeAdvice;
  /**
   * Files the case references by path that generation does not embed (DEM
   * custom `.clu` files, roadmap item 69 tails): the caller materializes
   * each beside the case (read from `sourcePath`, relative to the mesh
   * folder) before the preparation record hashes the extra files.
   */
  extraFileRefs?: { name: string; sourcePath: string }[];
}
