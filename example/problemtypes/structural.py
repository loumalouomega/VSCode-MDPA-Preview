"""Structural Mechanics problemtype — Python port of the built-in.

A faithful port of the extension's built-in Structural problemtype
(src/problemtype/builtins/structural.ts), kept as a worked example of the
Python authoring API. The parity test src/test/problemtypeExamples.test.ts
asserts it generates byte-identical case files to the TypeScript original.

The declaration below (sections, field groups, conditions, material laws) is
generated from the TypeScript original by scripts/problemtype-to-python.mjs so
it cannot drift; only the hooks are hand-written. They show:

* ``solver_settings`` — Static / Dynamic / eigenvalue solver settings, with the
  non-linear parameters written only for a non-linear analysis;
* ``build_process`` — the single "Fixed" checkbox of each nodal vector
  condition is broadcast into Kratos' per-component ``constrained: [b, b, b]``,
  something a static template cannot do;
* ``post_process`` — an eigenvalue run drops the regular output and adds the
  GiD eigenvalue post-process.
"""

from kratos_problemtype import (define_problemtype, section, field, field_group,
                                condition, material_law, application)
import math

NAME = "Structural Mechanics (Python example)"

# Element formulations and the DOF flags each switches on in solver_settings.
FORMULATIONS = {
    "NonLinearTimoshenkoBeamElement": {"rotation": True},
    "LinearTimoshenkoBeamElement": {"rotation": True},
    "LinearTimoshenkoCurvedBeamElement": {"rotation": True},
    "CrBeamElement": {"rotation": True},
    "CrLinearBeamElement": {"rotation": True},
    "ShellThinElementCorotational": {"rotation": True},
    "ShellThickElementCorotational": {"rotation": True},
    "ShellThinElement": {"rotation": True},
    "MITCThickShellElement": {"rotation": True},
    "MITCThickShellCorotationalElement": {"rotation": True},
    "CSDSG3ThickShellLinearElement": {"rotation": True},
    "CSDSG3ThickShellCorotationalElement": {"rotation": True},
    "BushingElement": {"rotation": True},
    "SpringDamperElement": {"rotation": True},
    "SmallDisplacementMixedVolumetricStrainElement": {"volumetric_strain": True},
    "SmallDisplacementMixedVolumetricStrainOssElement": {"volumetric_strain": True},
    "SmallDisplacementMixedVolumetricStrainOssNonLinearElement": {"volumetric_strain": True},
    "TotalLagrangianMixedVolumetricStrainElement": {"volumetric_strain": True},
    "SmallDisplacementMixedStrainElement": {"strain": True},
}


def _parse_step_table(text):
    """Row-named twin of the TS ``parseStepTable``: strictly increasing t, positive dt."""
    rows = []
    for i, line in enumerate([l.strip() for l in str(text).replace(";", "\n").split("\n") if l.strip()]):
        pair = [x.strip() for x in line.split(",")]
        if len(pair) != 2:
            raise ValueError(f"row {i + 1} (\"{line}\") is not a \"time,value\" pair")
        try:
            t, dt = float(pair[0]), float(pair[1])
        except ValueError:
            raise ValueError(f"row {i + 1} (\"{line}\") is not a \"time,value\" pair of finite numbers")
        if not math.isfinite(t) or not math.isfinite(dt):
            raise ValueError(f"row {i + 1} (\"{line}\") is not a \"time,value\" pair of finite numbers")
        if i > 0 and t <= rows[-1][0]:
            raise ValueError(f"row {i + 1} (t = {t}) does not increase on row {i} (t = {rows[-1][0]})")
        if not dt > 0:
            raise ValueError(f"row {i + 1} (t = {t}) has a non-positive step {dt}; every dt must be > 0")
        rows.append([t, dt])
    if not rows:
        raise ValueError("the table is empty")
    return rows


def _time_stepping(values):
    """A set table replaces the fixed step (Kratos reads ``time_step`` first)."""
    v = values.get("timeStepTable")
    text = v.get("table", "") if isinstance(v, dict) else (v if isinstance(v, str) else "")
    if isinstance(text, str) and text.strip():
        return {"time_step_table": _parse_step_table(text)}
    return {"time_step": values["timeStep"]}


def solver_settings(values, ctx):
    kind = values["solverType"]
    dynamic = kind == "dynamic"
    eigen = kind == "eigen_value"
    harmonic = kind == "harmonic_analysis"
    harmonic_type = values.get("harmonicType", "modal")
    explicit = dynamic and values.get("timeIntegration", "implicit") == "explicit"
    flags = FORMULATIONS.get(values["elementBase"], {})
    settings = {
        "solver_type": "eigen_value" if eigen else "harmonic_analysis" if harmonic else "Dynamic" if dynamic else "Static",
        "model_part_name": ctx["model_part_name"],
        "domain_size": ctx["domain_size"],
        "echo_level": values["echoLevel"],
        "model_import_settings": {"input_type": "mdpa", "input_filename": ctx["mdpa_stem"]},
        "material_import_settings": {"materials_filename": ctx["materials_file_name"]},
        "time_stepping": _time_stepping(values),
        "rotation_dofs": flags.get("rotation", False) or any(a.get("conditionId") == "spring" for a in ctx["assignments"]),
    }
    if flags.get("strain"):
        settings["strain_dofs"] = True
    if flags.get("volumetric_strain"):
        settings["volumetric_strain_dofs"] = True
    if eigen:
        settings["eigensolver_settings"] = {
            "solver_type": values["eigenSolver"],
            "max_iteration": values["eigenMaxIteration"],
            "tolerance": values["eigenTolerance"],
            "number_of_eigenvalues": values["eigenCount"],
            "echo_level": 1,
        }
        settings["compute_modal_decomposition"] = values["eigenModalDecomposition"]
        settings["normalize_eigenvectors_with_mass_matrix"] = values["eigenNormalizeEigenvectors"]
        settings["builder_and_solver_settings"] = {"use_block_builder": False}
        return settings
    if harmonic:
        settings["harmonic_analysis_type"] = harmonic_type
        if harmonic_type == "modal":
            settings["modal_harmonic_analysis_settings"] = {
                "use_effective_material_damping": values["harmonicDamping"],
            }
        else:
            settings["direct_harmonic_analysis_settings"] = {
                "assemble_damping_matrix": values["harmonicAssembleDamping"],
                "real_load_sub_model_part_list": [_load_sibling(ctx, "pointLoad", a["smpPath"]) for a in ctx["assignments"] if a["conditionId"] == "pointLoad"],
                "imaginary_load_sub_model_part_list": [_load_sibling(ctx, "imaginaryPointLoad", a["smpPath"]) for a in ctx["assignments"] if a["conditionId"] == "imaginaryPointLoad"],
                "complex_linear_solver_settings": {"solver_type": "pardiso_lu_complex"},
            }
        return settings
    non_linear = values["elementBase"] == "NonLinearTimoshenkoBeamElement" or values["analysisType"] == "non_linear"
    settings["analysis_type"] = "non_linear" if non_linear else "linear"
    if dynamic:
        settings["time_integration_method"] = "explicit" if explicit else "implicit"
        settings["scheme_type"] = values["explicitScheme"] if explicit else values["schemeType"]
        settings["rayleigh_alpha"] = values["rayleighAlpha"]
        settings["rayleigh_beta"] = values["rayleighBeta"]
    if non_linear:
        criterion = values["convergenceCriterion"]
        settings["convergence_criterion"] = criterion
        if criterion != "displacement_criterion":
            settings["residual_relative_tolerance"] = values["residualRelTol"]
            settings["residual_absolute_tolerance"] = values["residualAbsTol"]
        if criterion != "residual_criterion":
            settings["displacement_relative_tolerance"] = values["displacementRelTol"]
            settings["displacement_absolute_tolerance"] = values["displacementAbsTol"]
        settings["max_iteration"] = values["maxIteration"]
        settings["line_search"] = values["lineSearch"]
        settings["use_old_stiffness_in_first_iteration"] = values["useOldStiffness"]
    solver = values["linearSolver"]
    if solver in ("cg", "bicgstab"):
        settings["linear_solver_settings"] = {
            "solver_type": solver,
            "max_iteration": values["linearMaxIteration"],
            "tolerance": values["linearTolerance"],
            "preconditioner_type": values["preconditioner"],
            "scaling": False,
        }
    elif solver != "automatic":
        settings["linear_solver_settings"] = {"solver_type": solver}
    return settings


def _resolve(node, assignment, ctx):
    """Replaces the $path / $root / $field:<id> placeholders of a template."""
    if isinstance(node, str):
        if node == "$path":
            return ctx["model_part_name"] + "." + assignment["smpPath"].replace("/", ".")
        if node == "$root":
            return ctx["model_part_name"]
        if node.startswith("$field:"):
            return assignment["values"].get(node[len("$field:"):])
        return node
    if isinstance(node, list):
        return [_resolve(item, assignment, ctx) for item in node]
    if isinstance(node, dict):
        return {key: _resolve(item, assignment, ctx) for key, item in node.items()}
    return node


def _sibling(assignment, emit):
    """The emitted sibling part of an assignment (mirrors siblingPathFor)."""
    path = assignment["smpPath"]
    parent, _, name = path.rpartition("/")
    return (parent + "/" if parent else "") + name + emit["sibling"]


_LOAD_SIBLING = {"pointLoad": "PointLoad", "imaginaryPointLoad": "ImaginaryPointLoad"}


def _load_sibling(ctx, condition_id, smp_path):
    """The dotted sibling part a load assignment's conditions were emitted into."""
    return ctx["model_part_name"] + "." + _sibling({"smpPath": smp_path}, {"sibling": _LOAD_SIBLING[condition_id]}).replace("/", ".")


def _moving_load_process(cond, assignment, ctx):
    values = assignment["values"]
    modulus = values.get("modulus", 0)
    direction = values.get("direction", [0, 0, -1])
    norm = math.sqrt(sum(x * x for x in direction))
    unit = [x / norm for x in direction] if norm >= 1e-12 else [0.0, 0.0, 0.0]
    motion = values.get("motionDirection", [1, 0, 0])
    return {
        "python_module": "set_moving_load_process",
        "kratos_module": "KratosMultiphysics.StructuralMechanicsApplication",
        "process_name": "SetMovingLoadProcess",
        "Parameters": {
            "model_part_name": ctx["model_part_name"] + "." + _sibling(assignment, cond["emit"]).replace("/", "."),
            "variable_name": "POINT_LOAD",
            "load": [modulus * x for x in unit],
            "direction": list(motion),
            "velocity": values.get("velocity", 1),
            "origin": list(values.get("origin", [0, 0, 0])),
            "motion_type": values.get("motionType", "base"),
        },
    }


def build_process(cond, assignment, ctx):
    if cond["id"] == "movingLoad":
        return _moving_load_process(cond, assignment, ctx)
    if cond["id"] == "centrifugal":
        axis = assignment["values"].get("axis", "z")
        omega = assignment["values"].get("omega", 0)
        omega = omega if isinstance(omega, (int, float)) else 0
        w2 = omega * omega
        perp = ["y", "z"] if axis == "x" else ["x", "z"] if axis == "y" else ["x", "y"]
        value = [f"{w2}*{'xyz'[i]}" if 'xyz'[i] in perp else 0 for i in range(3)]
        return {
            "python_module": "assign_vector_variable_process",
            "kratos_module": "KratosMultiphysics",
            "process_name": "AssignVectorVariableProcess",
            "Parameters": {
                "model_part_name": ctx["model_part_name"] + "." + assignment["smpPath"].replace("/", "."),
                "variable_name": "VOLUME_ACCELERATION",
                "interval": [0, "End"],
                "constrained": [False, False, False],
                "value": value,
            },
        }
    template = cond["processTemplate"]
    if template.get("python_module") != "assign_vector_variable_process":
        if not cond.get("emit"):
            return None  # every other condition uses its declarative template
        process = _resolve(template, assignment, ctx)
        process["Parameters"]["model_part_name"] = (
            ctx["model_part_name"] + "." + _sibling(assignment, cond["emit"]).replace("/", "."))
        return process
    process = _resolve(template, assignment, ctx)
    default = next((f.get("default") for f in cond.get("fields", []) if f["id"] == "constrained"), True)
    default = default if isinstance(default, bool) else True
    fixed = assignment["values"].get("constrained", default)
    fixed = fixed if isinstance(fixed, bool) else default
    value = assignment["values"].get("value", [0, 0, 0])
    process["Parameters"]["constrained"] = [fixed, fixed, fixed]
    process["Parameters"]["value"] = value if isinstance(value, list) else [0, 0, 0]
    return process


def validate(ctx):
    problems = []
    for a in ctx["assignments"]:
        if a["conditionId"] != "movingLoad":
            continue
        for field_id, what, dflt in (("direction", "load direction", [0, 0, -1]),
                                   ("motionDirection", "motion direction", [1, 0, 0])):
            v = a["values"].get(field_id, dflt)
            if math.sqrt(sum(x * x for x in v)) < 1e-12:
                problems.append(f'Moving load on "{a["smpPath"]}": the {what} is zero — give it a direction.')
    if ctx["values"].get("solverType") == "harmonic_analysis" and ctx["values"].get("harmonicType", "modal") == "direct":
        if not any(a["conditionId"] == "pointLoad" for a in ctx["assignments"]):
            problems.append('Direct harmonic analysis assembles its real load from point loads, so assign at least one "Point load".')
    thermal_materials = [m for m in ctx["materials"] if m["lawId"].startswith("thermal_")]
    if thermal_materials:
        solver_type = ctx["values"].get("solverType", "static")
        if solver_type in ("eigen_value", "harmonic_analysis"):
            problems.append(f'Thermal laws: a thermal strain has no meaning in an {"eigenvalue" if solver_type == "eigen_value" else "harmonic"} linearization — use a static or dynamic analysis, or drop the thermal law.')
        if not any(a["conditionId"] == "temperature" for a in ctx["assignments"]):
            for m in thermal_materials:
                problems.append(f'Thermal law on "{m["smpPath"]}": the law reads the nodal TEMPERATURE field, so assign a "Temperature" condition first (a constant, or from field).')
        for m in thermal_materials:
            alpha = m["values"].get("THERMAL_EXPANSION_COEFFICIENT")
            if isinstance(alpha, (int, float)) and alpha < 0:
                problems.append(f'Thermal law on "{m["smpPath"]}": THERMAL_EXPANSION_COEFFICIENT {alpha} is negative — the thermal laws refuse a negative value.')
    for a in ctx["assignments"]:
        if a["conditionId"] == "spring":
            k = a["values"].get("stiffness", [0, 0, 1000])
            if not isinstance(k, list) or math.sqrt(sum(x * x for x in k if isinstance(x, (int, float)))) < 1e-12:
                problems.append(f'Spring on "{a["smpPath"]}": give a non-zero stiffness vector.')
        elif a["conditionId"] == "pointMass":
            m = a["values"].get("mass", 0)
            if not isinstance(m, (int, float)) or not m > 0:
                problems.append(f'Point mass on "{a["smpPath"]}": the mass must be positive.')
        elif a["conditionId"] == "rigidLink":
            master = a["values"].get("masterPart", "")
            if not master:
                problems.append(f'Rigid link on "{a["smpPath"]}": name the master part.')
            elif master == a["smpPath"]:
                problems.append(f'Rigid link on "{a["smpPath"]}": the master is the slave part itself — a node cannot be its own master.')
        elif a["conditionId"] == "cyclicLink":
            master = a["values"].get("masterPart", "")
            if not master:
                problems.append(f'Cyclic symmetry on "{a["smpPath"]}": name the master part.')
            elif master == a["smpPath"]:
                problems.append(f'Cyclic symmetry on "{a["smpPath"]}": the master is the slave part itself — a node cannot be its own master.')
            angle = a["values"].get("angle", 0)
            if not isinstance(angle, (int, float)) or not (angle != 0 and abs(angle) < 360):
                problems.append(f'Cyclic symmetry on "{a["smpPath"]}": give a sector angle in degrees, not 0 or a full turn.')
        elif a["conditionId"] == "baseExcitation":
            amp = a["values"].get("amplitude", -1)
            if not isinstance(amp, (int, float)) or not amp >= 0:
                problems.append(f'Base excitation on "{a["smpPath"]}": give a non-negative amplitude.')
            f_min = a["values"].get("frequencyMin", 0)
            f_max = a["values"].get("frequencyMax", 0)
            points = a["values"].get("frequencyPoints", 0)
            if not isinstance(f_max, (int, float)) or not isinstance(f_min, (int, float)) or not f_max > f_min or not isinstance(points, (int, float)) or points < 2:
                problems.append(f'Base excitation on "{a["smpPath"]}": give a frequency range with at least two points (max > min ≥ 0).')
            if ctx["values"].get("solverType", "static") not in ("harmonic_analysis", "multi_stage"):
                problems.append(f'Base excitation on "{a["smpPath"]}": the sweep needs a harmonic analysis — the modal strategy reads TIME as the excitation frequency.')
            ra = ctx["values"].get("rayleighAlpha", 0)
            rb = ctx["values"].get("rayleighBeta", 0)
            if not (isinstance(ra, (int, float)) and ra > 0) and not (isinstance(rb, (int, float)) and rb > 0):
                problems.append(f'Base excitation on "{a["smpPath"]}": no damping is set (Rayleigh α/β are both 0) — modal peaks are unbounded; set damping (the α/β helper) first.')
    return problems


