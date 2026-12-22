"""GeoMechanics problemtype: Python port of the built-in.

A faithful port of src/problemtype/builtins/geomechanics.ts, parity-tested
against it. The declaration is generated from the TypeScript original by
scripts/problemtype-to-python.mjs; the hooks are hand-written.
"""

from kratos_problemtype import (define_problemtype, section, field, field_group,
                                condition, material_law)

NAME = "GeoMechanics (Python example)"

GEO = "KratosMultiphysics.GeoMechanicsApplication"
SEEPAGE = "SteadyStatePwElement"

STOP_REQUESTED = """def StopRequested():
    # Cooperative stop: the launcher names a file (KRATOS_PREVIEW_STOP_FILE) and
    # the run it addresses (KRATOS_PREVIEW_RUN_ID). Only a file holding THIS
    # run's id counts, so a leftover from an earlier run cannot stop this one.
    # Standalone launches set neither variable and this is a no-op.
    stop_file = os.environ.get("KRATOS_PREVIEW_STOP_FILE")
    run_id = os.environ.get("KRATOS_PREVIEW_RUN_ID")
    if not stop_file or not run_id:
        return False
    try:
        with open(stop_file, "r") as handle:
            return handle.read().strip() == run_id
    except OSError:
        return False

"""


def _num(value, default):
    return value if isinstance(value, (int, float)) and not isinstance(value, bool) else default


def _bool(value, default):
    return value if isinstance(value, bool) else default


def _str(value, default):
    return value if isinstance(value, str) else default


def _vec(value, default):
    if isinstance(value, list) and len(value) == 3:
        return [_num(x, 0) for x in value]
    return default


def _dotted(ctx, path):
    return ctx["model_part_name"] + "." + path.replace("/", ".")


def _process(module, name, parameters):
    return {"python_module": module, "kratos_module": GEO, "process_name": name, "Parameters": parameters}


def _scalar_table(part, variable, extra):
    parameters = {"model_part_name": part, "variable_name": variable, "is_fixed": True, "table": 0}
    parameters.update(extra)
    return _process("apply_scalar_constraint_table_process", "ApplyScalarConstraintTableProcess", parameters)


def _vector_table(part, variable, value, active, fixed=None):
    parameters = {"model_part_name": part, "variable_name": variable, "active": active}
    if fixed is not None:
        parameters["is_fixed"] = fixed
    parameters["value"] = value
    parameters["table"] = [0, 0, 0]
    return _process("apply_vector_constraint_table_process", "ApplyVectorConstraintTableProcess", parameters)


def _gravity(ctx):
    two_d = ctx["domain_size"] == 2
    vector = _vec(ctx["values"].get("gravity"), [0, -9.81, 0] if two_d else [0, 0, -9.81])
    direction = 1 if two_d else 2
    for i, x in enumerate(vector):
        if abs(x) > abs(vector[direction]):
            direction = i
    return vector, direction


def _geo_process(assignment, ctx):
    condition_id = assignment["conditionId"]
    part = _dotted(ctx, assignment["smpPath"])
    v = assignment["values"]
    _, direction = _gravity(ctx)
    specific = _num(v.get("specificWeight"), 9810)
    if condition_id == "displacement":
        fixed = [_bool(v.get("fixX"), True), _bool(v.get("fixY"), True), _bool(v.get("fixZ"), True)]
        return _vector_table(part, "DISPLACEMENT", [0, 0, 0], fixed, fixed)
    if condition_id == "waterPressure":
        return _scalar_table(part, "WATER_PRESSURE", {"value": _num(v.get("value"), 0)})
    if condition_id == "hydrostatic":
        return _scalar_table(part, "WATER_PRESSURE", {
            "fluid_pressure_type": "Hydrostatic",
            "gravity_direction": direction,
            "reference_coordinate": _num(v.get("level"), 0),
            "specific_weight": specific,
            "pressure_tension_cut_off": 0,
        })
    if condition_id == "phreaticLine":
        return _scalar_table(part, "WATER_PRESSURE", {
            "fluid_pressure_type": "Phreatic_Line",
            "gravity_direction": direction,
            "out_of_plane_direction": 1 if direction == 2 else 2,
            "first_reference_coordinate": _vec(v.get("firstPoint"), [0, 0, 0]),
            "second_reference_coordinate": _vec(v.get("secondPoint"), [1, 0, 0]),
            "specific_weight": specific,
            "pressure_tension_cut_off": 0,
        })
    if condition_id in ("lineLoad", "surfaceLoad"):
        value = _vec(v.get("value"), [0, 0, 0])
        variable = "LINE_LOAD" if condition_id == "lineLoad" else "SURFACE_LOAD"
        return _vector_table(part, variable, value, [x != 0 for x in value])
    return None


