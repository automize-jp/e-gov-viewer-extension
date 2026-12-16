import test from "node:test";
import assert from "node:assert/strict";
import { loadScriptsInNode } from "./helpers/node-env.mjs";

test("DEV-05: IFRAME_CSP enforces strict default-src 'none' and blocks scripts/external network loads", () => {
  const { sandbox } = loadScriptsInNode(["lib/html_sanitizer.js"]);
  const { IFRAME_CSP } = sandbox.EGovSanitizer;

  assert.match(IFRAME_CSP, /\bdefault-src 'none'/);
  assert.match(IFRAME_CSP, /\bscript-src 'none'/);
  assert.match(IFRAME_CSP, /\bimg-src data:/);
  assert.match(IFRAME_CSP, /\bconnect-src 'none'/);
  assert.match(IFRAME_CSP, /\bobject-src 'none'/);
  assert.match(IFRAME_CSP, /\bframe-src 'none'/);
  assert.match(IFRAME_CSP, /\bform-action 'none'/);
  assert.match(IFRAME_CSP, /\bbase-uri 'none'/);
});

test("DEV-05: validateHref blocks dangerous URL schemes and protocol-relative URLs while allowing https and relative attachments", () => {
  const { sandbox } = loadScriptsInNode(["lib/html_sanitizer.js"]);
  const { validateHref } = sandbox.EGovSanitizer;

  const blocked = [
    "",
    "   ",
    "javascript:alert(1)",
    "  JaVa\tScRiPt:alert(2)",
    "vbscript:msgbox(1)",
    "data:text/html,<script>alert(1)</script>",
    "blob:https://shinsei.e-gov.go.jp/abc",
    "file:///etc/passwd",
    "//evil.example/redirect",
    "\\\\evil.example\\share",
  ];
  for (const url of blocked) {
    assert.equal(validateHref(url).ok, false, `Expected blocked href: ${JSON.stringify(url)}`);
  }

  const ext = validateHref("https://www.nenkin.go.jp/tokusetsu/online_jigyousho.html");
  assert.equal(ext.ok, true);
  assert.equal(ext.external, true);
  assert.equal(ext.value, "https://www.nenkin.go.jp/tokusetsu/online_jigyousho.html");

  const rel = validateHref("folder/社会保険料額情報_令和8年11月分.xml");
  assert.equal(rel.ok, true);
  assert.equal(rel.external, false);
  assert.equal(rel.value, "folder/社会保険料額情報_令和8年11月分.xml");

  const anchor = validateHref("#section-1");
  assert.equal(anchor.ok, true);
  assert.equal(anchor.external, false);
  assert.equal(anchor.value, "#section-1");
});

test("DEV-05: validateImgSrc blocks external URLs and SVG data URIs while allowing safe raster data URIs", () => {
  const { sandbox } = loadScriptsInNode(["lib/html_sanitizer.js"]);
  const { validateImgSrc } = sandbox.EGovSanitizer;

  assert.equal(validateImgSrc("https://evil.example/pixel.gif"), null);
  assert.equal(validateImgSrc("http://evil.example/pixel.png"), null);
  assert.equal(validateImgSrc("//evil.example/pixel.png"), null);
  assert.equal(validateImgSrc("javascript:alert(1)"), null);
  assert.equal(
    validateImgSrc("data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+PC9zdmc+"),
    null
  );

  const safePng =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
  assert.equal(validateImgSrc(safePng), safePng);
});

test("DEV-05: sanitizeCssText neutralizes @import, external url(), comment/escape obfuscation, expression(), and </style> breakout", () => {
  const { sandbox } = loadScriptsInNode(["lib/html_sanitizer.js"]);
  const { sanitizeCssText } = sandbox.EGovSanitizer;

  const safePng =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
  const dirtyCss = `
    <!--
    @import url("https://evil.example/a.css");
    @im/*obfuscated*/port "https://evil.example/b.css";
    body {
      background: url("https://evil.example/tracker.png");
      background-image: \\75 rl(https://evil.example/escaped.png);
      list-style-image: url(//evil.example/proto.png);
      mask-image: url("data:image/svg+xml;base64,PHN2Zz4=");
      content: image-set(url("https://evil.example/set.png") 1x);
      width: expression(alert(1));
      behavior: url(evil.htc);
      -moz-binding: url(https://evil.example/xbl.xml);
      color: #111827;
    }
    .icon { background-image: url("${safePng}"); }
    </style><script>alert(1)</script>
    -->
  `;

  const clean = sanitizeCssText(dirtyCss);
  assert.doesNotMatch(clean, /evil\.example/i);
  assert.doesNotMatch(clean, /@import/i);
  assert.doesNotMatch(clean, /expression\s*\(/i);
  assert.doesNotMatch(clean, /behavior\s*:/i);
  assert.doesNotMatch(clean, /-moz-binding/i);
  assert.doesNotMatch(clean, /svg\+xml/i);
  assert.doesNotMatch(clean, /<\/style/i);
  assert.match(clean, /color:\s*#111827/);
  assert.ok(clean.includes(safePng), "Safe raster data URI in CSS should be preserved");
});
