/** Host extraction shared by the plot worker and MCP. Never drives a viewport. */
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { createHash } from "node:crypto";
import { prepareTable, componentColumnNames } from "../dataTable";
import { exponentsForUnitName } from "../fieldDimensions";
import { PlotTableCache } from "./cache";
import { discoverSeriesSteps } from "../fieldSeriesScan";
import { sampleFieldAt, type SeriesStep } from "../fieldSeries";
import { timelineKindFor } from "../meshFormats";
import { sampleRegion } from "./regionHost";
import { parseMeshFile } from "../meshFileParser";
import { probeAlongPath, probeAroundAxis } from "../pathProbe";
import type { MdpaModel } from "../types";
import { parsePlotTable, PLOT_MAX_BYTES, PLOT_MAX_ROWS } from "./importTable";
import { evaluatePlot } from "./numerics";
import type { PlotColumn, PlotDataset, PlotExecution, PlotRecipe, PlotSource, PlotTable, PlotRegionSource } from "./types";
import { verifyPlotRun } from "./runs";
import { lookupPersistent, storePersistent, PersistentPlotCache, type PersistentLookup } from "./persistentCache";

const hash = (v: string | Uint8Array) => createHash("sha256").update(v).digest("hex");
type HistorySource = Extract<PlotSource,{type:"history"}> | PlotRegionSource;

/** One model resident and one parse per frame for every point/region in a case. */
export async function loadPlotHistories(sources: HistorySource[], opts: PlotExecution = {}, publish?: (tables:Record<string,PlotTable>)=>void): Promise<Record<string,PlotTable>> {
  const owned=new Map<string,HistorySource>();
  for(const source of sources)if(source.run)owned.set(JSON.stringify([path.resolve(source.path),source.run.recordPath,source.run.runId,source.run.ownerId,source.run.requestId,source.run.receiptRevision,source.run.sourceRevision]),source);
  const verifyOwned=()=>Promise.all([...owned.values()].map(s=>verifyPlotRun(s.run!,s.path,opts.signal)));
  const identities=await verifyOwned();
  const identity=identities.find(v=>v!==undefined);
  // Unowned and verified run-bound disk histories may use the persistent
  // cache. A run binding is excluded from the cache key but is still verified
  // before and after every lookup/collection; a cached hit never skips the
  // receipt/source/companion check and its origins are relabelled below.
  const lookups=new Map<string,PersistentLookup>(), cached:Record<string,PlotTable>=Object.create(null);
  if(opts.persistent)for(const source of sources){
    try {
      const found=await lookupPersistent(opts.persistent,source,opts.signal);lookups.set(source.id,found);
      if(found.table)cached[source.id]=found.table;
    }catch(e){if(opts.signal?.aborted)throw e;lookups.clear();break;} // unreadable identity: the ordinary path reports the real error
  }
  const missing=sources.filter(s=>!cached[s.id]);
  if(missing.length){
    const {steps,source:kind}=identity?{steps:identity.steps,source:identity.timeline}:await discoverSeriesSteps(sources[0].path);
    const collected=await collectPlotHistorySteps(missing,steps,kind==="inFile",opts,publish);
    for(const source of missing){
      const found=lookups.get(source.id);
      if(found&&opts.persistent&&collected[source.id])await storePersistent(opts.persistent,source,found,collected[source.id],opts.signal).catch(()=>false);
    }
    Object.assign(collected,cached);
    await verifyOwned();
    for(const source of sources)if(source.run) {
      collected[source.id].diagnostics.push("Owning isolated run and source/companion content revisions verified before and after collection.");
      for(const origin of collected[source.id].origins??[]) {origin.source=source.id;origin.runId=source.run.runId;origin.sourceRevision=source.run.sourceRevision;}
    }
    return collected;
  }
  await verifyOwned();
  for(const source of sources)if(source.run) {
    cached[source.id].diagnostics.push("Owning isolated run and source/companion content revisions verified before and after collection.");
    cached[source.id].origins=cached[source.id].origins?.map(origin=>({...origin,source:source.id,runId:source.run!.runId,sourceRevision:source.run!.sourceRevision}));
  }
  return cached;
}

