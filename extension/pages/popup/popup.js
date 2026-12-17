(() => {
  "use strict";

  const i18n = globalThis.EGovI18n;
  const EGOV_ORIGIN = "https://shinsei.e-gov.go.jp/";
  const EGOV_STARTUP_URL = "https://shinsei.e-gov.go.jp/recept/startup/?proc_id=&group_id=";

  const titleEl = document.getElementById("popupTitle");
  const tabBtnMain = document.getElementById("tabBtnMain");
  const tabBtnSettings = document.getElementById("tabBtnSettings");
  const panelMain = document.getElementById("panelMain");
  const panelSettings = document.getElementById("panelSettings");

  const tabStatusDot = document.getElementById("tabStatusDot");
  const tabStatusText = document.getElementById("tabStatusText");
  const hintEl = document.getElementById("hint");
  const openEgovBtn = document.getElementById("openEgovBtn");
  const actionsTitle = document.getElementById("actionsTitle");
  const toggleBtn = document.getElementById("toggleSidebarBtn");
  const openViewerBtn = document.getElementById("openViewerBtn");

  const uaSummaryRow = document.getElementById("uaSummaryRow");
  const uaSummaryDot = document.getElementById("uaSummaryDot");
  const uaSummaryLabel = document.getElementById("uaSummaryLabel");
  const uaSummaryValue = document.getElementById("uaSummaryValue");

  const uaTitle = document.getElementById("uaTitle");
  const uaModeBadge = document.getElementById("uaModeBadge");
  const uaToggle = document.getElementById("uaToggle");
  const uaToggleLabel = document.getElementById("uaToggleLabel");
  const uaRefreshBtn = document.getElementById("uaRefreshBtn");
  const uaVersionMeta = document.getElementById("uaVersionMeta");
  const uaCheckedMeta = document.getElementById("uaCheckedMeta");
  const uaLastError = document.getElementById("uaLastError");

  const uaFieldLabel = document.getElementById("uaFieldLabel");
  const uaCopyBtn = document.getElementById("uaCopyBtn");
  const uaInput = document.getElementById("uaInput");
  const uaCustomLockedHint = document.getElementById("uaCustomLockedHint");
  const uaSaveBtn = document.getElementById("uaSaveBtn");
  const uaDefaultBtn = document.getElementById("uaDefaultBtn");
  const uaFeedback = document.getElementById("uaFeedback");

  const langLabel = document.getElementById("langLabel");
  const langSelect = document.getElementById("langSelect");
  const extVersionEl = document.getElementById("extVersion");
  const creditByLabel = document.getElementById("creditByLabel");

  let activeTab = null;
  let currentPopupTab = "main";
  let isCheckingVersion = false;
  let isInputDirty = false;
  let isSavingUa = false;
  let reloadHintVisible = false;
  let copyTimer = null;
  let feedbackTimer = null;
  let copiedActive = false;
  let feedbackState = null;

  let uaStatus = {
    enabled: true,
    version: "3.1.0.0",
    customUa: "",
    isCustom: false,
    defaultUa: "",
    ua: "",
    lastCheckedAt: null,
    lastError: null,
  };

  for (const lang of i18n.SUPPORTED_LANGS) {
    const opt = document.createElement("option");
    opt.value = lang.code;
    opt.textContent =
      lang.code === "auto"
        ? `Auto (${i18n.detectBrowserLang().toUpperCase()})`
        : lang.label;
    langSelect.appendChild(opt);
  }

  function normalizeUaDraft(raw) {
    return String(raw || "")
      .replace(/[\r\n\t]+/g, " ")
      .replace(/[\u0000-\u001f\u007f]/g, "")
      .trim();
  }

  function isEgovTab() {
    return Boolean(activeTab?.url && activeTab.url.startsWith(EGOV_ORIGIN));
  }

  function setActivePopupTab(tabName) {
    currentPopupTab = tabName === "settings" ? "settings" : "main";
    const isMain = currentPopupTab === "main";

    tabBtnMain.classList.toggle("active", isMain);
    tabBtnSettings.classList.toggle("active", !isMain);
    tabBtnMain.setAttribute("aria-selected", String(isMain));
    tabBtnSettings.setAttribute("aria-selected", String(!isMain));

    panelMain.hidden = !isMain;
    panelSettings.hidden = isMain;
  }

  function clearFeedback() {
    if (feedbackTimer) {
      clearTimeout(feedbackTimer);
      feedbackTimer = null;
    }
    feedbackState = null;
    uaFeedback.hidden = true;
    uaFeedback.textContent = "";
    uaFeedback.className = "feedback";
  }

  function showFeedback(kind, key, vars = {}) {
    if (feedbackTimer) {
      clearTimeout(feedbackTimer);
      feedbackTimer = null;
    }
    feedbackState = { kind, key, vars };
    renderFeedback();
    if (kind === "success") {
      feedbackTimer = setTimeout(() => {
        clearFeedback();
      }, 2800);
    }
  }

  function renderFeedback() {
    if (!feedbackState) {
      uaFeedback.hidden = true;
      uaFeedback.textContent = "";
      uaFeedback.className = "feedback";
      return;
    }
    uaFeedback.hidden = false;
    uaFeedback.textContent = i18n.t(feedbackState.key, feedbackState.vars);
    uaFeedback.className = `feedback ${feedbackState.kind}`;
  }

  function updateEditorButtons() {
    const draft = normalizeUaDraft(uaInput.value);
    const activeUa = normalizeUaDraft(uaStatus.ua);
    const changed = draft !== activeUa;
    uaSaveBtn.disabled = isSavingUa || !changed;
    uaDefaultBtn.disabled = isSavingUa || (!uaStatus.isCustom && !changed);
  }

  function renderTabStatus() {
    const onEgov = isEgovTab();
    toggleBtn.disabled = !onEgov;
    openEgovBtn.hidden = onEgov;

    tabStatusDot.className = `status-dot ${onEgov ? "ok" : "warn"}`;
    tabStatusText.textContent = onEgov
      ? i18n.t("popupStatusEgovReady")
      : i18n.t("popupStatusNotEgov");

    if (reloadHintVisible && onEgov) {
      hintEl.hidden = false;
      hintEl.className = "status-sub error";
      hintEl.textContent = i18n.t("popupReloadHint");
    } else if (!onEgov) {
      hintEl.hidden = false;
      hintEl.className = "status-sub";
      hintEl.textContent = i18n.t("popupNotEgov");
    } else {
      hintEl.hidden = true;
      hintEl.textContent = "";
    }
  }

  function renderUaStatus({ syncInput = false } = {}) {
    const enabled = uaStatus.enabled !== false;
    const isCustom = Boolean(uaStatus.isCustom);
    const version = uaStatus.version || "3.1.0.0";

    uaToggle.checked = enabled;
    uaModeBadge.textContent = isCustom
      ? i18n.t("popupUaModeCustom")
      : i18n.t("popupUaModeDefault");
    uaModeBadge.classList.toggle("custom", isCustom);

    uaSummaryDot.className = `status-dot ${enabled ? "ok" : "off"}`;
    if (!enabled) {
      uaSummaryValue.textContent = i18n.t("popupUaStateOff");
    } else if (isCustom) {
      uaSummaryValue.textContent = `${i18n.t("popupUaStateOn")} · ${i18n.t("popupUaModeCustom")}`;
    } else {
      uaSummaryValue.textContent = `${i18n.t("popupUaStateOn")} · v${version}`;
    }

    uaVersionMeta.textContent = i18n.t("popupUaVersion", { version });

    if (uaStatus.lastCheckedAt) {
      const timeStr = new Date(uaStatus.lastCheckedAt).toLocaleString();
      uaCheckedMeta.hidden = false;
      uaCheckedMeta.textContent = i18n.t("popupUaCheckedAt", { time: timeStr });
    } else {
      uaCheckedMeta.hidden = true;
      uaCheckedMeta.textContent = "";
    }

    if (uaStatus.lastError) {
      uaLastError.hidden = false;
      uaLastError.textContent =
        uaStatus.lastError === "version_not_found_fallback"
          ? i18n.t("popupUaLastErrorFallback")
          : i18n.t("popupUaLastErrorFetch", { msg: uaStatus.lastError });
    } else {
      uaLastError.hidden = true;
      uaLastError.textContent = "";
    }

    uaCustomLockedHint.hidden = !isCustom;
    uaCustomLockedHint.textContent = isCustom ? i18n.t("popupUaCustomLockedHint") : "";

    if (syncInput && !isInputDirty) {
      uaInput.value = uaStatus.ua || "";
    }
    uaInput.classList.toggle("dimmed", !enabled);

    updateEditorButtons();
  }

  function renderTexts() {
    titleEl.textContent = i18n.t("appTitle");
    tabBtnMain.textContent = i18n.t("popupTabMain");
    tabBtnSettings.textContent = i18n.t("popupTabSettings");

    openEgovBtn.textContent = i18n.t("popupOpenEgov");
    actionsTitle.textContent = i18n.t("popupActionsTitle");
    toggleBtn.textContent = i18n.t("popupToggleSidebar");
    openViewerBtn.textContent = i18n.t("popupOpenViewer");
    uaSummaryLabel.textContent = i18n.t("popupUaSummaryLabel");

    uaTitle.textContent = i18n.t("popupUaTitle");
    uaToggleLabel.textContent = i18n.t("popupUaToggle");
    uaRefreshBtn.textContent = isCheckingVersion
      ? i18n.t("popupUaChecking")
      : i18n.t("popupUaRefresh");
    uaFieldLabel.textContent = i18n.t("popupUaFieldLabel");
    uaInput.placeholder = i18n.t("popupUaPlaceholder");
    uaCopyBtn.textContent = copiedActive ? i18n.t("popupUaCopied") : i18n.t("popupUaCopy");
    uaSaveBtn.textContent = i18n.t("popupUaSave");
    uaDefaultBtn.textContent = i18n.t("popupUaUseDefault");

    langLabel.textContent = i18n.t("popupLangLabel");
    langSelect.value = i18n.getPreferredLang();
    langSelect.title = i18n.t("popupLangLabel");

    const manifestVersion = chrome.runtime.getManifest?.().version || "";
    extVersionEl.textContent = manifestVersion
      ? i18n.t("popupVersionLabel", { version: manifestVersion })
      : "";
    creditByLabel.textContent = i18n.t("popupCreditBy");

    renderTabStatus();
    renderUaStatus();
    renderFeedback();
  }

  tabBtnMain.addEventListener("click", () => setActivePopupTab("main"));
  tabBtnSettings.addEventListener("click", () => setActivePopupTab("settings"));
  uaSummaryRow.addEventListener("click", () => setActivePopupTab("settings"));

  openEgovBtn.addEventListener("click", () => {
    chrome.tabs.create({ url: EGOV_STARTUP_URL });
    window.close();
  });

  toggleBtn.addEventListener("click", () => {
    if (!activeTab?.id) return;
    chrome.tabs.sendMessage(activeTab.id, { type: "egov-toggle-sidebar" }, () => {
      if (chrome.runtime.lastError) {
        reloadHintVisible = true;
        renderTabStatus();
        return;
      }
      window.close();
    });
  });

  openViewerBtn.addEventListener("click", () => {
    chrome.tabs.create({ url: chrome.runtime.getURL("pages/viewer/viewer.html") });
    window.close();
  });

  langSelect.addEventListener("change", async () => {
    const pref = langSelect.value;
    i18n.setPreferredLang(pref);
    await chrome.storage.local.set({ [i18n.LANG_STORAGE_KEY]: pref });
    renderTexts();
  });

  uaToggle.addEventListener("change", () => {
    chrome.runtime.sendMessage(
      { type: "egov-set-ua-enabled", enabled: uaToggle.checked },
      (res) => {
        if (chrome.runtime.lastError || !res) return;
        uaStatus = res;
        renderUaStatus();
      }
    );
  });

  uaRefreshBtn.addEventListener("click", () => {
    isCheckingVersion = true;
    uaRefreshBtn.disabled = true;
    uaRefreshBtn.textContent = i18n.t("popupUaChecking");
    chrome.runtime.sendMessage({ type: "egov-refresh-ua-version" }, (res) => {
      isCheckingVersion = false;
      uaRefreshBtn.disabled = false;
      uaRefreshBtn.textContent = i18n.t("popupUaRefresh");
      if (chrome.runtime.lastError || !res) return;
      uaStatus = res;
      renderUaStatus({ syncInput: !isInputDirty });
    });
  });

  uaInput.addEventListener("input", () => {
    isInputDirty = normalizeUaDraft(uaInput.value) !== normalizeUaDraft(uaStatus.ua);
    if (feedbackState?.kind === "error") {
      clearFeedback();
    }
    updateEditorButtons();
  });

  uaInput.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter" && !uaSaveBtn.disabled) {
      event.preventDefault();
      uaSaveBtn.click();
    }
  });

  uaSaveBtn.addEventListener("click", () => {
    const cleaned = normalizeUaDraft(uaInput.value);
    if (!cleaned) {
      showFeedback("error", "popupUaErrEmpty");
      return;
    }
    if (!/^[\x20-\x7e]+$/.test(cleaned)) {
      showFeedback("error", "popupUaErrInvalidChars");
      return;
    }

    isSavingUa = true;
    updateEditorButtons();

    chrome.runtime.sendMessage({ type: "egov-set-custom-ua", customUa: cleaned }, (res) => {
      isSavingUa = false;
      if (chrome.runtime.lastError || !res) {
        showFeedback("error", "popupUaErrApply", {
          msg: chrome.runtime.lastError?.message || "Unknown error",
        });
        updateEditorButtons();
        return;
      }

      uaStatus = {
        enabled: res.enabled,
        version: res.version,
        customUa: res.customUa,
        isCustom: res.isCustom,
        defaultUa: res.defaultUa,
        ua: res.ua,
        lastCheckedAt: res.lastCheckedAt,
        lastError: res.lastError,
      };

      if (!res.ok) {
        if (res.errorCode === "empty") {
          showFeedback("error", "popupUaErrEmpty");
        } else if (res.errorCode === "invalid_chars") {
          showFeedback("error", "popupUaErrInvalidChars");
        } else {
          showFeedback("error", "popupUaErrApply", {
            msg: res.errorMessage || res.errorCode || "Error",
          });
        }
        renderUaStatus();
        return;
      }

      isInputDirty = false;
      uaInput.value = uaStatus.ua || "";
      renderUaStatus();
      showFeedback("success", "popupUaSaved");
    });
  });

  uaDefaultBtn.addEventListener("click", () => {
    if (!uaStatus.isCustom) {
      isInputDirty = false;
      uaInput.value = uaStatus.defaultUa || uaStatus.ua || "";
      clearFeedback();
      updateEditorButtons();
      return;
    }

    isSavingUa = true;
    updateEditorButtons();

    chrome.runtime.sendMessage({ type: "egov-reset-custom-ua" }, (res) => {
      isSavingUa = false;
      if (chrome.runtime.lastError || !res) {
        showFeedback("error", "popupUaErrApply", {
          msg: chrome.runtime.lastError?.message || "Unknown error",
        });
        updateEditorButtons();
        return;
      }

      uaStatus = {
        enabled: res.enabled,
        version: res.version,
        customUa: res.customUa,
        isCustom: res.isCustom,
        defaultUa: res.defaultUa,
        ua: res.ua,
        lastCheckedAt: res.lastCheckedAt,
        lastError: res.lastError,
      };
      isInputDirty = false;
      uaInput.value = uaStatus.ua || "";
      renderUaStatus();
      showFeedback("success", "popupUaResetDone");
    });
  });

  async function copyText(text) {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const helper = document.createElement("textarea");
    helper.value = text;
    helper.style.position = "fixed";
    helper.style.opacity = "0";
    document.body.appendChild(helper);
    helper.select();
    document.execCommand("copy");
    helper.remove();
  }

  uaCopyBtn.addEventListener("click", async () => {
    const value = normalizeUaDraft(uaInput.value) || uaStatus.ua || "";
    if (!value) return;
    try {
      await copyText(value);
      copiedActive = true;
      uaCopyBtn.textContent = i18n.t("popupUaCopied");
      if (copyTimer) clearTimeout(copyTimer);
      copyTimer = setTimeout(() => {
        copiedActive = false;
        uaCopyBtn.textContent = i18n.t("popupUaCopy");
      }, 1600);
    } catch {}
  });

  async function init() {
    setActivePopupTab("main");
    const data = await chrome.storage.local.get([i18n.LANG_STORAGE_KEY]);
    if (data[i18n.LANG_STORAGE_KEY]) {
      i18n.setPreferredLang(data[i18n.LANG_STORAGE_KEY]);
    }
    renderTexts();

    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      activeTab = tabs?.[0] || null;
      renderTabStatus();
    });

    chrome.runtime.sendMessage({ type: "egov-get-ua-status" }, (res) => {
      if (chrome.runtime.lastError || !res) return;
      uaStatus = res;
      renderUaStatus({ syncInput: true });
    });
  }

  init();
})();
