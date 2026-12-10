/**
 * The browser half of headless rendering (roadmap item 64): launch Chromium
 * headlessly, drive one page over CDP, wait for the first rendered frames and
 * capture a PNG.
 *
 * vscode-free (child_process + fs + the global WebSocket, Node >= 22): the MCP
 * server owns it. No playwright, no new dependency — CDP over a WebSocket is
 * a few dozen lines, and a download is never attempted (see
 * `findHeadlessBrowser` in `src/parser/headlessRender.ts`).
 */

import { spawn, type ChildProcess } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

export interface RenderHostRequest {
  /** Absolute path to the Chromium binary. */
  chromiumPath: string;
  /** file:// URL (or http(s):// URL) of the render page. */
  pageUrl: string;
  /** Directory the PNG is written into. */
  outDir: string;
  /** PNG file name inside `outDir`. */
  outFile: string;
  width: number;
  height: number;
  /** Give up after this long (default 120 s — a cold SwiftShader start is slow). */
  timeoutMs?: number;
  signal?: AbortSignal;
  onLog?: (line: string) => void;
}

export interface RenderHostResult {
  /** Absolute path of the written PNG. */
  pngPath: string;
  /** Console errors / page errors observed while rendering (empty is the norm). */
  consoleErrors: string[];
}

interface CdpMessage {
  id?: number;
  method?: string;
  params?: Record<string, unknown>;
  sessionId?: string;
  result?: Record<string, unknown>;
  error?: { message?: string };
}

/** Minimal CDP client over one WebSocket: request/response by id, events by subscription. */
class Cdp {
  private ws: WebSocket;
  private nextId = 1;
  private readonly pending = new Map<number, { resolve: (r: Record<string, unknown>) => void; reject: (e: Error) => void }>();
  private readonly listeners = new Map<string, Array<(p: Record<string, unknown>) => void>>();
  opened: Promise<void>;

  constructor(url: string) {
    this.ws = new WebSocket(url);
    this.opened = new Promise((resolve, reject) => {
      this.ws.addEventListener("open", () => resolve(), { once: true });
      this.ws.addEventListener("error", () => reject(new Error(`CDP WebSocket failed: ${url}`)), { once: true });
    });
    const failAll = (why: string): void => {
      for (const [id, p] of this.pending) {
        this.pending.delete(id);
        p.reject(new Error(why));
      }
    };
    this.ws.addEventListener("close", () => failAll("CDP connection closed (Chromium exited?)."));
    this.ws.addEventListener("message", (event) => {
      let m: CdpMessage;
      try {
        m = JSON.parse(String((event as MessageEvent).data));
      } catch {
        return;
      }
      if (m.id !== undefined) {
        const p = this.pending.get(m.id);
        if (!p) return;
        this.pending.delete(m.id);
        if (m.error) p.reject(new Error(m.error.message ?? "CDP error"));
        else p.resolve(m.result ?? {});
        return;
      }
      if (m.method) {
        for (const fn of this.listeners.get(m.method) ?? []) {
          try {
            fn(((m.params ?? {}) as Record<string, unknown>));
          } catch {
            /* listener errors never break the pump */
          }
        }
      }
    });
  }

  on(method: string, fn: (params: Record<string, unknown>) => void): void {
    const list = this.listeners.get(method) ?? [];
    list.push(fn);
    this.listeners.set(method, list);
  }

  send(method: string, params: Record<string, unknown> = {}, sessionId?: string): Promise<Record<string, unknown>> {
    const id = this.nextId++;
    const payload: Record<string, unknown> = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify(payload));
    });
  }

  close(): void {
    try {
      this.ws.close();
    } catch {
      /* already gone */
    }
  }
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/**
 * Renders one page to a PNG. The page signals progress through
 * `window.__mdpaFramesDrawn` (incremented by the webview's render loop); the
 * capture waits for at least one frame and then for the count to hold still
 * for a second — a fixed sleep would race a cold software rasterizer.
 */