/** Discovery-free scan also makes the one-load-per-frame and metadata contracts testable. */
export async function collectPlotHistorySteps(sources: HistorySource[],steps:SeriesStep[],inFile:boolean,opts:PlotExecution={},publish?:(tables:Record<string,PlotTable>)=>void):Promise<Record<string,PlotTable>> {
  if(steps.length>5000)throw new Error("Histories are limited to 5000 frames.");
  const tables:Record<string,PlotTable>=Object.create(null), widths=new Map<string,number>(),incomplete=new Set<string>(),seen=new Map<string,Set<string>>();
  const timeUnits=new Map<string,string|undefined>();
  for(const source of sources) {
    seen.set(source.id,new Set());
    if(source.times&&source.times.length!==steps.length)throw new Error(`Source ${source.id}: physical times must have one value per frame.`);
    const physical=!!source.times||inFile;
    tables[source.id]={columns:[{id:"time",label:physical?"Physical time":"Step label",type:physical?"number":"text",domain:physical?"physicalTime":"stepLabel",...(source.timeUnit?{unit:source.timeUnit,dimensions:exponentsForUnitName(source.timeUnit)}:{})},{id:"frame",label:"Frame index",type:"number",domain:"frameIndex"}],rows:[],origins:[],diagnostics:["History reads disk values without replaying mesh edits.",...(!physical?["Filename steps are not physical time; supply a physical-time mapping for alignment."]:[])],partial:true};
  }
  let previousPublish=0, fingerprint:string|undefined;
  for(let i=0;i<steps.length;i++) {
    opts.signal?.throwIfAborted();const step=steps[i];opts.progress?.(i,steps.length,step.label);
    let model:MdpaModel|undefined, error:string|undefined;
    try {model=await step.load();}catch(e){error=e instanceof Error?e.message:String(e);}
    const identity=model?`${model.nodeCount}:${model.blocks.reduce((n,b)=>n+b.count,0)}`:undefined;
    const changed=identity!==undefined&&fingerprint!==undefined&&identity!==fingerprint;if(identity!==undefined)fingerprint??=identity;
    for(const source of sources) {
      const table=tables[source.id], physical=!!source.times||inFile;
      let time:number|string|null=source.times?.[i]??(physical?Number(step.label):step.label);
      let values:(number|null)[]|undefined, columns:PlotColumn[]|undefined, rowTimeUnit:string|undefined, origin:NonNullable<PlotTable["origins"]>[number]={source:source.id,frameIndex:step.frameIndex,...(physical?{time:Number(time)}:{}),...(source.runId?{runId:source.runId}:{})};
      try {
        if(!model)throw new Error(error);
        const timeUnit=source.timeUnit??(physical?model.source?.units?.time:undefined);rowTimeUnit=timeUnit;
        if(timeUnits.has(source.id)&&timeUnits.get(source.id)!==timeUnit){time=null;throw new Error("Time units changed; supply a consistent explicit physical-time mapping.");}
        if(changed)table.diagnostics.push(`${step.label}: topology size changed; point identity is not a remeshing correspondence.`);
        if(source.type==="region") {
          const sample=sampleRegion(model,source);values=sample.values;columns=[...sample.columns,{id:"covered",label:"Covered measure/entities",type:"number"},{id:"measure",label:"Total measure/entities",type:"number"}];values.push(sample.covered,sample.measure);origin={...sample.origin,...origin};
          if(sample.partial)incomplete.add(source.id);
          for(const d of sample.diagnostics)if(!seen.get(source.id)!.has(d)&&table.diagnostics.length<1024){seen.get(source.id)!.add(d);table.diagnostics.push(`${step.label}: ${d}`);}
        } else {
          const sample=sampleFieldAt(model,source);if(typeof sample==="string")throw new Error(sample==="no-id"?`Entity ${source.entityId} is missing.`:`Field ${source.variable} is missing.`);
          values=sample.values.map(v=>Number.isFinite(v)?v:null);columns=componentColumnNames(source.variable,sample.components).map((label,k)=>({id:`v${k}`,label,type:"number",...(sample.unit?{unit:sample.unit}:{}),...(sample.dimensions||sample.unit?{dimensions:sample.dimensions??exponentsForUnitName(sample.unit!)}:{})}));
          origin.entityKind=source.kind==="Nodal"?"Nodes":source.kind==="Elemental"?"Elements":"Conditions";origin.entityId=source.entityId;
        }
        if(!widths.has(source.id)) {widths.set(source.id,values.length);timeUnits.set(source.id,timeUnit);if(physical&&timeUnit){table.columns[0].unit=timeUnit;table.columns[0].dimensions=exponentsForUnitName(timeUnit);}table.columns.push(...columns);for(const r of table.rows)r.push(...new Array(values.length).fill(null));}
        else if(JSON.stringify(table.columns.slice(2))!==JSON.stringify(columns))throw new Error("Field width, units or dimensions changed; sample retained as a gap.");
      }catch(e){values=undefined;table.diagnostics.push(`${step.label}: ${e instanceof Error?e.message:String(e)}`);}
      if(physical&&Number.isFinite(origin.time)&&rowTimeUnit)origin.timeUnit=rowTimeUnit;
      table.rows.push([time,step.frameIndex,...(values??new Array(widths.get(source.id)??0).fill(null))]);table.origins!.push(origin);
    }
    if(publish&&(Date.now()-previousPublish>200||i===steps.length-1)){publish(tables);previousPublish=Date.now();}
  }
  for(const source of sources) {const table=tables[source.id];table.partial=incomplete.has(source.id)||table.rows.some(r=>r.slice(2).some(v=>v===null))||!widths.has(source.id);table.revision=hash(JSON.stringify(table.rows));}
  return tables;
}

