import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { loadScriptsInNode, EXT_DIR, ROOT_DIR } from "./helpers/node-env.mjs";

async function flushMicrotasks(rounds = 6) {
  for (let i = 0; i < rounds; i++) {
    await new Promise((r) => setImmediate(r));
  }
}

test("DEV-01/02: background service worker removes legacy egov_viewer_state_v1 on install and applies DNR rule", async () => {
  const { chromeMock } = loadScriptsInNode(["background/service_worker.js"], {
    initialStorage: {
      egov_viewer_state_v1: { zipBase64: "LEGACY_SENSITIVE_DATA", zipName: "secret.zip" },
      egov_ua_config_v1: { enabled: true, version: "3.1.0.0", lastCheckedAt: Date.now() },
    },
  });

  assert.ok(chromeMock.installedListeners.length > 0);
  chromeMock.installedListeners[0]();
  await flushMicrotasks();

  assert.ok(chromeMock.removedKeys.includes("egov_viewer_state_v1"));
  assert.equal("egov_viewer_state_v1" in chromeMock.store, false);
  assert.ok(chromeMock.dnrCalls.length >= 1, "DNR rule should be synchronized");
});

test("i18n: all 8 languages define every required security & lifecycle key without legacy dropHintHtml", () => {
  const source = fs.readFileSync(path.join(EXT_DIR, "lib/i18n.js"), "utf8");
  assert.doesNotMatch(source, /dropHintHtml/);

  const { sandbox } = loadScriptsInNode(["lib/i18n.js"]);
  const { SUPPORTED_LANGS, setPreferredLang, t } = sandbox.EGovI18n;

  const requiredKeys = [
    "btnClearDocs",
    "btnClearDocsTitle",
    "dropHintPrimary",
    "dropHintSecondary",
    "statusCleared",
    "statusSessionExpired",
    "btnViewRawXml",
    "btnViewRendered",
    "sigDisclaimer",
    "xsltUnsupportedWarn",
    "popupCreditBy",
  ];

  for (const lang of SUPPORTED_LANGS) {
    if (lang.code === "auto") continue;
    setPreferredLang(lang.code);
    for (const key of requiredKeys) {
      const val = t(key, { features: "xsl:sort" });
      assert.notEqual(val, key, `Missing key ${key} for lang ${lang.code}`);
      assert.ok(val.length > 0);
    }
  }
});

test("Manifest v1.0.0, icons, refactored paths, and HTML script/link references are valid and consistent", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(EXT_DIR, "manifest.json"), "utf8"));
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, "package.json"), "utf8"));

  assert.equal(manifest.version, "1.0.0");
  assert.equal(manifest.default_locale, "en");
  assert.equal(manifest.description, "__MSG_extDescription__");
  assert.equal(pkg.version, "1.0.0");
  assert.equal(pkg.devDependencies, undefined, "Pure Node.js test setup must have no external dependencies");

  // Chrome _locales messages exist for every supported language
  for (const locale of ["en", "ja", "vi", "zh_CN", "ko", "it", "es", "pt"]) {
    const msgPath = path.join(EXT_DIR, "_locales", locale, "messages.json");
    assert.ok(fs.existsSync(msgPath), `Locale messages missing: ${locale}`);
    const parsed = JSON.parse(fs.readFileSync(msgPath, "utf8"));
    const desc = parsed.extDescription?.message || "";
    assert.ok(desc.length > 0 && desc.length <= 132, `Invalid extDescription length for ${locale}: ${desc.length}`);
  }

  // Icons exist on disk
  for (const size of ["16", "32", "48", "128"]) {
    const rel = manifest.icons?.[size];
    assert.ok(rel, `manifest.icons.${size} must be defined`);
    assert.ok(fs.existsSync(path.join(EXT_DIR, rel)), `Icon missing: ${rel}`);
  }
  for (const size of ["16", "32"]) {
    const rel = manifest.action?.default_icon?.[size];
    assert.ok(rel, `manifest.action.default_icon.${size} must be defined`);
    assert.ok(fs.existsSync(path.join(EXT_DIR, rel)), `Action icon missing: ${rel}`);
  }

  // Background & popup exist
  assert.ok(fs.existsSync(path.join(EXT_DIR, manifest.background.service_worker)));
  assert.ok(fs.existsSync(path.join(EXT_DIR, manifest.action.default_popup)));

  // All content scripts exist and html_sanitizer.js precedes xslt_engine.js
  for (const cs of manifest.content_scripts) {
    for (const jsPath of cs.js) {
      assert.ok(fs.existsSync(path.join(EXT_DIR, jsPath)), `Content script missing: ${jsPath}`);
    }
  }
  const isolatedScripts = manifest.content_scripts.find((c) => c.world === "ISOLATED").js;
  assert.ok(
    isolatedScripts.indexOf("lib/html_sanitizer.js") < isolatedScripts.indexOf("lib/xslt_engine.js"),
    "lib/html_sanitizer.js must load before lib/xslt_engine.js"
  );

  // Verify local script/link asset tags in popup.html and viewer.html resolve on disk
  for (const htmlRel of ["pages/popup/popup.html", "pages/viewer/viewer.html"]) {
    const htmlPath = path.join(EXT_DIR, htmlRel);
    const html = fs.readFileSync(htmlPath, "utf8");
    const refs = [...html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="([^"]+)"/gi)].map((m) => m[1]);
    assert.ok(refs.length > 0);
    for (const ref of refs) {
      assert.doesNotMatch(ref, /^https?:\/\//i, `Remote asset reference not allowed: ${ref} in ${htmlRel}`);
      const resolved = path.resolve(path.dirname(htmlPath), ref);
      assert.ok(fs.existsSync(resolved), `Broken asset reference ${ref} in ${htmlRel}`);
    }
  }

  // Verify popup credit links use safe external anchor attributes
  const popupHtml = fs.readFileSync(path.join(EXT_DIR, "pages/popup/popup.html"), "utf8");
  const anchorTags = [...popupHtml.matchAll(/<a\b[^>]*>/gi)].map((m) => m[0]);
  const expectedCreditUrls = [
    "https://automize.jp",
    "https://github.com/automize-jp/e-gov-viewer-extension",
  ];
  for (const url of expectedCreditUrls) {
    const tag = anchorTags.find((t) => t.includes(`href="${url}"`));
    assert.ok(tag, `Missing popup credit link for ${url}`);
    assert.match(tag, /\btarget="_blank"/);
    assert.match(tag, /\brel="noopener noreferrer"/);
  }
});

test("Static security invariants: sidebar.js contains no ZIP localStorage persistence or allow-scripts sandbox", () => {
  const sidebarSrc = fs.readFileSync(path.join(EXT_DIR, "content/sidebar.js"), "utf8");
  assert.doesNotMatch(sidebarSrc, /zipBase64/);
  assert.doesNotMatch(sidebarSrc, /MAX_PERSIST_BYTES/);
  assert.doesNotMatch(sidebarSrc, /savePersistedState/);
  assert.doesNotMatch(sidebarSrc, /allow-scripts/);
  assert.match(sidebarSrc, /chrome\.storage\.local\.remove\(LEGACY_STATE_KEY\)/);
  assert.match(sidebarSrc, /IDLE_CLEAR_TTL_MS/);
});