def _round_half_up(x):
    return int(x + 0.5)


def _stages(ctx):
    v = ctx["values"]
    seepage = _str(v.get("formulation"), "") == SEEPAGE
    vector, direction = _gravity(ctx)
    self_weight = not seepage and _bool(v.get("selfWeight"), True)
    initial = "none" if seepage else _str(v.get("initialStage"), "gravity")
    excavated = [a for a in ctx["assignments"] if a["conditionId"] == "excavation"]
    end_time = _num(v.get("endTime"), 1e5)
    time_step = _num(v.get("timeStep"), end_time / 100)

    names = []
    if initial != "none":
        names.append("initial")
    names.append("seepage" if seepage else "loading")
    if not seepage and excavated:
        names.append("excavation")

    clock = -1 if initial != "none" else 0
    stages = []
    for index, name in enumerate(names):
        first = index == 0
        start = clock
        if name == "initial":
            length, step = 1, 1
        elif name == "excavation":
            length = _num(v.get("excavationTime"), end_time)
            step = length / max(1, _round_half_up(end_time / time_step))
        else:
            length, step = end_time, time_step
        clock = start + length

        constraints, loads, other = [], [], []
        for a in ctx["assignments"]:
            p = _geo_process(a, ctx)
            if p is None:
                continue
            if a["conditionId"] in ("lineLoad", "surfaceLoad"):
                if name != "initial" and not seepage:
                    loads.append(p)
            elif not (seepage and a["conditionId"] == "displacement"):
                constraints.append(p)
        if self_weight or (name == "initial" and not seepage):
            for part in ctx["parts_model_parts"]:
                loads.append(_vector_table(part, "VOLUME_ACCELERATION", vector, [i == direction for i in range(3)]))
        if name == "initial" and initial == "k0":
            for part in ctx["parts_model_parts"]:
                other.append(_process("apply_k0_procedure_process", "ApplyK0ProcedureProcess", {"model_part_name": part}))
        if name == "excavation":
            for a in excavated:
                other.append(_process("apply_excavation_process", "ApplyExcavationProcess", {
                    "model_part_name": _dotted(ctx, a["smpPath"]),
                    "deactivate_soil_part": True,
                }))

        soil = [a["smpPath"].replace("/", ".") for a in ctx["assignments"] if a["conditionId"] == "parts"]
        tolerance = _num(v.get("tolerance"), 1e-4)
        solver = {
            "solver_type": "Pw" if seepage else "U_Pw",
            "model_part_name": ctx["model_part_name"],
            "domain_size": ctx["domain_size"],
            "model_import_settings": {"input_type": "mdpa", "input_filename": ctx["mdpa_stem"]} if first else {"input_type": "use_input_model_part"},
            "material_import_settings": {"materials_filename": ctx["materials_file_name"]},
            "time_stepping": {"time_step": step},
            "buffer_size": 2,
            "echo_level": _num(v.get("echoLevel"), 1),
            "clear_storage": False,
            "compute_reactions": True,
            "move_mesh_flag": False,
            "reform_dofs_at_each_step": name == "excavation",
            "block_builder": True,
            "solution_type": "Steady_State_Groundwater_Flow" if seepage else "Quasi-Static",
            "scheme_type": "Backward_Euler" if seepage else "Newmark",
            "newmark_beta": 0.25,
            "newmark_gamma": 0.5,
            "newmark_theta": _num(v.get("theta"), 0.5),
            "strategy_type": "newton_raphson",
            "convergence_criterion": "water_pressure_criterion" if seepage else "displacement_criterion",
            "displacement_relative_tolerance": tolerance,
            "displacement_absolute_tolerance": 1e-9,
            "water_pressure_relative_tolerance": tolerance,
            "water_pressure_absolute_tolerance": 1e-9,
            "residual_relative_tolerance": tolerance,
            "residual_absolute_tolerance": 1e-9,
            "min_iterations": 6,
            "max_iterations": _num(v.get("maxIterations"), 15),
            "number_cycles": 10,
            "reduction_factor": 0.5,
            "increase_factor": _num(v.get("increaseFactor"), 1),
            "desired_iterations": 4,
            "linear_solver_settings": {
                "solver_type": "amgcl", "smoother_type": "ilu0", "krylov_type": "gmres", "coarsening_type": "aggregation",
                "max_iteration": 500, "tolerance": 1e-8, "verbosity": 0, "scaling": False,
            } if name == "excavation" else {"solver_type": "LinearSolversApplication.sparse_lu"},
            "problem_domain_sub_model_part_list": soil,
            "body_domain_sub_model_part_list": soil,
        }
        if not seepage:
            solver["reset_totals"] = not first and initial != "none" and index == 1
            solver["rotation_dofs"] = False

        document = {
            "problem_data": {
                "problem_name": ctx["mdpa_stem"] + "_" + name,
                "start_time": start,
                "end_time": clock,
                "echo_level": 1,
                "parallel_type": "OpenMP",
                "number_of_threads": 1,
            },
            "solver_settings": solver,
            "output_processes": {"vtk_output": [{
                "python_module": "vtk_output_process",
                "kratos_module": "KratosMultiphysics",
                "process_name": "VtkOutputProcess",
                "Parameters": {
                    "model_part_name": ctx["model_part_name"] + ".porous_computational_model_part",
                    "output_control_type": "step",
                    "output_interval": 1 if name == "initial" else _num(v.get("outputInterval"), 10),
                    "file_format": "ascii",
                    "output_sub_model_parts": False,
                    "output_path": "vtk_output" if index == len(names) - 1 else "vtk_output_" + name,
                    "custom_name_prefix": "",
                    "save_output_files_in_folder": True,
                    "nodal_solution_step_data_variables": ["WATER_PRESSURE"] if seepage else ["DISPLACEMENT", "TOTAL_DISPLACEMENT", "WATER_PRESSURE"],
                    "gauss_point_variables_extrapolated_to_nodes": [] if seepage else ["CAUCHY_STRESS_TENSOR"],
                },
            }]},
            "processes": {
                "constraints_process_list": constraints,
                "loads_process_list": loads,
                "list_other_processes": other,
            },
        }
        stages.append(document)
    return stages