/** Positions × steps a whole-run probe may produce: the heatmap's cell budget. */
export const PROBE_MAP_CELLS = 65536;
const PROBE_MAP_POSITIONS = 200;

/** A line probe at every step: rows of distance, time (or step number) and value. */
async function probeHistory(source: Extract<PlotSource,{type:"probe"}> & {points:[number,number,number][]}, opts: PlotExecution): Promise<PlotTable> {
  const {steps,source:kind}=await discoverSeriesSteps(source.path,opts.signal);
  if(steps.length<2)throw new Error("A probe over the whole run needs a series with at least two steps.");
  const samples=Math.min(source.samples??101,PROBE_MAP_POSITIONS);
  // Chosen before any file is read, so the grid fits without loading what it would drop.
  const stride=Math.max(1,Math.ceil(steps.length/Math.floor(PROBE_MAP_CELLS/samples)));
  const taken=steps.filter((_,i)=>i%stride===0);
  const physical=kind==="inFile"&&taken.every(s=>s.label.trim()!==""&&Number.isFinite(Number(s.label)));
  const rows: PlotTable["rows"]=[], origins: NonNullable<PlotTable["origins"]>=[], diagnostics:string[]=[];
  let width=0, unit:string|undefined, coords:string|undefined, timeUnit:string|undefined, distances:number[]=[], failed=0;
  const missing:{time:number;frameIndex:number}[]=[];
  for(let i=0;i<taken.length;i++) {
    opts.signal?.throwIfAborted();const step=taken[i];opts.progress?.(i,taken.length,step.label);
    const time=physical?Number(step.label):step.frameIndex;
    try {
      const model=await step.load(opts.signal);
      const probe=await probeAlongPath(model,{...source,samples});
      if(!width) {
        width=probe.columns.length;distances=probe.rows.map(r=>r.distance);
        unit=model.source?.units?.fields?.[source.variable]??probe.unit;coords=model.source?.units?.coords;
        timeUnit=physical?model.source?.units?.time:undefined;
      } else if(probe.columns.length!==width)throw new Error("Field width changed.");
      for(const r of probe.rows) {
        const values=r.values.map(v=>v!==null&&Number.isFinite(v)?v:null);
        const magnitude=values.every(v=>v!==null)?Math.hypot(...(values as number[])):null;
        rows.push([r.distance,time,...values,...(width>1?[magnitude]:[])]);
        origins.push({source:source.id,frameIndex:step.frameIndex});
      }
    } catch(e) {
      opts.signal?.throwIfAborted();
      failed++;missing.push({time,frameIndex:step.frameIndex});
      if(diagnostics.length<64)diagnostics.push(`${step.label}: ${e instanceof Error?e.message:String(e)}`);
    }
  }
  if(!width)throw new Error(`No step could be sampled. ${diagnostics[0]??""}`);
  // A step that could not be read stays a blank column rather than vanishing from the time axis.
  for(const m of missing)for(const d of distances) {
    rows.push([d,m.time,...new Array(width+(width>1?1:0)).fill(null)]);origins.push({source:source.id,frameIndex:m.frameIndex});
  }
  const value=(id:string,label:string)=>({id,label,type:"number" as const,...(unit?{unit,dimensions:exponentsForUnitName(unit)}:{})});
  const columns:PlotColumn[]=[
    {id:"distance",label:"Distance",type:"number",...(coords?{unit:coords,dimensions:exponentsForUnitName(coords)}:{})},
    {id:"time",label:physical?"Physical time":"Step number",type:"number",domain:physical?"physicalTime":"frameIndex",...(timeUnit?{unit:timeUnit,dimensions:exponentsForUnitName(timeUnit)}:{})},
    ...Array.from({length:width},(_,c)=>value(`v${c}`,width>1?`${source.variable} [${c+1}]`:source.variable)),
    ...(width>1?[value("magnitude",`${source.variable} magnitude`)]:[]),
  ];
  if(!physical)diagnostics.unshift("The series records no physical time; the axis is the step number.");
  if(stride>1)diagnostics.unshift(`Every ${stride}. step of ${steps.length} is shown, to stay within ${PROBE_MAP_CELLS} cells.`);
  if(samples<(source.samples??101))diagnostics.unshift(`${samples} positions along the line.`);
  return {columns,rows,origins,diagnostics,partial:failed>0||rows.some(r=>r.slice(2).some(v=>v===null)),revision:hash(JSON.stringify(rows))};
}