def _assign_element_values(project_parameters, ctx):
    """Assigns discrete element constants (spring stiffness, point mass) to the emitted siblings."""
    other = project_parameters.get("processes", {}).get("list_other_processes")
    if not isinstance(other, list):
        return

    def add(smp_path, variable, value, vector):
        if smp_path not in ctx["sub_model_parts"]:
            return
        other.append({
            "python_module": "assign_vector_variable_to_elements_process" if vector else "assign_scalar_variable_to_elements_process",
            "kratos_module": "KratosMultiphysics",
            "process_name": "AssignVectorVariableToElementProcess" if vector else "AssignScalarVariableToElementsProcess",
            "Parameters": {
                "model_part_name": ctx["model_part_name"] + "." + smp_path.replace("/", "."),
                "variable_name": variable,
                "value": value,
                "interval": [0, "End"],
            },
        })

    for a in ctx["assignments"]:
        if a["conditionId"] == "spring":
            sibling = _sibling({"smpPath": a["smpPath"]}, {"sibling": "Spring"})
            values = a["values"]
            for key, variable in (
                ("stiffness", "NODAL_DISPLACEMENT_STIFFNESS"),
                ("damping", "NODAL_DAMPING_RATIO"),
                ("rotationalStiffness", "NODAL_ROTATIONAL_STIFFNESS"),
                ("rotationalDamping", "NODAL_ROTATIONAL_DAMPING_RATIO"),
            ):
                v = values.get(key)
                if isinstance(v, list) and len(v) == 3 and all(isinstance(x, (int, float)) and math.isfinite(x) for x in v) and any(x != 0 for x in v):
                    add(sibling, variable, v, True)
        elif a["conditionId"] == "pointMass":
            sibling = _sibling({"smpPath": a["smpPath"]}, {"sibling": "PointMass"})
            values = a["values"]
            mass = values.get("mass")
            if isinstance(mass, (int, float)) and math.isfinite(mass) and mass > 0:
                add(sibling, "NODAL_MASS", mass, False)


def post_process(project_parameters, ctx):
    _assign_element_values(project_parameters, ctx)
    for a in ctx["assignments"]:
        if a["conditionId"] == "baseExcitation":
            f_min = a["values"].get("frequencyMin", 0)
            f_max = a["values"].get("frequencyMax", 50)
            points = max(2, round(a["values"].get("frequencyPoints", 51)))
            w_min = 2 * math.pi * f_min
            w_max = 2 * math.pi * f_max
            dt = (w_max - w_min) / (points - 1)
            project_parameters["problem_data"]["start_time"] = w_min - dt
            project_parameters["problem_data"]["end_time"] = w_max
            project_parameters["solver_settings"]["time_stepping"] = {"time_step": dt}
            return project_parameters
    if ctx["values"]["solverType"] != "eigen_value":
        return project_parameters
    project_parameters.pop("output_processes", None)
    project_parameters["processes"]["list_other_processes"].append({
        "python_module": "postprocess_eigenvalues_process",
        "kratos_module": "KratosMultiphysics.StructuralMechanicsApplication",
        "help": "This process postprocces the eigen values for GiD",
        "process_name": "PostProcessEigenvaluesProcess",
        "Parameters": {
            "result_file_name": ctx["mdpa_stem"],
            "animation_steps": 20,
            "file_format": "gid",
            "label_type": "frequency",
        },
    })
    return project_parameters


# --- declaration of "structural" generated by scripts/problemtype-to-python.mjs ---
SECTION_0 = section("problem", "Problem data",
    field("solverType", "Analysis", "enum", default="static", options=[{"value": "static", "label": "Static"}, {"value": "dynamic", "label": "Dynamic"}, {"value": "eigen_value", "label": "Eigenvalues"}, {"value": "harmonic_analysis", "label": "Harmonic"}], group="analysis"),
    field("analysisType", "Linearity", "enum", default="linear", options=[{"value": "linear", "label": "Linear"}, {"value": "non_linear", "label": "Non-linear"}], visible_when={"field": "solverType", "one_of": ["static", "dynamic", "harmonic_analysis"]}, group="analysis"),
    field("elementBase", "Element formulation", "enum", default="SmallDisplacementElement", options=[{"value": "SmallDisplacementElement", "label": "Solid small displacements"}, {"value": "SmallDisplacementBbarElement", "label": "Solid small displacements B-bar"}, {"value": "SmallDisplacementMixedVolumetricStrainElement", "label": "Solid small displacements mixed u-εvol"}, {"value": "SmallDisplacementMixedVolumetricStrainOssElement", "label": "Solid small displacements mixed u-εvol (OSS)"}, {"value": "SmallDisplacementMixedVolumetricStrainOssNonLinearElement", "label": "Solid small displacements mixed u-εvol (OSS, non-linear)"}, {"value": "SmallDisplacementMixedStrainElement", "label": "Solid small displacements mixed u-ε"}, {"value": "TotalLagrangianElement", "label": "Solid total Lagrangian"}, {"value": "UpdatedLagrangianElement", "label": "Solid updated Lagrangian"}, {"value": "TotalLagrangianMixedVolumetricStrainElement", "label": "Solid total Lagrangian mixed u-εvol"}, {"value": "TotalLagrangianQ1P0MixedElement", "label": "Solid total Lagrangian Q1P0"}, {"value": "AxisymSmallDisplacementElement", "label": "Axisymmetric small displacements"}, {"value": "AxisymTotalLagrangianElement", "label": "Axisymmetric total Lagrangian"}, {"value": "AxisymUpdatedLagrangianElement", "label": "Axisymmetric updated Lagrangian"}, {"value": "SolidShellElementSprism", "label": "Solid-shell (SPRISM 3D6N)"}, {"value": "NonLinearTimoshenkoBeamElement", "label": "Beam large displacements (nonlinear Timoshenko, recent Kratos required)"}, {"value": "LinearTimoshenkoBeamElement", "label": "Beam small displacements (Timoshenko)"}, {"value": "LinearTimoshenkoCurvedBeamElement", "label": "Beam small displacements (curved Timoshenko)"}, {"value": "CrBeamElement", "label": "Beam large displacements (corotational)"}, {"value": "CrLinearBeamElement", "label": "Beam small displacements (corotational)"}, {"value": "LinearTrussElement", "label": "Truss small displacements"}, {"value": "TotalLagrangianTrussElement", "label": "Truss large displacements"}, {"value": "TrussElement", "label": "Truss large displacements (legacy)"}, {"value": "TrussLinearElement", "label": "Truss small displacements (legacy)"}, {"value": "CableElement", "label": "Cable"}, {"value": "ShellThinElementCorotational", "label": "Shell thin corotational"}, {"value": "ShellThickElementCorotational", "label": "Shell thick corotational"}, {"value": "ShellThinElement", "label": "Shell thin"}, {"value": "MITCThickShellElement", "label": "Shell thick (MITC)"}, {"value": "MITCThickShellCorotationalElement", "label": "Shell thick corotational (MITC)"}, {"value": "CSDSG3ThickShellLinearElement", "label": "Shell thick CS-DSG3"}, {"value": "CSDSG3ThickShellCorotationalElement", "label": "Shell thick corotational CS-DSG3"}, {"value": "MembraneElement", "label": "Membrane"}, {"value": "NodalConcentratedElement", "label": "Point mass"}, {"value": "NodalConcentratedDampedElement", "label": "Point mass (damped)"}, {"value": "LineMassElement", "label": "Line mass"}, {"value": "SurfaceMassElement", "label": "Surface mass"}, {"value": "BushingElement", "label": "Bushing"}, {"value": "SpringDamperElement", "label": "Spring / damper"}], group="analysis"),
    field("schemeType", "Scheme", "enum", default="bossak", options=[{"value": "newmark", "label": "Newmark"}, {"value": "bossak", "label": "Bossak"}], visible_when=[{"field": "solverType", "equals": "dynamic"}, {"field": "timeIntegration", "equals": "implicit"}], help="Bossak damps high-frequency accelerations; Newmark does not.", group="analysis"),
    field("timeIntegration", "Time integration", "enum", default="implicit", options=[{"value": "implicit", "label": "Implicit"}, {"value": "explicit", "label": "Explicit"}], visible_when={"field": "solverType", "equals": "dynamic"}, help="Explicit advances with central differences and no system solve; the step must resolve the shortest wave transit.", group="analysis"),
    field("explicitScheme", "Explicit scheme", "enum", default="central_differences", options=[{"value": "central_differences", "label": "Central differences"}, {"value": "multi_stage", "label": "Multi-stage"}], visible_when=[{"field": "solverType", "equals": "dynamic"}, {"field": "timeIntegration", "equals": "explicit"}], group="analysis"),
    field("harmonicType", "Harmonic analysis", "enum", default="modal", options=[{"value": "modal", "label": "Modal (superposition)"}, {"value": "direct", "label": "Direct (complex solve)"}], visible_when={"field": "solverType", "equals": "harmonic_analysis"}, help="Modal superposes the eigenmodes for the steady-state response; direct solves the complex system at each frequency and needs a real load list.", group="harmonic"),
    field("harmonicDamping", "Use effective material damping", "bool", default=False, visible_when=[{"field": "solverType", "equals": "harmonic_analysis"}, {"field": "harmonicType", "equals": "modal"}], group="harmonic"),
    field("harmonicAssembleDamping", "Assemble damping matrix", "bool", default=False, visible_when=[{"field": "solverType", "equals": "harmonic_analysis"}, {"field": "harmonicType", "equals": "direct"}], group="harmonic"),
    field("startTime", "Start time", "number", default=0, unit="s", group="time"),
    field("timeStep", "Time step", "number", default=0.1, unit="s", group="time", min=0),
    field("endTime", "End time", "number", default=1, unit="s", group="time"),
    field("timeStepTable", "Time-step table", "number", default=0, visible_when=[{"field": "solverType", "equals": "dynamic"}], unit="s", help="Pairs of time and step (t,dt; …), written as the solver's time_step_table: the step shrinks (or grows) as the run passes each time. Replaces the fixed time step above while set — use that for a constant step. Rows must strictly increase in t with dt > 0.", group="time", table=True, solver_table=True),
    field("loadSteps", "Load steps", "int", default=0, min=0, group="nonlinear", visible_when=[{"field": "analysisType", "equals": "non_linear"}, {"field": "solverType", "equals": "static"}], help="Raise every load and prescribed movement from zero to its full value in this many equal steps, instead of all at once. 0 or 1 applies them at once."),
    field("convergenceCriterion", "Convergence criterion", "enum", default="residual_criterion", options=[{"value": "residual_criterion", "label": "Residual"}, {"value": "displacement_criterion", "label": "Displacement"}, {"value": "and_criterion", "label": "Residual and displacement"}, {"value": "or_criterion", "label": "Residual or displacement"}], visible_when=[{"field": "analysisType", "equals": "non_linear"}, {"field": "solverType", "one_of": ["static", "dynamic"]}], group="nonlinear"),
    field("residualRelTol", "Residual rel. tol.", "number", default=0.0001, visible_when=[{"field": "analysisType", "equals": "non_linear"}, {"field": "convergenceCriterion", "one_of": ["residual_criterion", "and_criterion", "or_criterion"]}], group="nonlinear", min=0),
    field("residualAbsTol", "Residual abs. tol.", "number", default=1e-9, visible_when=[{"field": "analysisType", "equals": "non_linear"}, {"field": "convergenceCriterion", "one_of": ["residual_criterion", "and_criterion", "or_criterion"]}], group="nonlinear", min=0),
    field("displacementRelTol", "Displacement rel. tol.", "number", default=0.0001, visible_when=[{"field": "analysisType", "equals": "non_linear"}, {"field": "convergenceCriterion", "one_of": ["displacement_criterion", "and_criterion", "or_criterion"]}], group="nonlinear", min=0),
    field("displacementAbsTol", "Displacement abs. tol.", "number", default=1e-9, visible_when=[{"field": "analysisType", "equals": "non_linear"}, {"field": "convergenceCriterion", "one_of": ["displacement_criterion", "and_criterion", "or_criterion"]}], group="nonlinear", min=0),
    field("maxIteration", "Max iterations", "int", default=10, visible_when={"field": "analysisType", "equals": "non_linear"}, group="nonlinear", min=1),
    field("lineSearch", "Line search", "bool", default=False, visible_when={"field": "analysisType", "equals": "non_linear"}, group="nonlinear"),
    field("useOldStiffness", "Use old stiffness in first iteration", "bool", default=False, visible_when={"field": "analysisType", "equals": "non_linear"}, group="nonlinear"),
    field("rayleighAlpha", "Rayleigh α (mass)", "number", default=0, visible_when={"field": "solverType", "one_of": ["dynamic", "harmonic_analysis"]}, group="dynamic", min=0),
    field("rayleighBeta", "Rayleigh β (stiffness)", "number", default=0, visible_when={"field": "solverType", "one_of": ["dynamic", "harmonic_analysis"]}, group="dynamic", min=0),
    field("eigenCount", "Number of eigenvalues", "int", default=5, visible_when={"field": "solverType", "equals": "eigen_value"}, group="eigen", min=1),
    field("eigenMaxIteration", "Max iterations", "int", default=1000, visible_when={"field": "solverType", "equals": "eigen_value"}, group="eigen", min=1),
    field("eigenTolerance", "Tolerance", "number", default=0.000001, visible_when={"field": "solverType", "equals": "eigen_value"}, group="eigen", min=0),
    field("eigenSolver", "Eigensolver", "enum", default="eigen_eigensystem", options=[{"value": "eigen_eigensystem", "label": "Eigensystem (Spectra shift-invert)"}, {"value": "spectra_sym_g_eigs_shift", "label": "Spectra shift-invert"}, {"value": "dense_eigensolver", "label": "Dense"}, {"value": "power_iteration_eigenvalue_solver", "label": "Power iteration"}, {"value": "power_iteration_highest_eigenvalue_solver", "label": "Power iteration (highest)"}], visible_when={"field": "solverType", "equals": "eigen_value"}, help="All but the dense solver need LinearSolversApplication, which the driver then requires.", group="eigen"),
    field("eigenShift", "Shift σ (ω² units)", "number", default=1000000, visible_when={"field": "eigenSolver", "equals": "spectra_sym_g_eigs_shift"}, help="Shift-invert shift for the Spectra shift solver, in eigenvalue (ω²) units. Keep it well below the first elastic eigenvalue; a free-free body needs σ > 0 because its stiffness is singular at σ = 0.", group="eigen", min=0),
    field("eigenModalDecomposition", "Compute modal decomposition", "bool", default=False, visible_when={"field": "solverType", "equals": "eigen_value"}, group="eigen"),
    field("eigenNormalizeEigenvectors", "Normalize eigenvectors with mass matrix", "bool", default=False, visible_when={"field": "solverType", "equals": "eigen_value"}, group="eigen"),
    field("linearSolver", "Solver", "enum", default="automatic", options=[{"value": "automatic", "label": "Automatic"}, {"value": "LinearSolversApplication.sparse_lu", "label": "Sparse LU"}, {"value": "cg", "label": "Conjugate gradients"}, {"value": "bicgstab", "label": "BiCGStab"}], visible_when={"field": "solverType", "one_of": ["static", "dynamic"]}, help="Automatic lets Kratos pick the default solver of the selected strategy.", group="linear"),
    field("linearMaxIteration", "Max iterations", "int", default=200, visible_when=[{"field": "solverType", "one_of": ["static", "dynamic"]}, {"field": "linearSolver", "one_of": ["cg", "bicgstab"]}], group="linear", min=1),
    field("linearTolerance", "Tolerance", "number", default=1e-7, visible_when=[{"field": "solverType", "one_of": ["static", "dynamic"]}, {"field": "linearSolver", "one_of": ["cg", "bicgstab"]}], group="linear", min=0),
    field("preconditioner", "Preconditioner", "enum", default="none", options=["none", "diagonal", "ilu", "ilu0"], visible_when=[{"field": "solverType", "one_of": ["static", "dynamic"]}, {"field": "linearSolver", "one_of": ["cg", "bicgstab"]}], group="linear"),
    field("echoLevel", "Echo level", "int", default=1, min=0, max=3, advanced=True),
    groups=[field_group("analysis", "Analysis", icon="ptSolver"), field_group("time", "Time", icon="ptTime"), field_group("nonlinear", "Non-linear iteration", icon="ptSolver"), field_group("dynamic", "Dynamic damping", icon="ptTime"), field_group("eigen", "Eigenvalue solver", icon="ptSolver"), field_group("harmonic", "Harmonic analysis", icon="ptSolver"), field_group("linear", "Linear solver", icon="ptSolver", collapsed=True)])