def _stage_file(i):
    return "ProjectParameters.json" if i == 0 else "ProjectParameters_stage%d.json" % (i + 1)


def _solver_settings(values, ctx):
    return _stages(ctx)[0]["solver_settings"]


def _post_process(pp, ctx):
    return _stages(ctx)[0]


def _main_script(ctx):
    files = ", ".join('"%s"' % _stage_file(i) for i in range(len(_stages(ctx))))
    return (
        "import os\nimport sys\n\nimport KratosMultiphysics\n"
        "from " + GEO + ".geomechanics_analysis import GeoMechanicsAnalysis\n\n"
        + STOP_REQUESTED + "\n\n"
        "class Analysis(GeoMechanicsAnalysis):\n"
        "    def KeepAdvancingSolutionLoop(self):\n"
        "        return not StopRequested() and super().KeepAdvancingSolutionLoop()\n\n\n"
        'if __name__ == "__main__":\n'
        "    model = KratosMultiphysics.Model()\n"
        "    for file_name in [" + files + "]:\n"
        "        if StopRequested():\n"
        "            break\n"
        '        with open(file_name, "r") as parameter_file:\n'
        "            parameters = KratosMultiphysics.Parameters(parameter_file.read())\n"
        '        KratosMultiphysics.Logger.PrintInfo("GeoMechanics", "Running " + file_name)\n'
        "        Analysis(model, parameters).Run()\n"
        "    sys.stdout.flush()\n"
    )


def _extra_files(ctx, materials):
    return [{"name": _stage_file(i), "content": doc} for i, doc in enumerate(_stages(ctx)) if i > 0]


