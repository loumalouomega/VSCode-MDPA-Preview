#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87, Phase 3d: the boundary walk behind the
 * STL/OBJ/PLY writers (`surfaceTriangles`), TypeScript vs Rust/WASM, on a
 * ~1M-tet mesh, plus the end-to-end OBJ writer.
 *
 * Usage: npm run build:tests && node scripts/bench/surface-tris-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const R = path.join(root, "out/parser/");
const host = require(R + "writers/surfaceTrianglesHost.js");
const { surfaceTrianglesTs } = require(R + "writers/writerCommon.js");
const { writeObj } = require(R + "writers/objWriter.js");
if (!require(R + "mdpaWasm.js").loadMdpaWasm()?.WasmSurfaceTris) {
  console.error("mdpa-core WASM (with WasmSurfaceTris) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const nx=60,ny=60,nz=59;const id=(i,j,k)=>1+i+nx*(j+ny*k);const N=nx*ny*nz;
const nodeIds=new Int32Array(N),coords=new Float32Array(N*3);
for(let k=0;k<nz;k++)for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){const n=id(i,j,k)-1;nodeIds[n]=n+1;coords.set([i*.1+.013,j*.1,k*.1],n*3);}
const conn=[];for(let k=0;k<nz-1;k++)for(let j=0;j<ny-1;j++)for(let i=0;i<nx-1;i++){const n=[id(i,j,k),id(i+1,j,k),id(i+1,j+1,k),id(i,j+1,k),id(i,j,k+1),id(i+1,j,k+1),id(i+1,j+1,k+1),id(i,j+1,k+1)];for(const t of [[0,1,2,5],[0,2,3,7],[0,4,5,7],[6,5,2,7],[0,5,2,7]])for(const x of t)conn.push(n[x]);}
const count=conn.length/4;
const model={nodeCount:N,nodeIds,coords,blocks:[{kind:"Elements",name:"E",vtkCellType:10,count,stride:4,entityIds:Int32Array.from({length:count},(_,i)=>i+1),propertyIds:new Int32Array(count),connectivity:Int32Array.from(conn)}],
 subModelParts:[],meta:[],fields:[{kind:"Nodal",variable:"T",components:1,ids:nodeIds,values:Float64Array.from(nodeIds,(v)=>v*.37)}],diagnostics:[],is3D:true,bounds:{min:[0,0,0],max:[6,6,6]}};
const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
const run = (f) => { f(); const ts = []; for (let i = 0; i < 3; i++) { const s = performance.now(); f(); ts.push(performance.now() - s); } return med(ts); };
const w = run(() => host.surfaceTriangles(model, []));
const t = run(() => surfaceTrianglesTs(model, []));
const o = run(() => writeObj(model));
console.log(JSON.stringify({
  cells: count,
  surfaceTriangles: { tsMs: Math.round(t), wasmMs: Math.round(w), speedup: +(t / w).toFixed(2) },
  writeObjWasmMs: Math.round(o),
}, null, 2));