CONDITIONS = [
    condition("parts", "Body / Parts", list="list_other_processes", target="volume",
              fields=[],
              process_template={

              },
              help="Marks a SubModelPart as computing domain; assign a material to it."),
    condition("displacement", "Displacement", list="constraints_process_list", target="any",
              fields=[field("value", "Value [m]", "vector3", default=[0, 0, 0], temporal=True, table=True),
                      field("constrained", "Fixed", "bool", default=True)],
              process_template={
                  "python_module": "assign_vector_variable_process",
                  "kratos_module": "KratosMultiphysics",
                  "process_name": "AssignVectorVariableProcess",
                  "Parameters": {
                      "model_part_name": "$path",
                      "variable_name": "DISPLACEMENT",
                      "interval": [0, "End"],
                      "constrained": "$field:constrained",
                      "value": "$field:value",
                  },
              },
              category="constraints", icon="ptConstraint"),
    condition("rotation", "Rotation", list="constraints_process_list", target="any",
              fields=[field("value", "Value [rad]", "vector3", default=[0, 0, 0], temporal=True, table=True),
                      field("constrained", "Fixed", "bool", default=True)],
              process_template={
                  "python_module": "assign_vector_variable_process",
                  "kratos_module": "KratosMultiphysics",
                  "process_name": "AssignVectorVariableProcess",
                  "Parameters": {
                      "model_part_name": "$path",
                      "variable_name": "ROTATION",
                      "interval": [0, "End"],
                      "constrained": "$field:constrained",
                      "value": "$field:value",
                  },
              },
              help="Rotational DOFs: beam elements.", category="constraints", icon="ptConstraint"),
    condition("pressure", "Pressure", list="constraints_process_list", target="any",
              fields=[field("value", "Value [Pa]", "number", default=0, temporal=True, table=True),
                      field("constrained", "Fixed", "bool", default=True)],
              process_template={
                  "python_module": "assign_scalar_variable_process",
                  "kratos_module": "KratosMultiphysics",
                  "process_name": "AssignScalarVariableProcess",
                  "Parameters": {
                      "model_part_name": "$path",
                      "variable_name": "PRESSURE",
                      "interval": [0, "End"],
                      "constrained": "$field:constrained",
                      "value": "$field:value",
                  },
              },
              help="Nodal pressure for mixed (u-p) formulations.", category="constraints", icon="ptConstraint"),
    condition("volumetricStrain", "Volumetric strain", list="constraints_process_list", target="any",
              fields=[field("value", "Value", "number", default=0, temporal=True, table=True),
                      field("constrained", "Fixed", "bool", default=True)],
              process_template={
                  "python_module": "assign_scalar_variable_process",
                  "kratos_module": "KratosMultiphysics",
                  "process_name": "AssignScalarVariableProcess",
                  "Parameters": {
                      "model_part_name": "$path",
                      "variable_name": "VOLUMETRIC_STRAIN",
                      "interval": [0, "End"],
                      "constrained": "$field:constrained",
                      "value": "$field:value",
                  },
              },
              help="For the mixed u-εvol formulation.", category="constraints", icon="ptConstraint"),
    condition("initialVelocity", "Initial velocity", list="constraints_process_list", target="any",
              fields=[field("value", "Value [m/s]", "vector3", default=[0, 0, 0], temporal=True, table=True),
                      field("constrained", "Fixed", "bool", default=False)],
              process_template={
                  "python_module": "assign_vector_variable_process",
                  "kratos_module": "KratosMultiphysics",
                  "process_name": "AssignVectorVariableProcess",
                  "Parameters": {
                      "model_part_name": "$path",
                      "variable_name": "VELOCITY",
                      "interval": [0, 0],
                      "constrained": "$field:constrained",
                      "value": "$field:value",
                  },
              },
              help="Dynamic analysis: velocity at the first step only.", category="initial", icon="ptInitial"),
    condition("initialAcceleration", "Initial acceleration", list="constraints_process_list", target="any",
              fields=[field("value", "Value [m/s²]", "vector3", default=[0, 0, 0], temporal=True, table=True),
                      field("constrained", "Fixed", "bool", default=False)],
              process_template={
                  "python_module": "assign_vector_variable_process",
                  "kratos_module": "KratosMultiphysics",
                  "process_name": "AssignVectorVariableProcess",
                  "Parameters": {
                      "model_part_name": "$path",
                      "variable_name": "ACCELERATION",
                      "interval": [0, 0],
                      "constrained": "$field:constrained",
                      "value": "$field:value",
                  },
              },
              help="Dynamic analysis: acceleration at the first step only.", category="initial", icon="ptInitial"),
    condition("angularVelocity", "Angular velocity", list="constraints_process_list", target="any",
              fields=[field("value", "Value [rad/s]", "vector3", default=[0, 0, 0], temporal=True, table=True),
                      field("constrained", "Fixed", "bool", default=False)],
              process_template={
                  "python_module": "assign_vector_variable_process",
                  "kratos_module": "KratosMultiphysics",
                  "process_name": "AssignVectorVariableProcess",
                  "Parameters": {
                      "model_part_name": "$path",
                      "variable_name": "ANGULAR_VELOCITY",
                      "interval": [0, 0],
                      "constrained": "$field:constrained",
                      "value": "$field:value",
                  },
              },
              category="initial", icon="ptInitial"),
    condition("angularAcceleration", "Angular acceleration", list="constraints_process_list", target="any",
              fields=[field("value", "Value [rad/s²]", "vector3", default=[0, 0, 0], temporal=True, table=True),
                      field("constrained", "Fixed", "bool", default=False)],
              process_template={
                  "python_module": "assign_vector_variable_process",
                  "kratos_module": "KratosMultiphysics",
                  "process_name": "AssignVectorVariableProcess",
                  "Parameters": {
                      "model_part_name": "$path",
                      "variable_name": "ANGULAR_ACCELERATION",
                      "interval": [0, 0],
                      "constrained": "$field:constrained",
                      "value": "$field:value",
                  },
              },
              category="initial", icon="ptInitial"),
    condition("temperature", "Temperature", list="constraints_process_list", target="any",
              fields=[field("value", "Value [K]", "number", default=293.15, temporal=True, table=True),
                      field("constrained", "Fixed", "bool", default=False)],
              process_template={
                  "python_module": "assign_scalar_variable_process",
                  "kratos_module": "KratosMultiphysics",
                  "process_name": "AssignScalarVariableProcess",
                  "Parameters": {
                      "model_part_name": "$path",
                      "variable_name": "TEMPERATURE",
                      "interval": [0, 0],
                      "constrained": "$field:constrained",
                      "value": "$field:value",
                  },
              },
              help="Nodal temperature for the thermal laws (roadmap item 68): a constant, or from field of a thermal result. Read at the Gauss points; the law adds α·(T − T_ref) thermal strain.", category="initial", icon="ptInitial"),
    condition("spring", "Spring", list="loads_process_list", target="nodes",
              fields=[field("stiffness", "Stiffness [N/m]", "vector3", default=[0, 0, 1000]),
                      field("damping", "Damping ratio", "vector3", default=[0, 0, 0]),
                      field("rotationalStiffness", "Rotational stiffness [N·m/rad]", "vector3", default=[0, 0, 0]),
                      field("rotationalDamping", "Rotational damping ratio", "vector3", default=[0, 0, 0]),
                      field("partnerPart", "Partner part (blank = ground)", "smp")],
              process_template={

              },
              help="SpringDamper elements from this part's nodes to the partner part's nodes (by order), or to a fixed ground node when no partner is named (roadmap item 95). Emitted into the case mesh as a sibling part.", category="loads", icon="ptLoad", no_process=True),
    condition("pointMass", "Point mass", list="loads_process_list", target="nodes",
              fields=[field("mass", "Mass per node [kg]", "number", default=1, unit="kg"),
                      field("inertia", "Rotational inertia [kg·m²]", "number", default=0, unit="kg·m²")],
              process_template={

              },
              help="NodalConcentrated elements on this part's nodes with NODAL_MASS (roadmap item 95). Emitted into the case mesh as a sibling part.", category="loads", icon="ptLoad", no_process=True),
    condition("rigidLink", "Rigid link", list="constraints_process_list", target="nodes",
              fields=[field("masterPart", "Master part", "smp")],
              process_template={

              },
              help="Each node of this part follows the master part's node (same order) through LinearMasterSlaveConstraint rows — displacement, plus rotation when the formulation carries ROTATION dofs (roadmap item 95). The master part must differ from this part.", category="constraints", icon="ptConstraint", no_process=True),
    condition("cyclicLink", "Cyclic symmetry", list="constraints_process_list", target="nodes",
              fields=[field("masterPart", "Master part", "smp"),
                      field("axis", "Rotation axis", "enum", default="z", options=[{"value": "x", "label": "X"}, {"value": "y", "label": "Y"}, {"value": "z", "label": "Z"}]),
                      field("angle", "Sector angle [deg]", "number", default=90, unit="°"),
                      field("tolerance", "Pairing tolerance [m]", "number", default=0, unit="m")],
              process_template={

              },
              help="Ties this cut face to the master cut rotated by the sector angle about the axis (360/count for equal sectors): u_slave = R·u_master through LinearMasterSlaveConstraint rows (roadmap item 99). Nodes pair by rotated position; an unmatched node refuses the link. Pair with the Sector repeat view to see the full ring.", category="constraints", icon="ptConstraint", no_process=True),
    condition("centrifugal", "Centrifugal load", list="loads_process_list", target="volume",
              fields=[field("axis", "Rotation axis", "enum", default="z", options=[{"value": "x", "label": "X"}, {"value": "y", "label": "Y"}, {"value": "z", "label": "Z"}]),
                      field("omega", "Angular velocity [rad/s]", "number", default=0, unit="rad/s")],
              process_template={
                  "python_module": "assign_vector_variable_process",
                  "kratos_module": "KratosMultiphysics",
                  "process_name": "AssignVectorVariableProcess",
                  "Parameters": {
                      "model_part_name": "$path",
                      "variable_name": "VOLUME_ACCELERATION",
                      "interval": [0, "End"],
                      "constrained": [False, False, False],
                      "value": [0, 0, 0],
                  },
              },
              help="Rotating-frame body acceleration ω²·r about the chosen axis through the origin (roadmap item 98): written as per-component Kratos functions of x/y/z on VOLUME_ACCELERATION.", category="loads", icon="ptGravity"),
    condition("baseExcitation", "Base excitation (shake table)", list="loads_process_list", target="nodes",
              fields=[field("axis", "Shaking axis", "enum", default="z", options=[{"value": "x", "label": "X"}, {"value": "y", "label": "Y"}, {"value": "z", "label": "Z"}]),
                      field("amplitude", "Amplitude", "number", default=0.5, min=0),
                      field("amplitudeUnit", "Amplitude unit", "enum", default="g", options=[{"value": "g", "label": "g"}, {"value": "ms2", "label": "m/s²"}]),
                      field("frequencyMin", "Frequency min [Hz]", "number", default=0, min=0),
                      field("frequencyMax", "Frequency max [Hz]", "number", default=50, min=0),
                      field("frequencyPoints", "Frequency points", "int", default=51, min=2),
                      field("density", "Density override [kg/m³] (0 = Properties)", "number", default=0, min=0)],
              process_template={

              },
              help="Equivalent inertial load −m·a on this (support) part for a harmonic sweep (roadmap item 110): per-node lumped masses × amplitude written as POINT_LOAD NodalData on an emitted sibling, and the frequency range becomes the sweep's time stepping (modal harmonic reads TIME as frequency). Needs harmonic analysis and a density (Properties or the override).", category="loads", icon="ptLoad", no_process=True),
    condition("selfWeight", "Self weight", list="loads_process_list", target="volume",
              fields=[field("modulus", "Modulus [m/s²]", "number", default=9.81, temporal=True),
                      field("direction", "Direction", "vector3", default=[0, 0, -1], temporal=True)],
              process_template={
                  "python_module": "assign_vector_by_direction_process",
                  "kratos_module": "KratosMultiphysics",
                  "process_name": "AssignVectorByDirectionProcess",
                  "Parameters": {
                      "model_part_name": "$path",
                      "variable_name": "VOLUME_ACCELERATION",
                      "modulus": "$field:modulus",
                      "constrained": False,
                      "direction": "$field:direction",
                      "interval": [0, "End"],
                  },
              },
              category="loads", icon="ptGravity"),
    condition("pointLoad", "Point load", list="loads_process_list", target="nodes",
              fields=[field("modulus", "Modulus [N]", "number", default=0, temporal=True),
                      field("direction", "Direction", "vector3", default=[0, 0, -1], temporal=True)],
              process_template={
                  "python_module": "assign_vector_by_direction_to_condition_process",
                  "kratos_module": "KratosMultiphysics",
                  "process_name": "AssignVectorByDirectionToConditionProcess",
                  "Parameters": {
                      "model_part_name": "$path",
                      "variable_name": "POINT_LOAD",
                      "modulus": "$field:modulus",
                      "direction": "$field:direction",
                      "interval": [0, "End"],
                  },
              },
              category="loads", icon="ptLoad", emit={"sibling":"PointLoad","source":"nodes","family":"point","formulationField":"elementBase","axisymmetricPoint":"AxisymPointLoadCondition2D1N"}),
    condition("pointMoment", "Point moment", list="loads_process_list", target="nodes",
              fields=[field("modulus", "Modulus [N·m]", "number", default=0, temporal=True),
                      field("direction", "Direction", "vector3", default=[0, 0, -1], temporal=True)],
              process_template={
                  "python_module": "assign_vector_by_direction_to_condition_process",
                  "kratos_module": "KratosMultiphysics",
                  "process_name": "AssignVectorByDirectionToConditionProcess",
                  "Parameters": {
                      "model_part_name": "$path",
                      "variable_name": "POINT_MOMENT",
                      "modulus": "$field:modulus",
                      "direction": "$field:direction",
                      "interval": [0, "End"],
                  },
              },
              help="3D only.", category="loads", icon="ptLoad", emit={"sibling":"PointMoment","source":"nodes","family":"moment"}),
    condition("imaginaryPointLoad", "Imaginary point load", list="loads_process_list", target="nodes",
              fields=[field("modulus", "Modulus [N]", "number", default=0, temporal=True),
                      field("direction", "Direction", "vector3", default=[0, 0, -1], temporal=True)],
              process_template={
                  "python_module": "assign_vector_by_direction_to_condition_process",
                  "kratos_module": "KratosMultiphysics",
                  "process_name": "AssignVectorByDirectionToConditionProcess",
                  "Parameters": {
                      "model_part_name": "$path",
                      "variable_name": "POINT_LOAD_IMAGINARY",
                      "modulus": "$field:modulus",
                      "direction": "$field:direction",
                      "interval": [0, "End"],
                  },
              },
              help="Direct harmonic analysis: the imaginary part of a point load.", category="loads", icon="ptLoad", emit={"sibling":"ImaginaryPointLoad","source":"nodes","family":"point","formulationField":"elementBase","pointName":"ImaginaryPointLoadCondition"}),
    condition("movingLoad", "Moving load", list="loads_process_list", target="surface",
              fields=[field("modulus", "Modulus [N]", "number", default=0),
                      field("direction", "Direction", "vector3", default=[0, 0, -1]),
                      field("velocity", "Velocity [m/s]", "number", default=1, temporal=True),
                      field("motionDirection", "Motion direction", "vector3", default=[1, 0, 0]),
                      field("origin", "Origin [m]", "vector3", default=[0, 0, 0]),
                      field("motionType", "Motion type", "enum", default="base", options=[{"value": "base", "label": "Base"}, {"value": "total", "label": "Total"}])],
              process_template={
                  "python_module": "set_moving_load_process",
                  "kratos_module": "KratosMultiphysics.StructuralMechanicsApplication",
                  "process_name": "SetMovingLoadProcess",
                  "Parameters": {
                      "model_part_name": "$path",
                      "variable_name": "POINT_LOAD",
                  },
              },
              help="A load travelling along the part's line entities (bridge traffic): the lines are re-emitted as MovingLoadCondition blocks in a sibling part.", category="loads", icon="ptLoad", emit={"sibling":"MovingLoad","source":"lines","family":"moving"}),
    condition("lineLoad", "Line load", list="loads_process_list", target="surface",
              fields=[field("modulus", "Modulus [N/m]", "number", default=0, temporal=True),
                      field("direction", "Direction", "vector3", default=[0, 0, -1], temporal=True),
                      field("loadMode", "Modulus is", "enum", default="distributed", options=[{"value": "distributed", "label": "Distributed [N/m]"}, {"value": "total", "label": "Total force [N]"}])],
              process_template={
                  "python_module": "assign_vector_by_direction_to_condition_process",
                  "kratos_module": "KratosMultiphysics",
                  "process_name": "AssignVectorByDirectionToConditionProcess",
                  "Parameters": {
                      "model_part_name": "$path",
                      "variable_name": "LINE_LOAD",
                      "modulus": "$field:modulus",
                      "direction": "$field:direction",
                      "interval": [0, "End"],
                  },
              },
              category="loads", icon="ptLoad"),
    condition("surfaceLoad", "Surface load", list="loads_process_list", target="surface",
              fields=[field("modulus", "Modulus [N/m²]", "number", default=0, temporal=True),
                      field("direction", "Direction", "vector3", default=[0, 0, -1], temporal=True),
                      field("loadMode", "Modulus is", "enum", default="distributed", options=[{"value": "distributed", "label": "Distributed [N/m²]"}, {"value": "total", "label": "Total force [N]"}])],
              process_template={
                  "python_module": "assign_vector_by_direction_to_condition_process",
                  "kratos_module": "KratosMultiphysics",
                  "process_name": "AssignVectorByDirectionToConditionProcess",
                  "Parameters": {
                      "model_part_name": "$path",
                      "variable_name": "SURFACE_LOAD",
                      "modulus": "$field:modulus",
                      "direction": "$field:direction",
                      "interval": [0, "End"],
                  },
              },
              help="3D only.", category="loads", icon="ptLoad"),
    # The formulas are filled in by the generator from the face's conditions.
    condition("remoteLoad", "Remote force and moment", list="loads_process_list", target="surface",
              fields=[field("point", "Point", "vector3", default=[0, 0, 0]),
                      field("force", "Force [N]", "vector3", default=[0, 0, 0]),
                      field("moment", "Moment [N·m]", "vector3", default=[0, 0, 0])],
              process_template={
                  "python_module": "assign_vector_variable_to_conditions_process",
                  "kratos_module": "KratosMultiphysics",
                  "process_name": "AssignVectorVariableToConditionsProcess",
                  "Parameters": {"model_part_name": "$path", "variable_name": "SURFACE_LOAD", "interval": [0.0, "End"]},
              },
              help="A force and moment acting at a point, spread over the face as a linearly varying load with the same resultant. The face stays free to deform. 3D only.",
              category="loads", icon="ptLoad"),
    condition("bearingLoad", "Bearing load", list="loads_process_list", target="surface",
              fields=[field("force", "Force [N]", "vector3", default=[0, 0, 0]),
                      field("seat", "Cylinder", "enum", default="hole", options=[{"value": "hole", "label": "Hole (bearing or pin inside)"}, {"value": "shaft", "label": "Shaft (bearing around)"}])],
              process_template={
                  "python_module": "assign_vector_variable_to_conditions_process",
                  "kratos_module": "KratosMultiphysics",
                  "process_name": "AssignVectorVariableToConditionsProcess",
                  "Parameters": {"model_part_name": "$path", "variable_name": "SURFACE_LOAD", "interval": [0.0, "End"]},
              },
              help="A force a bearing or pin puts on a cylinder: a pressure with a cosine distribution over the loaded half. The cylinder's axis and radius are fitted from the part. 3D only.",
              category="loads", icon="ptLoad"),
    condition("gearLoad", "Gear load", list="loads_process_list", target="surface",
              fields=[field("diameter", "Pitch diameter [m]", "number", default=0.1),
                      field("torque", "Torque on the shaft [N·m]", "number", default=0),
                      field("pressureAngle", "Pressure angle [deg]", "number", default=20),
                      field("meshDirection", "Direction from the axis to the mesh point", "vector3", default=[0, 1, 0])],
              process_template={
                  "python_module": "assign_vector_variable_to_conditions_process",
                  "kratos_module": "KratosMultiphysics",
                  "process_name": "AssignVectorVariableToConditionsProcess",
                  "Parameters": {"model_part_name": "$path", "variable_name": "SURFACE_LOAD", "interval": [0.0, "End"]},
              },
              help="The force and torque a gear puts on the shaft surface it is assigned to. 3D only.",
              category="loads", icon="ptLoad"),
    condition("beltLoad", "Belt load", list="loads_process_list", target="surface",
              fields=[field("diameter", "This pulley's diameter [m]", "number", default=0.1),
                      field("otherDiameter", "Other pulley's diameter [m]", "number", default=0.1),
                      field("centreDistance", "Centre distance [m]", "number", default=0.5),
                      field("towards", "Direction to the other pulley", "vector3", default=[0, 1, 0]),
                      field("tightTension", "Tight side tension [N]", "number", default=0),
                      field("slackTension", "Slack side tension [N]", "number", default=0),
                      field("torqueSense", "Torque sense", "enum", default="positive", options=[{"value": "positive", "label": "Positive"}, {"value": "negative", "label": "Negative"}])],
              process_template={
                  "python_module": "assign_vector_variable_to_conditions_process",
                  "kratos_module": "KratosMultiphysics",
                  "process_name": "AssignVectorVariableToConditionsProcess",
                  "Parameters": {"model_part_name": "$path", "variable_name": "SURFACE_LOAD", "interval": [0.0, "End"]},
              },
              help="The force and torque a belt puts on the shaft surface its pulley is assigned to. A positive torque sense turns the shaft about the axis, counted along its largest global component. 3D only.",
              category="loads", icon="ptLoad"),
    condition("surfacePressure", "Surface pressure", list="loads_process_list", target="surface",
              fields=[field("value", "Value [Pa]", "number", default=0, temporal=True)],
              process_template={
                  "python_module": "assign_scalar_variable_to_conditions_process",
                  "kratos_module": "KratosMultiphysics",
                  "process_name": "AssignScalarVariableToConditionsProcess",
                  "Parameters": {
                      "model_part_name": "$path",
                      "variable_name": "POSITIVE_FACE_PRESSURE",
                      "value": "$field:value",
                      "interval": [0, "End"],
                  },
              },
              help="Pressure on boundary faces (3D) or lines (2D).", category="loads", icon="ptLoad"),
]