def _validate(ctx):
    problems = []

    def has(condition_id):
        return any(a["conditionId"] == condition_id for a in ctx["assignments"])

    values = ctx["values"]
    seepage = _str(values.get("formulation"), "") == SEEPAGE
    if not (has("waterPressure") or has("hydrostatic") or has("phreaticLine")):
        problems.append("No water-pressure boundary condition: assign a drained (uniform zero), hydrostatic or phreatic condition.")
    if not seepage and not has("displacement"):
        problems.append("No fixed displacement: the soil is unsupported.")
    if has("lineLoad") and ctx["domain_size"] == 3:
        problems.append("A line load is for 2D meshes; use a surface load in 3D.")
    if has("surfaceLoad") and ctx["domain_size"] == 2:
        problems.append("A surface load is for 3D meshes; use a line load in 2D.")
    if not seepage and _str(values.get("initialStage"), "gravity") == "k0" and any(m["lawId"].startswith("geoElastic") for m in ctx["materials"]):
        problems.append("The K0 procedure needs a Mohr-Coulomb soil; choose Self weight for a linear elastic one.")
    if all(x == 0 for x in _vec(values.get("gravity"), [0, 0, 0])):
        problems.append("Gravity is zero; give its direction (it also sets the vertical axis).")
    return problems


# --- declaration of "geomechanics" generated by scripts/problemtype-to-python.mjs ---
SECTION_0 = section("problem", "Problem data",
    field("formulation", "Analysis and element", "enum", default="UPwSmallStrainFICElement", options=[{"value": "UPwSmallStrainFICElement", "label": "Consolidation, linear stabilised (FIC)"}, {"value": "UPwSmallStrainElement", "label": "Consolidation, equal order"}, {"value": "SmallStrainUPwDiffOrderElement", "label": "Consolidation, quadratic (different order)"}, {"value": "SteadyStatePwElement", "label": "Steady seepage (water pressure only)"}], group="analysis"),
    field("initialStage", "Initial stress", "enum", default="gravity", options=[{"value": "k0", "label": "K0 procedure (Mohr-Coulomb soil)"}, {"value": "gravity", "label": "Self weight"}, {"value": "none", "label": "None"}], visible_when={"field": "formulation", "one_of": ["UPwSmallStrainFICElement", "UPwSmallStrainElement", "SmallStrainUPwDiffOrderElement"]}, group="analysis"),
    field("selfWeight", "Self weight in loading", "bool", default=True, visible_when={"field": "formulation", "one_of": ["UPwSmallStrainFICElement", "UPwSmallStrainElement", "SmallStrainUPwDiffOrderElement"]}, group="analysis"),
    field("gravity", "Gravity", "vector3", default=[0, -9.81, 0], unit="m/s²", help="Its largest component is the vertical axis; use (0, 0, -9.81) for a 3D mesh with Z up.", group="analysis"),
    field("endTime", "Loading time", "number", default=100000, unit="s", group="time", min=0),
    field("timeStep", "Time step", "number", default=1000, unit="s", group="time", min=0),
    field("excavationTime", "Excavation time", "number", default=100000, visible_when={"field": "formulation", "one_of": ["UPwSmallStrainFICElement", "UPwSmallStrainElement", "SmallStrainUPwDiffOrderElement"]}, unit="s", group="time", min=0),
    field("outputInterval", "Output every N steps", "int", default=10, group="time", min=1),
    field("increaseFactor", "Step growth factor", "number", default=1, help="Above 1 the solver enlarges the time step when it converges quickly; results are then written on step counts that may not line up with times.", group="solver", min=1),
    field("theta", "Theta (pressure)", "number", default=0.5, group="solver", min=0, max=1),
    field("tolerance", "Tolerance", "number", default=0.0001, group="solver", min=0),
    field("maxIterations", "Max iterations", "int", default=15, group="solver", min=1),
    field("echoLevel", "Echo level", "int", default=1, min=0, max=3, advanced=True),
    groups=[field_group("analysis", "Analysis", icon="ptSolver"), field_group("time", "Time", icon="ptTime"), field_group("solver", "Solver", icon="ptSolver", collapsed=True)])

