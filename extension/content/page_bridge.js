(() => {
  "use strict";

  const BRIDGE_FLAG = "__egovNoticeDownloaderInstalled";
  if (window[BRIDGE_FLAG]) return;
  window[BRIDGE_FLAG] = true;

  const MSG_SOURCE = "egov-notice-downloader";
  const DEFAULT_UA_VERSION = "3.1.0.0";

  const origUaDesc = Object.getOwnPropertyDescriptor(Navigator.prototype, "userAgent");
  const origPlatDesc = Object.getOwnPropertyDescriptor(Navigator.prototype, "platform");

  let uaState = {
    enabled: true,
    version: DEFAULT_UA_VERSION,
    customUa: "",
  };

  function buildSpoofUa(version) {
    const v = String(version || DEFAULT_UA_VERSION).trim() || DEFAULT_UA_VERSION;
    return `Windows, Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Safari/537.36 Edg/154.0.0.0 /clientId=eGovClient/${v}`;
  }

  function resolveSpoofUa() {
    return uaState.customUa || buildSpoofUa(uaState.version);
  }

  function applyNavigatorSpoof() {
    try {
      if (origUaDesc && origUaDesc.configurable) {
        Object.defineProperty(Navigator.prototype, "userAgent", {
          configurable: true,
          enumerable: origUaDesc.enumerable,
          get() {
            return uaState.enabled
              ? resolveSpoofUa()
              : origUaDesc.get.call(this);
          },
        });
      }
      if (origPlatDesc && origPlatDesc.configurable) {
        Object.defineProperty(Navigator.prototype, "platform", {
          configurable: true,
          enumerable: origPlatDesc.enumerable,
          get() {
            return uaState.enabled ? "Win32" : origPlatDesc.get.call(this);
          },
        });
      }
    } catch {}
  }

  applyNavigatorSpoof();

  // Prevent client-call.js from throwing when Chrome runs outside WebView2.
  if (!window.chrome) {
    window.chrome = {};
  }
  if (!window.chrome.webview) {
    window.chrome.webview = {
      addEventListener() {},
      removeEventListener() {},
      postMessage() {},
    };
  }

  let suppressDialogDepth = 0;
  let dialogHookInstalled = false;
  let pendingAckResolver = null;

  function emitToSidebar(type, payload) {
    window.postMessage(
      {
        source: MSG_SOURCE,
        type,
        payload,
      },
      window.location.origin
    );
  }

  function emitAndWaitAck(type, payload) {
    return new Promise((resolve) => {
      const timer = window.setTimeout(() => {
        if (pendingAckResolver) {
          pendingAckResolver = null;
          resolve();
        }
      }, 600);
      pendingAckResolver = () => {
        window.clearTimeout(timer);
        resolve();
      };
      window.postMessage(
        {
          source: MSG_SOURCE,
          type,
          payload,
        },
        window.location.origin
      );
    });
  }

  function ensureDialogHook() {
    if (dialogHookInstalled) return;
    if (typeof window.showNotificationDialog === "function") {
      const originalShowNotificationDialog = window.showNotificationDialog;
      window.showNotificationDialog = function (message, functionNext, functionClosed) {
        if (suppressDialogDepth > 0) {
          const msgStr = Array.isArray(message) ? message.join("\n") : String(message || "");
          const isError = /失敗|エラー/.test(msgStr);
          emitToSidebar("progress", {
            level: isError ? "error" : "info",
            text: msgStr,
          });
          if (typeof functionNext === "function") {
            emitToSidebar("progress", {
              level: "info",
              i18nKey: "logAutoConfirm",
              text: "Đang tự động cập nhật trạng thái 取得済 trên e-Gov...",
            });
            window.setTimeout(() => {
              try {
                functionNext();
              } catch (err) {
                console.error("[e-Gov Downloader] functionNext error:", err);
              }
            }, 80);
          }
          if (typeof functionClosed === "function") {
            try {
              functionClosed();
            } catch {}
          }
          return;
        }
        return originalShowNotificationDialog.apply(this, arguments);
      };
      dialogHookInstalled = true;
    }
  }

  function getBasePrefix() {
    return window.location.pathname.startsWith("/Taiken") ? "/Taiken" : "/recept";
  }

  function getCsrfToken() {
    const input = document.querySelector('input[name="_csrf"]');
    if (input && input.value) return input.value;
    const meta = document.querySelector('meta[name="_csrf"]');
    return meta ? meta.getAttribute("content") || "" : "";
  }

  function formatTimestamp(date = new Date()) {
    const pad = (n) => String(n).padStart(2, "0");
    return (
      date.getFullYear() +
      pad(date.getMonth() + 1) +
      pad(date.getDate()) +
      pad(date.getHours()) +
      pad(date.getMinutes()) +
      pad(date.getSeconds())
    );
  }

  function sanitizeFilename(name) {
    return (
      String(name || "egov-notice")
        .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 180) || "egov-notice"
    );
  }

  function parseFilenameFromHeader(contentDisposition) {
    if (!contentDisposition) return null;
    const starMatch = /filename\*\s*=\s*(?:UTF-8''|utf-8'')([^;\n]+)/i.exec(
      contentDisposition
    );
    if (starMatch && starMatch[1]) {
      try {
        return decodeURIComponent(starMatch[1].trim().replace(/^["']|["']$/g, ""));
      } catch {
        return starMatch[1].trim().replace(/^["']|["']$/g, "");
      }
    }
    const plainMatch = /filename\s*=\s*"([^"]+)"|filename\s*=\s*([^;\n]+)/i.exec(
      contentDisposition
    );
    if (plainMatch) {
      return (plainMatch[1] || plainMatch[2] || "").trim();
    }
    return null;
  }

  function guessNoticeTitle(postId, fallbackId) {
    if (postId) {
      const links = document.querySelectorAll("a[onclick]");
      for (const link of links) {
        const onclick = link.getAttribute("onclick") || "";
        if (onclick.includes(postId) && link.textContent.trim()) {
          return link.textContent.trim();
        }
      }
    }
    const docLinks = document.querySelectorAll("#egovui-document-list tbody a.egovui-link");
    if (docLinks.length === 1 && docLinks[0].textContent.trim()) {
      return docLinks[0].textContent.trim();
    }
    const titleEl = document.querySelector("h1.egovui-page-title");
    if (titleEl && titleEl.textContent.trim()) {
      return titleEl.textContent.trim();
    }
    return fallbackId || "egov-notice";
  }

  function triggerBlobDownload(blob, filename) {
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = filename;
    a.style.display = "none";
    (document.body || document.documentElement).appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
  }

  async function fetchAndProcessDoc(endpointPath, params, fallbackBaseName, opts = {}) {
    const previewOnly = Boolean(opts.previewOnly);
    const zipKey = opts.zipKey || "";

    if (!previewOnly) {
      ensureDialogHook();
      suppressDialogDepth++;
      window.setTimeout(() => {
        if (suppressDialogDepth > 0) suppressDialogDepth--;
      }, 10_000);
    }

    const url = `${window.location.origin}${getBasePrefix()}${endpointPath}`;
    emitToSidebar("download-start", {
      endpoint: endpointPath,
      title: fallbackBaseName,
      previewOnly,
    });

    try {
      const csrfToken = getCsrfToken();
      const headers = {
        "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
        "X-Requested-With": "XMLHttpRequest",
      };
      if (csrfToken) {
        headers["X-CSRF-Token"] = csrfToken;
      }

      emitToSidebar("progress", {
        level: "info",
        i18nKey: previewOnly ? "logPreviewing" : "logDownloading",
        i18nVars: { endpoint: endpointPath },
        text: `${endpointPath}...`,
      });

      const res = await window.fetch(url, {
        method: "POST",
        credentials: "same-origin",
        headers,
        body: new URLSearchParams(params).toString(),
      });

      if (!res.ok) {
        emitToSidebar("progress", {
          level: "error",
          i18nKey: "errHttp",
          i18nVars: { status: res.status, endpoint: endpointPath },
          text: `HTTP ${res.status}`,
        });
        return -1;
      }

      if (res.url && !res.url.startsWith(window.location.origin)) {
        emitToSidebar("progress", {
          level: "error",
          i18nKey: "errSessionExpired",
          text: "Session expired.",
        });
        return -1;
      }

      const contentType = (res.headers.get("content-type") || "").toLowerCase();
      if (contentType.includes("text/html")) {
        emitToSidebar("progress", {
          level: "error",
          i18nKey: "errHtmlResponse",
          text: "HTML response received.",
        });
        return -1;
      }

      const buffer = await res.arrayBuffer();
      if (!buffer || buffer.byteLength === 0) {
        emitToSidebar("progress", {
          level: "error",
          i18nKey: "errEmptyBody",
          text: "Empty response.",
        });
        return -1;
      }

      const headerName = parseFilenameFromHeader(
        res.headers.get("content-disposition")
      );
      const bytes = new Uint8Array(buffer);
      const isZip = bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b;
      let resolvedName;
      if (headerName && !(isZip && /\.tp$/i.test(headerName))) {
        resolvedName =
          isZip && !/\.zip$/i.test(headerName) ? `${headerName}.zip` : headerName;
      } else {
        resolvedName = `${fallbackBaseName}_${formatTimestamp()}${isZip ? ".zip" : ""}`;
      }
      const filename = sanitizeFilename(resolvedName);

      if (!previewOnly) {
        const blob = new Blob([bytes], {
          type: contentType || "application/zip",
        });
        triggerBlobDownload(blob, filename);
      }

      const bufferCopy = bytes.slice().buffer;
      await emitAndWaitAck("zip-downloaded", {
        filename,
        size: bytes.byteLength,
        isZip,
        previewOnly,
        zipKey,
        noticeTitle: fallbackBaseName,
        buffer: bufferCopy,
      });

      return 0;
    } catch (err) {
      emitToSidebar("progress", {
        level: "error",
        i18nKey: "errDownload",
        i18nVars: { msg: err?.message || String(err) },
        text: err?.message || String(err),
      });
      return -1;
    }
  }

  function handlePreviewRequest(req) {
    const mode = req?.mode || "post-all";
    if (mode === "official-all") {
      const arriveId =
        req.arriveId ||
        document.querySelector('input[name="arriveId"]')?.value ||
        "";
      return fetchAndProcessDoc(
        "/application-status/getAllDoc",
        { arriveId },
        req.title || `official_docs_${arriveId || "all"}`,
        { previewOnly: true, zipKey: `official:${arriveId}` }
      );
    }

    const form = document.showMessagePostForm;
    const ministryMessageId =
      req.ministryMessageId ||
      form?.ministryMessageId?.value ||
      document.querySelector('input[name="ministryMessageId"]')?.value ||
      "";
    const postGroupId =
      req.postGroupId ??
      form?.postGroupId?.value ??
      document.querySelector('input[name="postGroupId"]')?.value ??
      "";
    const ministryId =
      req.ministryId ||
      form?.ministryId?.value ||
      document.querySelector('input[name="ministryId"]')?.value ||
      "";

    return fetchAndProcessDoc(
      "/post-application-notice-contents/getAllDoc",
      {
        ministryMessageId,
        postGroupId,
        ministryId,
      },
      guessNoticeTitle(null, ministryMessageId),
      { previewOnly: true, zipKey: `post:${ministryMessageId}` }
    );
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const data = event.data;
    if (!data || data.source !== MSG_SOURCE) return;

    if (data.type === "sidebar-saved-ack" && pendingAckResolver) {
      const resolve = pendingAckResolver;
      pendingAckResolver = null;
      resolve();
    } else if (data.type === "ua-config" && data.payload) {
      uaState = {
        enabled: data.payload.enabled !== false,
        version: data.payload.version || DEFAULT_UA_VERSION,
        customUa: typeof data.payload.customUa === "string" ? data.payload.customUa.trim() : "",
      };
      applyNavigatorSpoof();
    } else if (data.type === "preview-download") {
      handlePreviewRequest(data.payload || {});
    }
  });

  const externalTarget = window.external || {};
  if (!window.external) {
    window.external = externalTarget;
  }

  const methods = {
    PostOfficialDocumentDownload_FileDownload(ministryMessageId, postId) {
      return fetchAndProcessDoc(
        "/post-application-notice-contents/getOneDoc",
        {
          ministryMessageId: ministryMessageId ?? "",
          postId: postId ?? "",
        },
        guessNoticeTitle(postId, ministryMessageId),
        { zipKey: `post:${ministryMessageId}` }
      );
    },

    PostOfficialDocumentDownload_FileDownloadAll(
      ministryMessageId,
      postGroupId,
      ministryId
    ) {
      return fetchAndProcessDoc(
        "/post-application-notice-contents/getAllDoc",
        {
          ministryMessageId: ministryMessageId ?? "",
          postGroupId: postGroupId ?? "",
          ministryId: ministryId ?? "",
        },
        guessNoticeTitle(null, ministryMessageId),
        { zipKey: `post:${ministryMessageId}` }
      );
    },

    OfficialDocumentDownload_FileDownload(arriveId, noticeSubId) {
      return fetchAndProcessDoc(
        "/application-status/getOneDoc",
        {
          arriveId: arriveId ?? "",
          noticeSubId: noticeSubId ?? "",
        },
        `official_doc_${arriveId || "file"}`,
        { zipKey: `official:${arriveId}` }
      );
    },

    OfficialDocumentDownload_FileDownloadAll(arriveId) {
      return fetchAndProcessDoc(
        "/application-status/getAllDoc",
        {
          arriveId: arriveId ?? "",
        },
        `official_docs_${arriveId || "all"}`,
        { zipKey: `official:${arriveId}` }
      );
    },

    F3egclReflectSuspendProcInfoClass_reflectSuspendProcInfo() {
      return "";
    },

    CloseWindow() {},
  };

  for (const [name, fn] of Object.entries(methods)) {
    if (typeof externalTarget[name] !== "function") {
      externalTarget[name] = fn;
    }
  }
})();