async function currentPlotModel(source:Extract<PlotSource,{type:"mesh"|"probe"|"region"}>,snapshot?:MdpaModel):Promise<MdpaModel> {
  if(snapshot)return snapshot;
  if(source.timeStep!==undefined&&timelineKindFor(source.path)==="filename") {
    const {steps}=await discoverSeriesSteps(source.path);
    const step=steps.find(s=>s.frameIndex===source.timeStep);
    if(!step)throw new Error(`Frame ${source.timeStep} is unavailable in this source timeline.`);
    return step.load();
  }
  return parseMeshFile(source.path,undefined,{timeStep:source.timeStep});
}
function column(label: string, i: number): PlotColumn {
  const m=label.match(/^(.*?)\s*\[([^\]]+)\]$/);
  return {id:`c${i}`,label:m?.[1]??label,type:"number",...(m?{unit:m[2]}:{})};
}
export function meshPlotTable(model: MdpaModel, source: Extract<PlotSource,{type:"mesh"}>): PlotTable {
  // Unlike the generic table, a scientific plot must not use overlapping IDs as
  // evidence of a Geometrical field association that the model does not store.
  const associated = source.kind === "Geometries" ? { ...model, fields: [] } : model;
  const view=prepareTable(associated,source.kind,{submodelpart:source.submodelpart});
  if(view.rowCount>PLOT_MAX_ROWS&&!source.ids)throw new Error(`Mesh table exceeds ${PLOT_MAX_ROWS} rows; select entity IDs or a SubModelPart first.`);
  const columns=view.columns.map(column);
  for(let i=0;i<columns.length;i++){columns[i].type=view.columnTypes[i]==="text"?"text":"number";columns[i].id=`${source.kind}:${columns[i].label}`;}
  if (columns[0]) columns[0].domain = "entityId";
  for (const c of columns) if (["X", "Y", "Z", "x", "y", "z"].includes(c.label) && model.source?.units?.coords) {
    c.unit = model.source.units.coords; c.dimensions = exponentsForUnitName(c.unit);
  }
  const fieldKind=source.kind==="Nodes"?"Nodal":source.kind==="Conditions"?"Conditional":"Elemental";
  for(const f of model.fields.filter(f=>f.kind===fieldKind)) {
    for(const [component,name] of componentColumnNames(f.variable,f.components).entries()) {
      const c=columns.find(c=>c.label===name);if(c){
        c.id=`field:${fieldKind}:${encodeURIComponent(f.variable)}:${component}`;
        c.unit = model.source?.units?.fields?.[f.variable] ?? c.unit;
        c.dimensions = f.dimensions?.exponents.slice() ?? (c.unit ? exponentsForUnitName(c.unit) : undefined);
      }
    }
  }
  const selected=source.ids?new Set(source.ids):undefined;
  const rows: PlotTable["rows"] = [], origins: NonNullable<PlotTable["origins"]> = [];
  for(let i=0;i<view.rowCount;i++) {
    const row=view.row(i),id=Number(row[0]);if(selected&&!selected.has(id))continue;
    rows.push(row.map(v=>v===undefined||typeof v==="number"&&!Number.isFinite(v)?null:v));
    origins.push({source:source.id,entityKind:source.kind,entityId:id});
  }
  const diagnostics = [`Association: ${source.kind}; no point/cell conversion.`,"Current-frame snapshots include applied edits; file/history sources use disk values."];
  if(source.submodelpart&&rows.length===0)diagnostics.push(`SubModelPart ${source.submodelpart} is empty or missing.`);
  if(source.kind==="Geometries")diagnostics.push("Geometries have no dedicated field association; Elemental fields are deliberately excluded, even when IDs overlap.");
  return {columns,rows,origins,diagnostics};
}