CONDITIONS = [
    condition("parts", "Soil", list="list_other_processes", target="volume",
              fields=[],
              process_template={},
              help="The porous soil.", category="other", no_process=True),
    condition("displacement", "Fixed displacement", list="constraints_process_list", target="nodes",
              fields=[field("fixX", "Fix X", "bool", default=True),
                      field("fixY", "Fix Y", "bool", default=True),
                      field("fixZ", "Fix Z", "bool", default=True)],
              process_template={},
              help="Supports.", category="constraints", no_process=True),
    condition("waterPressure", "Water pressure (uniform)", list="constraints_process_list", target="nodes",
              fields=[field("value", "Water pressure [Pa]", "number", default=0, unit="Pa", help="Kratos pore pressures are negative in compression.")],
              process_template={},
              help="A drained boundary is zero water pressure.", category="constraints", no_process=True),
    condition("hydrostatic", "Hydrostatic water pressure", list="constraints_process_list", target="nodes",
              fields=[field("level", "Water level (vertical coordinate)", "number", default=0),
                      field("specificWeight", "Unit weight of water [N/m³]", "number", default=9810, unit="N/m³")],
              process_template={},
              help="Pressure growing linearly below the water level.", category="constraints", no_process=True),
    condition("phreaticLine", "Phreatic line", list="constraints_process_list", target="nodes",
              fields=[field("firstPoint", "First point", "vector3", default=[0, 0, 0]),
                      field("secondPoint", "Second point", "vector3", default=[1, 0, 0]),
                      field("specificWeight", "Unit weight of water [N/m³]", "number", default=9810, unit="N/m³")],
              process_template={},
              help="Pressure from the depth below a straight water table.", category="constraints", no_process=True),
    condition("lineLoad", "Line load (2D)", list="loads_process_list", target="surface",
              fields=[field("value", "Load [N/m]", "vector3", default=[0, -1000, 0])],
              process_template={},
              help="On 2D boundary lines.", category="loads", no_process=True),
    condition("surfaceLoad", "Surface load (3D)", list="loads_process_list", target="surface",
              fields=[field("value", "Load [N/m²]", "vector3", default=[0, 0, -1000])],
              process_template={},
              help="On 3D boundary faces.", category="loads", no_process=True),
    condition("excavation", "Excavated soil", list="list_other_processes", target="volume",
              fields=[],
              process_template={},
              help="Removed in an extra excavation stage after loading.", category="other", no_process=True),
]

