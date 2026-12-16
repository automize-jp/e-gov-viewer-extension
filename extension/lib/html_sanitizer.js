(() => {
  "use strict";

  const IFRAME_CSP = [
    "default-src 'none'",
    "style-src 'unsafe-inline'",
    "img-src data:",
    "font-src 'none'",
    "script-src 'none'",
    "object-src 'none'",
    "frame-src 'none'",
    "connect-src 'none'",
    "media-src 'none'",
    "form-action 'none'",
    "base-uri 'none'",
  ].join("; ");

  const DROP_WITH_CHILDREN_TAGS = new Set([
    "script",
    "noscript",
    "iframe",
    "frame",
    "frameset",
    "object",
    "embed",
    "applet",
    "svg",
    "math",
    "template",
    "base",
    "meta",
    "link",
    "form",
    "input",
    "button",
    "select",
    "textarea",
    "option",
    "optgroup",
    "audio",
    "video",
    "source",
    "track",
    "canvas",
    "portal",
    "marquee",
    "xmp",
    "plaintext",
    "isindex",
    "keygen",
  ]);

  const ALLOWED_TAGS = new Set([
    "html",
    "head",
    "title",
    "style",
    "body",
    "div",
    "span",
    "p",
    "br",
    "hr",
    "pre",
    "blockquote",
    "address",
    "code",
    "kbd",
    "samp",
    "var",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "ul",
    "ol",
    "li",
    "dl",
    "dt",
    "dd",
    "table",
    "thead",
    "tbody",
    "tfoot",
    "tr",
    "th",
    "td",
    "caption",
    "colgroup",
    "col",
    "a",
    "b",
    "strong",
    "i",
    "em",
    "u",
    "s",
    "strike",
    "del",
    "ins",
    "sub",
    "sup",
    "small",
    "big",
    "mark",
    "font",
    "center",
    "nobr",
    "wbr",
    "img",
    "ruby",
    "rt",
    "rp",
    "section",
    "article",
    "header",
    "footer",
    "main",
    "nav",
    "aside",
    "figure",
    "figcaption",
  ]);

  const ALLOWED_ATTRS = new Set([
    "id",
    "class",
    "style",
    "title",
    "lang",
    "dir",
    "align",
    "valign",
    "width",
    "height",
    "colspan",
    "rowspan",
    "cellpadding",
    "cellspacing",
    "border",
    "frame",
    "rules",
    "bgcolor",
    "color",
    "size",
    "face",
    "nowrap",
    "scope",
    "headers",
    "char",
    "charoff",
    "alt",
    "name",
    "start",
    "type",
    "summary",
  ]);

  const SAFE_DATA_IMAGE_RE =
    /^data:image\/(?:png|jpeg|jpg|gif|webp);base64,[A-Za-z0-9+/=\s]+$/i;

  function stripControlChars(raw) {
    return String(raw || "").replace(/[\u0000-\u001f\u007f]+/g, "");
  }

  function validateHref(raw) {
    const cleaned = stripControlChars(raw).trim();
    if (!cleaned) return { ok: false };
    if (cleaned.startsWith("#")) {
      return { ok: true, external: false, value: cleaned };
    }
    if (cleaned.startsWith("//") || cleaned.startsWith("\\\\")) {
      return { ok: false };
    }

    const schemeMatch = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(cleaned);
    if (schemeMatch) {
      const scheme = schemeMatch[1].toLowerCase();
      if (scheme !== "http" && scheme !== "https") {
        return { ok: false };
      }
      try {
        const parsed = new URL(cleaned);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
          return { ok: false };
        }
        return { ok: true, external: true, value: parsed.href };
      } catch {
        return { ok: false };
      }
    }

    // Relative path (e.g. attachment link inside ZIP package)
    return { ok: true, external: false, value: cleaned };
  }

  function validateImgSrc(raw) {
    const cleaned = stripControlChars(raw).trim();
    if (!cleaned) return null;
    if (SAFE_DATA_IMAGE_RE.test(cleaned)) {
      return cleaned;
    }
    return null;
  }

  function decodeCssEscapes(cssText) {
    return String(cssText || "").replace(
      /\\([0-9a-fA-F]{1,6})\s?|\\([^\r\n\f0-9a-fA-F])/g,
      (_, hex, ch) => {
        if (hex) {
          const code = parseInt(hex, 16);
          if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
            try {
              return String.fromCodePoint(code);
            } catch {
              return "";
            }
          }
          return "";
        }
        return ch || "";
      }
    );
  }

  function sanitizeCssText(rawCss) {
    let css = String(rawCss || "");
    css = css.replace(/<!--|-->|&lt;!--|--&gt;/g, "");
    css = css.replace(/\/\*[\s\S]*?\*\//g, "");
    css = decodeCssEscapes(css);
    css = css.replace(/<\/style/gi, "");

    // Strip external at-rules
    css = css.replace(/@(?:import|charset|namespace)\b[^;{}]*(?:;|$)/gi, "");

    // Strip legacy IE/Mozilla active CSS constructs
    css = css.replace(/expression\s*\([^)]*\)/gi, "none");
    css = css.replace(/(?:-moz-binding|behavior)\s*:[^;{}]*/gi, "");

    // Neutralize url(...) / image-set(...) pointing to external or unsafe schemes
    css = css.replace(/image-set\s*\([^)]*\)/gi, "none");
    css = css.replace(/url\s*\(([^)]*)\)/gi, (_, inner) => {
      const unquoted = stripControlChars(inner)
        .trim()
        .replace(/^["']|["']$/g, "")
        .trim();
      if (SAFE_DATA_IMAGE_RE.test(unquoted)) {
        return `url("${unquoted}")`;
      }
      return "none";
    });

    return css;
  }

  function sanitizeElementAttributes(el, tagName) {
    const attrs = Array.from(el.attributes);
    for (const attr of attrs) {
      const name = attr.name.toLowerCase();
      const val = attr.value;

      if (name.startsWith("on") || name.startsWith("xmlns")) {
        el.removeAttribute(attr.name);
        continue;
      }

      if (name === "style") {
        const cleanStyle = sanitizeCssText(val).trim();
        if (cleanStyle) {
          el.setAttribute("style", cleanStyle);
        } else {
          el.removeAttribute(attr.name);
        }
        continue;
      }

      if (name === "href") {
        if (tagName !== "a") {
          el.removeAttribute(attr.name);
          continue;
        }
        const check = validateHref(val);
        if (!check.ok) {
          el.removeAttribute("href");
          el.removeAttribute("target");
          el.removeAttribute("rel");
        } else {
          el.setAttribute("href", check.value);
          if (check.external) {
            el.setAttribute("target", "_blank");
            el.setAttribute("rel", "noopener noreferrer");
          } else {
            el.removeAttribute("target");
            el.removeAttribute("rel");
          }
        }
        continue;
      }

      if (name === "src") {
        if (tagName !== "img") {
          el.removeAttribute(attr.name);
          continue;
        }
        const safeSrc = validateImgSrc(val);
        if (safeSrc) {
          el.setAttribute("src", safeSrc);
        } else {
          el.removeAttribute(attr.name);
        }
        continue;
      }

      if (name === "target" || name === "rel") {
        // Managed exclusively when validating a[href]
        if (tagName !== "a") {
          el.removeAttribute(attr.name);
        }
        continue;
      }

      if (!ALLOWED_ATTRS.has(name)) {
        el.removeAttribute(attr.name);
      }
    }

    // Re-enforce external link attributes even if target/rel appeared after href
    if (tagName === "a") {
      const hrefVal = el.getAttribute("href");
      if (hrefVal) {
        const check = validateHref(hrefVal);
        if (check.ok && check.external) {
          el.setAttribute("target", "_blank");
          el.setAttribute("rel", "noopener noreferrer");
        } else {
          el.removeAttribute("target");
          el.removeAttribute("rel");
        }
      } else {
        el.removeAttribute("target");
        el.removeAttribute("rel");
      }
    }
  }

  function sanitizeSubtree(parentNode) {
    const children = Array.from(parentNode.childNodes);
    for (const child of children) {
      if (child.nodeType === 8 /* COMMENT_NODE */) {
        parentNode.removeChild(child);
        continue;
      }
      if (child.nodeType !== 1 /* ELEMENT_NODE */) {
        continue;
      }

      const tagName = (child.localName || child.nodeName || "").toLowerCase();

      if (DROP_WITH_CHILDREN_TAGS.has(tagName)) {
        parentNode.removeChild(child);
        continue;
      }

      if (tagName === "style") {
        const cleanCss = sanitizeCssText(child.textContent || "");
        child.textContent = cleanCss;
        sanitizeElementAttributes(child, tagName);
        continue;
      }

      if (tagName === "title") {
        child.textContent = child.textContent || "";
        for (const attr of Array.from(child.attributes)) {
          child.removeAttribute(attr.name);
        }
        continue;
      }

      if (!ALLOWED_TAGS.has(tagName)) {
        sanitizeSubtree(child);
        while (child.firstChild) {
          parentNode.insertBefore(child.firstChild, child);
        }
        parentNode.removeChild(child);
        continue;
      }

      sanitizeElementAttributes(child, tagName);
      sanitizeSubtree(child);
    }
  }

  function sanitizeHtml(rawHtml) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(String(rawHtml || ""), "text/html");

    if (doc.head) sanitizeSubtree(doc.head);
    if (doc.body) sanitizeSubtree(doc.body);

    const headStyles = [];
    let titleText = "";
    if (doc.head) {
      for (const el of Array.from(doc.head.children)) {
        const tag = (el.localName || el.nodeName || "").toLowerCase();
        if (tag === "style") {
          headStyles.push(`<style>${el.textContent || ""}</style>`);
        } else if (tag === "title" && !titleText) {
          titleText = el.textContent || "";
        }
      }
    }

    const bodyHtml = doc.body ? doc.body.innerHTML : "";
    return {
      title: titleText,
      headHtml: headStyles.join("\n"),
      bodyHtml,
    };
  }

  function escapeHtmlText(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function buildSafeDocumentHtml(rawHtml, options = {}) {
    const isKagami = Boolean(options.isKagami);
    const { title, headHtml, bodyHtml } = sanitizeHtml(rawHtml);

    const extraCss = isKagami
      ? `<style>
html { background: #fff; margin: 0; padding: 0; }
body { background: #fff; color: #111827; font-family: "Hiragino Kaku Gothic ProN", "Yu Gothic", "Meiryo", sans-serif; font-size: 14px; line-height: 1.7; padding: 24px 28px; margin: 0; box-sizing: border-box; }
p { margin: 8px 0; }
a { color: #1d4ed8; text-decoration: underline; cursor: pointer; }
@media screen { html { overflow: hidden; } }
</style>`
      : `<style>
html, body { background: #fff; margin: 0; padding: 0; }
pre { white-space: pre-wrap !important; }
a { color: #1d4ed8; }
@media screen { html { overflow: hidden; } }
</style>`;

    const titleTag = title ? `<title>${escapeHtmlText(title)}</title>` : "";

    return [
      "<!doctype html>",
      "<html>",
      "<head>",
      '<meta charset="utf-8">',
      `<meta http-equiv="Content-Security-Policy" content="${IFRAME_CSP}">`,
      '<meta name="referrer" content="no-referrer">',
      titleTag,
      headHtml,
      extraCss,
      "</head>",
      `<body>${bodyHtml}</body>`,
      "</html>",
    ]
      .filter(Boolean)
      .join("\n");
  }

  globalThis.EGovSanitizer = {
    IFRAME_CSP,
    sanitizeCssText,
    sanitizeHtml,
    buildSafeDocumentHtml,
    validateHref,
    validateImgSrc,
  };
})();