MATERIAL_LAWS = [
    material_law("linear_elastic_3d", "LinearElastic3DLaw",
                 variables=[field("DENSITY", "Density [kg/m³]", "number", default=7850, unit="kg/m³"),
                            field("YOUNG_MODULUS", "Young modulus [Pa]", "number", default=210000000000, unit="Pa"),
                            field("POISSON_RATIO", "Poisson ratio", "number", default=0.29)],
                 group="Elastic",
                 when={"field": "elementBase", "one_of": ["SmallDisplacementElement", "SmallDisplacementBbarElement", "SmallDisplacementMixedVolumetricStrainElement", "SmallDisplacementMixedVolumetricStrainOssElement", "SmallDisplacementMixedVolumetricStrainOssNonLinearElement", "SmallDisplacementMixedStrainElement", "TotalLagrangianElement", "UpdatedLagrangianElement", "TotalLagrangianMixedVolumetricStrainElement", "TotalLagrangianQ1P0MixedElement", "SolidShellElementSprism"]},
                 domain_size=3),
    material_law("linear_elastic_plane_strain", "LinearElasticPlaneStrain2DLaw",
                 variables=[field("DENSITY", "Density [kg/m³]", "number", default=7850, unit="kg/m³"),
                            field("YOUNG_MODULUS", "Young modulus [Pa]", "number", default=210000000000, unit="Pa"),
                            field("POISSON_RATIO", "Poisson ratio", "number", default=0.29),
                            field("THICKNESS", "Thickness [m]", "number", default=1, unit="m")],
                 group="Elastic",
                 when={"field": "elementBase", "one_of": ["SmallDisplacementElement", "SmallDisplacementBbarElement", "SmallDisplacementMixedVolumetricStrainElement", "SmallDisplacementMixedVolumetricStrainOssElement", "SmallDisplacementMixedVolumetricStrainOssNonLinearElement", "SmallDisplacementMixedStrainElement", "TotalLagrangianElement", "UpdatedLagrangianElement", "TotalLagrangianMixedVolumetricStrainElement", "TotalLagrangianQ1P0MixedElement", "SolidShellElementSprism"]},
                 domain_size=2),
    material_law("linear_elastic_plane_stress", "LinearElasticPlaneStress2DLaw",
                 variables=[field("DENSITY", "Density [kg/m³]", "number", default=7850, unit="kg/m³"),
                            field("YOUNG_MODULUS", "Young modulus [Pa]", "number", default=210000000000, unit="Pa"),
                            field("POISSON_RATIO", "Poisson ratio", "number", default=0.29),
                            field("THICKNESS", "Thickness [m]", "number", default=1, unit="m")],
                 group="Elastic",
                 when={"field": "elementBase", "one_of": ["SmallDisplacementElement", "SmallDisplacementBbarElement", "SmallDisplacementMixedVolumetricStrainElement", "SmallDisplacementMixedVolumetricStrainOssElement", "SmallDisplacementMixedVolumetricStrainOssNonLinearElement", "SmallDisplacementMixedStrainElement", "TotalLagrangianElement", "UpdatedLagrangianElement", "TotalLagrangianMixedVolumetricStrainElement", "TotalLagrangianQ1P0MixedElement", "SolidShellElementSprism", "ShellThinElement", "ShellThinElementCorotational", "ShellThickElementCorotational"]},
                 domain_size=2),
    material_law("linear_elastic_axisym", "LinearElasticAxisym2DLaw",
                 variables=[field("DENSITY", "Density [kg/m³]", "number", default=7850, unit="kg/m³"),
                            field("YOUNG_MODULUS", "Young modulus [Pa]", "number", default=210000000000, unit="Pa"),
                            field("POISSON_RATIO", "Poisson ratio", "number", default=0.29)],
                 group="Elastic",
                 when={"field": "elementBase", "one_of": ["AxisymSmallDisplacementElement", "AxisymTotalLagrangianElement", "AxisymUpdatedLagrangianElement"]},
                 domain_size=2),
    material_law("thermal_elastic_3d", "ThermalElasticIsotropic3D",
                 variables=[field("DENSITY", "Density [kg/m³]", "number", default=7850, unit="kg/m³"),
                            field("YOUNG_MODULUS", "Young modulus [Pa]", "number", default=210000000000, unit="Pa"),
                            field("POISSON_RATIO", "Poisson ratio", "number", default=0.29),
                            field("THERMAL_EXPANSION_COEFFICIENT", "Thermal expansion [1/K]", "number", default=0.000012, unit="1/K"),
                            field("REFERENCE_TEMPERATURE", "Reference temperature [K]", "number", default=293.15, unit="K")],
                 application="ConstitutiveLawsApplication",
                 group="Thermal",
                 when={"field": "elementBase", "one_of": ["SmallDisplacementElement", "SmallDisplacementBbarElement", "SmallDisplacementMixedVolumetricStrainElement", "SmallDisplacementMixedVolumetricStrainOssElement", "SmallDisplacementMixedVolumetricStrainOssNonLinearElement", "SmallDisplacementMixedStrainElement", "TotalLagrangianElement", "UpdatedLagrangianElement", "TotalLagrangianMixedVolumetricStrainElement", "TotalLagrangianQ1P0MixedElement", "SolidShellElementSprism"]},
                 domain_size=3),
    material_law("thermal_plane_strain", "ThermalLinearPlaneStrain",
                 variables=[field("DENSITY", "Density [kg/m³]", "number", default=7850, unit="kg/m³"),
                            field("YOUNG_MODULUS", "Young modulus [Pa]", "number", default=210000000000, unit="Pa"),
                            field("POISSON_RATIO", "Poisson ratio", "number", default=0.29),
                            field("THICKNESS", "Thickness [m]", "number", default=1, unit="m"),
                            field("THERMAL_EXPANSION_COEFFICIENT", "Thermal expansion [1/K]", "number", default=0.000012, unit="1/K"),
                            field("REFERENCE_TEMPERATURE", "Reference temperature [K]", "number", default=293.15, unit="K")],
                 application="ConstitutiveLawsApplication",
                 group="Thermal",
                 when={"field": "elementBase", "one_of": ["SmallDisplacementElement", "SmallDisplacementBbarElement", "SmallDisplacementMixedVolumetricStrainElement", "SmallDisplacementMixedVolumetricStrainOssElement", "SmallDisplacementMixedVolumetricStrainOssNonLinearElement", "SmallDisplacementMixedStrainElement", "TotalLagrangianElement", "UpdatedLagrangianElement", "TotalLagrangianMixedVolumetricStrainElement", "TotalLagrangianQ1P0MixedElement", "SolidShellElementSprism"]},
                 domain_size=2),
    material_law("thermal_plane_stress", "ThermalLinearPlaneStress",
                 variables=[field("DENSITY", "Density [kg/m³]", "number", default=7850, unit="kg/m³"),
                            field("YOUNG_MODULUS", "Young modulus [Pa]", "number", default=210000000000, unit="Pa"),
                            field("POISSON_RATIO", "Poisson ratio", "number", default=0.29),
                            field("THICKNESS", "Thickness [m]", "number", default=1, unit="m"),
                            field("THERMAL_EXPANSION_COEFFICIENT", "Thermal expansion [1/K]", "number", default=0.000012, unit="1/K"),
                            field("REFERENCE_TEMPERATURE", "Reference temperature [K]", "number", default=293.15, unit="K")],
                 application="ConstitutiveLawsApplication",
                 group="Thermal",
                 when={"field": "elementBase", "one_of": ["SmallDisplacementElement", "SmallDisplacementBbarElement", "SmallDisplacementMixedVolumetricStrainElement", "SmallDisplacementMixedVolumetricStrainOssElement", "SmallDisplacementMixedVolumetricStrainOssNonLinearElement", "SmallDisplacementMixedStrainElement", "TotalLagrangianElement", "UpdatedLagrangianElement", "TotalLagrangianMixedVolumetricStrainElement", "TotalLagrangianQ1P0MixedElement", "SolidShellElementSprism", "ShellThinElement", "ShellThinElementCorotational", "ShellThickElementCorotational"]},
                 domain_size=2),
    material_law("beam_2d", "BeamConstitutiveLaw",
                 variables=[field("DENSITY", "Density [kg/m³]", "number", default=7850, unit="kg/m³"),
                            field("YOUNG_MODULUS", "Young modulus [Pa]", "number", default=210000000000, unit="Pa"),
                            field("POISSON_RATIO", "Poisson ratio", "number", default=0.29),
                            field("sectionShape", "Section", "enum", default="custom", options=[{"value": "custom", "label": "Typed values"}, {"value": "rectangle", "label": "Rectangle"}, {"value": "circle", "label": "Circle"}, {"value": "pipe", "label": "Pipe"}, {"value": "ellipse", "label": "Ellipse"}, {"value": "box", "label": "Box"}]),
                            field("sectionWidth", "Width b [m]", "number", default=0.1, unit="m", visible_when={"field": "sectionShape", "one_of": ["rectangle", "ellipse", "box"]}),
                            field("sectionHeight", "Height h [m]", "number", default=0.1, unit="m", visible_when={"field": "sectionShape", "one_of": ["rectangle", "ellipse", "box"]}),
                            field("sectionDiameter", "Outer diameter [m]", "number", default=0.1, unit="m", visible_when={"field": "sectionShape", "one_of": ["circle", "pipe"]}),
                            field("sectionWall", "Wall thickness [m]", "number", default=0.005, unit="m", visible_when={"field": "sectionShape", "one_of": ["pipe", "box"]}),
                            field("AREA_EFFECTIVE_Y", "Effective shear area Y [m²]", "number", default=0, unit="m²", help="Timoshenko only. Use Section Designer, or enter an effective area. Zero uses 5/6 A for rectangles or 0.9 A for circles."),
                            field("CROSS_AREA", "Cross area [m²]", "number", default=1, unit="m²", visible_when={"field": "sectionShape", "equals": "custom"}),
                            field("I33", "Bending inertia I33 [m⁴]", "number", default=1, unit="m⁴", visible_when={"field": "sectionShape", "equals": "custom"})],
                 group="Beam",
                 when={"field": "elementBase", "one_of": ["NonLinearTimoshenkoBeamElement", "LinearTimoshenkoBeamElement", "LinearTimoshenkoCurvedBeamElement", "CrBeamElement", "CrLinearBeamElement"]},
                 domain_size=2),
    material_law("beam_3d", "BeamConstitutiveLaw",
                 variables=[field("DENSITY", "Density [kg/m³]", "number", default=7850, unit="kg/m³"),
                            field("YOUNG_MODULUS", "Young modulus [Pa]", "number", default=210000000000, unit="Pa"),
                            field("POISSON_RATIO", "Poisson ratio", "number", default=0.29),
                            field("sectionShape", "Section", "enum", default="custom", options=[{"value": "custom", "label": "Typed values"}, {"value": "rectangle", "label": "Rectangle"}, {"value": "circle", "label": "Circle"}, {"value": "pipe", "label": "Pipe"}, {"value": "ellipse", "label": "Ellipse"}, {"value": "box", "label": "Box"}]),
                            field("sectionWidth", "Width b [m]", "number", default=0.1, unit="m", visible_when={"field": "sectionShape", "one_of": ["rectangle", "ellipse", "box"]}),
                            field("sectionHeight", "Height h [m]", "number", default=0.1, unit="m", visible_when={"field": "sectionShape", "one_of": ["rectangle", "ellipse", "box"]}),
                            field("sectionDiameter", "Outer diameter [m]", "number", default=0.1, unit="m", visible_when={"field": "sectionShape", "one_of": ["circle", "pipe"]}),
                            field("sectionWall", "Wall thickness [m]", "number", default=0.005, unit="m", visible_when={"field": "sectionShape", "one_of": ["pipe", "box"]}),
                            field("AREA_EFFECTIVE_Y", "Effective shear area Y [m²]", "number", default=0, unit="m²", help="Timoshenko only. Use Section Designer, or enter an effective area. Zero uses 5/6 A for rectangles or 0.9 A for circles."),
                            field("AREA_EFFECTIVE_Z", "Effective shear area Z [m²]", "number", default=0, unit="m²", help="Timoshenko only. Use Section Designer, or enter an effective area. Zero uses 5/6 A for rectangles or 0.9 A for circles."),
                            field("CROSS_AREA", "Cross area [m²]", "number", default=1, unit="m²", visible_when={"field": "sectionShape", "equals": "custom"}),
                            field("TORSIONAL_INERTIA", "Torsional inertia [m⁴]", "number", default=1, unit="m⁴", visible_when={"field": "sectionShape", "equals": "custom"}),
                            field("I22", "Bending inertia I22 [m⁴]", "number", default=1, unit="m⁴", visible_when={"field": "sectionShape", "equals": "custom"}),
                            field("I33", "Bending inertia I33 [m⁴]", "number", default=1, unit="m⁴", visible_when={"field": "sectionShape", "equals": "custom"})],
                 group="Beam",
                 when={"field": "elementBase", "one_of": ["NonLinearTimoshenkoBeamElement", "LinearTimoshenkoBeamElement", "LinearTimoshenkoCurvedBeamElement", "CrBeamElement", "CrLinearBeamElement"]},
                 domain_size=3),
    material_law("truss", "TrussConstitutiveLaw",
                 variables=[field("DENSITY", "Density [kg/m³]", "number", default=7850, unit="kg/m³"),
                            field("YOUNG_MODULUS", "Young modulus [Pa]", "number", default=210000000000, unit="Pa"),
                            field("sectionShape", "Section", "enum", default="custom", options=[{"value": "custom", "label": "Typed values"}, {"value": "rectangle", "label": "Rectangle"}, {"value": "circle", "label": "Circle"}, {"value": "pipe", "label": "Pipe"}, {"value": "ellipse", "label": "Ellipse"}, {"value": "box", "label": "Box"}]),
                            field("sectionWidth", "Width b [m]", "number", default=0.1, unit="m", visible_when={"field": "sectionShape", "one_of": ["rectangle", "ellipse", "box"]}),
                            field("sectionHeight", "Height h [m]", "number", default=0.1, unit="m", visible_when={"field": "sectionShape", "one_of": ["rectangle", "ellipse", "box"]}),
                            field("sectionDiameter", "Outer diameter [m]", "number", default=0.1, unit="m", visible_when={"field": "sectionShape", "one_of": ["circle", "pipe"]}),
                            field("sectionWall", "Wall thickness [m]", "number", default=0.005, unit="m", visible_when={"field": "sectionShape", "one_of": ["pipe", "box"]}),
                            field("CROSS_AREA", "Cross area [m²]", "number", default=1, unit="m²", visible_when={"field": "sectionShape", "equals": "custom"}),
                            field("TRUSS_PRESTRESS_PK2", "Prestress [Pa]", "number", default=0, unit="Pa")],
                 group="Truss & cable",
                 when={"field": "elementBase", "one_of": ["LinearTrussElement", "TotalLagrangianTrussElement", "TrussElement", "TrussLinearElement", "CableElement"]}),
    material_law("shell", "ReissnerMindlinShellElasticConstitutiveLaw",
                 variables=[field("DENSITY", "Density [kg/m³]", "number", default=7850, unit="kg/m³"),
                            field("YOUNG_MODULUS", "Young modulus [Pa]", "number", default=210000000000, unit="Pa"),
                            field("POISSON_RATIO", "Poisson ratio", "number", default=0.29),
                            field("THICKNESS", "Thickness [m]", "number", default=1, unit="m")],
                 group="Shell",
                 when={"field": "elementBase", "one_of": ["MITCThickShellElement", "MITCThickShellCorotationalElement", "CSDSG3ThickShellLinearElement", "CSDSG3ThickShellCorotationalElement"]},
                 domain_size=3),
    material_law("membrane", "LinearElasticPlaneStress2DLaw",
                 variables=[field("DENSITY", "Density [kg/m³]", "number", default=7850, unit="kg/m³"),
                            field("YOUNG_MODULUS", "Young modulus [Pa]", "number", default=210000000000, unit="Pa"),
                            field("POISSON_RATIO", "Poisson ratio", "number", default=0.29),
                            field("THICKNESS", "Thickness [m]", "number", default=1, unit="m")],
                 group="Membrane",
                 when={"field": "elementBase", "one_of": ["MembraneElement"]}),
    material_law("laminate", "ThicknessIntegratedCompositeConstitutiveLaw",
                 variables=[field("DENSITY", "Density [kg/m³]", "number", default=7850, unit="kg/m³"),
                            field("plies", "Plies: thickness,angle,E1,E2,nu12,G12 per row (; separated)", "string", default="0.001,0,135000000000,10000000000,0.3,5000000000")],
                 application="ConstitutiveLawsApplication",
                 group="Composite",
                 when={"field": "elementBase", "one_of": ["MITCThickShellElement", "MITCThickShellCorotationalElement", "CSDSG3ThickShellLinearElement", "CSDSG3ThickShellCorotationalElement"]},
                 laminate={
                     "pliesField": "plies",
                 }),
    material_law("hyperelastic_3d", "HyperElastic3DLaw",
                 variables=[field("DENSITY", "Density [kg/m³]", "number", default=7850, unit="kg/m³"),
                            field("YOUNG_MODULUS", "Young modulus [Pa]", "number", default=210000000000, unit="Pa"),
                            field("POISSON_RATIO", "Poisson ratio", "number", default=0.29)],
                 application="ConstitutiveLawsApplication",
                 group="Hyperelastic",
                 when={"field": "elementBase", "one_of": ["SmallDisplacementElement", "SmallDisplacementBbarElement", "SmallDisplacementMixedVolumetricStrainElement", "SmallDisplacementMixedVolumetricStrainOssElement", "SmallDisplacementMixedVolumetricStrainOssNonLinearElement", "SmallDisplacementMixedStrainElement", "TotalLagrangianElement", "UpdatedLagrangianElement", "TotalLagrangianMixedVolumetricStrainElement", "TotalLagrangianQ1P0MixedElement", "SolidShellElementSprism"]},
                 domain_size=3),
    material_law("hyperelastic_plane_strain", "HyperElasticPlaneStrain2DLaw",
                 variables=[field("DENSITY", "Density [kg/m³]", "number", default=7850, unit="kg/m³"),
                            field("YOUNG_MODULUS", "Young modulus [Pa]", "number", default=210000000000, unit="Pa"),
                            field("POISSON_RATIO", "Poisson ratio", "number", default=0.29)],
                 application="ConstitutiveLawsApplication",
                 group="Hyperelastic",
                 when={"field": "elementBase", "one_of": ["SmallDisplacementElement", "SmallDisplacementBbarElement", "SmallDisplacementMixedVolumetricStrainElement", "SmallDisplacementMixedVolumetricStrainOssElement", "SmallDisplacementMixedVolumetricStrainOssNonLinearElement", "SmallDisplacementMixedStrainElement", "TotalLagrangianElement", "UpdatedLagrangianElement", "TotalLagrangianMixedVolumetricStrainElement", "TotalLagrangianQ1P0MixedElement", "SolidShellElementSprism"]},
                 domain_size=2),
    material_law("kirchhoff_3d", "KirchhoffSaintVenant3DLaw",
                 variables=[field("DENSITY", "Density [kg/m³]", "number", default=7850, unit="kg/m³"),
                            field("YOUNG_MODULUS", "Young modulus [Pa]", "number", default=210000000000, unit="Pa"),
                            field("POISSON_RATIO", "Poisson ratio", "number", default=0.29)],
                 application="ConstitutiveLawsApplication",
                 group="Hyperelastic",
                 when={"field": "elementBase", "one_of": ["SmallDisplacementElement", "SmallDisplacementBbarElement", "SmallDisplacementMixedVolumetricStrainElement", "SmallDisplacementMixedVolumetricStrainOssElement", "SmallDisplacementMixedVolumetricStrainOssNonLinearElement", "SmallDisplacementMixedStrainElement", "TotalLagrangianElement", "UpdatedLagrangianElement", "TotalLagrangianMixedVolumetricStrainElement", "TotalLagrangianQ1P0MixedElement", "SolidShellElementSprism"]},
                 domain_size=3),
    material_law("kirchhoff_plane_strain", "KirchhoffSaintVenantPlaneStrain2DLaw",
                 variables=[field("DENSITY", "Density [kg/m³]", "number", default=7850, unit="kg/m³"),
                            field("YOUNG_MODULUS", "Young modulus [Pa]", "number", default=210000000000, unit="Pa"),
                            field("POISSON_RATIO", "Poisson ratio", "number", default=0.29)],
                 application="ConstitutiveLawsApplication",
                 group="Hyperelastic",
                 when={"field": "elementBase", "one_of": ["SmallDisplacementElement", "SmallDisplacementBbarElement", "SmallDisplacementMixedVolumetricStrainElement", "SmallDisplacementMixedVolumetricStrainOssElement", "SmallDisplacementMixedVolumetricStrainOssNonLinearElement", "SmallDisplacementMixedStrainElement", "TotalLagrangianElement", "UpdatedLagrangianElement", "TotalLagrangianMixedVolumetricStrainElement", "TotalLagrangianQ1P0MixedElement", "SolidShellElementSprism"]},
                 domain_size=2),
    material_law("kirchhoff_plane_stress", "KirchhoffSaintVenantPlaneStress2DLaw",
                 variables=[field("DENSITY", "Density [kg/m³]", "number", default=7850, unit="kg/m³"),
                            field("YOUNG_MODULUS", "Young modulus [Pa]", "number", default=210000000000, unit="Pa"),
                            field("POISSON_RATIO", "Poisson ratio", "number", default=0.29),
                            field("THICKNESS", "Thickness [m]", "number", default=1, unit="m")],
                 application="ConstitutiveLawsApplication",
                 group="Hyperelastic",
                 when={"field": "elementBase", "one_of": ["SmallDisplacementElement", "SmallDisplacementBbarElement", "SmallDisplacementMixedVolumetricStrainElement", "SmallDisplacementMixedVolumetricStrainOssElement", "SmallDisplacementMixedVolumetricStrainOssNonLinearElement", "SmallDisplacementMixedStrainElement", "TotalLagrangianElement", "UpdatedLagrangianElement", "TotalLagrangianMixedVolumetricStrainElement", "TotalLagrangianQ1P0MixedElement", "SolidShellElementSprism", "ShellThinElement", "ShellThinElementCorotational", "ShellThickElementCorotational"]},
                 domain_size=2),
    material_law("plasticity_iso_3d", "SmallStrainIsotropicPlasticityFactory",
                 variables=[field("DENSITY", "Density [kg/m³]", "number", default=7850, unit="kg/m³"),
                            field("YOUNG_MODULUS", "Young modulus [Pa]", "number", default=210000000000, unit="Pa"),
                            field("POISSON_RATIO", "Poisson ratio", "number", default=0.29),
                            field("YIELD_STRESS", "Yield stress [Pa]", "number", default=1000000, unit="Pa"),
                            field("FRACTURE_ENERGY", "Fracture energy [J/m²]", "number", default=100, unit="J/m²"),
                            field("HARDENING_CURVE", "Hardening curve", "int", default=0),
                            field("MAXIMUM_STRESS_POSITION", "Peak stress position", "number", default=0.3),
                            field("MAXIMUM_STRESS", "Peak stress [Pa]", "number", default=2000000, unit="Pa")],
                 application="ConstitutiveLawsApplication",
                 group="Plasticity",
                 parameters={
                     "law_type": "3D",
                     "yield_surface": "VonMises",
                     "plastic_potential": "VonMises",
                 },
                 when={"field": "elementBase", "one_of": ["SmallDisplacementElement", "SmallDisplacementBbarElement", "SmallDisplacementMixedVolumetricStrainElement", "SmallDisplacementMixedVolumetricStrainOssElement", "SmallDisplacementMixedVolumetricStrainOssNonLinearElement", "SmallDisplacementMixedStrainElement", "TotalLagrangianElement", "UpdatedLagrangianElement", "TotalLagrangianMixedVolumetricStrainElement", "TotalLagrangianQ1P0MixedElement", "SolidShellElementSprism"]},
                 domain_size=3),
    material_law("plasticity_iso_plane_strain", "SmallStrainIsotropicPlasticityFactory",
                 variables=[field("DENSITY", "Density [kg/m³]", "number", default=7850, unit="kg/m³"),
                            field("YOUNG_MODULUS", "Young modulus [Pa]", "number", default=210000000000, unit="Pa"),
                            field("POISSON_RATIO", "Poisson ratio", "number", default=0.29),
                            field("YIELD_STRESS", "Yield stress [Pa]", "number", default=1000000, unit="Pa"),
                            field("FRACTURE_ENERGY", "Fracture energy [J/m²]", "number", default=100, unit="J/m²"),
                            field("HARDENING_CURVE", "Hardening curve", "int", default=0),
                            field("MAXIMUM_STRESS_POSITION", "Peak stress position", "number", default=0.3),
                            field("MAXIMUM_STRESS", "Peak stress [Pa]", "number", default=2000000, unit="Pa")],
                 application="ConstitutiveLawsApplication",
                 group="Plasticity",
                 parameters={
                     "law_type": "PlaneStrain",
                     "yield_surface": "VonMises",
                     "plastic_potential": "VonMises",
                 },
                 when={"field": "elementBase", "one_of": ["SmallDisplacementElement", "SmallDisplacementBbarElement", "SmallDisplacementMixedVolumetricStrainElement", "SmallDisplacementMixedVolumetricStrainOssElement", "SmallDisplacementMixedVolumetricStrainOssNonLinearElement", "SmallDisplacementMixedStrainElement", "TotalLagrangianElement", "UpdatedLagrangianElement", "TotalLagrangianMixedVolumetricStrainElement", "TotalLagrangianQ1P0MixedElement", "SolidShellElementSprism"]},
                 domain_size=2),
    material_law("plasticity_iso_plane_stress", "SmallStrainIsotropicPlasticityFactory",
                 variables=[field("DENSITY", "Density [kg/m³]", "number", default=7850, unit="kg/m³"),
                            field("YOUNG_MODULUS", "Young modulus [Pa]", "number", default=210000000000, unit="Pa"),
                            field("POISSON_RATIO", "Poisson ratio", "number", default=0.29),
                            field("YIELD_STRESS", "Yield stress [Pa]", "number", default=1000000, unit="Pa"),
                            field("FRACTURE_ENERGY", "Fracture energy [J/m²]", "number", default=100, unit="J/m²"),
                            field("HARDENING_CURVE", "Hardening curve", "int", default=0),
                            field("MAXIMUM_STRESS_POSITION", "Peak stress position", "number", default=0.3),
                            field("MAXIMUM_STRESS", "Peak stress [Pa]", "number", default=2000000, unit="Pa"),
                            field("THICKNESS", "Thickness [m]", "number", default=1, unit="m")],
                 application="ConstitutiveLawsApplication",
                 group="Plasticity",
                 parameters={
                     "law_type": "PlaneStress",
                     "yield_surface": "VonMises",
                     "plastic_potential": "VonMises",
                 },
                 when={"field": "elementBase", "one_of": ["SmallDisplacementElement", "SmallDisplacementBbarElement", "SmallDisplacementMixedVolumetricStrainElement", "SmallDisplacementMixedVolumetricStrainOssElement", "SmallDisplacementMixedVolumetricStrainOssNonLinearElement", "SmallDisplacementMixedStrainElement", "TotalLagrangianElement", "UpdatedLagrangianElement", "TotalLagrangianMixedVolumetricStrainElement", "TotalLagrangianQ1P0MixedElement", "SolidShellElementSprism", "ShellThinElement", "ShellThinElementCorotational", "ShellThickElementCorotational"]},
                 domain_size=2),
    material_law("plasticity_kin_3d", "SmallStrainKinematicPlasticityFactory",
                 variables=[field("DENSITY", "Density [kg/m³]", "number", default=7850, unit="kg/m³"),
                            field("YOUNG_MODULUS", "Young modulus [Pa]", "number", default=210000000000, unit="Pa"),
                            field("POISSON_RATIO", "Poisson ratio", "number", default=0.29),
                            field("YIELD_STRESS", "Yield stress [Pa]", "number", default=1000000, unit="Pa"),
                            field("FRACTURE_ENERGY", "Fracture energy [J/m²]", "number", default=100, unit="J/m²"),
                            field("HARDENING_CURVE", "Hardening curve", "int", default=0),
                            field("MAXIMUM_STRESS_POSITION", "Peak stress position", "number", default=0.3),
                            field("MAXIMUM_STRESS", "Peak stress [Pa]", "number", default=2000000, unit="Pa"),
                            field("KINEMATIC_HARDENING_TYPE", "Kinematic hardening type", "int", default=0),
                            field("KINEMATIC_PLASTICITY_PARAMETERS", "Kinematic hardening parameters", "vector3", default=[1000000000, 0, 0])],
                 application="ConstitutiveLawsApplication",
                 group="Plasticity",
                 parameters={
                     "law_type": "3D",
                     "yield_surface": "VonMises",
                     "plastic_potential": "VonMises",
                 },
                 when={"field": "elementBase", "one_of": ["SmallDisplacementElement", "SmallDisplacementBbarElement", "SmallDisplacementMixedVolumetricStrainElement", "SmallDisplacementMixedVolumetricStrainOssElement", "SmallDisplacementMixedVolumetricStrainOssNonLinearElement", "SmallDisplacementMixedStrainElement", "TotalLagrangianElement", "UpdatedLagrangianElement", "TotalLagrangianMixedVolumetricStrainElement", "TotalLagrangianQ1P0MixedElement", "SolidShellElementSprism"]},
                 domain_size=3),
    material_law("plasticity_kin_plane_stress", "SmallStrainKinematicPlasticityFactory",
                 variables=[field("DENSITY", "Density [kg/m³]", "number", default=7850, unit="kg/m³"),
                            field("YOUNG_MODULUS", "Young modulus [Pa]", "number", default=210000000000, unit="Pa"),
                            field("POISSON_RATIO", "Poisson ratio", "number", default=0.29),
                            field("YIELD_STRESS", "Yield stress [Pa]", "number", default=1000000, unit="Pa"),
                            field("FRACTURE_ENERGY", "Fracture energy [J/m²]", "number", default=100, unit="J/m²"),
                            field("HARDENING_CURVE", "Hardening curve", "int", default=0),
                            field("MAXIMUM_STRESS_POSITION", "Peak stress position", "number", default=0.3),
                            field("MAXIMUM_STRESS", "Peak stress [Pa]", "number", default=2000000, unit="Pa"),
                            field("KINEMATIC_HARDENING_TYPE", "Kinematic hardening type", "int", default=0),
                            field("KINEMATIC_PLASTICITY_PARAMETERS", "Kinematic hardening parameters", "vector3", default=[1000000000, 0, 0]),
                            field("THICKNESS", "Thickness [m]", "number", default=1, unit="m")],
                 application="ConstitutiveLawsApplication",
                 group="Plasticity",
                 parameters={
                     "law_type": "PlaneStress",
                     "yield_surface": "VonMises",
                     "plastic_potential": "VonMises",
                 },
                 when={"field": "elementBase", "one_of": ["SmallDisplacementElement", "SmallDisplacementBbarElement", "SmallDisplacementMixedVolumetricStrainElement", "SmallDisplacementMixedVolumetricStrainOssElement", "SmallDisplacementMixedVolumetricStrainOssNonLinearElement", "SmallDisplacementMixedStrainElement", "TotalLagrangianElement", "UpdatedLagrangianElement", "TotalLagrangianMixedVolumetricStrainElement", "TotalLagrangianQ1P0MixedElement", "SolidShellElementSprism"]},
                 domain_size=2),
    material_law("plasticity_finite_iso_3d", "FiniteStrainIsotropicPlasticity3DVonMisesVonMises",
                 variables=[field("DENSITY", "Density [kg/m³]", "number", default=7850, unit="kg/m³"),
                            field("YOUNG_MODULUS", "Young modulus [Pa]", "number", default=210000000000, unit="Pa"),
                            field("POISSON_RATIO", "Poisson ratio", "number", default=0.29),
                            field("YIELD_STRESS", "Yield stress [Pa]", "number", default=1000000, unit="Pa"),
                            field("FRACTURE_ENERGY", "Fracture energy [J/m²]", "number", default=100, unit="J/m²"),
                            field("HARDENING_CURVE", "Hardening curve", "int", default=0),
                            field("MAXIMUM_STRESS_POSITION", "Peak stress position", "number", default=0.3),
                            field("MAXIMUM_STRESS", "Peak stress [Pa]", "number", default=2000000, unit="Pa")],
                 application="ConstitutiveLawsApplication",
                 group="Plasticity",
                 when={"field": "elementBase", "one_of": ["SmallDisplacementElement", "SmallDisplacementBbarElement", "SmallDisplacementMixedVolumetricStrainElement", "SmallDisplacementMixedVolumetricStrainOssElement", "SmallDisplacementMixedVolumetricStrainOssNonLinearElement", "SmallDisplacementMixedStrainElement", "TotalLagrangianElement", "UpdatedLagrangianElement", "TotalLagrangianMixedVolumetricStrainElement", "TotalLagrangianQ1P0MixedElement", "SolidShellElementSprism"]},
                 domain_size=3),
    material_law("plasticity_finite_iso_plane_stress", "FiniteStrainIsotropicPlasticityPlaneStressVonMisesVonMises",
                 variables=[field("DENSITY", "Density [kg/m³]", "number", default=7850, unit="kg/m³"),
                            field("YOUNG_MODULUS", "Young modulus [Pa]", "number", default=210000000000, unit="Pa"),
                            field("POISSON_RATIO", "Poisson ratio", "number", default=0.29),
                            field("YIELD_STRESS", "Yield stress [Pa]", "number", default=1000000, unit="Pa"),
                            field("FRACTURE_ENERGY", "Fracture energy [J/m²]", "number", default=100, unit="J/m²"),
                            field("HARDENING_CURVE", "Hardening curve", "int", default=0),
                            field("MAXIMUM_STRESS_POSITION", "Peak stress position", "number", default=0.3),
                            field("MAXIMUM_STRESS", "Peak stress [Pa]", "number", default=2000000, unit="Pa"),
                            field("THICKNESS", "Thickness [m]", "number", default=1, unit="m")],
                 application="ConstitutiveLawsApplication",
                 group="Plasticity",
                 when={"field": "elementBase", "one_of": ["SmallDisplacementElement", "SmallDisplacementBbarElement", "SmallDisplacementMixedVolumetricStrainElement", "SmallDisplacementMixedVolumetricStrainOssElement", "SmallDisplacementMixedVolumetricStrainOssNonLinearElement", "SmallDisplacementMixedStrainElement", "TotalLagrangianElement", "UpdatedLagrangianElement", "TotalLagrangianMixedVolumetricStrainElement", "TotalLagrangianQ1P0MixedElement", "SolidShellElementSprism", "ShellThinElement", "ShellThinElementCorotational", "ShellThickElementCorotational"]},
                 domain_size=2),
    material_law("plasticity_finite_kin_3d", "FiniteStrainKinematicPlasticity3DVonMisesVonMises",
                 variables=[field("DENSITY", "Density [kg/m³]", "number", default=7850, unit="kg/m³"),
                            field("YOUNG_MODULUS", "Young modulus [Pa]", "number", default=210000000000, unit="Pa"),
                            field("POISSON_RATIO", "Poisson ratio", "number", default=0.29),
                            field("YIELD_STRESS", "Yield stress [Pa]", "number", default=1000000, unit="Pa"),
                            field("FRACTURE_ENERGY", "Fracture energy [J/m²]", "number", default=100, unit="J/m²"),
                            field("HARDENING_CURVE", "Hardening curve", "int", default=0),
                            field("MAXIMUM_STRESS_POSITION", "Peak stress position", "number", default=0.3),
                            field("MAXIMUM_STRESS", "Peak stress [Pa]", "number", default=2000000, unit="Pa"),
                            field("KINEMATIC_HARDENING_TYPE", "Kinematic hardening type", "int", default=0),
                            field("KINEMATIC_PLASTICITY_PARAMETERS", "Kinematic hardening parameters", "vector3", default=[1000000000, 0, 0])],
                 application="ConstitutiveLawsApplication",
                 group="Plasticity",
                 when={"field": "elementBase", "one_of": ["SmallDisplacementElement", "SmallDisplacementBbarElement", "SmallDisplacementMixedVolumetricStrainElement", "SmallDisplacementMixedVolumetricStrainOssElement", "SmallDisplacementMixedVolumetricStrainOssNonLinearElement", "SmallDisplacementMixedStrainElement", "TotalLagrangianElement", "UpdatedLagrangianElement", "TotalLagrangianMixedVolumetricStrainElement", "TotalLagrangianQ1P0MixedElement", "SolidShellElementSprism"]},
                 domain_size=3),
    material_law("plasticity_finite_kin_plane_stress", "FiniteStrainKinematicPlasticityPlaneStressVonMisesVonMises",
                 variables=[field("DENSITY", "Density [kg/m³]", "number", default=7850, unit="kg/m³"),
                            field("YOUNG_MODULUS", "Young modulus [Pa]", "number", default=210000000000, unit="Pa"),
                            field("POISSON_RATIO", "Poisson ratio", "number", default=0.29),
                            field("YIELD_STRESS", "Yield stress [Pa]", "number", default=1000000, unit="Pa"),
                            field("FRACTURE_ENERGY", "Fracture energy [J/m²]", "number", default=100, unit="J/m²"),
                            field("HARDENING_CURVE", "Hardening curve", "int", default=0),
                            field("MAXIMUM_STRESS_POSITION", "Peak stress position", "number", default=0.3),
                            field("MAXIMUM_STRESS", "Peak stress [Pa]", "number", default=2000000, unit="Pa"),
                            field("KINEMATIC_HARDENING_TYPE", "Kinematic hardening type", "int", default=0),
                            field("KINEMATIC_PLASTICITY_PARAMETERS", "Kinematic hardening parameters", "vector3", default=[1000000000, 0, 0]),
                            field("THICKNESS", "Thickness [m]", "number", default=1, unit="m")],
                 application="ConstitutiveLawsApplication",
                 group="Plasticity",
                 when={"field": "elementBase", "one_of": ["SmallDisplacementElement", "SmallDisplacementBbarElement", "SmallDisplacementMixedVolumetricStrainElement", "SmallDisplacementMixedVolumetricStrainOssElement", "SmallDisplacementMixedVolumetricStrainOssNonLinearElement", "SmallDisplacementMixedStrainElement", "TotalLagrangianElement", "UpdatedLagrangianElement", "TotalLagrangianMixedVolumetricStrainElement", "TotalLagrangianQ1P0MixedElement", "SolidShellElementSprism", "ShellThinElement", "ShellThinElementCorotational", "ShellThickElementCorotational"]},
                 domain_size=2),
    material_law("plasticity_j2_3d", "SmallStrainJ2Plasticity3DLaw",
                 variables=[field("DENSITY", "Density [kg/m³]", "number", default=7850, unit="kg/m³"),
                            field("YOUNG_MODULUS", "Young modulus [Pa]", "number", default=210000000000, unit="Pa"),
                            field("POISSON_RATIO", "Poisson ratio", "number", default=0.29),
                            field("YIELD_STRESS", "Yield stress [Pa]", "number", default=5500000, unit="Pa"),
                            field("REFERENCE_HARDENING_MODULUS", "Reference hardening modulus", "number", default=1),
                            field("ISOTROPIC_HARDENING_MODULUS", "Isotropic hardening modulus", "number", default=0.12924),
                            field("INFINITY_HARDENING_MODULUS", "Saturation hardening modulus", "number", default=0),
                            field("HARDENING_EXPONENT", "Hardening exponent", "number", default=1)],
                 application="ConstitutiveLawsApplication",
                 group="Plasticity",
                 when={"field": "elementBase", "one_of": ["SmallDisplacementElement", "SmallDisplacementBbarElement", "SmallDisplacementMixedVolumetricStrainElement", "SmallDisplacementMixedVolumetricStrainOssElement", "SmallDisplacementMixedVolumetricStrainOssNonLinearElement", "SmallDisplacementMixedStrainElement", "TotalLagrangianElement", "UpdatedLagrangianElement", "TotalLagrangianMixedVolumetricStrainElement", "TotalLagrangianQ1P0MixedElement", "SolidShellElementSprism"]},
                 domain_size=3),
    material_law("plasticity_j2_plane_strain", "SmallStrainJ2PlasticityPlaneStrain2DLaw",
                 variables=[field("DENSITY", "Density [kg/m³]", "number", default=7850, unit="kg/m³"),
                            field("YOUNG_MODULUS", "Young modulus [Pa]", "number", default=210000000000, unit="Pa"),
                            field("POISSON_RATIO", "Poisson ratio", "number", default=0.29),
                            field("YIELD_STRESS", "Yield stress [Pa]", "number", default=5500000, unit="Pa"),
                            field("REFERENCE_HARDENING_MODULUS", "Reference hardening modulus", "number", default=1),
                            field("ISOTROPIC_HARDENING_MODULUS", "Isotropic hardening modulus", "number", default=0.12924),
                            field("INFINITY_HARDENING_MODULUS", "Saturation hardening modulus", "number", default=0),
                            field("HARDENING_EXPONENT", "Hardening exponent", "number", default=1)],
                 application="ConstitutiveLawsApplication",
                 group="Plasticity",
                 when={"field": "elementBase", "one_of": ["SmallDisplacementElement", "SmallDisplacementBbarElement", "SmallDisplacementMixedVolumetricStrainElement", "SmallDisplacementMixedVolumetricStrainOssElement", "SmallDisplacementMixedVolumetricStrainOssNonLinearElement", "SmallDisplacementMixedStrainElement", "TotalLagrangianElement", "UpdatedLagrangianElement", "TotalLagrangianMixedVolumetricStrainElement", "TotalLagrangianQ1P0MixedElement", "SolidShellElementSprism"]},
                 domain_size=2),
    material_law("damage_iso_3d", "SmallStrainIsotropicDamageFactory",
                 variables=[field("DENSITY", "Density [kg/m³]", "number", default=7850, unit="kg/m³"),
                            field("YOUNG_MODULUS", "Young modulus [Pa]", "number", default=210000000000, unit="Pa"),
                            field("POISSON_RATIO", "Poisson ratio", "number", default=0.29),
                            field("YIELD_STRESS", "Yield stress [Pa]", "number", default=1000000, unit="Pa"),
                            field("FRACTURE_ENERGY", "Fracture energy [J/m²]", "number", default=100, unit="J/m²"),
                            field("SOFTENING_TYPE", "Softening type", "int", default=0)],
                 application="ConstitutiveLawsApplication",
                 group="Damage",
                 parameters={
                     "law_type": "3D",
                     "yield_surface": "VonMises",
                     "plastic_potential": "VonMises",
                 },
                 when={"field": "elementBase", "one_of": ["SmallDisplacementElement", "SmallDisplacementBbarElement", "SmallDisplacementMixedVolumetricStrainElement", "SmallDisplacementMixedVolumetricStrainOssElement", "SmallDisplacementMixedVolumetricStrainOssNonLinearElement", "SmallDisplacementMixedStrainElement", "TotalLagrangianElement", "UpdatedLagrangianElement", "TotalLagrangianMixedVolumetricStrainElement", "TotalLagrangianQ1P0MixedElement", "SolidShellElementSprism"]},
                 domain_size=3),
    material_law("damage_iso_plane_strain", "SmallStrainIsotropicDamageFactory",
                 variables=[field("DENSITY", "Density [kg/m³]", "number", default=7850, unit="kg/m³"),
                            field("YOUNG_MODULUS", "Young modulus [Pa]", "number", default=210000000000, unit="Pa"),
                            field("POISSON_RATIO", "Poisson ratio", "number", default=0.29),
                            field("YIELD_STRESS", "Yield stress [Pa]", "number", default=1000000, unit="Pa"),
                            field("FRACTURE_ENERGY", "Fracture energy [J/m²]", "number", default=100, unit="J/m²"),
                            field("SOFTENING_TYPE", "Softening type", "int", default=0)],
                 application="ConstitutiveLawsApplication",
                 group="Damage",
                 parameters={
                     "law_type": "PlaneStrain",
                     "yield_surface": "VonMises",
                     "plastic_potential": "VonMises",
                 },
                 when={"field": "elementBase", "one_of": ["SmallDisplacementElement", "SmallDisplacementBbarElement", "SmallDisplacementMixedVolumetricStrainElement", "SmallDisplacementMixedVolumetricStrainOssElement", "SmallDisplacementMixedVolumetricStrainOssNonLinearElement", "SmallDisplacementMixedStrainElement", "TotalLagrangianElement", "UpdatedLagrangianElement", "TotalLagrangianMixedVolumetricStrainElement", "TotalLagrangianQ1P0MixedElement", "SolidShellElementSprism"]},
                 domain_size=2),
    material_law("damage_iso_plane_stress", "SmallStrainIsotropicDamageFactory",
                 variables=[field("DENSITY", "Density [kg/m³]", "number", default=7850, unit="kg/m³"),
                            field("YOUNG_MODULUS", "Young modulus [Pa]", "number", default=210000000000, unit="Pa"),
                            field("POISSON_RATIO", "Poisson ratio", "number", default=0.29),
                            field("YIELD_STRESS", "Yield stress [Pa]", "number", default=1000000, unit="Pa"),
                            field("FRACTURE_ENERGY", "Fracture energy [J/m²]", "number", default=100, unit="J/m²"),
                            field("SOFTENING_TYPE", "Softening type", "int", default=0),
                            field("THICKNESS", "Thickness [m]", "number", default=1, unit="m")],
                 application="ConstitutiveLawsApplication",
                 group="Damage",
                 parameters={
                     "law_type": "PlaneStress",
                     "yield_surface": "VonMises",
                     "plastic_potential": "VonMises",
                 },
                 when={"field": "elementBase", "one_of": ["SmallDisplacementElement", "SmallDisplacementBbarElement", "SmallDisplacementMixedVolumetricStrainElement", "SmallDisplacementMixedVolumetricStrainOssElement", "SmallDisplacementMixedVolumetricStrainOssNonLinearElement", "SmallDisplacementMixedStrainElement", "TotalLagrangianElement", "UpdatedLagrangianElement", "TotalLagrangianMixedVolumetricStrainElement", "TotalLagrangianQ1P0MixedElement", "SolidShellElementSprism"]},
                 domain_size=2),
    material_law("damage_plastic_3d", "AssociativePlasticDamageModel3DVonMises",
                 variables=[field("DENSITY", "Density [kg/m³]", "number", default=7850, unit="kg/m³"),
                            field("YOUNG_MODULUS", "Young modulus [Pa]", "number", default=210000000000, unit="Pa"),
                            field("POISSON_RATIO", "Poisson ratio", "number", default=0.29),
                            field("YIELD_STRESS", "Yield stress [Pa]", "number", default=1000000, unit="Pa"),
                            field("FRACTURE_ENERGY", "Fracture energy [J/m²]", "number", default=100, unit="J/m²"),
                            field("HARDENING_CURVE", "Hardening curve", "int", default=0)],
                 application="ConstitutiveLawsApplication",
                 group="Damage",
                 when={"field": "elementBase", "one_of": ["SmallDisplacementElement", "SmallDisplacementBbarElement", "SmallDisplacementMixedVolumetricStrainElement", "SmallDisplacementMixedVolumetricStrainOssElement", "SmallDisplacementMixedVolumetricStrainOssNonLinearElement", "SmallDisplacementMixedStrainElement", "TotalLagrangianElement", "UpdatedLagrangianElement", "TotalLagrangianMixedVolumetricStrainElement", "TotalLagrangianQ1P0MixedElement", "SolidShellElementSprism"]},
                 domain_size=3),
    material_law("viscous_maxwell_3d", "ViscousGeneralizedMaxwell3D",
                 variables=[field("DENSITY", "Density [kg/m³]", "number", default=7850, unit="kg/m³"),
                            field("YOUNG_MODULUS", "Young modulus [Pa]", "number", default=210000000000, unit="Pa"),
                            field("POISSON_RATIO", "Poisson ratio", "number", default=0.29),
                            field("VISCOUS_PARAMETER", "Viscous parameter", "number", default=0.15),
                            field("DELAY_TIME", "Delay time [s]", "number", default=100, unit="s")],
                 application="ConstitutiveLawsApplication",
                 group="Viscous",
                 when={"field": "elementBase", "one_of": ["SmallDisplacementElement", "SmallDisplacementBbarElement", "SmallDisplacementMixedVolumetricStrainElement", "SmallDisplacementMixedVolumetricStrainOssElement", "SmallDisplacementMixedVolumetricStrainOssNonLinearElement", "SmallDisplacementMixedStrainElement", "TotalLagrangianElement", "UpdatedLagrangianElement", "TotalLagrangianMixedVolumetricStrainElement", "TotalLagrangianQ1P0MixedElement", "SolidShellElementSprism"]},
                 domain_size=3),
    material_law("viscous_kelvin_3d", "ViscousGeneralizedKelvin3D",
                 variables=[field("DENSITY", "Density [kg/m³]", "number", default=7850, unit="kg/m³"),
                            field("YOUNG_MODULUS", "Young modulus [Pa]", "number", default=210000000000, unit="Pa"),
                            field("POISSON_RATIO", "Poisson ratio", "number", default=0.29),
                            field("DELAY_TIME", "Delay time [s]", "number", default=1, unit="s")],
                 application="ConstitutiveLawsApplication",
                 group="Viscous",
                 when={"field": "elementBase", "one_of": ["SmallDisplacementElement", "SmallDisplacementBbarElement", "SmallDisplacementMixedVolumetricStrainElement", "SmallDisplacementMixedVolumetricStrainOssElement", "SmallDisplacementMixedVolumetricStrainOssNonLinearElement", "SmallDisplacementMixedStrainElement", "TotalLagrangianElement", "UpdatedLagrangianElement", "TotalLagrangianMixedVolumetricStrainElement", "TotalLagrangianQ1P0MixedElement", "SolidShellElementSprism"]},
                 domain_size=3),
    material_law("point_mass", "",
                 variables=[field("NODAL_MASS", "Point mass [kg]", "number", default=1, unit="kg"),
                            field("NODAL_INERTIA", "Rotational inertia [kg·m²]", "vector3", unit="kg·m²"),
                            field("NODAL_DISPLACEMENT_STIFFNESS", "Spring stiffness [N/m]", "vector3", unit="N/m"),
                            field("NODAL_DAMPING_RATIO", "Damper coefficient [N·s/m]", "vector3", unit="N·s/m")],
                 group="Discrete",
                 when={"field": "elementBase", "one_of": ["NodalConcentratedElement", "NodalConcentratedDampedElement"]}),
    material_law("spring", "",
                 variables=[field("NODAL_DISPLACEMENT_STIFFNESS", "Translational stiffness [N/m]", "vector3", unit="N/m"),
                            field("NODAL_ROTATIONAL_STIFFNESS", "Rotational stiffness [N·m/rad]", "vector3", unit="N·m/rad"),
                            field("NODAL_DAMPING_RATIO", "Translational damper [N·s/m]", "vector3", unit="N·s/m"),
                            field("NODAL_ROTATIONAL_DAMPING_RATIO", "Rotational damper [N·m·s/rad]", "vector3", unit="N·m·s/rad")],
                 group="Discrete",
                 when={"field": "elementBase", "one_of": ["SpringDamperElement"]}),
    material_law("bushing", "",
                 variables=[field("NODAL_DISPLACEMENT_STIFFNESS", "Translational stiffness [N/m]", "vector3", unit="N/m"),
                            field("NODAL_ROTATIONAL_STIFFNESS", "Rotational stiffness [N·m/rad]", "vector3", unit="N·m/rad")],
                 group="Discrete",
                 when={"field": "elementBase", "one_of": ["BushingElement"]},
                 domain_size=3),
    material_law("line_mass", "",
                 variables=[field("DENSITY", "Density [kg/m³]", "number", default=7850, unit="kg/m³"),
                            field("CROSS_AREA", "Cross area [m²]", "number", default=1, unit="m²")],
                 group="Discrete",
                 when={"field": "elementBase", "one_of": ["LineMassElement"]},
                 domain_size=3),
    material_law("surface_mass", "",
                 variables=[field("DENSITY", "Density [kg/m³]", "number", default=7850, unit="kg/m³"),
                            field("THICKNESS", "Thickness [m]", "number", default=1, unit="m")],
                 group="Discrete",
                 when={"field": "elementBase", "one_of": ["SurfaceMassElement"]},
                 domain_size=3),
]