MATERIAL_LAWS = [
    material_law("geoElastic2D", "GeoLinearElasticPlaneStrain2DLaw",
                 variables=[field("GEO_DRAINAGE_TYPE", "Drainage", "enum", default="FULLY_COUPLED", options=[{"value": "FULLY_COUPLED", "label": "Fully coupled"}, {"value": "DRAINED", "label": "Drained"}, {"value": "UNDRAINED", "label": "Undrained"}]),
                            field("YOUNG_MODULUS", "Young modulus [Pa]", "number", default=20000000, unit="Pa"),
                            field("POISSON_RATIO", "Poisson ratio", "number", default=0.3),
                            field("DENSITY_SOLID", "Solid density [kg/m³]", "number", default=2650, unit="kg/m³"),
                            field("DENSITY_WATER", "Water density [kg/m³]", "number", default=1000, unit="kg/m³"),
                            field("POROSITY", "Porosity", "number", default=0.3),
                            field("BULK_MODULUS_SOLID", "Solid bulk modulus [Pa]", "number", default=1000000000000, unit="Pa"),
                            field("BULK_MODULUS_FLUID", "Water bulk modulus [Pa]", "number", default=2000000000, unit="Pa"),
                            field("PERMEABILITY_XX", "Permeability xx [m²]", "number", default=1e-12, unit="m²"),
                            field("PERMEABILITY_YY", "Permeability yy [m²]", "number", default=1e-12, unit="m²"),
                            field("PERMEABILITY_XY", "Permeability xy [m²]", "number", default=0, unit="m²"),
                            field("DYNAMIC_VISCOSITY", "Water viscosity [Pa·s]", "number", default=0.001, unit="Pa·s"),
                            field("K0_NC", "K0 (at rest)", "number", default=0.5, help="Used by the K0 initial stage."),
                            field("K0_MAIN_DIRECTION", "K0 vertical axis (0 x, 1 y, 2 z)", "int", default=1)],
                 domain_size=2),
    material_law("geoElastic3D", "GeoIncrementalLinearElastic3DLaw",
                 variables=[field("GEO_DRAINAGE_TYPE", "Drainage", "enum", default="FULLY_COUPLED", options=[{"value": "FULLY_COUPLED", "label": "Fully coupled"}, {"value": "DRAINED", "label": "Drained"}, {"value": "UNDRAINED", "label": "Undrained"}]),
                            field("YOUNG_MODULUS", "Young modulus [Pa]", "number", default=20000000, unit="Pa"),
                            field("POISSON_RATIO", "Poisson ratio", "number", default=0.3),
                            field("DENSITY_SOLID", "Solid density [kg/m³]", "number", default=2650, unit="kg/m³"),
                            field("DENSITY_WATER", "Water density [kg/m³]", "number", default=1000, unit="kg/m³"),
                            field("POROSITY", "Porosity", "number", default=0.3),
                            field("BULK_MODULUS_SOLID", "Solid bulk modulus [Pa]", "number", default=1000000000000, unit="Pa"),
                            field("BULK_MODULUS_FLUID", "Water bulk modulus [Pa]", "number", default=2000000000, unit="Pa"),
                            field("PERMEABILITY_XX", "Permeability xx [m²]", "number", default=1e-12, unit="m²"),
                            field("PERMEABILITY_YY", "Permeability yy [m²]", "number", default=1e-12, unit="m²"),
                            field("PERMEABILITY_ZZ", "Permeability zz [m²]", "number", default=1e-12, unit="m²"),
                            field("PERMEABILITY_XY", "Permeability xy [m²]", "number", default=0, unit="m²"),
                            field("PERMEABILITY_YZ", "Permeability yz [m²]", "number", default=0, unit="m²"),
                            field("PERMEABILITY_ZX", "Permeability zx [m²]", "number", default=0, unit="m²"),
                            field("DYNAMIC_VISCOSITY", "Water viscosity [Pa·s]", "number", default=0.001, unit="Pa·s"),
                            field("K0_NC", "K0 (at rest)", "number", default=0.5, help="Used by the K0 initial stage."),
                            field("K0_MAIN_DIRECTION", "K0 vertical axis (0 x, 1 y, 2 z)", "int", default=2)],
                 domain_size=3),
    material_law("geoMohr2D", "GeoMohrCoulombLawPlaneStrain",
                 variables=[field("GEO_DRAINAGE_TYPE", "Drainage", "enum", default="FULLY_COUPLED", options=[{"value": "FULLY_COUPLED", "label": "Fully coupled"}, {"value": "DRAINED", "label": "Drained"}, {"value": "UNDRAINED", "label": "Undrained"}]),
                            field("YOUNG_MODULUS", "Young modulus [Pa]", "number", default=20000000, unit="Pa"),
                            field("POISSON_RATIO", "Poisson ratio", "number", default=0.3),
                            field("DENSITY_SOLID", "Solid density [kg/m³]", "number", default=2650, unit="kg/m³"),
                            field("DENSITY_WATER", "Water density [kg/m³]", "number", default=1000, unit="kg/m³"),
                            field("POROSITY", "Porosity", "number", default=0.3),
                            field("BULK_MODULUS_SOLID", "Solid bulk modulus [Pa]", "number", default=1000000000000, unit="Pa"),
                            field("BULK_MODULUS_FLUID", "Water bulk modulus [Pa]", "number", default=2000000000, unit="Pa"),
                            field("PERMEABILITY_XX", "Permeability xx [m²]", "number", default=1e-12, unit="m²"),
                            field("PERMEABILITY_YY", "Permeability yy [m²]", "number", default=1e-12, unit="m²"),
                            field("PERMEABILITY_XY", "Permeability xy [m²]", "number", default=0, unit="m²"),
                            field("DYNAMIC_VISCOSITY", "Water viscosity [Pa·s]", "number", default=0.001, unit="Pa·s"),
                            field("K0_NC", "K0 (at rest)", "number", default=0.5, help="Used by the K0 initial stage."),
                            field("K0_MAIN_DIRECTION", "K0 vertical axis (0 x, 1 y, 2 z)", "int", default=1),
                            field("GEO_COHESION", "Cohesion [Pa]", "number", default=2000, unit="Pa"),
                            field("GEO_FRICTION_ANGLE", "Friction angle [deg]", "number", default=30),
                            field("GEO_DILATANCY_ANGLE", "Dilatancy angle [deg]", "number", default=0),
                            field("GEO_ENABLE_TENSION_CUT_OFF", "Tension cut-off", "bool", default=True),
                            field("GEO_TENSILE_STRENGTH", "Tensile strength [Pa]", "number", default=0, unit="Pa")],
                 domain_size=2),
    material_law("geoMohr3D", "GeoMohrCoulombLaw3D",
                 variables=[field("GEO_DRAINAGE_TYPE", "Drainage", "enum", default="FULLY_COUPLED", options=[{"value": "FULLY_COUPLED", "label": "Fully coupled"}, {"value": "DRAINED", "label": "Drained"}, {"value": "UNDRAINED", "label": "Undrained"}]),
                            field("YOUNG_MODULUS", "Young modulus [Pa]", "number", default=20000000, unit="Pa"),
                            field("POISSON_RATIO", "Poisson ratio", "number", default=0.3),
                            field("DENSITY_SOLID", "Solid density [kg/m³]", "number", default=2650, unit="kg/m³"),
                            field("DENSITY_WATER", "Water density [kg/m³]", "number", default=1000, unit="kg/m³"),
                            field("POROSITY", "Porosity", "number", default=0.3),
                            field("BULK_MODULUS_SOLID", "Solid bulk modulus [Pa]", "number", default=1000000000000, unit="Pa"),
                            field("BULK_MODULUS_FLUID", "Water bulk modulus [Pa]", "number", default=2000000000, unit="Pa"),
                            field("PERMEABILITY_XX", "Permeability xx [m²]", "number", default=1e-12, unit="m²"),
                            field("PERMEABILITY_YY", "Permeability yy [m²]", "number", default=1e-12, unit="m²"),
                            field("PERMEABILITY_ZZ", "Permeability zz [m²]", "number", default=1e-12, unit="m²"),
                            field("PERMEABILITY_XY", "Permeability xy [m²]", "number", default=0, unit="m²"),
                            field("PERMEABILITY_YZ", "Permeability yz [m²]", "number", default=0, unit="m²"),
                            field("PERMEABILITY_ZX", "Permeability zx [m²]", "number", default=0, unit="m²"),
                            field("DYNAMIC_VISCOSITY", "Water viscosity [Pa·s]", "number", default=0.001, unit="Pa·s"),
                            field("K0_NC", "K0 (at rest)", "number", default=0.5, help="Used by the K0 initial stage."),
                            field("K0_MAIN_DIRECTION", "K0 vertical axis (0 x, 1 y, 2 z)", "int", default=2),
                            field("GEO_COHESION", "Cohesion [Pa]", "number", default=2000, unit="Pa"),
                            field("GEO_FRICTION_ANGLE", "Friction angle [deg]", "number", default=30),
                            field("GEO_DILATANCY_ANGLE", "Dilatancy angle [deg]", "number", default=0),
                            field("GEO_ENABLE_TENSION_CUT_OFF", "Tension cut-off", "bool", default=True),
                            field("GEO_TENSILE_STRENGTH", "Tensile strength [Pa]", "number", default=0, unit="Pa")],
                 domain_size=3),
]