export async function loadPlotSource(source: PlotSource, opts: PlotExecution = {}, cache?: PlotTableCache): Promise<PlotTable> {
  if(source.run) {
    if(source.type==="inline"||source.type==="table"||opts.models?.[source.id])throw new Error("A live/inline snapshot cannot claim verified disk-run ownership.");
    if(source.type==="history"||source.type==="region"&&source.scope==="history")return (await loadPlotHistories([source],opts))[source.id];
    const identity=await verifyPlotRun(source.run,source.path,opts.signal);
    const table=await loadUnownedPlotSource(source,opts,cache);
    await verifyPlotRun(source.run,source.path,opts.signal);
    const frameIndex=source.timeStep??(identity.timeline==="files"?identity.steps.find(s=>s.path&&path.resolve(s.path)===path.resolve(source.path))?.frameIndex:0);
    table.origins=table.rows.map((_,i)=>({...table.origins?.[i],source:source.id,frameIndex,runId:source.run!.runId,sourceRevision:source.run!.sourceRevision}));
    table.diagnostics.push("Owning isolated run and source/companion content revisions verified before and after collection.");
    return table;
  }
  return loadUnownedPlotSource(source,opts,cache);
}
/** Extraction of a mesh/probe/current-region source, served from or stored in the persistent cache when one is supplied. */
async function persistentExtraction(source: Extract<PlotSource,{type:"mesh"|"probe"|"region"}>, opts: PlotExecution, compute: () => Promise<PlotTable>): Promise<PlotTable> {
  if(!opts.persistent||opts.models?.[source.id])return compute();
  let found: PersistentLookup;
  try { found=await lookupPersistent(opts.persistent,source,opts.signal); }
  catch(e){ if(opts.signal?.aborted)throw e; return compute(); }
  if(found.table)return found.table;
  const table=await compute();
  await storePersistent(opts.persistent,source,found,table,opts.signal).catch(()=>false);
  return table;
}
async function loadUnownedPlotSource(source: PlotSource, opts: PlotExecution = {}, cache?: PlotTableCache): Promise<PlotTable> {
  opts.signal?.throwIfAborted();
  if(source.type==="inline")return {...source.table,origins:source.table.rows.map((_,rowIndex)=>({...source.table.origins?.[rowIndex],source:source.id,rowIndex})),diagnostics:source.table.diagnostics??[]};
  const snapshot = opts.models?.[source.id];
  const stat=snapshot ? { size: 0 } : await fs.stat(source.path);
  if(stat.size>PLOT_MAX_BYTES&&!opts.models?.[source.id])throw new Error("Plot source exceeds the 128 MiB file budget; use a smaller table or selected live-mesh snapshot.");
  if(source.type==="table") {
    const persistent = opts.persistent && !snapshot ? opts.persistent : undefined;
    let found: PersistentLookup | undefined;
    if (persistent) {
      try { found = await lookupPersistent(persistent, source, opts.signal); }
      catch (e) { if (opts.signal?.aborted) throw e; }
      if (found?.table) return { ...found.table, origins: found.table.rows.map((_, rowIndex) => ({ source: source.id, rowIndex })) };
    }
    let bytes:Buffer|undefined=await fs.readFile(source.path);opts.signal?.throwIfAborted();
    if (bytes.length > PLOT_MAX_BYTES) throw new Error("Table exceeds the 128 MiB import budget.");
    const revision = hash(bytes), key = hash(JSON.stringify([revision,source.options ?? {}]));
    const hit = cache?.get(key);
    // Decode, then drop the raw bytes before the long parse: the file would otherwise stay resident beside its text.
    const text = hit ? "" : bytes.toString("utf8"); bytes = undefined;
    const table = hit ?? parsePlotTable(text,source.options);
    table.revision=revision;
    if (!hit) cache?.set(key, table);
    if (persistent && found) await storePersistent(persistent, source, found, table, opts.signal).catch(() => false);
    return {...table, origins: table.rows.map((_, rowIndex) => ({source:source.id,rowIndex}))};
  }
  if(source.type==="history" || source.type==="region"&&source.scope==="history") return (await loadPlotHistories([source],opts))[source.id];
  if(source.type==="probe"&&"points" in source&&source.scope==="history") return probeHistory(source,opts);
  if(source.type==="region") return persistentExtraction(source,opts,async()=>{
    const model=await currentPlotModel(source,snapshot);
    const sample=sampleRegion(model,source);
    return {columns:[{id:"region",label:"Region",type:"text"},...sample.columns,{id:"covered",label:"Covered measure/entities",type:"number"},{id:"measure",label:"Total measure/entities",type:"number"}],rows:[[source.submodelpart??"Whole mesh",...sample.values,sample.covered,sample.measure]],origins:[{...sample.origin,frameIndex:source.timeStep}],diagnostics:sample.diagnostics,partial:sample.partial,revision:hash(JSON.stringify([sample.values,sample.covered,sample.measure]))};
  });
  return persistentExtraction(source,opts,async()=>{
  const model=await currentPlotModel(source,snapshot);
  opts.signal?.throwIfAborted();
  if(source.type==="mesh") {
    const table=meshPlotTable(model,source);table.revision=hash(JSON.stringify(table.rows));return table;
  }
  const isCircle = "circle" in source && !!source.circle;
  let probe;
  if ("circle" in source && source.circle) {
    probe = await probeAroundAxis(model, { circle: source.circle, samples: source.samples, variable: source.variable });
  } else if ("points" in source) {
    probe = await probeAlongPath(model, source);
  } else {
    throw new Error(`Source ${source.id}: a probe needs points or a circle.`);
  }
  const field = model.fields.find(f => f.kind === "Nodal" && f.variable === source.variable);
  const unit = model.source?.units?.fields?.[source.variable] ?? probe.unit;
  const angleColumn = isCircle ? [{id:"angle",label:"Angle",type:"number" as const}] : [];
  return {columns:[...angleColumn,{id:"distance",label:"Distance",type:"number",...(model.source?.units?.coords?{unit:model.source.units.coords,dimensions:exponentsForUnitName(model.source.units.coords)}:{})},...probe.columns.map((name,i)=>({id:`v${i}`,label:name,type:"number" as const,...(unit?{unit,dimensions:field?.dimensions?.exponents.slice() ?? exponentsForUnitName(unit)}:{})}))],rows:probe.rows.map((r,rowIndex)=>[...(probe.anglesDegrees?[probe.anglesDegrees[rowIndex]]:[]),r.distance,...r.values.map(v=>v!==null&&Number.isFinite(v)?v:null)]),origins:probe.rows.map((_,rowIndex)=>({source:source.id,rowIndex,frameIndex:source.timeStep})),diagnostics:[`${probe.uncovered} of ${probe.rows.length} probe samples are uncovered; gaps retained.`,"Nodal field sampled at fixed spatial coordinates; no implicit cell averaging.",`Probe extraction parameters: ${JSON.stringify(source)}`],revision:hash(JSON.stringify(probe.rows))};
  });
}

