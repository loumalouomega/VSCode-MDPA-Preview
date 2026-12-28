import { constraintEquation } from "../src/parser/constraintLinks";
import { createConstraintModel } from "../src/parser/constraintOps";
import type { OpRecord } from "../src/parser/operations";
import type { MdpaModel, SubModelPart } from "../src/parser/types";
import { t } from "../src/parser/i18n/runtime";

type Edit = Extract<OpRecord, { op: "createConstraint" | "deleteConstraint" }>;

export function openConstraintEditor(model: MdpaModel, nodes: number[], apply: (op: Edit) => void, inspect: (id: number) => void): void {
  if (document.getElementById("mpc-editor")) return;
  const dialog = document.createElement("dialog");
  dialog.id = "mpc-editor";
  dialog.setAttribute("aria-labelledby", "mpc-title");
  const form = document.createElement("form");
  dialog.append(form);
  function add<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, text = "") {
    const child = document.createElement(tag);
    child.textContent = text;
    parent.append(child);
    return child;
  }
  function button(parent: HTMLElement, text: string, run: () => void) {
    const b = add(parent, "button", text);
    b.type = "button";
    b.onclick = run;
    return b;
  }
  function field(parent: HTMLElement, label: string, value: string, type = "text") {
    const input = add(add(parent, "label", label), "input");
    input.type = type;
    input.value = value;
    input.required = true;
    if (type === "number") input.step = "any";
    else input.setAttribute("list", "mpc-dofs");
    return input;
  }
  add(form, "h2", t("Multi-point constraints")).id = "mpc-title";
  const list = add(form, "datalist");
  list.id = "mpc-dofs";
  for (const name of ["DISPLACEMENT_X", "DISPLACEMENT_Y", "DISPLACEMENT_Z", "ROTATION_X", "ROTATION_Y", "ROTATION_Z", "TEMPERATURE", "PRESSURE"]) {
    add(list, "option").value = name;
  }
  const slaveRow = add(form, "div");
  slaveRow.className = "mpc-row";
  const slave = field(slaveRow, t("Slave node"), String(nodes[0] ?? ""), "number");
  const variable = field(slaveRow, t("Variable"), "DISPLACEMENT_X");
  const constant = field(slaveRow, t("Constant"), "0", "number");
  const rows = add(form, "div");
  const terms: { node: HTMLInputElement; dof: HTMLInputElement; weight: HTMLInputElement }[] = [];
  const preview = document.createElement("output");
  const error = document.createElement("div");
  error.setAttribute("role", "alert");
  function read() {
    return {
      slave: slave.valueAsNumber, variable: variable.value.trim(), constant: constant.valueAsNumber,
      masters: terms.map(r => r.node.valueAsNumber), weights: terms.map(r => r.weight.valueAsNumber),
      masterVariables: terms.map(r => r.dof.value.trim() || variable.value.trim()),
    };
  }
  function refresh() {
    const p = read();
    preview.textContent = p.variable && [p.slave, ...p.masters, ...p.weights, p.constant].every(Number.isFinite)
      ? constraintEquation([p.variable, ...p.masterVariables], { kind: "linear", id: 0, slaveIds: [p.slave],
          masterIds: p.masters, weights: p.weights, constant: p.constant })
      : t("Enter node IDs to preview the equation.");
    error.textContent = "";
    for (const term of terms) term.dof.placeholder = p.variable;
    rows.querySelectorAll("button").forEach(b => b.disabled = terms.length === 1);
    warning.hidden = p.masterVariables.every(v => v === p.variable);
  }
  function term(id?: number, weight = 1) {
    const row = add(rows, "div");
    row.className = "mpc-row";
    const node = field(row, t("Master node"), String(id ?? ""), "number");
    const dof = field(row, t("Variable"), "");
    dof.required = false;
    const entry = { node, dof, weight: field(row, t("Weight"), String(weight), "number") };
    terms.push(entry);
    button(row, t("Remove"), () => {
      terms.splice(terms.indexOf(entry), 1);
      row.remove();
      refresh();
    });
    return node;
  }
  // A large box selection must not create thousands of DOM rows.
  if (nodes.length > 100) {
    add(form, "p", t("Select up to 100 nodes to fill in the master rows."));
    term();
  } else if (nodes.length > 1) {
    for (const id of nodes.slice(1)) term(id, 1 / (nodes.length - 1));
  } else term();
  button(form, t("Add master"), () => { term().focus(); refresh(); });
  const part = add(add(form, "label", t("SubModelPart")), "select");
  add(part, "option", t("Root only")).value = "";
  function visit(sp: SubModelPart) {
    add(part, "option", sp.path).value = sp.path;
    sp.children.forEach(visit);
  }
  model.subModelParts.forEach(visit);
  form.append(preview);
  const warning = add(form, "div", t("Mixed variables require the generated Structural Mechanics process."));
  form.append(error);
  const actions = add(form, "div");
  actions.className = "mpc-actions";
  button(actions, t("Cancel"), () => dialog.close());
  add(actions, "button", t("Create constraint")).type = "submit";
  form.oninput = refresh;
  form.onsubmit = e => {
    e.preventDefault();
    const p = { ...read(), ...(part.value ? { part: part.value } : {}) };
    try {
      createConstraintModel(model, p);
      apply({ op: "createConstraint", ...p });
      dialog.close();
    } catch (reason) {
      error.textContent = reason instanceof Error ? reason.message : String(reason);
    }
  };
  if (model.constraints?.length) {
    const details = add(form, "details");
    add(details, "summary", t("Existing constraints"));
    const filter = add(details, "input");
    filter.placeholder = t("Constraint ID");
    filter.setAttribute("aria-label", filter.placeholder);
    const results = add(details, "div");
    const show = () => {
      results.replaceChildren();
      let count = 0;
      for (const b of model.constraints ?? []) for (const r of b.rows) {
        if (r.kind !== "linear" || (filter.value && String(r.id) !== filter.value)) continue;
        if (++count > 50) { add(results, "p", t("Showing 50 results. Filter by constraint ID.")); return; }
        const item = add(results, "div");
        item.className = "mpc-actions";
        const link = button(item, "", () => { dialog.close(); inspect(r.id); });
        link.textContent = `#${r.id} · ${constraintEquation(b.variables, r)}`;
        const remove = button(item, t("Delete"), () => {
          remove.textContent = t("Confirm delete");
          remove.onclick = () => { apply({ op: "deleteConstraint", ids: [r.id] }); dialog.close(); };
        });
      }
    };
    details.ontoggle = () => { if (details.open) show(); };
    filter.oninput = show;
    filter.onkeydown = e => { if (e.key === "Enter") e.preventDefault(); };
  }
  refresh();
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
  slave.focus();
}
