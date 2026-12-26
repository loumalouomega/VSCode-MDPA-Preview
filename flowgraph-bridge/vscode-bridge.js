/*
 * vscode-bridge.js — injected into the served Flowgraph page by our localhost
 * server (src/flowgraphServer.ts). It runs INSIDE the flowgraph iframe, which
 * is a separate http origin from the VS Code webview, so the only channel to
 * the extension is cross-origin window.postMessage. This script is plain ES5-ish
 * browser JS (jQuery / litegraph globals are available here) and is intentionally
 * defensive: flowgraph internals may change, and a broken bridge must never take
 * the editor down.
 *
 * Protocol mirror of src/flowgraphMessages.ts:
 *   iframe -> parent : { ns, type:"frameReady" }
 *                      { ns, type:"exportParams", json }
 *   parent -> iframe : { ns, type:"loadParams", json }
 */
(function () {
  "use strict";

  var NS = "kratos-flowgraph-bridge";
  var pendingLoad = null; // last loadParams buffered until the graph is ready
  var graphReady = false;

  function toParent(msg) {
    msg.ns = NS;
    try {
      // Content is non-sensitive graph config; the parent validates event.origin
      // against the known flowgraph origin, so "*" here is acceptable.
      window.parent.postMessage(msg, "*");
    } catch (e) {
      /* nothing we can do from inside the iframe */
    }
  }

  // VS Code webview iframes block/suppress window.alert(). Forward alerts (such
  // as Import Params parse/schema errors in Flowgraph 1.1.0) to the extension host.
  try {
    window.alert = function (msg) {
      toParent({ type: "notice", message: String(msg == null ? "" : msg) });
    };
  } catch (e) {
    /* ignore if read-only */
  }

  // --- inbound: parent -> iframe -------------------------------------------
  window.addEventListener("message", function (event) {
    // Only trust our embedder.
    if (event.source !== window.parent) return;
    var data = event.data;
    if (!data || data.ns !== NS) return;
    if (data.type === "loadParams") {
      if (graphReady) applyParams(data.json);
      else pendingLoad = data.json;
    }
  });

  function applyParams(json) {
    try {
      var obj = typeof json === "string" ? JSON.parse(json) : json;
      if (window.graph && typeof window.graph.configure_project_parameters === "function") {
        window.graph.configure_project_parameters(obj);
      }
    } catch (e) {
      /* malformed params: leave the graph as-is */
    }
  }

  // --- readiness handshake --------------------------------------------------
  // window.graph is set by public/js/code.js only after every node module has
  // registered. Poll until it exists, then announce and flush any buffered load.
  var tries = 0;
  var poll = setInterval(function () {
    tries++;
    if (window.graph && typeof window.graph.configure_project_parameters === "function") {
      clearInterval(poll);
      graphReady = true;
      hookGenerate();
      hookPreflight();
      hookResize();
      toParent({ type: "frameReady" });
      if (pendingLoad != null) {
        applyParams(pendingLoad);
        pendingLoad = null;
      }
    } else if (tries > 600) {
      // ~30s at 50ms; give up quietly, the editor still works standalone.
      clearInterval(poll);
    }
  }, 50);

  // --- outbound: intercept Generate ----------------------------------------
  // Flowgraph's "Generate" button (#play-graph) runs graph.runStep(), which
  // populates the "Export case files" (IO/DownloadProblem) node's .value with
  // the ProjectParameters. We piggyback: after the graph has stepped, harvest
  // that value and forward it to the extension.
  function hookGenerate() {
    var btn = document.querySelector("#play-graph");
    if (!btn) return;
    btn.addEventListener("click", function () {
      // Deferred so flowgraph's own click handler has run graph.runStep() first.
      setTimeout(harvestAndPost, 200);
    });
  }

  // Wrap Flowgraph 1.1.0's validateFlowgraph so clicking Validate also relays
  // the structured preflight report to the host without re-running the graph.
  function hookPreflight() {
    try {
      var orig = window.validateFlowgraph;
      if (typeof orig !== "function" || orig.__vscodeWrapped) return;
      var wrapped = function () {
        var report = orig.apply(this, arguments);
        if (report && typeof report === "object") {
          toParent({
            type: "preflightResult",
            report: {
              ok: Boolean(report.ok),
              errors: Array.isArray(report.errors) ? report.errors.map(String) : [],
              warnings: Array.isArray(report.warnings) ? report.warnings.map(String) : [],
              requiredApps: Array.isArray(report.requiredApps) ? report.requiredApps.map(String) : [],
            },
          });
        }
        return report;
      };
      wrapped.__vscodeWrapped = true;
      window.validateFlowgraph = wrapped;
    } catch (e) {
      /* preflight helper unavailable in older Flowgraph builds */
    }
  }

  // Litegraph fits its canvas to the container only on the iframe window's own
  // 'resize' event, which does NOT fire reliably when the host resizes the
  // iframe element (e.g. flipping the split orientation or dragging the sash).
  // A ResizeObserver on the document element catches every viewport change and
  // re-fits the canvas so the graph never keeps a stale aspect ratio.
  function hookResize() {
    var doResize = function () {
      try {
        if (window.graphcanvas && typeof window.graphcanvas.resize === "function") {
          window.graphcanvas.resize();
        }
      } catch (e) {
        /* editor not ready yet */
      }
    };
    try {
      var ro = new ResizeObserver(doResize);
      ro.observe(document.documentElement);
    } catch (e) {
      window.addEventListener("resize", doResize);
    }
  }

  function harvestAndPost() {
    var payload = harvestExportBundle();
    if (payload != null) toParent(payload);
  }

  function harvestMaterials() {
    var out = [];
    try {
      // problem_manager.js declares `let problem_files = {}` at script scope.
      if (typeof problem_files === "undefined" || !problem_files || !problem_files.materials) {
        return out;
      }
      var mats = problem_files.materials;
      var keys = Object.keys(mats);
      for (var i = 0; i < keys.length; i++) {
        var entry = mats[keys[i]];
        if (!entry || !entry.name || entry.data === undefined) continue;
        var name = String(entry.name);
        if (!name.endsWith(".json")) name += ".json";
        out.push({ name: name, json: JSON.stringify(entry.data) });
      }
    } catch (e) {
      /* no materials registered */
    }
    return out;
  }

  function harvestExportBundle() {
    try {
      var g = window.graph;
      if (!g || !g._nodes) return null;
      for (var i = 0; i < g._nodes.length; i++) {
        var n = g._nodes[i];
        var isExport =
          (n.constructor && n.constructor.title === "Export case files") ||
          n.type === "IO/DownloadProblem";
        if (isExport && n.value != null) {
          var rawObj = null;
          var jsonStr = null;
          if (n.value.constructor === String) {
            jsonStr = n.value;
            try { rawObj = JSON.parse(jsonStr); } catch (e) { rawObj = null; }
          } else {
            rawObj = n.value;
            jsonStr = JSON.stringify(n.value);
          }
          var msg = { type: "exportParams", json: jsonStr };
          var includeMain = !n.include_main_widget || Boolean(n.include_main_widget.value);
          if (includeMain && rawObj && typeof window.generateMainKratosPy === "function") {
            try {
              var py = window.generateMainKratosPy(rawObj);
              if (typeof py === "string" && py.length > 0) msg.mainKratos = py;
            } catch (e) {
              /* skip MainKratos.py if generator throws */
            }
          }
          var materials = harvestMaterials();
          if (materials.length > 0) msg.materials = materials;
          return msg;
        }
      }
    } catch (e) {
      /* fall through */
    }
    return null;
  }
})();
