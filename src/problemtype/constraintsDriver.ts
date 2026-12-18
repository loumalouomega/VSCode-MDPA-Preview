/**
 * Runtime repair for mixed-variable LinearMasterSlaveConstraint blocks.
 *
 * Kratos' MDPA reader (10.4.2) evaluates a multi-master constraint header as
 * `[slave, master1, ...]` but fills its master-variable list from the first
 * N header words, so a row whose masters span variables (cyclic symmetry's
 * rotated components, a shell rigid link's rotation coupling) is reconstructed
 * with the wrong variables. The generated case therefore keeps the standard
 * MDPA constraints for inspection and adds a tiny process that removes the
 * parsed objects and recreates the exact semantic rows in memory through the
 * Python LinearMasterSlaveConstraint API before the solver initializes.
 *
 * Pure module: builds the JSON payload and the Python process source; the
 * generator wires them into ProjectParameters and extraFiles.
 */

import type { ConstraintBlock } from "../parser/constraintsParser";
import type { JsonObject, JsonValue } from "./types";

export const CONSTRAINT_REPAIR_MODULE = "kkss_linear_constraints";
export const CONSTRAINT_REPAIR_PROCESS = "LinearConstraintRepairProcess";

export interface ConstraintRepairBlock {
  variables: string[];
  rows: {
    id: number;
    constant: number;
    weights: number[];
    slave: number;
    masters: number[];
  }[];
}

/**
 * Returns the constraint blocks to recreate at runtime when any linear block
 * mixes variables across its slave/master header. Same-variable blocks keep
 * their existing MDPA path byte-identical; returns undefined when no repair is
 * needed.
 */
export function constraintRepairBlocks(blocks: ConstraintBlock[] | undefined): ConstraintRepairBlock[] | undefined {
  if (!blocks || blocks.length === 0) return undefined;
  const mixed = blocks.some(
    (b) =>
      b.rows.some((r) => r.kind === "linear") &&
      b.variables.length > 1 &&
      b.variables.some((v) => v !== b.variables[0])
  );
  if (!mixed) return undefined;
  const out: ConstraintRepairBlock[] = [];
  for (const b of blocks) {
    const rows: ConstraintRepairBlock["rows"] = [];
    for (const r of b.rows) {
      if (r.kind !== "linear" || r.slaveIds.length !== 1 || r.weights.length !== r.masterIds.length) continue;
      rows.push({
        id: r.id,
        constant: r.constant,
        weights: r.weights,
        slave: r.slaveIds[0],
        masters: r.masterIds,
      });
    }
    if (rows.length > 0) out.push({ variables: [...b.variables], rows });
  }
  return out.length > 0 ? out : undefined;
}

export function constraintRepairProcessEntry(modelPartName: string, blocks: ConstraintRepairBlock[]): JsonObject {
  return {
    python_module: CONSTRAINT_REPAIR_MODULE,
    process_name: CONSTRAINT_REPAIR_PROCESS,
    Parameters: {
      model_part_name: modelPartName,
      constraints: blocks as unknown as JsonValue,
    },
  };
}

export function constraintRepairProcessPy(): string {
  return `import KratosMultiphysics as KM


class LinearConstraintRepairProcess(KM.Process):
    """Recreate mixed-variable LinearMasterSlaveConstraints from exact rows.

    The MDPA reader maps every master term in a block to the slave's variable
    when a constraint spans displacement components (cyclic symmetry, shell
    rigid links). This process removes the reader's objects and builds the
    intended rows through the Python LinearMasterSlaveConstraint API.
    """

    def __init__(self, model, settings):
        KM.Process.__init__(self)
        self.model_part = model[settings["model_part_name"].GetString()]
        self.blocks = settings["constraints"]

    def ExecuteInitialize(self):
        for constraint in list(self.model_part.MasterSlaveConstraints):
            self.model_part.RemoveMasterSlaveConstraint(constraint.Id)
        for ib in range(self.blocks.size()):
            block = self.blocks[ib]
            names = [block["variables"][i].GetString() for i in range(block["variables"].size())]
            slave_variable = KM.KratosGlobals.GetVariable(names[0])
            master_variables = [KM.KratosGlobals.GetVariable(n) for n in names[1:]]
            rows = block["rows"]
            for ir in range(rows.size()):
                row = rows[ir]
                slave_node = self.model_part.GetNode(row["slave"].GetInt())
                slave_dofs = [slave_node.GetDof(slave_variable)]
                weights = row["weights"]
                masters = row["masters"]
                master_dofs = []
                for j in range(weights.size()):
                    master_node = self.model_part.GetNode(masters[j].GetInt())
                    master_dofs.append(master_node.GetDof(master_variables[j]))
                relation = KM.Matrix(1, len(master_dofs))
                for j in range(len(master_dofs)):
                    relation[0, j] = weights[j].GetDouble()
                constant = KM.Vector(1)
                constant[0] = row["constant"].GetDouble()
                constraint = KM.LinearMasterSlaveConstraint(
                    row["id"].GetInt(), master_dofs, slave_dofs, relation, constant
                )
                self.model_part.AddMasterSlaveConstraint(constraint)


def Factory(settings, model):
    return LinearConstraintRepairProcess(model, settings["Parameters"])
`;
}