export async function renderPageToPng(req: RenderHostRequest): Promise<RenderHostResult> {
  const timeoutMs = req.timeoutMs ?? 120_000;
  if (req.signal?.aborted) throw new Error("cancelled");
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "view-render-profile-"));
  let child: ChildProcess | undefined;
  let cdp: Cdp | undefined;
  const kill = (): void => {
    try {
      child?.kill("SIGKILL");
    } catch {
      /* already gone */
    }
    cdp?.close();
  };
  req.signal?.addEventListener("abort", kill, { once: true });
  const deadline = Date.now() + timeoutMs;
  const left = (): number => deadline - Date.now();
  const pngPath = path.join(req.outDir, req.outFile);
  try {
    child = spawn(
      req.chromiumPath,
      [
        "--headless=new",
        "--no-sandbox",
        "--disable-dev-shm-usage",
        "--no-first-run",
        "--no-default-browser-check",
        "--hide-scrollbars",
        "--use-angle=swiftshader",
        "--enable-unsafe-swiftshader",
        `--window-size=${req.width},${req.height}`,
        `--remote-debugging-port=0`,
        `--user-data-dir=${userDataDir}`,
        "about:blank",
      ],
      { stdio: ["ignore", "ignore", "pipe"] }
    );
    const endpoint = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Chromium printed no DevTools endpoint.")), 30_000);
      let stderr = "";
      child!.stderr?.on("data", (d: Buffer) => {
        stderr += d.toString();
        const m = /DevTools listening on (ws:\/\/\S+)/.exec(stderr);
        if (m) {
          clearTimeout(timer);
          resolve(m[1]);
        }
      });
      child!.on("error", (e) => {
        clearTimeout(timer);
        reject(new Error(`Could not launch Chromium (${req.chromiumPath}): ${e instanceof Error ? e.message : String(e)}.`));
      });
      child!.on("exit", (code) => {
        clearTimeout(timer);
        reject(new Error(`Chromium exited before printing a DevTools endpoint (code ${code}): ${stderr.slice(0, 500)}`));
      });
    });
    cdp = new Cdp(endpoint);
    const guard = async <T>(work: Promise<T>, what: string): Promise<T> => {
      const ms = left();
      if (ms <= 0) throw new Error(`Timed out waiting for the scene to render (${timeoutMs} ms).`);
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        return await Promise.race([
          work,
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error(`Timed out ${what} (${timeoutMs} ms).`)), ms);
          }),
        ]);
      } finally {
        if (timer !== undefined) clearTimeout(timer);
      }
    };
    await guard(cdp.opened, "connecting to Chromium");
    const consoleErrors: string[] = [];
    cdp.on("Runtime.consoleAPICalled", (p) => {
      if (p.type === "error") {
        const args = Array.isArray(p.args) ? p.args : [];
        consoleErrors.push(
          args
            .map((a) => (a && typeof a === "object" && "value" in (a as object) ? String((a as { value: unknown }).value) : "…"))
            .join(" ")
            .slice(0, 300)
        );
      }
    });
    cdp.on("Runtime.exceptionThrown", (p) => {
      const details = p.exceptionDetails as { text?: string } | undefined;
      if (details?.text) consoleErrors.push(`pageerror: ${details.text}`.slice(0, 300));
    });
    cdp.on("Log.entryAdded", (p) => {
      const entry = p.entry as { level?: string; text?: string } | undefined;
      if (entry?.level === "error" && entry.text) consoleErrors.push(entry.text.slice(0, 300));
    });

    const created = (await guard(cdp.send("Target.createTarget", { url: "about:blank" }), "creating the render target")) as { targetId: string };
    const attached = (await guard(cdp.send("Target.attachToTarget", { targetId: created.targetId, flatten: true }), "attaching to the render target")) as {
      sessionId: string;
    };
    const sessionId = attached.sessionId;
    await guard(cdp.send("Page.enable", {}, sessionId), "enabling the page domain");
    await guard(cdp.send("Runtime.enable", {}, sessionId), "enabling the runtime domain");
    await guard(cdp.send("Log.enable", {}, sessionId), "enabling the log domain");
    await guard(cdp.send("Emulation.setDeviceMetricsOverride", {
      width: req.width,
      height: req.height,
      deviceScaleFactor: 1,
      mobile: false,
    }, sessionId), "setting the viewport size");
    await guard(cdp.send("Page.navigate", { url: req.pageUrl }, sessionId), "navigating to the render page");

    const readState = async (): Promise<{ frames: number; canvas: boolean; appVisible: boolean } | undefined> => {
      try {
        const r = (await cdp!.send(
          "Runtime.evaluate",
          {
            expression: `({frames: (window.__mdpaFramesDrawn||0), canvas: !!document.querySelector('#render-root canvas'), appVisible: (() => { const el = document.getElementById('app'); return !!el && getComputedStyle(el).display !== 'none'; })() })`,
            returnByValue: true,
          },
          sessionId
        )) as { result?: { value?: { frames: number; canvas: boolean; appVisible: boolean } } };
        return r.result?.value;
      } catch {
        return undefined;
      }
    };
    // Wait for the first frame, then for the count to hold still: the render
    // loop only runs on demand, so stillness means the scene settled.
    let steady = 0;
    let last = -1;
    for (;;) {
      if (req.signal?.aborted) throw new Error("cancelled");
      if (left() <= 0) throw new Error(`Timed out waiting for the scene to render (${timeoutMs} ms).`);
      const s = await readState();
      if (s && s.appVisible && s.canvas && s.frames > 0) {
        if (s.frames === last) {
          steady++;
          if (steady >= 10) break;
        } else {
          steady = 0;
          last = s.frames;
        }
      }
      await sleep(100);
    }
    const shot = (await cdp.send("Page.captureScreenshot", { format: "png" }, sessionId)) as { data?: string };
    if (!shot.data) throw new Error("Chromium returned no screenshot data.");
    fs.mkdirSync(req.outDir, { recursive: true });
    fs.writeFileSync(pngPath, Buffer.from(shot.data, "base64"));
    req.onLog?.(`Rendered ${req.width}x${req.height} (${last} frames drawn).`);
    return { pngPath, consoleErrors };
  } finally {
    req.signal?.removeEventListener("abort", kill);
    kill();
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      /* best effort */
    }
  }
}

/** A browser the tool can use, or the `supported: false` shape (never a throw). */
export function browserOrUnsupported(
  found: { ok: true; path: string } | { ok: false; reason: string }
): { ok: true; path: string } | { ok: false; supported: false; reason: string } {
  return found.ok ? found : { ok: false, supported: false as const, reason: found.reason };
}