/** Session-only fixed extractions; not a persistent or file-change-aware mesh cache. */
export interface PlotRetention { cache: PlotTableCache; reuseSources?: string[] }
const extractionKey = (source: PlotSource) => hash(JSON.stringify(source));
export async function collectPlot(recipe: PlotRecipe, opts: PlotExecution = {}, cache?: PlotTableCache, retention?: PlotRetention): Promise<PlotDataset> {
  const tables:Record<string,PlotTable>=Object.create(null), errors:string[]=[];
  for (const id of retention?.reuseSources ?? []) {
    const source = recipe.sources.find(s => s.id === id);
    const table = source && retention!.cache.get(extractionKey(source));
    // Never secretly re-scan a large history during ordinary frame scrubbing.
    if (!table) throw new Error(`Source ${id}: fixed extraction is unavailable within the retention budget (or was cancelled). Refresh explicitly or reduce fixed source size/count before following the timeline.`);
    tables[id] = table;
  }
  const scanned=new Set<string>();
  for(let i=0;i<recipe.sources.length;i++) {
    if(opts.signal?.aborted)break;
    const s=recipe.sources[i];opts.progress?.(i,recipe.sources.length,`Reading ${s.id}`);
    if(scanned.has(s.id)||tables[s.id])continue;
    try {
      if(s.type==="history"||s.type==="region"&&s.scope==="history") {
        const batch=recipe.sources.filter((v):v is HistorySource=>!tables[v.id]&&(v.type==="history"||v.type==="region"&&v.scope==="history")&&path.resolve(v.path)===path.resolve(s.path));
        for(const item of batch)scanned.add(item.id);
        Object.assign(tables,await loadPlotHistories(batch,opts,partial=>{
          Object.assign(tables,partial);
          const data=evaluatePlot(recipe,{...tables,...partial});data.partial=true;data.diagnostics.unshift("Collection in progress; statistics cover only published samples.");opts.partial?.(data);
        }));
      } else tables[s.id]=await loadPlotSource(s,opts,cache);
    }
    catch(e){
      // Progressive samples of a run whose identity failed final verification
      // must not survive as navigable or apparently verified results.
      if(!opts.signal?.aborted&&(s.type==="history"||s.type==="region"&&s.scope==="history"))for(const item of recipe.sources)if(item.type!=="inline"&&path.resolve(item.path)===path.resolve(s.path)&&(item.type==="history"||item.type==="region"&&item.scope==="history"))delete tables[item.id];
      errors.push(`Source ${s.id}: ${e instanceof Error?e.message:String(e)}`);
    }
  }
  if (retention) for (const source of recipe.sources) if (tables[source.id] && !(source.type==="probe"&&source.followTimeline) && !retention.reuseSources?.includes(source.id)) retention.cache.set(extractionKey(source),tables[source.id]);
  const result=evaluatePlot(recipe,tables);result.diagnostics.unshift(...errors);result.partial||=!!opts.signal?.aborted;
  opts.progress?.(recipe.sources.length,recipe.sources.length,"Plot dataset ready");return result;
}

/** Recipe paths are relative to the recipe, not to whichever mesh is active. */
export function resolvePlotPaths(recipe: PlotRecipe, directory: string): PlotRecipe {
  return {...recipe,sources:recipe.sources.map(s=>s.type==="inline"?s:{...s,path:path.resolve(directory,s.path),...(s.run?{run:{...s.run,recordPath:path.resolve(directory,s.run.recordPath)}}:{})})};
}
