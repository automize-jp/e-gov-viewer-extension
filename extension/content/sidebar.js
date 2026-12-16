(() => {
  "use strict";

  if (window.top !== window) return;

  const isStandaloneViewer = window.location.protocol === "chrome-extension:";
  const MSG_SOURCE = "egov-notice-downloader";
  const LEGACY_STATE_KEY = "egov_viewer_state_v1";
  const WIDTH_KEY = "egov_viewer_width_v1";
  const FIT_KEY = "egov_viewer_fit_v1";
  const UA_STORAGE_KEY = "egov_ua_config_v1";
  const IDLE_CLEAR_TTL_MS = 30 * 60 * 1000;

  const { parseZip, decodeTextSmart, parseCsv, resolveRelativePath } = globalThis.EGovZip;
  const { transformXsltWithMeta, extractStylesheetHref, hasXmlSignature } = globalThis.EGovXslt;
  const sanitizer = globalThis.EGovSanitizer;
  const i18n = globalThis.EGovI18n;

  const state = {
    open: false,
    dialogMode: false,
    fitMode: true,
    sidebarWidth: 540,
    activeTabId: null,
    zipKey: "",
    zipName: "",
    zipSize: 0,
    zipBytes: null,
    tabs: [],
    entries: [],
    logs: [],
    statusKey: "statusReady",
    statusVars: {},
    statusRawText: "",
    statusLevel: "idle",
  };

  let hostEl = null;
  let shadow = null;
  let ui = {};
  const injectedViewButtons = [];
  const activeObjectUrls = new Set();
  let idleClearTimer = null;

  function timeNowStr() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, "0");
    return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  }

  function formatBytes(bytes) {
    if (!bytes && bytes !== 0) return "";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function resolveLogText(item) {
    return item.key ? i18n.t(item.key, item.vars || {}) : item.text || "";
  }

  function addLog(level, textOrKey, vars = null) {
    const isKey = vars !== null;
    const entry = {
      time: timeNowStr(),
      level,
      key: isKey ? textOrKey : null,
      vars: isKey ? vars : null,
      text: isKey ? i18n.t(textOrKey, vars) : String(textOrKey || ""),
    };
    state.logs.unshift(entry);
    if (state.logs.length > 30) state.logs.length = 30;
    state.statusKey = entry.key;
    state.statusVars = entry.vars || {};
    state.statusRawText = entry.text;
    state.statusLevel = level === "error" ? "error" : level === "success" ? "success" : "loading";
    renderLogs();
  }

  function createTrackedObjectUrl(blob, autoRevokeMs = 60_000) {
    const url = URL.createObjectURL(blob);
    activeObjectUrls.add(url);
    if (autoRevokeMs > 0) {
      window.setTimeout(() => {
        if (activeObjectUrls.has(url)) {
          URL.revokeObjectURL(url);
          activeObjectUrls.delete(url);
        }
      }, autoRevokeMs);
    }
    return url;
  }

  function revokeAllObjectUrls() {
    for (const url of activeObjectUrls) {
      try {
        URL.revokeObjectURL(url);
      } catch {}
    }
    activeObjectUrls.clear();
  }

  function clearIdleTimer() {
    if (idleClearTimer) {
      window.clearTimeout(idleClearTimer);
      idleClearTimer = null;
    }
  }

  function hasLoadedDocument() {
    return Boolean(state.zipBytes || state.tabs.length > 0);
  }

  function resetIdleClearTimer() {
    clearIdleTimer();
    if (!hasLoadedDocument()) return;
    idleClearTimer = window.setTimeout(() => {
      clearDocument({ reason: "ttl" });
    }, IDLE_CLEAR_TTL_MS);
  }

  function clearDocument(options = {}) {
    const reason = options.reason || "manual";
    clearIdleTimer();
    revokeAllObjectUrls();

    if (ui.bodyArea) {
      ui.bodyArea.querySelectorAll("iframe").forEach((ifr) => {
        try {
          ifr.srcdoc = "";
        } catch {}
      });
    }

    state.zipKey = "";
    state.zipName = "";
    state.zipSize = 0;
    state.zipBytes = null;
    state.entries = [];
    state.tabs = [];
    state.activeTabId = null;
    state.logs = [];

    if (reason === "ttl") {
      state.statusKey = "statusSessionExpired";
      state.statusVars = {};
      state.statusRawText = "";
      state.statusLevel = "idle";
    } else if (reason === "manual") {
      state.statusKey = "statusCleared";
      state.statusVars = {};
      state.statusRawText = "";
      state.statusLevel = "success";
    } else {
      state.statusKey = "statusReady";
      state.statusVars = {};
      state.statusRawText = "";
      state.statusLevel = "idle";
    }

    if (!options.silent) {
      renderAll();
    }
  }

  function triggerDownloadBytes(bytes, filename, mimeType = "application/octet-stream") {
    const blob = new Blob([bytes], { type: mimeType });
    const url = createTrackedObjectUrl(blob, 60_000);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function stripIdSuffix(name) {
    return name.replace(/\(\d{10,}\)$/, "").trim() || name;
  }

  function commonDirDepth(pathA, pathB) {
    const dirA = String(pathA || "").split("/").slice(0, -1);
    const dirB = String(pathB || "").split("/").slice(0, -1);
    let depth = 0;
    while (depth < dirA.length && depth < dirB.length && dirA[depth] === dirB[depth]) {
      depth++;
    }
    return depth;
  }

  function findEntryByHref(baseEntryPath, href, entriesByPath, entriesByBasename) {
    const relPath = resolveRelativePath(baseEntryPath, href);
    if (relPath && entriesByPath.has(relPath)) {
      return entriesByPath.get(relPath);
    }

    const rootPath = resolveRelativePath("", href);
    if (rootPath && entriesByPath.has(rootPath)) {
      return entriesByPath.get(rootPath);
    }

    const baseName = (rootPath || relPath || String(href || "")).split("/").pop();
    const candidates = baseName ? entriesByBasename.get(baseName) : null;
    if (!candidates || candidates.length === 0) return null;
    if (candidates.length === 1) return candidates[0];

    // Khi trùng basename giữa nhiều thư mục con, ưu tiên tệp ở thư mục gần nhất
    let best = candidates[0];
    let bestDepth = commonDirDepth(baseEntryPath, best.name);
    for (let i = 1; i < candidates.length; i++) {
      const d = commonDirDepth(baseEntryPath, candidates[i].name);
      if (d > bestDepth) {
        best = candidates[i];
        bestDepth = d;
      }
    }
    return best;
  }

  function buildHtmlForXmlEntry(xmlEntry, entriesByBasename, entriesByPath) {
    const xmlText = decodeTextSmart(xmlEntry.bytes);
    const xslHref = extractStylesheetHref(xmlText);
    if (!xslHref) {
      return {
        kind: "raw-xml",
        text: xmlText,
        rawXmlText: xmlText,
        xslName: null,
        hasSignature: hasXmlSignature(xmlText),
        xsltWarnings: [],
      };
    }

    const xslEntry = findEntryByHref(xmlEntry.name, xslHref, entriesByPath, entriesByBasename);

    if (!xslEntry) {
      return {
        kind: "raw-xml",
        text: xmlText,
        rawXmlText: xmlText,
        xslName: xslHref,
        hasSignature: hasXmlSignature(xmlText),
        xsltWarnings: [],
        error: `Stylesheet missing: ${xslHref}`,
      };
    }

    const xslText = decodeTextSmart(xslEntry.bytes);
    const isKagami = /kagami/i.test(xslEntry.basename);
    const transformed = transformXsltWithMeta(xmlText, xslText, { isKagami });
    return {
      kind: "html",
      html: transformed.html,
      rawXmlText: xmlText,
      viewMode: "rendered",
      xslName: xslEntry.name,
      isKagami,
      hasSignature: transformed.hasSignature,
      xsltWarnings: transformed.warnings,
    };
  }

  async function loadZipBuffer(buffer, zipName, options = {}) {
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    const nextZipName = zipName || "notice.zip";
    const nextZipSize = bytes.byteLength;

    if (!options.silentLog) {
      addLog("info", "logUnzipping", { name: nextZipName, size: formatBytes(nextZipSize) });
    }

    // Parse hoàn chỉnh trước khi cập nhật state (atomic state update)
    const entries = await parseZip(bytes);

    const entriesByPath = new Map();
    const entriesByBasename = new Map();
    for (const e of entries) {
      entriesByPath.set(e.name, e);
      const list = entriesByBasename.get(e.basename);
      if (list) list.push(e);
      else entriesByBasename.set(e.basename, [e]);
    }

    const mainFormTabs = [];
    const kagamiTabs = [];
    const csvTabs = [];
    const otherTabs = [];

    for (const entry of entries) {
      const lower = entry.basename.toLowerCase();
      if (lower.endsWith(".xsl") || lower.endsWith(".xsd")) {
        continue;
      }
      if (lower.endsWith(".xml")) {
        try {
          const rendered = buildHtmlForXmlEntry(entry, entriesByBasename, entriesByPath);
          const tab = {
            id: `file:${entry.name}`,
            entryName: entry.name,
            basename: entry.basename,
            size: entry.size,
            bytes: entry.bytes,
            ...rendered,
          };
          if (rendered.isKagami) {
            tab.labelKey = "tabKagami";
            kagamiTabs.push(tab);
          } else {
            tab.label = stripIdSuffix(entry.basename.replace(/\.xml$/i, ""));
            mainFormTabs.push(tab);
          }
        } catch (err) {
          const fallbackText = decodeTextSmart(entry.bytes);
          otherTabs.push({
            id: `file:${entry.name}`,
            label: entry.basename,
            entryName: entry.name,
            basename: entry.basename,
            size: entry.size,
            bytes: entry.bytes,
            kind: "raw-xml",
            text: fallbackText,
            rawXmlText: fallbackText,
            hasSignature: hasXmlSignature(fallbackText),
            xsltWarnings: [],
            error: `XSLT: ${err?.message || err}`,
          });
        }
      } else if (lower.endsWith(".csv")) {
        const csvText = decodeTextSmart(entry.bytes);
        csvTabs.push({
          id: `file:${entry.name}`,
          labelKey: "tabCsv",
          entryName: entry.name,
          basename: entry.basename,
          size: entry.size,
          bytes: entry.bytes,
          kind: "csv",
          rows: parseCsv(csvText),
          rawText: csvText,
        });
      } else {
        otherTabs.push({
          id: `file:${entry.name}`,
          label: entry.basename,
          entryName: entry.name,
          basename: entry.basename,
          size: entry.size,
          bytes: entry.bytes,
          kind: lower.endsWith(".pdf") ? "pdf" : "binary",
        });
      }
    }

    const tabs = [...mainFormTabs, ...kagamiTabs, ...csvTabs, ...otherTabs];
    tabs.push({
      id: "__files__",
      labelKey: "tabFiles",
      labelVars: { count: entries.length },
      kind: "files",
    });

    revokeAllObjectUrls();
    state.zipName = nextZipName;
    state.zipSize = nextZipSize;
    state.zipBytes = bytes;
    if (options.zipKey !== undefined) {
      state.zipKey = options.zipKey;
    }
    state.entries = entries;
    state.tabs = tabs;
    if (!options.preserveTab || !tabs.some((t) => t.id === state.activeTabId)) {
      state.activeTabId = tabs[0]?.id || "__files__";
    }

    resetIdleClearTimer();

    if (!options.silentLog) {
      addLog("success", "logOpenedZip", { name: state.zipName, count: entries.length });
    }

    renderAll();
  }

  function buildUi() {
    if (hostEl) return;
    hostEl = document.createElement("div");
    hostEl.id = "egov-viewer-host";
    shadow = hostEl.attachShadow({ mode: "open" });

    shadow.innerHTML = `
      <style>
        :host {
          all: initial;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Hiragino Sans", "Yu Gothic UI", sans-serif;
          color: #0f172a;
        }
        * { box-sizing: border-box; }

        .fab {
          position: fixed;
          right: 0;
          top: 44%;
          transform: translateY(-50%);
          z-index: 2147483635;
          background: #0f172a;
          color: #fff;
          border: 1px solid rgba(255,255,255,0.18);
          border-right: none;
          border-radius: 10px 0 0 10px;
          padding: 10px 8px;
          cursor: pointer;
          box-shadow: -2px 4px 14px rgba(15, 23, 42, 0.25);
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 4px;
          font-size: 11px;
          font-weight: 600;
          writing-mode: vertical-rl;
          letter-spacing: 0.5px;
        }
        .fab:hover { background: #1e293b; }
        .fab.hidden { display: none; }

        .drawer {
          position: fixed;
          top: 0;
          right: 0;
          height: 100vh;
          width: 540px;
          z-index: 2147483640;
          background: #f8fafc;
          border-left: 1px solid #cbd5e1;
          box-shadow: -8px 0 28px rgba(15, 23, 42, 0.18);
          display: none;
          flex-direction: column;
        }
        .drawer.open { display: flex; }
        .drawer.dialog-mode {
          top: 3vh;
          right: 4vw;
          left: 4vw;
          width: auto !important;
          height: 94vh;
          border-radius: 12px;
          border: 1px solid #94a3b8;
          box-shadow: 0 24px 64px rgba(15, 23, 42, 0.42);
        }
        .drawer.standalone-mode {
          top: 0;
          right: 0;
          bottom: 0;
          left: 0;
          width: 100% !important;
          height: 100vh;
          margin: 0;
          padding: 0;
          border-radius: 0;
          border: none;
          box-shadow: none;
        }

        .backdrop {
          position: fixed;
          inset: 0;
          background: rgba(15, 23, 42, 0.48);
          z-index: 2147483638;
          display: none;
        }
        .backdrop.open { display: block; }

        .resizer {
          position: absolute;
          left: -4px;
          top: 0;
          bottom: 0;
          width: 8px;
          cursor: ew-resize;
        }
        .drawer.dialog-mode .resizer,
        .drawer.standalone-mode .resizer { display: none; }

        .header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          padding: 10px 12px;
          background: #0f172a;
          color: #f8fafc;
          border-bottom: 1px solid #1e293b;
        }
        .drawer.dialog-mode .header { border-radius: 11px 11px 0 0; }
        .drawer.standalone-mode .header { border-radius: 0; }
        .title-wrap { min-width: 0; flex: 1; }
        .title {
          font-size: 13px;
          font-weight: 600;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .subtitle {
          font-size: 11px;
          color: #94a3b8;
          margin-top: 2px;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .header-actions {
          display: flex;
          align-items: center;
          gap: 6px;
          flex-shrink: 0;
        }
        select.lang-select {
          background: rgba(255,255,255,0.12);
          color: #f8fafc;
          border: 1px solid rgba(255,255,255,0.22);
          border-radius: 6px;
          padding: 4px 6px;
          font-size: 11px;
          cursor: pointer;
        }
        select.lang-select option {
          color: #0f172a;
          background: #fff;
        }
        button.btn {
          border: 1px solid #cbd5e1;
          background: #fff;
          color: #0f172a;
          border-radius: 6px;
          padding: 5px 9px;
          font-size: 12px;
          font-weight: 500;
          cursor: pointer;
          line-height: 1.2;
        }
        button.btn:hover { background: #f1f5f9; }
        button.btn-dark {
          border-color: rgba(255,255,255,0.22);
          background: rgba(255,255,255,0.1);
          color: #f8fafc;
        }
        button.btn-dark:hover { background: rgba(255,255,255,0.2); }
        button.btn-primary {
          border-color: #2563eb;
          background: #2563eb;
          color: #fff;
        }
        button.btn-primary:hover { background: #1d4ed8; }

        .status-panel {
          background: #fff;
          border-bottom: 1px solid #e2e8f0;
          padding: 8px 12px;
        }
        .status-bar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          font-size: 12px;
        }
        .status-pill {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          font-weight: 600;
          min-width: 0;
        }
        .status-pill span.text {
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .dot {
          width: 8px;
          height: 8px;
          border-radius: 999px;
          flex-shrink: 0;
          background: #94a3b8;
        }
        .dot.loading { background: #2563eb; }
        .dot.success { background: #16a34a; }
        .dot.error { background: #dc2626; }

        .logs {
          margin-top: 6px;
          max-height: 86px;
          overflow-y: auto;
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          border-radius: 6px;
          padding: 6px 8px;
          font-size: 11px;
          line-height: 1.45;
          display: none;
        }
        .logs.open { display: block; }
        .log-item { display: flex; gap: 6px; padding: 1px 0; }
        .log-time { color: #64748b; font-variant-numeric: tabular-nums; flex-shrink: 0; }
        .log-text.error { color: #b91c1c; font-weight: 600; }
        .log-text.success { color: #15803d; }

        .tabs {
          display: flex;
          gap: 4px;
          padding: 8px 12px 0;
          background: #f1f5f9;
          border-bottom: 1px solid #cbd5e1;
          overflow-x: auto;
          flex-shrink: 0;
        }
        .tab {
          border: 1px solid transparent;
          border-bottom: none;
          background: transparent;
          color: #475569;
          padding: 7px 11px;
          font-size: 12px;
          font-weight: 500;
          border-radius: 6px 6px 0 0;
          cursor: pointer;
          white-space: nowrap;
        }
        .tab:hover { color: #0f172a; background: rgba(255,255,255,0.6); }
        .tab.active {
          background: #fff;
          color: #0f172a;
          border-color: #cbd5e1;
          font-weight: 600;
          position: relative;
          top: 1px;
        }

        .toolbar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          padding: 8px 12px;
          background: #fff;
          border-bottom: 1px solid #e2e8f0;
          font-size: 12px;
          flex-shrink: 0;
        }
        .toolbar-group { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }

        .body {
          flex: 1;
          min-height: 0;
          overflow: auto;
          background: #e2e8f0;
          position: relative;
        }
        .dropzone {
          margin: 16px;
          padding: 28px 16px;
          border: 2px dashed #94a3b8;
          border-radius: 10px;
          background: #fff;
          text-align: center;
          color: #475569;
          font-size: 13px;
          line-height: 1.6;
        }
        .dropzone.dragover {
          border-color: #2563eb;
          background: #eff6ff;
          color: #1e40af;
        }

        .frame-wrap {
          padding: 10px;
          display: flex;
          justify-content: flex-start;
          align-items: flex-start;
        }
        .frame-card {
          background: #fff;
          box-shadow: 0 2px 10px rgba(15, 23, 42, 0.12);
          overflow: hidden;
          flex-shrink: 0;
        }
        iframe.doc-frame {
          border: none;
          display: block;
          background: #fff;
        }

        .csv-wrap { padding: 12px; background: #fff; min-height: 100%; }
        .csv-search {
          width: 100%;
          padding: 6px 10px;
          border: 1px solid #cbd5e1;
          border-radius: 6px;
          font-size: 12px;
          margin-bottom: 10px;
        }
        .csv-table-scroll { overflow-x: auto; border: 1px solid #cbd5e1; border-radius: 6px; }
        table.csv-table {
          width: 100%;
          border-collapse: collapse;
          font-size: 12px;
          background: #fff;
        }
        table.csv-table th, table.csv-table td {
          border: 1px solid #e2e8f0;
          padding: 6px 8px;
          text-align: left;
          vertical-align: top;
          white-space: nowrap;
        }
        table.csv-table th {
          background: #f8fafc;
          font-weight: 600;
          position: sticky;
          top: 0;
        }
        table.csv-table td.wrap-cell { white-space: normal; min-width: 220px; }

        .files-wrap { padding: 12px; display: flex; flex-direction: column; gap: 8px; }
        .file-row {
          background: #fff;
          border: 1px solid #cbd5e1;
          border-radius: 8px;
          padding: 10px 12px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          font-size: 12px;
        }
        .file-meta { min-width: 0; }
        .file-name { font-weight: 600; word-break: break-all; }
        .file-size { color: #64748b; font-size: 11px; margin-top: 2px; }

        pre.raw-xml {
          margin: 12px;
          padding: 12px;
          background: #fff;
          border: 1px solid #cbd5e1;
          border-radius: 8px;
          font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
          font-size: 11px;
          white-space: pre-wrap;
          word-break: break-all;
        }
        .error-banner {
          margin: 12px 12px 0;
          padding: 8px 10px;
          background: #fef2f2;
          border: 1px solid #fecaca;
          color: #b91c1c;
          border-radius: 6px;
          font-size: 12px;
        }
        .notice-banner {
          margin: 10px 12px 0;
          padding: 8px 10px;
          background: #eff6ff;
          border: 1px solid #bfdbfe;
          color: #1e3a8a;
          border-radius: 6px;
          font-size: 12px;
          line-height: 1.45;
        }
        .warn-banner {
          margin: 10px 12px 0;
          padding: 8px 10px;
          background: #fffbeb;
          border: 1px solid #fde68a;
          color: #92400e;
          border-radius: 6px;
          font-size: 12px;
          line-height: 1.45;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
        }
        .hidden { display: none !important; }
      </style>

      <button class="fab" type="button" id="fab">通知 / ZIP</button>
      <div class="backdrop" id="backdrop"></div>
      <aside class="drawer" id="drawer" aria-label="e-Gov Notice Viewer">
        <div class="resizer" id="resizer"></div>
        <div class="header">
          <div class="title-wrap">
            <div class="title" id="headerTitle"></div>
            <div class="subtitle" id="headerSub"></div>
          </div>
          <div class="header-actions">
            <select class="lang-select" id="langSelect" aria-label="Language"></select>
            <button class="btn btn-dark hidden" type="button" id="clearDocBtn"></button>
            <button class="btn btn-dark" type="button" id="pickZipBtn"></button>
            <button class="btn btn-dark" type="button" id="expandBtn"></button>
            <button class="btn btn-dark" type="button" id="closeBtn">✕</button>
          </div>
        </div>

        <div class="status-panel">
          <div class="status-bar">
            <div class="status-pill">
              <span class="dot" id="statusDot"></span>
              <span class="text" id="statusText"></span>
            </div>
            <button class="btn" type="button" id="toggleLogsBtn"></button>
          </div>
          <div class="logs" id="logsBox"></div>
        </div>

        <div class="tabs hidden" id="tabsBar"></div>
        <div class="toolbar hidden" id="toolbar"></div>
        <div class="body" id="bodyArea">
          <div class="dropzone" id="dropzone">
            <div id="dropHint"></div>
            <br/>
            <button class="btn btn-primary" type="button" id="dropPickBtn"></button>
          </div>
        </div>
        <input type="file" id="fileInput" accept=".zip,application/zip" class="hidden" />
      </aside>
    `;

    ui = {
      fab: shadow.getElementById("fab"),
      backdrop: shadow.getElementById("backdrop"),
      drawer: shadow.getElementById("drawer"),
      resizer: shadow.getElementById("resizer"),
      headerTitle: shadow.getElementById("headerTitle"),
      headerSub: shadow.getElementById("headerSub"),
      langSelect: shadow.getElementById("langSelect"),
      clearDocBtn: shadow.getElementById("clearDocBtn"),
      pickZipBtn: shadow.getElementById("pickZipBtn"),
      expandBtn: shadow.getElementById("expandBtn"),
      closeBtn: shadow.getElementById("closeBtn"),
      statusDot: shadow.getElementById("statusDot"),
      statusText: shadow.getElementById("statusText"),
      toggleLogsBtn: shadow.getElementById("toggleLogsBtn"),
      logsBox: shadow.getElementById("logsBox"),
      tabsBar: shadow.getElementById("tabsBar"),
      toolbar: shadow.getElementById("toolbar"),
      bodyArea: shadow.getElementById("bodyArea"),
      dropzone: shadow.getElementById("dropzone"),
      dropHint: shadow.getElementById("dropHint"),
      dropPickBtn: shadow.getElementById("dropPickBtn"),
      fileInput: shadow.getElementById("fileInput"),
    };

    for (const lang of i18n.SUPPORTED_LANGS) {
      const opt = document.createElement("option");
      opt.value = lang.code;
      opt.textContent =
        lang.code === "auto"
          ? `Auto (${i18n.detectBrowserLang().toUpperCase()})`
          : lang.label;
      ui.langSelect.appendChild(opt);
    }

    bindUiEvents();
    (document.body || document.documentElement).appendChild(hostEl);
  }

  function bindUiEvents() {
    ui.langSelect.addEventListener("change", async () => {
      const pref = ui.langSelect.value;
      i18n.setPreferredLang(pref);
      await chrome.storage.local.set({ [i18n.LANG_STORAGE_KEY]: pref }).catch(() => {});
      renderAll();
      refreshInjectedViewButtonsText();
    });

    ui.fab.addEventListener("click", () => {
      state.open = true;
      renderVisibility();
      resetIdleClearTimer();
    });

    ui.clearDocBtn.addEventListener("click", () => {
      clearDocument({ reason: "manual" });
    });

    ui.closeBtn.addEventListener("click", () => {
      if (isStandaloneViewer) {
        clearDocument({ reason: "unload", silent: true });
        window.close();
        return;
      }
      state.open = false;
      state.dialogMode = false;
      renderVisibility();
    });

    const markActivity = () => {
      if (hasLoadedDocument()) {
        resetIdleClearTimer();
      }
    };
    ui.drawer.addEventListener("click", markActivity);
    ui.drawer.addEventListener("keydown", markActivity);
    ui.drawer.addEventListener("input", markActivity);

    ui.backdrop.addEventListener("click", () => {
      if (isStandaloneViewer) return;
      state.dialogMode = false;
      renderVisibility();
      renderActiveTab();
    });

    ui.expandBtn.addEventListener("click", () => {
      if (isStandaloneViewer) return;
      state.dialogMode = !state.dialogMode;
      renderVisibility();
      renderActiveTab();
    });

    ui.toggleLogsBtn.addEventListener("click", () => {
      ui.logsBox.classList.toggle("open");
    });

    const openPicker = () => ui.fileInput.click();
    ui.pickZipBtn.addEventListener("click", openPicker);
    ui.dropPickBtn.addEventListener("click", openPicker);

    ui.fileInput.addEventListener("change", async () => {
      const file = ui.fileInput.files?.[0];
      ui.fileInput.value = "";
      if (!file) return;
      try {
        const buf = await file.arrayBuffer();
        state.open = true;
        renderVisibility();
        await loadZipBuffer(buf, file.name, { zipKey: `local:${file.name}` });
      } catch (err) {
        addLog("error", "errReadZip", { msg: err?.message || String(err) });
      }
    });

    const wireDrop = (target) => {
      target.addEventListener("dragover", (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (ui.dropzone) ui.dropzone.classList.add("dragover");
      });
      target.addEventListener("dragleave", (e) => {
        e.stopPropagation();
        if (ui.dropzone) ui.dropzone.classList.remove("dragover");
      });
      target.addEventListener("drop", async (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (ui.dropzone) ui.dropzone.classList.remove("dragover");
        const file = e.dataTransfer?.files?.[0];
        if (!file) return;
        try {
          const buf = await file.arrayBuffer();
          state.open = true;
          renderVisibility();
          await loadZipBuffer(buf, file.name, { zipKey: `local:${file.name}` });
        } catch (err) {
          addLog("error", "errReadZip", { msg: err?.message || String(err) });
        }
      });
    };
    wireDrop(ui.drawer);
    wireDrop(ui.fab);

    ui.resizer.addEventListener("mousedown", (e) => {
      e.preventDefault();
      const startX = e.clientX;
      const startWidth = state.sidebarWidth;
      const onMove = (ev) => {
        const next = Math.max(
          380,
          Math.min(window.innerWidth * 0.9, startWidth + (startX - ev.clientX))
        );
        state.sidebarWidth = Math.round(next);
        ui.drawer.style.width = `${state.sidebarWidth}px`;
      };
      const onUp = () => {
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
        chrome.storage.local.set({ [WIDTH_KEY]: state.sidebarWidth }).catch(() => {});
        renderActiveTab();
      };
      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    });
  }

  function renderVisibility() {
    if (!ui.drawer) return;
    ui.drawer.style.width = isStandaloneViewer ? "100%" : `${state.sidebarWidth}px`;
    ui.drawer.classList.toggle("open", state.open);
    ui.drawer.classList.toggle("standalone-mode", state.open && isStandaloneViewer);
    ui.drawer.classList.toggle("dialog-mode", state.open && state.dialogMode && !isStandaloneViewer);
    ui.backdrop.classList.toggle("open", state.open && state.dialogMode && !isStandaloneViewer);
    ui.fab.classList.toggle("hidden", state.open || isStandaloneViewer);
    ui.expandBtn.classList.toggle("hidden", isStandaloneViewer);
    ui.expandBtn.textContent = state.dialogMode ? i18n.t("btnCollapse") : i18n.t("btnExpand");
  }

  function renderLogs() {
    if (!ui.statusDot) return;
    ui.statusDot.className = `dot ${state.statusLevel}`;
    ui.statusText.textContent = state.statusKey
      ? i18n.t(state.statusKey, state.statusVars)
      : state.statusRawText || i18n.t("statusReady");
    ui.toggleLogsBtn.textContent = i18n.t("btnDetails", { count: state.logs.length });
    ui.logsBox.textContent = "";
    for (const item of state.logs) {
      const row = document.createElement("div");
      row.className = "log-item";
      const tEl = document.createElement("span");
      tEl.className = "log-time";
      tEl.textContent = item.time;
      const msg = document.createElement("span");
      msg.className = `log-text ${item.level}`;
      msg.textContent = resolveLogText(item);
      row.append(tEl, msg);
      ui.logsBox.appendChild(row);
    }
  }

  function renderDropHintSafe() {
    if (!ui.dropHint) return;
    ui.dropHint.textContent = "";
    const line1 = document.createElement("strong");
    line1.textContent = i18n.t("dropHintPrimary");
    const br = document.createElement("br");
    const line2 = document.createTextNode(i18n.t("dropHintSecondary"));
    ui.dropHint.append(line1, br, line2);
  }

  function renderHeader() {
    if (!ui.headerTitle) return;
    ui.langSelect.value = i18n.getPreferredLang();
    ui.clearDocBtn.textContent = i18n.t("btnClearDocs");
    ui.clearDocBtn.title = i18n.t("btnClearDocsTitle");
    ui.clearDocBtn.classList.toggle("hidden", !hasLoadedDocument());
    ui.pickZipBtn.textContent = i18n.t("btnOpenZip");
    ui.closeBtn.title = i18n.t("btnClose");
    renderDropHintSafe();
    if (ui.dropPickBtn) ui.dropPickBtn.textContent = i18n.t("btnPickZip");

    if (state.zipName) {
      ui.headerTitle.textContent = state.zipName;
      ui.headerSub.textContent = `${state.entries.length} • ${formatBytes(state.zipSize)}`;
    } else {
      ui.headerTitle.textContent = i18n.t("appTitle");
      ui.headerSub.textContent = i18n.t("appSubtitle");
    }
  }

  function renderTabs() {
    ui.tabsBar.textContent = "";
    if (!state.tabs.length) {
      ui.tabsBar.classList.add("hidden");
      return;
    }
    ui.tabsBar.classList.remove("hidden");
    for (const tab of state.tabs) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `tab ${tab.id === state.activeTabId ? "active" : ""}`;
      btn.textContent = tab.labelKey ? i18n.t(tab.labelKey, tab.labelVars || {}) : tab.label;
      btn.addEventListener("click", () => {
        state.activeTabId = tab.id;
        resetIdleClearTimer();
        renderTabs();
        renderActiveTab();
      });
      ui.tabsBar.appendChild(btn);
    }
  }

  function resolveAttachmentTab(baseEntryPath, href) {
    const entriesByPath = new Map();
    const entriesByBasename = new Map();
    for (const e of state.entries) {
      entriesByPath.set(e.name, e);
      const list = entriesByBasename.get(e.basename);
      if (list) list.push(e);
      else entriesByBasename.set(e.basename, [e]);
    }
    const targetEntry = findEntryByHref(baseEntryPath, href, entriesByPath, entriesByBasename);
    if (!targetEntry) return null;
    return state.tabs.find((t) => t.entryName === targetEntry.name) || null;
  }

  function appendSecurityBanners(tab) {
    if (tab.hasSignature) {
      const sigBox = document.createElement("div");
      sigBox.className = "notice-banner";
      sigBox.textContent = i18n.t("sigDisclaimer");
      ui.bodyArea.appendChild(sigBox);
    }

    if (Array.isArray(tab.xsltWarnings) && tab.xsltWarnings.length > 0 && tab.viewMode !== "raw") {
      const warnBox = document.createElement("div");
      warnBox.className = "warn-banner";
      const msg = document.createElement("span");
      msg.textContent = i18n.t("xsltUnsupportedWarn", {
        features: tab.xsltWarnings.join(", "),
      });
      const rawBtn = document.createElement("button");
      rawBtn.type = "button";
      rawBtn.className = "btn";
      rawBtn.textContent = i18n.t("btnViewRawXml");
      rawBtn.addEventListener("click", () => {
        tab.viewMode = "raw";
        renderActiveTab();
      });
      warnBox.append(msg, rawBtn);
      ui.bodyArea.appendChild(warnBox);
    }
  }

  function renderActiveTab() {
    const tab = state.tabs.find((t) => t.id === state.activeTabId);
    if (!tab) {
      ui.toolbar.classList.add("hidden");
      ui.toolbar.textContent = "";
      ui.bodyArea.textContent = "";
      if (ui.dropzone) {
        ui.bodyArea.appendChild(ui.dropzone);
      }
      return;
    }

    ui.toolbar.textContent = "";
    ui.bodyArea.textContent = "";

    if (tab.kind === "html") {
      ui.toolbar.classList.remove("hidden");
      const leftGroup = document.createElement("div");
      leftGroup.className = "toolbar-group";

      const isRawMode = tab.viewMode === "raw";

      const fitBtn = document.createElement("button");
      fitBtn.type = "button";
      fitBtn.className = "btn";
      fitBtn.textContent = state.fitMode ? i18n.t("fitLabelOn") : i18n.t("fitLabelOff");
      fitBtn.hidden = isRawMode;
      fitBtn.addEventListener("click", () => {
        state.fitMode = !state.fitMode;
        chrome.storage.local.set({ [FIT_KEY]: state.fitMode }).catch(() => {});
        renderActiveTab();
      });

      const printBtn = document.createElement("button");
      printBtn.type = "button";
      printBtn.className = "btn";
      printBtn.textContent = i18n.t("btnPrintPdf");
      printBtn.hidden = isRawMode;

      const toggleRawBtn = document.createElement("button");
      toggleRawBtn.type = "button";
      toggleRawBtn.className = "btn";
      toggleRawBtn.textContent = isRawMode ? i18n.t("btnViewRendered") : i18n.t("btnViewRawXml");
      toggleRawBtn.addEventListener("click", () => {
        tab.viewMode = isRawMode ? "rendered" : "raw";
        renderActiveTab();
      });

      const dlEntryBtn = document.createElement("button");
      dlEntryBtn.type = "button";
      dlEntryBtn.className = "btn";
      dlEntryBtn.textContent = i18n.t("btnDownloadXml");
      dlEntryBtn.addEventListener("click", () => {
        triggerDownloadBytes(tab.bytes, tab.basename, "application/xml");
      });

      leftGroup.append(fitBtn, printBtn, toggleRawBtn, dlEntryBtn);

      const rightGroup = document.createElement("div");
      rightGroup.className = "toolbar-group";
      if (state.zipBytes) {
        const dlZipBtn = document.createElement("button");
        dlZipBtn.type = "button";
        dlZipBtn.className = "btn btn-primary";
        dlZipBtn.textContent = i18n.t("btnDownloadZip");
        dlZipBtn.addEventListener("click", () => {
          triggerDownloadBytes(state.zipBytes, state.zipName, "application/zip");
        });
        rightGroup.appendChild(dlZipBtn);
      }

      ui.toolbar.append(leftGroup, rightGroup);
      appendSecurityBanners(tab);

      if (isRawMode) {
        const pre = document.createElement("pre");
        pre.className = "raw-xml";
        pre.textContent = tab.rawXmlText || decodeTextSmart(tab.bytes);
        ui.bodyArea.appendChild(pre);
        return;
      }

      const wrap = document.createElement("div");
      wrap.className = "frame-wrap";
      const card = document.createElement("div");
      card.className = "frame-card";

      const ifr = document.createElement("iframe");
      ifr.className = "doc-frame";
      ifr.sandbox = "allow-same-origin allow-modals allow-popups allow-popups-to-escape-sandbox";
      ifr.referrerPolicy = "no-referrer";
      ifr.srcdoc = tab.html;

      printBtn.addEventListener("click", () => {
        try {
          ifr.contentWindow?.focus();
          ifr.contentWindow?.print();
        } catch (err) {
          addLog("error", "errPrint", { msg: err?.message || String(err) });
        }
      });

      ifr.addEventListener("load", () => {
        const doc = ifr.contentDocument;
        if (!doc) return;

        doc.querySelectorAll("a[href]").forEach((a) => {
          a.addEventListener("click", (ev) => {
            const href = a.getAttribute("href") || "";
            const check = sanitizer.validateHref(href);
            if (!check.ok) {
              ev.preventDefault();
              return;
            }
            if (!check.external) {
              ev.preventDefault();
              const matchedTab = resolveAttachmentTab(tab.entryName, check.value);
              if (matchedTab) {
                state.activeTabId = matchedTab.id;
                resetIdleClearTimer();
                renderTabs();
                renderActiveTab();
              }
            } else {
              a.setAttribute("rel", "noopener noreferrer");
              a.setAttribute("target", "_blank");
            }
          });
        });

        const measureAndLayout = (availW) => {
          // Bước 1: đặt width thử = availW và height tối thiểu để đo đúng naturalW (không bị bóp 300px mặc định)
          ifr.style.transform = "";
          ifr.style.transformOrigin = "";
          ifr.style.width = `${availW}px`;
          ifr.style.height = "1px";

          const naturalW = Math.ceil(
            Math.max(doc.documentElement.scrollWidth || 0, doc.body?.scrollWidth || 0)
          );

          // Bước 2: đặt đúng width hiển thị rồi mới đo naturalH thực tế
          const frameW = Math.max(naturalW, availW);
          ifr.style.width = `${frameW}px`;
          ifr.style.height = "1px";

          const naturalH = Math.ceil(
            Math.max(
              doc.documentElement.scrollHeight || 0,
              doc.body?.scrollHeight || 0,
              doc.body?.getBoundingClientRect?.().height || 0
            )
          );

          if (state.fitMode && frameW > availW) {
            const scale = availW / frameW;
            ifr.style.width = `${frameW}px`;
            ifr.style.height = `${naturalH}px`;
            ifr.style.transformOrigin = "top left";
            ifr.style.transform = `scale(${scale})`;
            card.style.width = `${Math.floor(frameW * scale)}px`;
            card.style.height = `${Math.ceil(naturalH * scale)}px`;
          } else {
            ifr.style.width = `${frameW}px`;
            ifr.style.height = `${naturalH}px`;
            ifr.style.transform = "";
            card.style.width = `${frameW}px`;
            card.style.height = `${naturalH}px`;
          }
        };

        const computeAvailW = () => Math.max(320, (ui.bodyArea.clientWidth || 500) - 20);
        const firstAvailW = computeAvailW();
        measureAndLayout(firstAvailW);

        // Nếu nội dung cao hơn khung làm xuất hiện thanh cuộn dọc, clientWidth sẽ giảm -> tính lại 1 lần để không tràn ngang
        const afterAvailW = computeAvailW();
        if (afterAvailW !== firstAvailW) {
          measureAndLayout(afterAvailW);
        }
      });

      card.appendChild(ifr);
      wrap.appendChild(card);
      ui.bodyArea.appendChild(wrap);
      return;
    }

    if (tab.kind === "csv") {
      ui.toolbar.classList.remove("hidden");
      const info = document.createElement("span");
      info.textContent = i18n.t("csvSummary", {
        name: tab.basename,
        count: Math.max(0, tab.rows.length - 1),
      });
      const dlCsvBtn = document.createElement("button");
      dlCsvBtn.type = "button";
      dlCsvBtn.className = "btn btn-primary";
      dlCsvBtn.textContent = i18n.t("btnDownloadCsv");
      dlCsvBtn.addEventListener("click", () => {
        triggerDownloadBytes(tab.bytes, tab.basename, "text/csv;charset=shift_jis");
      });
      ui.toolbar.append(info, dlCsvBtn);

      const wrap = document.createElement("div");
      wrap.className = "csv-wrap";
      const search = document.createElement("input");
      search.type = "search";
      search.className = "csv-search";
      search.placeholder = i18n.t("csvSearchPlaceholder");

      const tableScroll = document.createElement("div");
      tableScroll.className = "csv-table-scroll";
      const table = document.createElement("table");
      table.className = "csv-table";

      const [headers = [], ...dataRows] = tab.rows;
      const thead = document.createElement("thead");
      const hTr = document.createElement("tr");
      for (const h of headers) {
        const th = document.createElement("th");
        th.textContent = h;
        hTr.appendChild(th);
      }
      thead.appendChild(hTr);
      const tbody = document.createElement("tbody");

      const renderRows = (q) => {
        tbody.textContent = "";
        const needle = q.trim().toLowerCase();
        for (const r of dataRows) {
          if (needle && !r.some((c) => c.toLowerCase().includes(needle))) continue;
          const tr = document.createElement("tr");
          for (let i = 0; i < headers.length; i++) {
            const td = document.createElement("td");
            const val = r[i] ?? "";
            if (val.length > 40 || val.includes("<br")) {
              td.className = "wrap-cell";
            }
            renderCsvCellSafe(td, val);
            tr.appendChild(td);
          }
          tbody.appendChild(tr);
        }
      };

      search.addEventListener("input", () => renderRows(search.value));
      renderRows("");

      table.append(thead, tbody);
      tableScroll.appendChild(table);
      wrap.append(search, tableScroll);
      ui.bodyArea.appendChild(wrap);
      return;
    }

    if (tab.kind === "raw-xml") {
      ui.toolbar.classList.remove("hidden");
      const info = document.createElement("span");
      info.textContent = tab.basename;
      const dlBtn = document.createElement("button");
      dlBtn.type = "button";
      dlBtn.className = "btn";
      dlBtn.textContent = i18n.t("btnDownloadXml");
      dlBtn.addEventListener("click", () => {
        triggerDownloadBytes(tab.bytes, tab.basename, "application/xml");
      });
      ui.toolbar.append(info, dlBtn);

      if (tab.hasSignature) {
        const sigBox = document.createElement("div");
        sigBox.className = "notice-banner";
        sigBox.textContent = i18n.t("sigDisclaimer");
        ui.bodyArea.appendChild(sigBox);
      }
      if (tab.error) {
        const errBox = document.createElement("div");
        errBox.className = "error-banner";
        errBox.textContent = tab.error;
        ui.bodyArea.appendChild(errBox);
      }
      const pre = document.createElement("pre");
      pre.className = "raw-xml";
      pre.textContent = tab.text;
      ui.bodyArea.appendChild(pre);
      return;
    }

    if (tab.kind === "pdf" || tab.kind === "binary") {
      ui.toolbar.classList.remove("hidden");
      const info = document.createElement("span");
      info.textContent = `${tab.basename} (${formatBytes(tab.size)})`;
      ui.toolbar.appendChild(info);

      const box = document.createElement("div");
      box.className = "dropzone";
      const title = document.createElement("strong");
      title.textContent = tab.basename;
      const note = document.createElement("p");
      note.textContent = tab.kind === "pdf" ? i18n.t("pdfNote") : i18n.t("binaryNote");
      const openBtn = document.createElement("button");
      openBtn.type = "button";
      openBtn.className = "btn btn-primary";
      openBtn.textContent =
        tab.kind === "pdf" ? i18n.t("btnOpenPdf") : i18n.t("btnDownloadFile");
      openBtn.addEventListener("click", () => {
        if (tab.kind === "pdf") {
          const blobUrl = createTrackedObjectUrl(
            new Blob([tab.bytes], { type: "application/pdf" }),
            60_000
          );
          window.open(blobUrl, "_blank", "noopener,noreferrer");
        } else {
          triggerDownloadBytes(tab.bytes, tab.basename);
        }
      });
      box.append(title, note, openBtn);
      ui.bodyArea.appendChild(box);
      return;
    }

    ui.toolbar.classList.remove("hidden");
    const info = document.createElement("span");
    info.textContent = i18n.t("filesTotal", { count: state.entries.length });
    const dlZipBtn = document.createElement("button");
    dlZipBtn.type = "button";
    dlZipBtn.className = "btn btn-primary";
    dlZipBtn.textContent = i18n.t("btnDownloadZipAgain");
    dlZipBtn.addEventListener("click", () => {
      if (state.zipBytes) triggerDownloadBytes(state.zipBytes, state.zipName, "application/zip");
    });
    ui.toolbar.append(info, dlZipBtn);

    const list = document.createElement("div");
    list.className = "files-wrap";
    for (const entry of state.entries) {
      const row = document.createElement("div");
      row.className = "file-row";
      const meta = document.createElement("div");
      meta.className = "file-meta";
      const nameEl = document.createElement("div");
      nameEl.className = "file-name";
      nameEl.textContent = entry.name;
      const sizeEl = document.createElement("div");
      sizeEl.className = "file-size";
      sizeEl.textContent = formatBytes(entry.size);
      meta.append(nameEl, sizeEl);

      const dlBtn = document.createElement("button");
      dlBtn.type = "button";
      dlBtn.className = "btn";
      dlBtn.textContent = i18n.t("btnDownloadFile");
      dlBtn.addEventListener("click", () => triggerDownloadBytes(entry.bytes, entry.basename));

      row.append(meta, dlBtn);
      list.appendChild(row);
    }
    ui.bodyArea.appendChild(list);
  }

  function renderCsvCellSafe(td, raw) {
    const cleaned = String(raw).replace(/<br\s*\/?>/gi, "\n");
    const parts = cleaned.split(/(<a\b[^>]*href=["']https?:\/\/[^"']+["'][^>]*>[\s\S]*?<\/a>)/gi);
    for (const part of parts) {
      const m = /^<a\b[^>]*href=["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>$/i.exec(part);
      if (m) {
        const a = document.createElement("a");
        a.href = m[1];
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.textContent = m[2];
        td.appendChild(a);
      } else if (part) {
        const lines = part.split("\n");
        lines.forEach((line, idx) => {
          if (idx > 0) td.appendChild(document.createElement("br"));
          td.appendChild(document.createTextNode(line));
        });
      }
    }
  }

  function renderAll() {
    renderVisibility();
    renderHeader();
    renderLogs();
    renderTabs();
    renderActiveTab();
    refreshInjectedViewButtonsText();
  }

  function detectCurrentDocContext(downloadBtn) {
    const onclick = downloadBtn.getAttribute("onclick") || "";
    if (/multipleNoticeDownload/i.test(onclick) || document.showMessagePostForm) {
      const ministryMessageId =
        document.querySelector('input[name="ministryMessageId"]')?.value || "";
      const postGroupId = document.querySelector('input[name="postGroupId"]')?.value || "";
      const ministryId = document.querySelector('input[name="ministryId"]')?.value || "";
      return {
        mode: "post-all",
        zipKey: `post:${ministryMessageId}`,
        ministryMessageId,
        postGroupId,
        ministryId,
      };
    }
    const arriveId = document.querySelector('input[name="arriveId"]')?.value || "";
    return {
      mode: "official-all",
      zipKey: `official:${arriveId}`,
      arriveId,
    };
  }

  function injectViewButtons() {
    if (isStandaloneViewer) return;
    const targets = document.querySelectorAll(
      'button[onclick*="multipleNoticeDownload"], button[onclick*="OfficialDocumentDownload"], button.egovui-save-button[onclick*="Download"]'
    );
    for (const btn of targets) {
      if (btn.dataset.egovViewInjected === "1") continue;
      btn.dataset.egovViewInjected = "1";

      const viewBtn = document.createElement("button");
      viewBtn.type = "button";
      viewBtn.className = "egov-view-btn";
      viewBtn.style.cssText =
        "display:inline-flex;align-items:center;justify-content:center;width:auto;min-width:110px;height:36px;padding:0 18px;border:1px solid #2563eb;border-radius:4px;color:#1d4ed8;background:#eff6ff;font-size:14px;font-weight:600;white-space:nowrap;flex-shrink:0;cursor:pointer;";
      viewBtn.textContent = i18n.t("btnView");
      viewBtn.title = i18n.t("btnView");

      // Bao nút View và nút tải vào cùng một hàng ngang (tránh bị xuống dòng trong .egovui-flex-column)
      const row = document.createElement("div");
      row.className = "egov-view-btn-row";
      row.style.cssText =
        "display:inline-flex;flex-direction:row;flex-wrap:nowrap;align-items:center;justify-content:flex-end;gap:10px;margin-left:auto;";

      if (btn.classList.contains("egovui-ml-auto")) {
        btn.classList.remove("egovui-ml-auto");
      }
      btn.style.marginLeft = "0";
      btn.style.flexShrink = "0";
      btn.style.whiteSpace = "nowrap";

      viewBtn.addEventListener("click", () => {
        const ctx = detectCurrentDocContext(btn);
        state.open = true;
        renderVisibility();

        if (state.zipBytes && ctx.zipKey && state.zipKey === ctx.zipKey) {
          addLog("success", "logCachedView", { name: state.zipName });
          resetIdleClearTimer();
          return;
        }

        window.postMessage(
          {
            source: MSG_SOURCE,
            type: "preview-download",
            payload: ctx,
          },
          window.location.origin
        );
      });

      btn.parentNode.insertBefore(row, btn);
      row.append(viewBtn, btn);
      injectedViewButtons.push(viewBtn);
    }
  }

  function refreshInjectedViewButtonsText() {
    const label = i18n.t("btnView");
    for (const btn of injectedViewButtons) {
      btn.textContent = label;
      btn.title = label;
    }
  }

  function syncUaConfigToPage(cfg) {
    if (isStandaloneViewer || !cfg) return;
    window.postMessage(
      {
        source: MSG_SOURCE,
        type: "ua-config",
        payload: {
          enabled: cfg.enabled !== false,
          version: cfg.version || "3.1.0.0",
          customUa: typeof cfg.customUa === "string" ? cfg.customUa : "",
        },
      },
      window.location.origin
    );
  }

  window.addEventListener("message", async (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const data = event.data;
    if (!data || data.source !== MSG_SOURCE) return;

    if (data.type === "download-start") {
      state.open = true;
      state.logs = [];
      addLog("info", "logStartDownload", { title: data.payload?.title || "e-Gov" });
      renderVisibility();
    } else if (data.type === "progress") {
      state.open = true;
      const p = data.payload || {};
      if (p.i18nKey) {
        addLog(p.level || "info", p.i18nKey, p.i18nVars || {});
      } else {
        addLog(p.level || "info", p.text || "");
      }
      renderVisibility();
    } else if (data.type === "zip-downloaded") {
      const p = data.payload || {};
      state.open = true;
      renderVisibility();
      try {
        if (p.isZip && p.buffer) {
          await loadZipBuffer(p.buffer, p.filename, { zipKey: p.zipKey || "" });
        } else {
          addLog("success", "logSavedFile", {
            name: p.filename,
            size: formatBytes(p.size),
          });
        }
      } catch (err) {
        addLog("error", "errZipAfterDownload", {
          name: p.filename,
          msg: err?.message || String(err),
        });
      } finally {
        window.postMessage(
          { source: MSG_SOURCE, type: "sidebar-saved-ack" },
          window.location.origin
        );
      }
    }
  });

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.type === "egov-toggle-sidebar") {
      state.open = !state.open;
      renderVisibility();
      sendResponse({ open: state.open });
    }
  });

  window.addEventListener("pagehide", () => {
    clearDocument({ reason: "unload", silent: true });
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    if (changes[i18n.LANG_STORAGE_KEY]) {
      i18n.setPreferredLang(changes[i18n.LANG_STORAGE_KEY].newValue || "auto");
      renderAll();
      refreshInjectedViewButtonsText();
    }
    if (changes[UA_STORAGE_KEY]) {
      syncUaConfigToPage(changes[UA_STORAGE_KEY].newValue);
    }
  });

  async function restoreState() {
    try {
      // Dọn dữ liệu nhạy cảm lưu bởi phiên bản cũ, chỉ giữ preference không nhạy cảm
      await chrome.storage.local.remove(LEGACY_STATE_KEY).catch(() => {});

      const data = await chrome.storage.local.get([
        WIDTH_KEY,
        FIT_KEY,
        i18n.LANG_STORAGE_KEY,
        UA_STORAGE_KEY,
      ]);
      if (data[i18n.LANG_STORAGE_KEY]) {
        i18n.setPreferredLang(data[i18n.LANG_STORAGE_KEY]);
      }
      if (typeof data[WIDTH_KEY] === "number") {
        state.sidebarWidth = data[WIDTH_KEY];
      }
      if (typeof data[FIT_KEY] === "boolean") {
        state.fitMode = data[FIT_KEY];
      }
      if (data[UA_STORAGE_KEY]) {
        syncUaConfigToPage(data[UA_STORAGE_KEY]);
      }

      buildUi();
      injectViewButtons();

      if (isStandaloneViewer) {
        state.open = true;
        state.dialogMode = false;
        renderAll();
        return;
      }

      if (/\/(oneDocumentDownload|allDocumentDownload)$/i.test(window.location.pathname)) {
        const statusCell = document.querySelector("#egovui-document-list tbody tr td:nth-child(4)");
        const dateCell = document.querySelector("#egovui-document-list tbody tr td:nth-child(5)");
        const statusTxt = statusCell?.textContent?.trim();
        const dateTxt = dateCell?.textContent?.trim();
        if (statusTxt) {
          addLog("success", "logEgovStatus", {
            status: `${statusTxt}${dateTxt && dateTxt !== "-" ? ` (${dateTxt})` : ""}`,
          });
        }
      }
    } catch (err) {
      console.warn("[e-Gov Viewer] Khôi phục cấu hình lỗi:", err);
      buildUi();
    }
    renderAll();
  }

  restoreState();
})();