# define_problemtype(...) arguments:
#   description="Static / dynamic / eigenvalue / harmonic solid, beam, truss, shell, membrane and mass/spring mechanics (StructuralMechanicsApplication)",
#   icon="ptStructural",
#   family="solid",
#   analysis_stage="KratosMultiphysics.StructuralMechanicsApplication.structural_mechanics_analysis",
#   model_part_name="Structure",
#   materials_file_name="StructuralMaterials.json",
#   domain_sizes=[2, 3],
#   parts_condition="parts",
#   mesh_naming={
#       "elements": {
#           "field": "elementBase",
#           "names": {
#               "SmallDisplacementElement": {
#                   "2": {
#                       "3": "SmallDisplacementElement2D3N",
#                       "4": "SmallDisplacementElement2D4N",
#                       "6": "SmallDisplacementElement2D6N",
#                       "8": "SmallDisplacementElement2D8N",
#                       "9": "SmallDisplacementElement2D9N",
#                       "10": "SmallDisplacementElement2D10N",
#                       "15": "SmallDisplacementElement2D15N",
#                   },
#                   "3": {
#                       "4": "SmallDisplacementElement3D4N",
#                       "5": "SmallDisplacementElement3D5N",
#                       "6": "SmallDisplacementElement3D6N",
#                       "8": "SmallDisplacementElement3D8N",
#                       "10": "SmallDisplacementElement3D10N",
#                       "13": "SmallDisplacementElement3D13N",
#                       "15": "SmallDisplacementElement3D15N",
#                       "20": "SmallDisplacementElement3D20N",
#                       "27": "SmallDisplacementElement3D27N",
#                   },
#               },
#               "SmallDisplacementBbarElement": {
#                   "2": {
#                       "4": "SmallDisplacementBbarElement2D4N",
#                   },
#                   "3": {
#                       "8": "SmallDisplacementBbarElement3D8N",
#                   },
#               },
#               "SmallDisplacementMixedVolumetricStrainElement": {
#                   "2": {
#                       "3": "SmallDisplacementMixedVolumetricStrainElement2D3N",
#                       "4": "SmallDisplacementMixedVolumetricStrainElement2D4N",
#                   },
#                   "3": {
#                       "4": "SmallDisplacementMixedVolumetricStrainElement3D4N",
#                       "8": "SmallDisplacementMixedVolumetricStrainElement3D8N",
#                   },
#               },
#               "SmallDisplacementMixedVolumetricStrainOssElement": {
#                   "2": {
#                       "3": "SmallDisplacementMixedVolumetricStrainOssElement2D3N",
#                       "4": "SmallDisplacementMixedVolumetricStrainOssElement2D4N",
#                   },
#                   "3": {
#                       "4": "SmallDisplacementMixedVolumetricStrainOssElement3D4N",
#                       "8": "SmallDisplacementMixedVolumetricStrainOssElement3D8N",
#                   },
#               },
#               "SmallDisplacementMixedVolumetricStrainOssNonLinearElement": {
#                   "2": {
#                       "3": "SmallDisplacementMixedVolumetricStrainOssNonLinearElement2D3N",
#                       "4": "SmallDisplacementMixedVolumetricStrainOssNonLinearElement2D4N",
#                   },
#                   "3": {
#                       "4": "SmallDisplacementMixedVolumetricStrainOssNonLinearElement3D4N",
#                       "8": "SmallDisplacementMixedVolumetricStrainOssNonLinearElement3D8N",
#                   },
#               },
#               "SmallDisplacementMixedStrainElement": {
#                   "2": {
#                       "3": "SmallDisplacementMixedStrainElement2D3N",
#                       "4": "SmallDisplacementMixedStrainElement2D4N",
#                   },
#                   "3": {
#                       "4": "SmallDisplacementMixedStrainElement3D4N",
#                       "8": "SmallDisplacementMixedStrainElement3D8N",
#                   },
#               },
#               "TotalLagrangianElement": {
#                   "2": {
#                       "3": "TotalLagrangianElement2D3N",
#                       "4": "TotalLagrangianElement2D4N",
#                       "6": "TotalLagrangianElement2D6N",
#                       "8": "TotalLagrangianElement2D8N",
#                       "9": "TotalLagrangianElement2D9N",
#                       "10": "TotalLagrangianElement2D10N",
#                       "15": "TotalLagrangianElement2D15N",
#                   },
#                   "3": {
#                       "4": "TotalLagrangianElement3D4N",
#                       "5": "TotalLagrangianElement3D5N",
#                       "6": "TotalLagrangianElement3D6N",
#                       "8": "TotalLagrangianElement3D8N",
#                       "10": "TotalLagrangianElement3D10N",
#                       "13": "TotalLagrangianElement3D13N",
#                       "15": "TotalLagrangianElement3D15N",
#                       "20": "TotalLagrangianElement3D20N",
#                       "27": "TotalLagrangianElement3D27N",
#                   },
#               },
#               "UpdatedLagrangianElement": {
#                   "2": {
#                       "3": "UpdatedLagrangianElement2D3N",
#                       "4": "UpdatedLagrangianElement2D4N",
#                       "6": "UpdatedLagrangianElement2D6N",
#                       "8": "UpdatedLagrangianElement2D8N",
#                       "9": "UpdatedLagrangianElement2D9N",
#                       "10": "UpdatedLagrangianElement2D10N",
#                       "15": "UpdatedLagrangianElement2D15N",
#                   },
#                   "3": {
#                       "4": "UpdatedLagrangianElement3D4N",
#                       "5": "UpdatedLagrangianElement3D5N",
#                       "6": "UpdatedLagrangianElement3D6N",
#                       "8": "UpdatedLagrangianElement3D8N",
#                       "10": "UpdatedLagrangianElement3D10N",
#                       "13": "UpdatedLagrangianElement3D13N",
#                       "15": "UpdatedLagrangianElement3D15N",
#                       "20": "UpdatedLagrangianElement3D20N",
#                       "27": "UpdatedLagrangianElement3D27N",
#                   },
#               },
#               "TotalLagrangianMixedVolumetricStrainElement": {
#                   "2": {
#                       "3": "TotalLagrangianMixedVolumetricStrainElement2D3N",
#                   },
#                   "3": {
#                       "4": "TotalLagrangianMixedVolumetricStrainElement3D4N",
#                   },
#               },
#               "TotalLagrangianQ1P0MixedElement": {
#                   "2": {
#                       "3": "TotalLagrangianQ1P0MixedElement2D3N",
#                       "4": "TotalLagrangianQ1P0MixedElement2D4N",
#                   },
#                   "3": {
#                       "4": "TotalLagrangianQ1P0MixedElement3D4N",
#                       "8": "TotalLagrangianQ1P0MixedElement3D8N",
#                       "10": "TotalLagrangianQ1P0MixedElement3D10N",
#                       "20": "TotalLagrangianQ1P0MixedElement3D20N",
#                   },
#               },
#               "AxisymSmallDisplacementElement": {
#                   "2": {
#                       "3": "AxisymSmallDisplacementElement2D3N",
#                       "4": "AxisymSmallDisplacementElement2D4N",
#                       "6": "AxisymSmallDisplacementElement2D6N",
#                       "8": "AxisymSmallDisplacementElement2D8N",
#                       "9": "AxisymSmallDisplacementElement2D9N",
#                   },
#               },
#               "AxisymTotalLagrangianElement": {
#                   "2": {
#                       "3": "AxisymTotalLagrangianElement2D3N",
#                       "4": "AxisymTotalLagrangianElement2D4N",
#                       "6": "AxisymTotalLagrangianElement2D6N",
#                       "8": "AxisymTotalLagrangianElement2D8N",
#                       "9": "AxisymTotalLagrangianElement2D9N",
#                   },
#               },
#               "AxisymUpdatedLagrangianElement": {
#                   "2": {
#                       "3": "AxisymUpdatedLagrangianElement2D3N",
#                       "4": "AxisymUpdatedLagrangianElement2D4N",
#                       "6": "AxisymUpdatedLagrangianElement2D6N",
#                       "8": "AxisymUpdatedLagrangianElement2D8N",
#                       "9": "AxisymUpdatedLagrangianElement2D9N",
#                   },
#               },
#               "SolidShellElementSprism": {
#                   "3": {
#                       "6": "SolidShellElementSprism3D6N",
#                   },
#               },
#               "NonLinearTimoshenkoBeamElement": {
#                   "2": {
#                       "2": "NonLinearTimoshenkoBeamElement2D2N",
#                   },
#                   "3": {
#                       "2": "NonLinearTimoshenkoBeamElement3D2N",
#                   },
#               },
#               "LinearTimoshenkoBeamElement": {
#                   "2": {
#                       "2": "LinearTimoshenkoBeamElement2D2N",
#                       "3": "LinearTimoshenkoBeamElement2D3N",
#                   },
#                   "3": {
#                       "2": "LinearTimoshenkoBeamElement3D2N",
#                   },
#               },
#               "LinearTimoshenkoCurvedBeamElement": {
#                   "2": {
#                       "3": "LinearTimoshenkoCurvedBeamElement2D3N",
#                   },
#                   "3": {
#                       "3": "LinearTimoshenkoCurvedBeamElement3D3N",
#                   },
#               },
#               "CrBeamElement": {
#                   "2": {
#                       "2": "CrBeamElement2D2N",
#                   },
#                   "3": {
#                       "2": "CrBeamElement3D2N",
#                   },
#               },
#               "CrLinearBeamElement": {
#                   "2": {
#                       "2": "CrLinearBeamElement2D2N",
#                   },
#                   "3": {
#                       "2": "CrLinearBeamElement3D2N",
#                   },
#               },
#               "LinearTrussElement": {
#                   "2": {
#                       "2": "LinearTrussElement2D2N",
#                       "3": "LinearTrussElement2D3N",
#                   },
#                   "3": {
#                       "2": "LinearTrussElement3D2N",
#                       "3": "LinearTrussElement3D3N",
#                   },
#               },
#               "TotalLagrangianTrussElement": {
#                   "2": {
#                       "2": "TotalLagrangianTrussElement2D2N",
#                   },
#                   "3": {
#                       "2": "TotalLagrangianTrussElement3D2N",
#                   },
#               },
#               "TrussElement": {
#                   "2": {
#                       "2": "TrussElement3D2N",
#                   },
#                   "3": {
#                       "2": "TrussElement3D2N",
#                   },
#               },
#               "TrussLinearElement": {
#                   "2": {
#                       "2": "TrussLinearElement3D2N",
#                   },
#                   "3": {
#                       "2": "TrussLinearElement3D2N",
#                   },
#               },
#               "CableElement": {
#                   "2": {
#                       "2": "CableElement3D2N",
#                   },
#                   "3": {
#                       "2": "CableElement3D2N",
#                   },
#               },
#               "ShellThinElementCorotational": {
#                   "3": {
#                       "3": "ShellThinElementCorotational3D3N",
#                       "4": "ShellThinElementCorotational3D4N",
#                   },
#               },
#               "ShellThickElementCorotational": {
#                   "3": {
#                       "3": "ShellThickElementCorotational3D3N",
#                       "4": "ShellThickElementCorotational3D4N",
#                   },
#               },
#               "ShellThinElement": {
#                   "3": {
#                       "3": "ShellThinElement3D3N",
#                   },
#               },
#               "MITCThickShellElement": {
#                   "3": {
#                       "4": "MITCThickShellElement3D4N",
#                   },
#               },
#               "MITCThickShellCorotationalElement": {
#                   "3": {
#                       "4": "MITCThickShellCorotationalElement3D4N",
#                   },
#               },
#               "CSDSG3ThickShellLinearElement": {
#                   "3": {
#                       "3": "CSDSG3ThickShellLinearElement3D3N",
#                   },
#               },
#               "CSDSG3ThickShellCorotationalElement": {
#                   "3": {
#                       "3": "CSDSG3ThickShellCorotationalElement3D3N",
#                   },
#               },
#               "MembraneElement": {
#                   "2": {
#                       "2": "MembraneElement2D2N",
#                   },
#                   "3": {
#                       "3": "MembraneElement3D3N",
#                       "4": "MembraneElement3D4N",
#                   },
#               },
#               "NodalConcentratedElement": {
#                   "2": {
#                       "1": "NodalConcentratedElement2D1N",
#                   },
#                   "3": {
#                       "1": "NodalConcentratedElement3D1N",
#                   },
#               },
#               "NodalConcentratedDampedElement": {
#                   "2": {
#                       "1": "NodalConcentratedDampedElement2D1N",
#                   },
#                   "3": {
#                       "1": "NodalConcentratedDampedElement3D1N",
#                   },
#               },
#               "LineMassElement": {
#                   "3": {
#                       "2": "LineMassElement3D2N",
#                   },
#               },
#               "SurfaceMassElement": {
#                   "3": {
#                       "3": "SurfaceMassElement3D3N",
#                       "4": "SurfaceMassElement3D4N",
#                   },
#               },
#               "BushingElement": {
#                   "3": {
#                       "2": "BushingElement3D2N",
#                   },
#               },
#               "SpringDamperElement": {
#                   "2": {
#                       "2": "SpringDamperElement2D",
#                   },
#                   "3": {
#                       "2": "SpringDamperElement3D",
#                   },
#               },
#           },
#       },
#       "conditions": {
#           "2": "LineLoadCondition",
#           "3": "SurfaceLoadCondition",
#       },
#   },
#   applications=[{
#       "application": "LinearSolversApplication",
#       "when": {
#           "field": "solverType",
#           "equals": "eigen_value",
#       },
#   }, {
#       "application": "LinearSolversApplication",
#       "when": [{
#           "field": "solverType",
#           "equals": "harmonic_analysis",
#       }, {
#           "field": "harmonicType",
#           "equals": "direct",
#       }],
#   }],
#   output={
#       "nodal_defaults": ["DISPLACEMENT", "REACTION"],
#       "gauss_defaults": ["VON_MISES_STRESS"],
#   },