define_problemtype(
    "geomechanics_py", NAME,
    description="Soil consolidation, seepage and staged excavation (GeoMechanicsApplication)",
    icon="ptStructural",
    family="solid",
    analysis_stage="KratosMultiphysics.GeoMechanicsApplication.geomechanics_analysis",
    model_part_name="PorousDomain",
    materials_file_name="MaterialParameters.json",
    domain_sizes=[2, 3],
    parts_condition="parts",
    mesh_naming={
        "elements": "$field:formulation",
        "conditions": {
            "field": "formulation",
            "names": {
                "UPwSmallStrainFICElement": "UPwFaceLoadCondition{dim}D{nodes}N",
                "UPwSmallStrainElement": "UPwFaceLoadCondition{dim}D{nodes}N",
                "SmallStrainUPwDiffOrderElement": {
                    "2": {
                        "3": "LineLoadDiffOrderCondition2D3N",
                    },
                    "3": {
                        "6": "SurfaceLoadDiffOrderCondition3D6N",
                        "8": "SurfaceLoadDiffOrderCondition3D8N",
                    },
                },
                "SteadyStatePwElement": "PwNormalFluxCondition{dim}D{nodes}N",
            },
        },
    },
    case_mesh_orient_boundary=True,
    output={
        "nodal_defaults": ["DISPLACEMENT", "WATER_PRESSURE"],
    },
    sections=[SECTION_0],
    conditions=CONDITIONS,
    material_laws=MATERIAL_LAWS,
    solver_settings=_solver_settings,
    post_process=_post_process,
    main_script=_main_script,
    extra_files=_extra_files,
    validate=_validate,
)
