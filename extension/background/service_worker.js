(() => {
  "use strict";

  const UA_STORAGE_KEY = "egov_ua_config_v1";
  const LEGACY_VIEWER_STATE_KEY = "egov_viewer_state_v1";
  const PREP_URL = "https://shinsei.e-gov.go.jp/contents/preparation";
  const DEFAULT_VERSION = "3.1.0.0";
  const RULE_ID = 1;
  const ALARM_NAME = "refresh-egov-ua-version";

  function buildSpoofUa(version) {
    const v = String(version || DEFAULT_VERSION).trim() || DEFAULT_VERSION;
    return `Windows, Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Safari/537.36 Edg/154.0.0.0 /clientId=eGovClient/${v}`;
  }

  function sanitizeCustomUa(raw) {
    return String(raw || "")
      .replace(/[\r\n\t]+/g, " ")
      .replace(/[\u0000-\u001f\u007f]/g, "")
      .trim();
  }

  function isValidHeaderUa(ua) {
    return Boolean(ua) && /^[\x20-\x7e]+$/.test(ua);
  }

  function buildStatusPayload(config) {
    const defaultUa = buildSpoofUa(config.version);
    const customUa = sanitizeCustomUa(config.customUa);
    return {
      ...config,
      customUa,
      isCustom: Boolean(customUa),
      defaultUa,
      ua: customUa || defaultUa,
    };
  }

  async function applyDnrRule(config) {
    const enabled = config.enabled !== false;
    const ua = buildStatusPayload(config).ua;

    const addRules = enabled
      ? [
          {
            id: RULE_ID,
            priority: 1,
            action: {
              type: "modifyHeaders",
              requestHeaders: [
                {
                  header: "User-Agent",
                  operation: "set",
                  value: ua,
                },
              ],
            },
            condition: {
              urlFilter: "||shinsei.e-gov.go.jp/",
              resourceTypes: [
                "main_frame",
                "sub_frame",
                "xmlhttprequest",
                "script",
                "stylesheet",
                "image",
                "font",
                "other",
              ],
            },
          },
        ]
      : [];

    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: [RULE_ID],
      addRules,
    });
  }

  async function getConfig() {
    const data = await chrome.storage.local.get([UA_STORAGE_KEY]);
    const saved = data[UA_STORAGE_KEY] || {};
    const customUa = sanitizeCustomUa(saved.customUa);
    return {
      enabled: saved.enabled !== false,
      version: saved.version || DEFAULT_VERSION,
      customUa: isValidHeaderUa(customUa) ? customUa : "",
      lastCheckedAt: saved.lastCheckedAt || null,
      lastError: saved.lastError || null,
    };
  }

  async function saveAndApplyConfig(config) {
    await applyDnrRule(config);
    await chrome.storage.local.set({ [UA_STORAGE_KEY]: config });
    return config;
  }

  async function fetchLatestVersionFromPrep() {
    const config = await getConfig();
    try {
      const res = await fetch(PREP_URL, { cache: "no-store" });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const html = await res.text();
      const match = /eGovClientSetup_([0-9]+(?:\.[0-9]+)*)\.zip/i.exec(html);
      const nextVersion = match && match[1] ? match[1] : config.version || DEFAULT_VERSION;
      return await saveAndApplyConfig({
        ...config,
        version: nextVersion,
        lastCheckedAt: Date.now(),
        lastError: match ? null : "version_not_found_fallback",
      });
    } catch (err) {
      return await saveAndApplyConfig({
        ...config,
        lastCheckedAt: Date.now(),
        lastError: err?.message || String(err),
      });
    }
  }

  async function init() {
    // Dọn vĩnh viễn dữ liệu tài liệu nhạy cảm còn sót lại từ phiên bản cũ
    await chrome.storage.local.remove(LEGACY_VIEWER_STATE_KEY).catch(() => {});

    const config = await getConfig();
    await applyDnrRule(config);

    // Nếu chưa từng check hoặc quá 24 giờ thì cập nhật version mới nhất
    const ageMs = Date.now() - (config.lastCheckedAt || 0);
    if (!config.lastCheckedAt || ageMs > 24 * 60 * 60 * 1000) {
      await fetchLatestVersionFromPrep();
    }

    chrome.alarms.create(ALARM_NAME, { periodInMinutes: 24 * 60 });
  }

  chrome.runtime.onInstalled.addListener(() => {
    init().catch(console.error);
  });

  chrome.runtime.onStartup.addListener(() => {
    init().catch(console.error);
  });

  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === ALARM_NAME) {
      fetchLatestVersionFromPrep().catch(console.error);
    }
  });

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || typeof msg !== "object") return;
    if (msg.type === "egov-get-ua-status") {
      getConfig().then((cfg) => sendResponse(buildStatusPayload(cfg)));
      return true;
    }
    if (msg.type === "egov-refresh-ua-version") {
      fetchLatestVersionFromPrep().then((cfg) => sendResponse(buildStatusPayload(cfg)));
      return true;
    }
    if (msg.type === "egov-set-ua-enabled") {
      getConfig().then(async (cfg) => {
        const next = await saveAndApplyConfig({
          ...cfg,
          enabled: Boolean(msg.enabled),
        });
        sendResponse(buildStatusPayload(next));
      });
      return true;
    }
    if (msg.type === "egov-set-custom-ua") {
      getConfig().then(async (cfg) => {
        const cleaned = sanitizeCustomUa(msg.customUa);
        if (!cleaned) {
          sendResponse({ ok: false, errorCode: "empty", ...buildStatusPayload(cfg) });
          return;
        }
        if (!isValidHeaderUa(cleaned)) {
          sendResponse({ ok: false, errorCode: "invalid_chars", ...buildStatusPayload(cfg) });
          return;
        }
        try {
          const next = await saveAndApplyConfig({
            ...cfg,
            customUa: cleaned,
          });
          sendResponse({ ok: true, ...buildStatusPayload(next) });
        } catch (err) {
          sendResponse({
            ok: false,
            errorCode: "apply_failed",
            errorMessage: err?.message || String(err),
            ...buildStatusPayload(cfg),
          });
        }
      });
      return true;
    }
    if (msg.type === "egov-reset-custom-ua") {
      getConfig().then(async (cfg) => {
        const next = await saveAndApplyConfig({
          ...cfg,
          customUa: "",
        });
        sendResponse({ ok: true, ...buildStatusPayload(next) });
      });
      return true;
    }
  });

  // Bảo đảm rule được đồng bộ ngay khi service worker vừa khởi chạy
  getConfig()
    .then((cfg) => applyDnrRule(cfg))
    .catch(console.error);
})();