define_problemtype(
    id="structural_py",
    name=NAME,
    sections=[SECTION_0],
    conditions=CONDITIONS,
    material_laws=MATERIAL_LAWS,
    solver_settings=solver_settings,
    build_process=build_process,
    validate=validate,
    post_process=post_process,
    description="Static / dynamic / eigenvalue / harmonic solid, beam, truss, shell, membrane and mass/spring mechanics (StructuralMechanicsApplication)",
    icon="ptStructural",
    family="solid",
    analysis_stage="KratosMultiphysics.StructuralMechanicsApplication.structural_mechanics_analysis",
    applications=[
        application("LinearSolversApplication", when={"field": "solverType", "equals": "eigen_value"}),
        application("LinearSolversApplication", when=[{"field": "solverType", "equals": "harmonic_analysis"},
                                                      {"field": "harmonicType", "equals": "direct"}]),
    ],
    model_part_name="Structure",
    materials_file_name="StructuralMaterials.json",
    domain_sizes=[2, 3],
    parts_condition="parts",
    mesh_naming={
        "elements": {
            "field": "elementBase",
            "names": {
                "SmallDisplacementElement": {
                    "2": {
                        "3": "SmallDisplacementElement2D3N",
                        "4": "SmallDisplacementElement2D4N",
                        "6": "SmallDisplacementElement2D6N",
                        "8": "SmallDisplacementElement2D8N",
                        "9": "SmallDisplacementElement2D9N",
                        "10": "SmallDisplacementElement2D10N",
                        "15": "SmallDisplacementElement2D15N",
                    },
                    "3": {
                        "4": "SmallDisplacementElement3D4N",
                        "5": "SmallDisplacementElement3D5N",
                        "6": "SmallDisplacementElement3D6N",
                        "8": "SmallDisplacementElement3D8N",
                        "10": "SmallDisplacementElement3D10N",
                        "13": "SmallDisplacementElement3D13N",
                        "15": "SmallDisplacementElement3D15N",
                        "20": "SmallDisplacementElement3D20N",
                        "27": "SmallDisplacementElement3D27N",
                    },
                },
                "SmallDisplacementBbarElement": {
                    "2": {
                        "4": "SmallDisplacementBbarElement2D4N",
                    },
                    "3": {
                        "8": "SmallDisplacementBbarElement3D8N",
                    },
                },
                "SmallDisplacementMixedVolumetricStrainElement": {
                    "2": {
                        "3": "SmallDisplacementMixedVolumetricStrainElement2D3N",
                        "4": "SmallDisplacementMixedVolumetricStrainElement2D4N",
                    },
                    "3": {
                        "4": "SmallDisplacementMixedVolumetricStrainElement3D4N",
                        "8": "SmallDisplacementMixedVolumetricStrainElement3D8N",
                    },
                },
                "SmallDisplacementMixedVolumetricStrainOssElement": {
                    "2": {
                        "3": "SmallDisplacementMixedVolumetricStrainOssElement2D3N",
                        "4": "SmallDisplacementMixedVolumetricStrainOssElement2D4N",
                    },
                    "3": {
                        "4": "SmallDisplacementMixedVolumetricStrainOssElement3D4N",
                        "8": "SmallDisplacementMixedVolumetricStrainOssElement3D8N",
                    },
                },
                "SmallDisplacementMixedVolumetricStrainOssNonLinearElement": {
                    "2": {
                        "3": "SmallDisplacementMixedVolumetricStrainOssNonLinearElement2D3N",
                        "4": "SmallDisplacementMixedVolumetricStrainOssNonLinearElement2D4N",
                    },
                    "3": {
                        "4": "SmallDisplacementMixedVolumetricStrainOssNonLinearElement3D4N",
                        "8": "SmallDisplacementMixedVolumetricStrainOssNonLinearElement3D8N",
                    },
                },
                "SmallDisplacementMixedStrainElement": {
                    "2": {
                        "3": "SmallDisplacementMixedStrainElement2D3N",
                        "4": "SmallDisplacementMixedStrainElement2D4N",
                    },
                    "3": {
                        "4": "SmallDisplacementMixedStrainElement3D4N",
                        "8": "SmallDisplacementMixedStrainElement3D8N",
                    },
                },
                "TotalLagrangianElement": {
                    "2": {
                        "3": "TotalLagrangianElement2D3N",
                        "4": "TotalLagrangianElement2D4N",
                        "6": "TotalLagrangianElement2D6N",
                        "8": "TotalLagrangianElement2D8N",
                        "9": "TotalLagrangianElement2D9N",
                        "10": "TotalLagrangianElement2D10N",
                        "15": "TotalLagrangianElement2D15N",
                    },
                    "3": {
                        "4": "TotalLagrangianElement3D4N",
                        "5": "TotalLagrangianElement3D5N",
                        "6": "TotalLagrangianElement3D6N",
                        "8": "TotalLagrangianElement3D8N",
                        "10": "TotalLagrangianElement3D10N",
                        "13": "TotalLagrangianElement3D13N",
                        "15": "TotalLagrangianElement3D15N",
                        "20": "TotalLagrangianElement3D20N",
                        "27": "TotalLagrangianElement3D27N",
                    },
                },
                "UpdatedLagrangianElement": {
                    "2": {
                        "3": "UpdatedLagrangianElement2D3N",
                        "4": "UpdatedLagrangianElement2D4N",
                        "6": "UpdatedLagrangianElement2D6N",
                        "8": "UpdatedLagrangianElement2D8N",
                        "9": "UpdatedLagrangianElement2D9N",
                        "10": "UpdatedLagrangianElement2D10N",
                        "15": "UpdatedLagrangianElement2D15N",
                    },
                    "3": {
                        "4": "UpdatedLagrangianElement3D4N",
                        "5": "UpdatedLagrangianElement3D5N",
                        "6": "UpdatedLagrangianElement3D6N",
                        "8": "UpdatedLagrangianElement3D8N",
                        "10": "UpdatedLagrangianElement3D10N",
                        "13": "UpdatedLagrangianElement3D13N",
                        "15": "UpdatedLagrangianElement3D15N",
                        "20": "UpdatedLagrangianElement3D20N",
                        "27": "UpdatedLagrangianElement3D27N",
                    },
                },
                "TotalLagrangianMixedVolumetricStrainElement": {
                    "2": {
                        "3": "TotalLagrangianMixedVolumetricStrainElement2D3N",
                    },
                    "3": {
                        "4": "TotalLagrangianMixedVolumetricStrainElement3D4N",
                    },
                },
                "TotalLagrangianQ1P0MixedElement": {
                    "2": {
                        "3": "TotalLagrangianQ1P0MixedElement2D3N",
                        "4": "TotalLagrangianQ1P0MixedElement2D4N",
                    },
                    "3": {
                        "4": "TotalLagrangianQ1P0MixedElement3D4N",
                        "8": "TotalLagrangianQ1P0MixedElement3D8N",
                        "10": "TotalLagrangianQ1P0MixedElement3D10N",
                        "20": "TotalLagrangianQ1P0MixedElement3D20N",
                    },
                },
                "AxisymSmallDisplacementElement": {
                    "2": {
                        "3": "AxisymSmallDisplacementElement2D3N",
                        "4": "AxisymSmallDisplacementElement2D4N",
                        "6": "AxisymSmallDisplacementElement2D6N",
                        "8": "AxisymSmallDisplacementElement2D8N",
                        "9": "AxisymSmallDisplacementElement2D9N",
                    },
                },
                "AxisymTotalLagrangianElement": {
                    "2": {
                        "3": "AxisymTotalLagrangianElement2D3N",
                        "4": "AxisymTotalLagrangianElement2D4N",
                        "6": "AxisymTotalLagrangianElement2D6N",
                        "8": "AxisymTotalLagrangianElement2D8N",
                        "9": "AxisymTotalLagrangianElement2D9N",
                    },
                },
                "AxisymUpdatedLagrangianElement": {
                    "2": {
                        "3": "AxisymUpdatedLagrangianElement2D3N",
                        "4": "AxisymUpdatedLagrangianElement2D4N",
                        "6": "AxisymUpdatedLagrangianElement2D6N",
                        "8": "AxisymUpdatedLagrangianElement2D8N",
                        "9": "AxisymUpdatedLagrangianElement2D9N",
                    },
                },
                "SolidShellElementSprism": {
                    "3": {
                        "6": "SolidShellElementSprism3D6N",
                    },
                },
                "NonLinearTimoshenkoBeamElement": {
                    "2": {
                        "2": "NonLinearTimoshenkoBeamElement2D2N",
                    },
                    "3": {
                        "2": "NonLinearTimoshenkoBeamElement3D2N",
                    },
                },
                "LinearTimoshenkoBeamElement": {
                    "2": {
                        "2": "LinearTimoshenkoBeamElement2D2N",
                        "3": "LinearTimoshenkoBeamElement2D3N",
                    },
                    "3": {
                        "2": "LinearTimoshenkoBeamElement3D2N",
                    },
                },
                "LinearTimoshenkoCurvedBeamElement": {
                    "2": {
                        "3": "LinearTimoshenkoCurvedBeamElement2D3N",
                    },
                    "3": {
                        "3": "LinearTimoshenkoCurvedBeamElement3D3N",
                    },
                },
                "CrBeamElement": {
                    "2": {
                        "2": "CrBeamElement2D2N",
                    },
                    "3": {
                        "2": "CrBeamElement3D2N",
                    },
                },
                "CrLinearBeamElement": {
                    "2": {
                        "2": "CrLinearBeamElement2D2N",
                    },
                    "3": {
                        "2": "CrLinearBeamElement3D2N",
                    },
                },
                "LinearTrussElement": {
                    "2": {
                        "2": "LinearTrussElement2D2N",
                        "3": "LinearTrussElement2D3N",
                    },
                    "3": {
                        "2": "LinearTrussElement3D2N",
                        "3": "LinearTrussElement3D3N",
                    },
                },
                "TotalLagrangianTrussElement": {
                    "2": {
                        "2": "TotalLagrangianTrussElement2D2N",
                    },
                    "3": {
                        "2": "TotalLagrangianTrussElement3D2N",
                    },
                },
                "TrussElement": {
                    "2": {
                        "2": "TrussElement3D2N",
                    },
                    "3": {
                        "2": "TrussElement3D2N",
                    },
                },
                "TrussLinearElement": {
                    "2": {
                        "2": "TrussLinearElement3D2N",
                    },
                    "3": {
                        "2": "TrussLinearElement3D2N",
                    },
                },
                "CableElement": {
                    "2": {
                        "2": "CableElement3D2N",
                    },
                    "3": {
                        "2": "CableElement3D2N",
                    },
                },
                "ShellThinElementCorotational": {
                    "3": {
                        "3": "ShellThinElementCorotational3D3N",
                        "4": "ShellThinElementCorotational3D4N",
                    },
                },
                "ShellThickElementCorotational": {
                    "3": {
                        "3": "ShellThickElementCorotational3D3N",
                        "4": "ShellThickElementCorotational3D4N",
                    },
                },
                "ShellThinElement": {
                    "3": {
                        "3": "ShellThinElement3D3N",
                    },
                },
                "MITCThickShellElement": {
                    "3": {
                        "4": "MITCThickShellElement3D4N",
                    },
                },
                "MITCThickShellCorotationalElement": {
                    "3": {
                        "4": "MITCThickShellCorotationalElement3D4N",
                    },
                },
                "CSDSG3ThickShellLinearElement": {
                    "3": {
                        "3": "CSDSG3ThickShellLinearElement3D3N",
                    },
                },
                "CSDSG3ThickShellCorotationalElement": {
                    "3": {
                        "3": "CSDSG3ThickShellCorotationalElement3D3N",
                    },
                },
                "MembraneElement": {
                    "2": {
                        "2": "MembraneElement2D2N",
                    },
                    "3": {
                        "3": "MembraneElement3D3N",
                        "4": "MembraneElement3D4N",
                    },
                },
                "NodalConcentratedElement": {
                    "2": {
                        "1": "NodalConcentratedElement2D1N",
                    },
                    "3": {
                        "1": "NodalConcentratedElement3D1N",
                    },
                },
                "NodalConcentratedDampedElement": {
                    "2": {
                        "1": "NodalConcentratedDampedElement2D1N",
                    },
                    "3": {
                        "1": "NodalConcentratedDampedElement3D1N",
                    },
                },
                "LineMassElement": {
                    "3": {
                        "2": "LineMassElement3D2N",
                    },
                },
                "SurfaceMassElement": {
                    "3": {
                        "3": "SurfaceMassElement3D3N",
                        "4": "SurfaceMassElement3D4N",
                    },
                },
                "BushingElement": {
                    "3": {
                        "2": "BushingElement3D2N",
                    },
                },
                "SpringDamperElement": {
                    "2": {
                        "2": "SpringDamperElement2D",
                    },
                    "3": {
                        "2": "SpringDamperElement3D",
                    },
                },
            },
        },
        "conditions": {
            "2": "LineLoadCondition",
            "3": "SurfaceLoadCondition",
        },
    },
    output={
        "nodal_defaults": ["DISPLACEMENT", "REACTION"],
        "gauss_defaults": ["VON_MISES_STRESS"],
    },
)
