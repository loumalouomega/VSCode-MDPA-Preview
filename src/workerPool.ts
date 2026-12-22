/**
 * A small pool of worker threads that all run the same script, for work that
 * splits into independent tasks (time-series files, cell ranges).
 *
 * Every worker loads its own single-threaded WASM core, so this needs neither a
 * threaded build nor a cross-origin-isolated page. A pool belongs to one job and
 * is closed with it: no WASM heap outlives the work. No vscode imports.
 */

import { Worker } from "node:worker_threads";
import * as os from "node:os";

/** More workers than this stops paying: memory bandwidth and the merging thread become the limit. */
export const MAX_POOL_WORKERS = 4;

/** What one worker costs before it holds any data (V8 isolate, bundle, WASM module). */
const WORKER_BASE_BYTES = 64 * 1024 * 1024;

/** Memory this process may still use, honouring a container limit where Node reports one. */
function availableMemory(): number {
  const probe = (process as { availableMemory?: () => number }).availableMemory;
  return probe ? probe.call(process) : os.freemem();
}

/**
 * How many workers to start for `tasks` tasks that each hold about `bytesPerTask`.
 * One core stays with the caller, and at most half of the available memory is used.
 * 1 means "do it serially": a pool of one only adds copies.
 */
export function poolSize(
  tasks: number,
  bytesPerTask: number,
  env: { cores?: number; memory?: number } = {}
): number {
  const cores = env.cores ?? os.availableParallelism?.() ?? os.cpus().length;
  const memory = env.memory ?? availableMemory();
  const byMemory = Math.floor(memory / 2 / (WORKER_BASE_BYTES + Math.max(0, bytesPerTask)));
  return Math.max(1, Math.min(MAX_POOL_WORKERS, cores - 1, tasks, byMemory));
}

/** The pool itself failed (a thread crashed or never started), as opposed to a task that threw. */
export class PoolUnavailableError extends Error {}

interface Pending<T> {
  task: T;
  resolve(value: unknown): void;
  reject(err: Error): void;
}

interface Slot<T> {
  worker: Worker;
  current?: Pending<T>;
}

/** What a pool worker posts back for each task it receives. */
export type PoolReply = { ok: true; value: unknown } | { ok: false; message: string };

export class WorkerPool<T, R> {
  private slots: Slot<T>[] = [];
  private queue: Pending<T>[] = [];
  private closed = false;

  constructor(script: string, size: number, workerData?: unknown) {
    for (let i = 0; i < size; i++) {
      // A worker's stdout reaches the process's own, which is the JSON-RPC
      // channel under the MCP server, so it always goes to stderr instead.
      const worker = new Worker(script, { workerData, stdout: true, stderr: true });
      worker.stdout.on("data", (d: Buffer) => process.stderr.write(d));
      worker.stderr.on("data", (d: Buffer) => process.stderr.write(d));
      const slot: Slot<T> = { worker };
      worker.on("message", (reply: PoolReply) => {
        const done = slot.current;
        slot.current = undefined;
        if (reply.ok) done?.resolve(reply.value);
        else done?.reject(new Error(reply.message));
        this.pump();
      });
      worker.on("error", (err) => this.lose(slot, (err as Error).message));
      worker.on("exit", (code) => this.lose(slot, `exited with code ${code}`));
      this.slots.push(slot);
    }
  }

  run(task: T): Promise<R> {
    return new Promise<R>((resolve, reject) => {
      if (this.closed || this.slots.length === 0) {
        reject(new PoolUnavailableError("The worker pool is not running."));
        return;
      }
      this.queue.push({ task, resolve: resolve as (value: unknown) => void, reject });
      this.pump();
    });
  }

  /** Terminates every worker; tasks still waiting reject. */
  close(): void {
    if (this.closed) return;
    this.closed = true;
    const err = new PoolUnavailableError("The worker pool was closed.");
    for (const p of this.queue.splice(0)) p.reject(err);
    for (const slot of this.slots.splice(0)) {
      slot.current?.reject(err);
      slot.current = undefined;
      void slot.worker.terminate();
    }
  }

  private pump(): void {
    for (const slot of this.slots) {
      if (slot.current) continue;
      const next = this.queue.shift();
      if (!next) return;
      slot.current = next;
      try {
        slot.worker.postMessage(next.task);
      } catch (err) {
        slot.current = undefined;
        next.reject(err as Error);
      }
    }
  }

  private lose(slot: Slot<T>, why: string): void {
    const at = this.slots.indexOf(slot);
    if (at < 0) return;
    this.slots.splice(at, 1);
    const err = new PoolUnavailableError(`A pool worker ${why}`);
    slot.current?.reject(err);
    slot.current = undefined;
    if (this.slots.length === 0) for (const p of this.queue.splice(0)) p.reject(err);
  }
}

/**
 * Prepares `value` for a zero-copy post: returns the buffers to transfer.
 * A view onto part of a larger buffer is replaced by its own copy first, since
 * posting it would clone (or detach) the whole buffer, Node's shared pool included.
 */
export function transferables(value: unknown): ArrayBuffer[] {
  const out = new Set<ArrayBuffer>();
  const own = (v: ArrayBufferView): ArrayBufferView => {
    if (!(v.buffer instanceof ArrayBuffer)) return v;
    const whole = v.byteOffset === 0 && v.byteLength === v.buffer.byteLength;
    const mine = whole || v instanceof DataView ? v : Uint8Array.prototype.slice.call(new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
    const same = whole || v instanceof DataView ? v : new (v.constructor as new (b: ArrayBufferLike) => ArrayBufferView)(mine.buffer);
    if (!(v instanceof DataView)) out.add(same.buffer as ArrayBuffer);
    return same;
  };
  const walk = (node: unknown): void => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node) && typeof node[0] !== "object") return;
    const holder = node as Record<string, unknown>;
    for (const key of Object.keys(holder)) {
      const v = holder[key];
      if (ArrayBuffer.isView(v)) holder[key] = own(v);
      else walk(v);
    }
  };
  walk(value);
  return [...out];
}
