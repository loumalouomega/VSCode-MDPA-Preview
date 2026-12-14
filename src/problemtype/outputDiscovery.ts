/** Output-process adapters shared by app and MCP. Never scan arbitrary folders. */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { meshCompanionNames } from '../parser/meshFileParser';
import { meshExtname } from '../parser/meshFormats';
export interface OutputDiscovery {
  results: string[]; companions: string[]; missing: string[]; findings: string[]; unsafe: string[];
}
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const inside = (root: string, file: string) => { const rel = path.relative(root, file); return rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel); };
export function resultCompanions(file: string): string[] {
  const ext = meshExtname(file);
  const text = /\.(xdmf|xmf|pvd|pvtu|pvtp)$/i.test(file) ? fs.readFileSync(file, 'utf8') : undefined;
  return meshCompanionNames(path.basename(file), ext, text).map(name => path.resolve(path.dirname(file), name));
}
/**
 * The stage labels of a multi-stage case's project file, in execution order
 * (roadmap item 57); undefined for every other case or an unreadable file.
 * Labels outside the folder-safe charset are dropped, never sanitised into
 * a different name.
 */
export function stageLabels(caseDir: string): string[] | undefined {
  try {
    const parameters: unknown = JSON.parse(fs.readFileSync(path.join(caseDir, 'ProjectParameters.json'), 'utf8'));
    if (!object(parameters) || !object(parameters.orchestrator) || !object(parameters.stages)) return undefined;
    const list = object(parameters.orchestrator.settings) ? parameters.orchestrator.settings.execution_list : undefined;
    const labels = Array.isArray(list) ? list : Object.keys(parameters.stages);
    const safe = labels.filter((l): l is string => typeof l === 'string' && /^[A-Za-z0-9_-]+$/.test(l));
    return safe.length > 0 ? safe : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The output folder of a multi-stage case's LAST stage (roadmap item 57), the
 * final state of the run; undefined for every other case. Opening, packing and
 * converting "the results" mean this folder.
 */
export function lastStageOutputFolder(caseDir: string): string | undefined {
  const labels = stageLabels(caseDir);
  const last = labels?.[labels.length - 1];
  return last ? `vtk_output_${last}` : undefined;
}

export interface StageOutputRow {
  label: string;
  folder: string;
  /** Regular files present in the stage folder (0 when not written yet). */
  files: number;
}

/** Every stage of a multi-stage case with its output folder and file count (the Runs view's stage rows). */
export function stageOutputRows(caseDir: string): StageOutputRow[] {
  const labels = stageLabels(caseDir);
  if (!labels) return [];
  return labels.map((label) => {
    const folder = `vtk_output_${label}`;
    let files = 0;
    try {
      files = fs.readdirSync(path.join(caseDir, folder), { withFileTypes: true }).filter((e) => e.isFile()).length;
    } catch { /* not written yet */ }
    return { label, folder, files };
  });
}
export function discoverOutputs(directory: string): OutputDiscovery {
  const root = path.resolve(directory);
  const out: OutputDiscovery = { results: [], companions: [], missing: [], findings: [], unsafe: [] };
  const safe = (file: string): boolean => {
    if (!inside(root, file)) { out.unsafe.push(file); return false; }
    let existing = file;
    while (!fs.existsSync(existing) && existing !== path.dirname(existing)) existing = path.dirname(existing);
    try { if (!inside(fs.realpathSync(root), fs.realpathSync(existing))) { out.unsafe.push(file); return false; } } catch { /* nonexistent destination */ }
    return true;
  };
  let parameters: Record<string, unknown>;
  try { parameters = JSON.parse(fs.readFileSync(path.join(root, 'ProjectParameters.json'), 'utf8')); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') parameters = {}; else { out.findings.push(`Output settings unavailable: ${String(error)}`); return out; } }
  if (!object(parameters)) { out.findings.push('Invalid output-process document.'); return out; }
  const specs: { folder: string; pattern: RegExp }[] = [];
  const destination = (value: unknown, fallback: string, extensions: string, isPrefix: boolean) => {
    const name = typeof value === 'string' ? value : fallback;
    if (!name || !path.isAbsolute(name) && name.split(/[\\/]/).includes('..')) { out.unsafe.push(name); return; }
    const prefix = isPrefix ? path.basename(name) : '';
    const folder = path.resolve(root, isPrefix ? path.dirname(name) : name);
    if (!safe(folder)) return;
    const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/<[^>]+>/g, '.*');
    specs.push({ folder, pattern: new RegExp(`^${escaped}.*\\.(?:${extensions})$`, 'i') });
  };
  // A multi-stage project (roadmap item 57) holds each stage's output processes
  // in `stages.<name>.stage_settings`; every stage writes its own folder, whose
  // name carries the stage label. It has no top-level output_processes.
  if (object(parameters.stages) && object(parameters.orchestrator)) {
    for (const [label, stage] of Object.entries(parameters.stages)) {
      if (!object(stage)) continue;
      const settings = object(stage.stage_settings) ? stage.stage_settings : undefined;
      const outputs = settings && object(settings.output_processes) ? settings.output_processes : undefined;
      if (!outputs) { out.findings.push(`Stage ${label} declares no output processes.`); continue; }
      let found = false;
      for (const group of Object.values(outputs)) for (const entry of Array.isArray(group) ? group : []) {
        if (!object(entry)) continue;
        const module = String(entry.python_module ?? 'unknown');
        const p = object(entry.Parameters) ? entry.Parameters : {};
        if (module === 'vtk_output_process') {
          found = true;
          destination(p.save_output_files_in_folder === false ? '.' : p.output_path, 'vtk_output', 'vtk|vtu|vtp|pvtu|pvtp|pvd', false);
        } else out.findings.push(`Unsupported output process in stage ${label}: ${module}.`);
      }
      if (!found) out.findings.push(`Stage ${label} declares no vtk_output process.`);
    }
  } else if (parameters.output_processes === undefined) {
    destination('vtk_output', '', 'vtk|vtu|vtp|pvtu|pvtp|pvd', false);
    out.findings.push('Legacy case without output_processes: using vtk_output.');
  } else if (object(parameters.output_processes)) {
    for (const group of Object.values(parameters.output_processes)) for (const entry of Array.isArray(group) ? group : []) {
      if (!object(entry)) continue;
      const module = String(entry.python_module ?? 'unknown');
      const p = object(entry.Parameters) ? entry.Parameters : {};
      if (module === 'vtk_output_process') destination(p.save_output_files_in_folder === false ? '.' : p.output_path, 'vtk_output', 'vtk|vtu|vtp|pvtu|pvtp|pvd', false);
      else if (module === 'gid_output_process' || module === 'distributed_gid_output_process') destination(p.output_name, 'kratos', 'post\\.res|post\\.bin|post\\.msh', true);
      else if (['single_mesh_temporal_output_process', 'multiple_mesh_temporal_output_process', 'single_mesh_xdmf_output_process', 'single_mesh_primal_output_process'].includes(module) && /HDF5Application/.test(String(entry.kratos_module))) {
        const io = object(p.file_settings) ? p.file_settings : p;
        const name = io.file_name ?? p.output_name ?? p.model_part_name;
        if (typeof name !== 'string') { out.findings.push(`Unsupported output settings for ${module}: no file_name.`); continue; }
        destination(name.replace(/\.(h5|hdf5|xdmf|xmf)$/i, '').replace(/[-_]?<time>.*$/, ''), '', 'xdmf|xmf|h5|hdf5', true);
      } else out.findings.push(`Unsupported output process: ${module}.`);
    }
  } else out.findings.push('Invalid output_processes settings.');
  const candidates = new Set<string>();
  for (const spec of specs) {
    const walk = (dir: string) => {
      if (!safe(dir)) return;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const file = path.join(dir, entry.name);
        if (!safe(file)) continue;
        if (entry.isDirectory()) walk(file);
        else if (entry.isFile() && spec.pattern.test(entry.name)) candidates.add(file);
      }
    };
    try { walk(spec.folder); } catch { out.missing.push(spec.folder); }
  }
  for (const file of [...candidates].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))) {
    // Raw Kratos HDF5 is a companion, not a mesh-mode entrypoint. XDMF indexes it.
    if (/\.(h5|hdf5)$/i.test(file) || /\.post\.msh$/i.test(file)) { out.companions.push(file); continue; }
    out.results.push(file);
    const ext = meshExtname(file);
    try {
      const text = /\.(xdmf|xmf|pvd|pvtu|pvtp)$/i.test(file) ? fs.readFileSync(file, 'utf8') : undefined;
      for (const name of meshCompanionNames(path.basename(file), ext, text)) {
        const companion = path.resolve(path.dirname(file), name);
        if (!safe(companion)) continue;
        if (fs.existsSync(companion)) out.companions.push(companion);
        else out.missing.push(companion);
      }
    } catch (error) { out.findings.push(`Could not inspect result companions: ${String(error)}`); }
  }
  // Prefer complete timeline indexes; otherwise select the latest filename step.
  out.results.sort((a, b) => Number(/\.(xdmf|xmf|pvd)$/i.test(b)) - Number(/\.(xdmf|xmf|pvd)$/i.test(a)) || b.localeCompare(a, 'en', { numeric: true }));
  out.companions = [...new Set(out.companions)];
  out.missing = [...new Set(out.missing)];
  if (!out.results.length) out.findings.push('No readable configured result entrypoint is available.');
  if (out.missing.length) out.findings.push('Configured output or result companions are missing.');
  if (out.unsafe.length) out.findings.push('Output paths outside the isolated run workspace are unsupported.');
  return out;
}
