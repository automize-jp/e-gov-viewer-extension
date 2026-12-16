(() => {
  "use strict";

  const XSL_NS = "http://www.w3.org/1999/XSL/Transform";
  const XMLDSIG_NS = "http://www.w3.org/2000/09/xmldsig#";

  const SUPPORTED_XSL_ELEMENTS = new Set([
    "stylesheet",
    "transform",
    "output",
    "decimal-format",
    "template",
    "param",
    "variable",
    "value-of",
    "text",
    "if",
    "choose",
    "when",
    "otherwise",
    "for-each",
    "apply-templates",
    "with-param",
    "call-template",
    "element",
    "attribute",
    "copy-of",
    "preserve-space",
    "strip-space",
  ]);

  const UNSUPPORTED_XPATH_FUNCTIONS = [
    "document",
    "key",
    "generate-id",
    "system-property",
    "element-available",
    "function-available",
  ];

  function toStringVal(val) {
    if (val == null) return "";
    if (Array.isArray(val)) {
      return val.length ? val[0].textContent || "" : "";
    }
    if (typeof val === "object" && "nodeType" in val) {
      return val.textContent || "";
    }
    if (typeof val === "number" && Number.isNaN(val)) return "NaN";
    return String(val);
  }

  function toNumberVal(val) {
    if (typeof val === "number") return val;
    if (typeof val === "boolean") return val ? 1 : 0;
    const s = toStringVal(val).trim();
    if (s === "") return NaN;
    return Number(s);
  }

  function toBoolVal(val) {
    if (typeof val === "boolean") return val;
    if (typeof val === "number") return val !== 0 && !Number.isNaN(val);
    if (Array.isArray(val)) return val.length > 0;
    if (val && typeof val === "object" && "nodeType" in val) return true;
    return Boolean(val);
  }

  function formatXslNumber(val, pattern, decimalFmt) {
    const num = toNumberVal(val);
    if (Number.isNaN(num)) {
      return decimalFmt.NaN !== undefined ? decimalFmt.NaN : "NaN";
    }
    const neg = num < 0;
    const abs = Math.abs(num);
    const [intPatRaw, fracPatRaw = ""] = String(pattern || "#").split(".");
    const minFrac = (fracPatRaw.match(/0/g) || []).length;
    const maxFrac = (fracPatRaw.match(/[0#]/g) || []).length;
    const fixed = abs.toFixed(maxFrac);
    let [intPart, fracPart = ""] = fixed.split(".");
    while (fracPart.length > minFrac && fracPart.endsWith("0")) {
      fracPart = fracPart.slice(0, -1);
    }
    const minInt = (intPatRaw.match(/0/g) || []).length;
    while (intPart.length < minInt) {
      intPart = "0" + intPart;
    }
    if (intPart === "0" && minInt === 0 && intPatRaw.includes("#") && abs === 0 && fracPart === "") {
      intPart = "0";
    }
    if (intPatRaw.includes(",")) {
      const parts = intPatRaw.split(",");
      const groupSize = parts[parts.length - 1].replace(/[^0#]/g, "").length || 3;
      const re = new RegExp(`\\B(?=(\\d{${groupSize}})+(?!\\d))`, "g");
      intPart = intPart.replace(re, ",");
    }
    const out = fracPart ? `${intPart}.${fracPart}` : intPart;
    return neg ? `-${out}` : out;
  }

  /**
   * Tách các đối số top-level bên trong lời gọi hàm XPath, tôn trọng chuỗi và ngoặc đơn/vuông.
   */
  function splitTopLevelArgs(argStr) {
    const args = [];
    let cur = "";
    let depthParen = 0;
    let depthBracket = 0;
    let quote = null;
    for (let i = 0; i < argStr.length; i++) {
      const ch = argStr[i];
      if (quote) {
        cur += ch;
        if (ch === quote) quote = null;
        continue;
      }
      if (ch === "'" || ch === '"') {
        quote = ch;
        cur += ch;
      } else if (ch === "(") {
        depthParen++;
        cur += ch;
      } else if (ch === ")") {
        depthParen--;
        cur += ch;
      } else if (ch === "[") {
        depthBracket++;
        cur += ch;
      } else if (ch === "]") {
        depthBracket--;
        cur += ch;
      } else if (ch === "," && depthParen === 0 && depthBracket === 0) {
        args.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    if (cur.trim().length > 0) args.push(cur.trim());
    return args;
  }

  function findMatchingParen(str, openIdx) {
    let depth = 0;
    let quote = null;
    for (let i = openIdx; i < str.length; i++) {
      const ch = str[i];
      if (quote) {
        if (ch === quote) quote = null;
        continue;
      }
      if (ch === "'" || ch === '"') quote = ch;
      else if (ch === "(") depth++;
      else if (ch === ")") {
        depth--;
        if (depth === 0) return i;
      }
    }
    return -1;
  }

  function quoteXPathLiteral(str) {
    if (!str.includes("'")) return `'${str}'`;
    if (!str.includes('"')) return `"${str}"`;
    const parts = str.split("'").map((p) => `'${p}'`);
    return `concat(${parts.join(', "\'", ')})`;
  }

  function isSimpleLocationPath(expr) {
    return /^(\.?\.?\/|@|\*|[A-Za-z_][\w.-]*(\/|\||\[|$))/.test(expr.trim());
  }

  function evalNativeXPath(expr, ctxNode, doc) {
    const res = doc.evaluate(expr, ctxNode, null, XPathResult.ANY_TYPE, null);
    switch (res.resultType) {
      case XPathResult.NUMBER_TYPE:
        return res.numberValue;
      case XPathResult.STRING_TYPE:
        return res.stringValue;
      case XPathResult.BOOLEAN_TYPE:
        return res.booleanValue;
      case XPathResult.UNORDERED_NODE_ITERATOR_TYPE:
      case XPathResult.ORDERED_NODE_ITERATOR_TYPE: {
        const list = [];
        let n;
        while ((n = res.iterateNext())) list.push(n);
        return list;
      }
      case XPathResult.ANY_UNORDERED_NODE_TYPE:
      case XPathResult.FIRST_ORDERED_NODE_TYPE:
        return res.singleNodeValue ? [res.singleNodeValue] : [];
      default:
        return "";
    }
  }

  function splitTopLevelOperator(expr, operators) {
    let depthParen = 0;
    let depthBracket = 0;
    let quote = null;
    // Quét từ phải sang trái để giữ left-associative
    for (let i = expr.length - 1; i >= 0; i--) {
      const ch = expr[i];
      if (quote) {
        if (ch === quote) quote = null;
        continue;
      }
      if (ch === "'" || ch === '"') {
        quote = ch;
        continue;
      }
      if (ch === ")") depthParen++;
      else if (ch === "(") depthParen--;
      else if (ch === "]") depthBracket++;
      else if (ch === "[") depthBracket--;
      if (depthParen !== 0 || depthBracket !== 0) continue;

      for (const op of operators) {
        const start = i - op.length + 1;
        if (start < 0) continue;
        if (expr.slice(start, i + 1) === op) {
          if (op === "and" || op === "or") {
            const before = expr[start - 1];
            const after = expr[i + 1];
            if (!before || !/\s|\)/.test(before) || !after || !/\s|\(/.test(after)) {
              continue;
            }
          }
          if (op === "<" && expr[i + 1] === "=") continue;
          if (op === ">" && expr[i + 1] === "=") continue;
          if (op === "=" && (expr[start - 1] === "!" || expr[start - 1] === "<" || expr[start - 1] === ">")) {
            continue;
          }
          if (op === "-") {
            if (start === 0) continue;
            if (/[A-Za-z0-9_.-]/.test(expr[start - 1])) continue;
            const leftTrim = expr.slice(0, start).trim();
            if (!leftTrim || /[=(+\-*,\[<>/]$|\b(and|or)$/.test(leftTrim)) continue;
          }
          return {
            op,
            left: expr.slice(0, start).trim(),
            right: expr.slice(i + 1).trim(),
          };
        }
      }
    }
    return null;
  }

  function compareXPath(left, op, right) {
    const lArr = Array.isArray(left) ? left : null;
    const rArr = Array.isArray(right) ? right : null;

    const cmpScalar = (a, b) => {
      if (op === "=" || op === "!=") {
        if (typeof a === "boolean" || typeof b === "boolean") {
          const ba = toBoolVal(a);
          const bb = toBoolVal(b);
          return op === "=" ? ba === bb : ba !== bb;
        }
        if (typeof a === "number" || typeof b === "number") {
          const na = toNumberVal(a);
          const nb = toNumberVal(b);
          return op === "=" ? na === nb : na !== nb;
        }
        const sa = toStringVal(a);
        const sb = toStringVal(b);
        return op === "=" ? sa === sb : sa !== sb;
      }
      const na = toNumberVal(a);
      const nb = toNumberVal(b);
      if (op === "<") return na < nb;
      if (op === "<=") return na <= nb;
      if (op === ">") return na > nb;
      if (op === ">=") return na >= nb;
      return false;
    };

    if (lArr && rArr) {
      for (const ln of lArr) {
        for (const rn of rArr) {
          if (cmpScalar(ln.textContent || "", rn.textContent || "")) return true;
        }
      }
      return false;
    }
    if (lArr) {
      return lArr.some((ln) => cmpScalar(ln.textContent || "", right));
    }
    if (rArr) {
      return rArr.some((rn) => cmpScalar(left, rn.textContent || ""));
    }
    return cmpScalar(left, right);
  }

  function preprocessPredicatesAndCurrent(expr, ctxNode, doc, vars, decimalFmt) {
    let out = "";
    let quote = null;
    for (let i = 0; i < expr.length; i++) {
      const ch = expr[i];
      if (quote) {
        out += ch;
        if (ch === quote) quote = null;
        continue;
      }
      if (ch === "'" || ch === '"') {
        quote = ch;
        out += ch;
        continue;
      }
      if (ch === "[" && out.length > 0) {
        let depth = 1;
        let q2 = null;
        let j = i + 1;
        for (; j < expr.length; j++) {
          const c2 = expr[j];
          if (q2) {
            if (c2 === q2) q2 = null;
          } else if (c2 === "'" || c2 === '"') q2 = c2;
          else if (c2 === "[") depth++;
          else if (c2 === "]") {
            depth--;
            if (depth === 0) break;
          }
        }
        const pred = expr.slice(i + 1, j).trim();
        if (/^\$[A-Za-z_][\w.-]*$/.test(pred)) {
          const v = vars[pred.slice(1)];
          const num = toNumberVal(v);
          out += `[${Number.isNaN(num) ? quoteXPathLiteral(toStringVal(v)) : num}]`;
          i = j;
          continue;
        }
      }
      out += ch;
    }
    return out;
  }

  function evalXPath(rawExpr, ctxNode, doc, vars, decimalFmt, posInfo = { position: 1, last: 1 }) {
    let expr = String(rawExpr || "").trim();
    if (!expr) return "";

    if (expr.startsWith("(") && findMatchingParen(expr, 0) === expr.length - 1) {
      return evalXPath(expr.slice(1, -1), ctxNode, doc, vars, decimalFmt, posInfo);
    }

    // Operator precedence (low -> high)
    const orSplit = splitTopLevelOperator(expr, ["or"]);
    if (orSplit) {
      return toBoolVal(evalXPath(orSplit.left, ctxNode, doc, vars, decimalFmt, posInfo)) ||
        toBoolVal(evalXPath(orSplit.right, ctxNode, doc, vars, decimalFmt, posInfo));
    }

    const andSplit = splitTopLevelOperator(expr, ["and"]);
    if (andSplit) {
      return toBoolVal(evalXPath(andSplit.left, ctxNode, doc, vars, decimalFmt, posInfo)) &&
        toBoolVal(evalXPath(andSplit.right, ctxNode, doc, vars, decimalFmt, posInfo));
    }

    const eqSplit = splitTopLevelOperator(expr, ["!=", "="]);
    if (eqSplit) {
      return compareXPath(
        evalXPath(eqSplit.left, ctxNode, doc, vars, decimalFmt, posInfo),
        eqSplit.op,
        evalXPath(eqSplit.right, ctxNode, doc, vars, decimalFmt, posInfo)
      );
    }

    const relSplit = splitTopLevelOperator(expr, ["<=", ">=", "<", ">"]);
    if (relSplit) {
      return compareXPath(
        evalXPath(relSplit.left, ctxNode, doc, vars, decimalFmt, posInfo),
        relSplit.op,
        evalXPath(relSplit.right, ctxNode, doc, vars, decimalFmt, posInfo)
      );
    }

    const addSplit = splitTopLevelOperator(expr, ["+", "-"]);
    if (addSplit) {
      const l = toNumberVal(evalXPath(addSplit.left, ctxNode, doc, vars, decimalFmt, posInfo));
      const r = toNumberVal(evalXPath(addSplit.right, ctxNode, doc, vars, decimalFmt, posInfo));
      return addSplit.op === "+" ? l + r : l - r;
    }

    // $var hoặc $var/path...
    const varMatch = /^\$([A-Za-z_][\w.-]*)(\/.*)?$/.exec(expr);
    if (varMatch) {
      const varVal = vars[varMatch[1]];
      const restPath = varMatch[2];
      if (!restPath) {
        return varVal !== undefined ? varVal : "";
      }
      const subPath = restPath.slice(1);
      const baseNodes = Array.isArray(varVal)
        ? varVal
        : varVal && typeof varVal === "object" && "nodeType" in varVal
          ? [varVal]
          : [];
      const collected = [];
      for (const bn of baseNodes) {
        const res = evalXPath(subPath, bn, doc, vars, decimalFmt, posInfo);
        if (Array.isArray(res)) collected.push(...res);
        else return res;
      }
      return collected;
    }

    // Lời gọi hàm: format-number(...), position(), last(), current(), not(...), concat(...), v.v.
    const fnMatch = /^([A-Za-z_][\w.-]*)\(([\s\S]*)\)$/.exec(expr);
    if (fnMatch) {
      const fnName = fnMatch[1];
      const args = splitTopLevelArgs(fnMatch[2]);
      if (fnName === "position") {
        return posInfo?.position ?? 1;
      }
      if (fnName === "last") {
        return posInfo?.last ?? 1;
      }
      if (fnName === "format-number") {
        const val = evalXPath(args[0], ctxNode, doc, vars, decimalFmt, posInfo);
        const pat = toStringVal(evalXPath(args[1], ctxNode, doc, vars, decimalFmt, posInfo));
        return formatXslNumber(val, pat, decimalFmt);
      }
      if (fnName === "current") {
        return [ctxNode];
      }
      if (fnName === "not") {
        return !toBoolVal(evalXPath(args[0], ctxNode, doc, vars, decimalFmt, posInfo));
      }
      if (fnName === "concat") {
        return args.map((a) => toStringVal(evalXPath(a, ctxNode, doc, vars, decimalFmt, posInfo))).join("");
      }
      if (fnName === "contains") {
        const hay = toStringVal(evalXPath(args[0], ctxNode, doc, vars, decimalFmt, posInfo));
        const needle = toStringVal(evalXPath(args[1], ctxNode, doc, vars, decimalFmt, posInfo));
        return hay.includes(needle);
      }
      if (fnName === "substring-before") {
        const s = toStringVal(evalXPath(args[0], ctxNode, doc, vars, decimalFmt, posInfo));
        const sep = toStringVal(evalXPath(args[1], ctxNode, doc, vars, decimalFmt, posInfo));
        const idx = s.indexOf(sep);
        return idx >= 0 ? s.slice(0, idx) : "";
      }
      if (fnName === "substring-after") {
        const s = toStringVal(evalXPath(args[0], ctxNode, doc, vars, decimalFmt, posInfo));
        const sep = toStringVal(evalXPath(args[1], ctxNode, doc, vars, decimalFmt, posInfo));
        const idx = s.indexOf(sep);
        return idx >= 0 ? s.slice(idx + sep.length) : "";
      }
      if (fnName === "substring") {
        const s = toStringVal(evalXPath(args[0], ctxNode, doc, vars, decimalFmt, posInfo));
        const start = Math.round(toNumberVal(evalXPath(args[1], ctxNode, doc, vars, decimalFmt, posInfo))) - 1;
        if (args.length >= 3) {
          const len = Math.round(toNumberVal(evalXPath(args[2], ctxNode, doc, vars, decimalFmt, posInfo)));
          return s.slice(Math.max(0, start), Math.max(0, start + len));
        }
        return s.slice(Math.max(0, start));
      }
      if (fnName === "count") {
        const nodes = evalXPath(args[0], ctxNode, doc, vars, decimalFmt, posInfo);
        return Array.isArray(nodes) ? nodes.length : 0;
      }
      if (fnName === "string") {
        return args.length ? toStringVal(evalXPath(args[0], ctxNode, doc, vars, decimalFmt, posInfo)) : toStringVal(ctxNode);
      }
      if (fnName === "number") {
        return toNumberVal(args.length ? evalXPath(args[0], ctxNode, doc, vars, decimalFmt, posInfo) : ctxNode);
      }
      if (fnName === "string-length") {
        return toStringVal(args.length ? evalXPath(args[0], ctxNode, doc, vars, decimalFmt, posInfo) : ctxNode).length;
      }
      if (fnName === "normalize-space") {
        return toStringVal(args.length ? evalXPath(args[0], ctxNode, doc, vars, decimalFmt, posInfo) : ctxNode)
          .trim()
          .replace(/\s+/g, " ");
      }
      if (fnName === "document" || fnName === "key") {
        return [];
      }
      if (fnName === "generate-id" || fnName === "system-property") {
        return "";
      }
      if (fnName === "element-available" || fnName === "function-available") {
        return false;
      }
    }

    // Thay thế biến bên trong biểu thức XPath thuần rồi giao cho native doc.evaluate
    const resolved = preprocessPredicatesAndCurrent(expr, ctxNode, doc, vars, decimalFmt);
    return evalNativeXPath(resolved, ctxNode, doc);
  }

  function matchPattern(pattern, node, doc) {
    const alts = splitTopLevelArgsCompat(pattern, "|");
    for (const pat of alts) {
      if (pat === "/" && node.nodeType === Node.DOCUMENT_NODE) return true;
      if (pat === "*" && node.nodeType === Node.ELEMENT_NODE) return true;
      if (pat === "text()" && node.nodeType === Node.TEXT_NODE) return true;
      if (pat === "node()") return true;
      if (node.nodeType === Node.ELEMENT_NODE && !pat.includes("/") && !pat.includes("[")) {
        if (node.localName === pat || node.nodeName === pat) return true;
      }
      if (node.parentNode) {
        const matched = evalNativeXPath(pat, node.parentNode, doc);
        if (Array.isArray(matched) && matched.includes(node)) return true;
      }
      if (pat.startsWith("/")) {
        const matchedRoot = evalNativeXPath(pat, doc, doc);
        if (Array.isArray(matchedRoot) && matchedRoot.includes(node)) return true;
      }
    }
    return false;
  }

  function splitTopLevelArgsCompat(str, sep) {
    const parts = [];
    let cur = "";
    let depth = 0;
    let quote = null;
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (quote) {
        cur += ch;
        if (ch === quote) quote = null;
      } else if (ch === "'" || ch === '"') {
        quote = ch;
        cur += ch;
      } else if (ch === "[" || ch === "(") {
        depth++;
        cur += ch;
      } else if (ch === "]" || ch === ")") {
        depth--;
        cur += ch;
      } else if (ch === sep && depth === 0) {
        parts.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    if (cur.trim()) parts.push(cur.trim());
    return parts;
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function escapeAttr(s) {
    return escapeHtml(s).replace(/"/g, "&quot;");
  }

  function stripStringLiterals(expr) {
    return String(expr || "").replace(/'[^']*'|"[^"]*"/g, "''");
  }

  function detectUnsupportedXsltFeatures(xslDoc) {
    const found = new Set();
    const walk = (node) => {
      if (!node || node.nodeType !== Node.ELEMENT_NODE) return;
      if (node.namespaceURI === XSL_NS) {
        const ln = node.localName;
        if (!SUPPORTED_XSL_ELEMENTS.has(ln)) {
          found.add(`xsl:${ln}`);
        }
        for (const attrName of ["select", "test", "match"]) {
          const val = node.getAttribute(attrName);
          if (!val) continue;
          const stripped = stripStringLiterals(val);
          for (const fn of UNSUPPORTED_XPATH_FUNCTIONS) {
            const re = new RegExp(`(?:^|[^A-Za-z0-9_.-])${fn}\\s*\\(`);
            if (re.test(stripped)) {
              found.add(`${fn}()`);
            }
          }
        }
      }
      for (const ch of Array.from(node.children || [])) {
        walk(ch);
      }
    };
    if (xslDoc && xslDoc.documentElement) {
      walk(xslDoc.documentElement);
    }
    return Array.from(found).sort();
  }

  function detectXmlSignatureInDoc(xmlDoc) {
    if (!xmlDoc) return false;
    if (typeof xmlDoc.getElementsByTagNameNS === "function") {
      const dsSigs = xmlDoc.getElementsByTagNameNS(XMLDSIG_NS, "Signature");
      if (dsSigs && dsSigs.length > 0) return true;
    }
    const candidates = xmlDoc.getElementsByTagName("Signature");
    for (const el of Array.from(candidates || [])) {
      if (el.namespaceURI === XMLDSIG_NS) return true;
      if (
        el.getElementsByTagName("SignedInfo").length > 0 &&
        el.getElementsByTagName("SignatureValue").length > 0
      ) {
        return true;
      }
    }
    return false;
  }

  function hasXmlSignature(xmlText) {
    try {
      const parser = new DOMParser();
      const cleanXml = String(xmlText || "").replace(/^\uFEFF/, "");
      const xmlDoc = parser.parseFromString(cleanXml, "application/xml");
      if (xmlDoc.querySelector("parsererror")) {
        return /<\s*(?:[A-Za-z0-9_-]+:)?Signature\b[^>]*xmldsig#/i.test(cleanXml);
      }
      return detectXmlSignatureInDoc(xmlDoc);
    } catch {
      return false;
    }
  }

  function transformXsltWithMeta(xmlText, xslText, options = {}) {
    const parser = new DOMParser();
    const cleanXml = String(xmlText || "").replace(/^\uFEFF/, "");
    const cleanXsl = String(xslText || "").replace(/^\uFEFF/, "");

    const xmlDoc = parser.parseFromString(cleanXml, "application/xml");
    const xslDoc = parser.parseFromString(cleanXsl, "application/xml");

    if (xmlDoc.querySelector("parsererror")) {
      throw new Error("Không phân tích được XML: " + xmlDoc.querySelector("parsererror").textContent);
    }
    if (xslDoc.querySelector("parsererror")) {
      throw new Error("Không phân tích được XSL: " + xslDoc.querySelector("parsererror").textContent);
    }

    const warnings = detectUnsupportedXsltFeatures(xslDoc);
    const hasSignature = detectXmlSignatureInDoc(xmlDoc);

    const root = xslDoc.documentElement;
    const decimalFmt = { NaN: "NaN" };
    const templatesByName = new Map();
    const matchTemplates = [];
    const globalVars = {};

    for (const child of Array.from(root.children)) {
      if (child.namespaceURI !== XSL_NS) continue;
      if (child.localName === "decimal-format") {
        if (child.hasAttribute("NaN")) {
          decimalFmt.NaN = child.getAttribute("NaN");
        }
      } else if (child.localName === "template") {
        const name = child.getAttribute("name");
        const match = child.getAttribute("match");
        const mode = child.getAttribute("mode") || "";
        const priorityAttr = child.getAttribute("priority");
        if (name) templatesByName.set(name, child);
        if (match) {
          const priority = priorityAttr
            ? Number(priorityAttr)
            : match.includes("/")
              ? 0.5
              : match === "*" || match === "node()" || match === "text()"
                ? -0.5
                : 0;
          matchTemplates.push({ match, mode, priority, node: child });
        }
      }
    }

    matchTemplates.sort((a, b) => b.priority - a.priority);

    for (const child of Array.from(root.children)) {
      if (child.namespaceURI === XSL_NS && (child.localName === "variable" || child.localName === "param")) {
        const vName = child.getAttribute("name");
        if (vName) {
          globalVars[vName] = evalBinding(child, xmlDoc, globalVars);
        }
      }
    }

    function evalBinding(el, ctxNode, vars, posInfo) {
      if (el.hasAttribute("select")) {
        return evalXPath(el.getAttribute("select"), ctxNode, xmlDoc, vars, decimalFmt, posInfo);
      }
      return renderChildren(el, ctxNode, vars, posInfo);
    }

    function applyTemplates(nodes, mode, ctxVars, passedParams = {}) {
      let html = "";
      const last = nodes.length || 1;
      for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i];
        const posInfo = { position: i + 1, last };
        const tpl = matchTemplates.find(
          (t) => t.mode === (mode || "") && matchPattern(t.match, node, xmlDoc)
        );
        if (tpl) {
          html += runTemplate(tpl.node, node, passedParams, ctxVars, posInfo);
        } else if (node.nodeType === Node.TEXT_NODE || node.nodeType === Node.CDATA_SECTION_NODE) {
          html += escapeHtml(node.nodeValue || "");
        } else if (node.nodeType === Node.ELEMENT_NODE || node.nodeType === Node.DOCUMENT_NODE) {
          html += applyTemplates(Array.from(node.childNodes), mode, ctxVars, passedParams);
        }
      }
      return html;
    }

    function runTemplate(tplNode, ctxNode, passedParams, parentVars, posInfo = { position: 1, last: 1 }) {
      const localVars = { ...globalVars, ...parentVars };
      for (const ch of Array.from(tplNode.children)) {
        if (ch.namespaceURI === XSL_NS && ch.localName === "param") {
          const pName = ch.getAttribute("name");
          if (pName in passedParams) {
            localVars[pName] = passedParams[pName];
          } else {
            localVars[pName] = evalBinding(ch, ctxNode, localVars, posInfo);
          }
        }
      }
      return renderChildren(tplNode, ctxNode, localVars, posInfo);
    }

    function evalAvt(str, ctxNode, vars, posInfo) {
      return String(str).replace(/\{([^}]+)\}/g, (_, expr) =>
        toStringVal(evalXPath(expr, ctxNode, xmlDoc, vars, decimalFmt, posInfo))
      );
    }

    function renderChildren(parentEl, ctxNode, baseVars, posInfo = { position: 1, last: 1 }) {
      const vars = { ...baseVars };
      let out = "";

      for (const ch of Array.from(parentEl.childNodes)) {
        if (ch.nodeType === Node.TEXT_NODE) {
          const txt = ch.nodeValue || "";
          // Giữ whitespace bên trong <xsl:text> hoặc nếu có nội dung
          if (parentEl.namespaceURI === XSL_NS && parentEl.localName === "text") {
            out += txt;
          } else if (txt.trim().length > 0 || txt.includes("\n") === false) {
            out += escapeHtml(txt);
          } else if (out.length > 0) {
            out += txt;
          }
          continue;
        }
        if (ch.nodeType !== Node.ELEMENT_NODE) continue;

        if (ch.namespaceURI === XSL_NS) {
          const ln = ch.localName;
          if (ln === "param") continue;
          if (ln === "variable") {
            const name = ch.getAttribute("name");
            if (name) vars[name] = evalBinding(ch, ctxNode, vars, posInfo);
          } else if (ln === "value-of") {
            const val = toStringVal(
              evalXPath(ch.getAttribute("select"), ctxNode, xmlDoc, vars, decimalFmt, posInfo)
            );
            out += ch.getAttribute("disable-output-escaping") === "yes"
              ? val
              : escapeHtml(val);
          } else if (ln === "text") {
            const raw = ch.textContent || "";
            out += ch.getAttribute("disable-output-escaping") === "yes" ? raw : escapeHtml(raw);
          } else if (ln === "if") {
            if (toBoolVal(evalXPath(ch.getAttribute("test"), ctxNode, xmlDoc, vars, decimalFmt, posInfo))) {
              out += renderChildren(ch, ctxNode, vars, posInfo);
            }
          } else if (ln === "choose") {
            for (const opt of Array.from(ch.children)) {
              if (opt.namespaceURI !== XSL_NS) continue;
              if (opt.localName === "when") {
                if (toBoolVal(evalXPath(opt.getAttribute("test"), ctxNode, xmlDoc, vars, decimalFmt, posInfo))) {
                  out += renderChildren(opt, ctxNode, vars, posInfo);
                  break;
                }
              } else if (opt.localName === "otherwise") {
                out += renderChildren(opt, ctxNode, vars, posInfo);
                break;
              }
            }
          } else if (ln === "for-each") {
            const nodes = evalXPath(ch.getAttribute("select"), ctxNode, xmlDoc, vars, decimalFmt, posInfo);
            if (Array.isArray(nodes)) {
              for (let ni = 0; ni < nodes.length; ni++) {
                out += renderChildren(ch, nodes[ni], vars, {
                  position: ni + 1,
                  last: nodes.length,
                });
              }
            }
          } else if (ln === "apply-templates") {
            const sel = ch.getAttribute("select");
            const mode = ch.getAttribute("mode") || "";
            const params = {};
            for (const wp of Array.from(ch.children)) {
              if (wp.namespaceURI === XSL_NS && wp.localName === "with-param") {
                params[wp.getAttribute("name")] = evalBinding(wp, ctxNode, vars, posInfo);
              }
            }
            const targets = sel
              ? evalXPath(sel, ctxNode, xmlDoc, vars, decimalFmt, posInfo)
              : Array.from(ctxNode.childNodes);
            if (Array.isArray(targets)) {
              out += applyTemplates(targets, mode, vars, params);
            }
          } else if (ln === "call-template") {
            const name = ch.getAttribute("name");
            const tpl = templatesByName.get(name);
            if (tpl) {
              const params = {};
              for (const wp of Array.from(ch.children)) {
                if (wp.namespaceURI === XSL_NS && wp.localName === "with-param") {
                  params[wp.getAttribute("name")] = evalBinding(wp, ctxNode, vars, posInfo);
                }
              }
              out += runTemplate(tpl, ctxNode, params, vars, posInfo);
            }
          } else if (ln === "element") {
            const tagName = evalAvt(ch.getAttribute("name"), ctxNode, vars, posInfo);
            out += renderLiteralElement(tagName, ch, ctxNode, vars, false, posInfo);
          } else if (ln === "copy-of") {
            const val = evalXPath(ch.getAttribute("select"), ctxNode, xmlDoc, vars, decimalFmt, posInfo);
            if (Array.isArray(val)) {
              const ser = new XMLSerializer();
              out += val.map((n) => ser.serializeToString(n)).join("");
            } else {
              out += escapeHtml(toStringVal(val));
            }
          }
          continue;
        }

        // Literal HTML/XHTML element
        out += renderLiteralElement(ch.localName || ch.nodeName, ch, ctxNode, vars, true, posInfo);
      }
      return out;
    }

    function renderLiteralElement(tagName, xslEl, ctxNode, vars, includeStaticAttrs, posInfo) {
      const attrs = new Map();
      if (includeStaticAttrs) {
        for (const attr of Array.from(xslEl.attributes)) {
          if (attr.namespaceURI === XSL_NS) continue;
          if (attr.name.startsWith("xmlns")) continue;
          attrs.set(attr.name, evalAvt(attr.value, ctxNode, vars, posInfo));
        }
      }

      // Thu thập <xsl:attribute> con ở đầu phần tử
      const childNodes = Array.from(xslEl.childNodes);
      const bodyNodes = [];
      for (const c of childNodes) {
        if (c.nodeType === Node.ELEMENT_NODE && c.namespaceURI === XSL_NS && c.localName === "attribute") {
          const aName = evalAvt(c.getAttribute("name"), ctxNode, vars, posInfo);
          attrs.set(aName, renderChildren(c, ctxNode, vars, posInfo).trim());
        } else {
          bodyNodes.push(c);
        }
      }

      const attrStr = Array.from(attrs.entries())
        .map(([k, v]) => ` ${k}="${escapeAttr(v)}"`)
        .join("");

      const voidTags = new Set(["br", "hr", "img", "input", "meta", "link", "col"]);
      const lowerTag = tagName.toLowerCase();
      if (voidTags.has(lowerTag) && bodyNodes.length === 0) {
        return `<${lowerTag}${attrStr} />`;
      }

      const tempContainer = xslDoc.createElement("tmp");
      for (const b of bodyNodes) tempContainer.appendChild(b.cloneNode(true));
      let innerHtml = renderChildren(tempContainer, ctxNode, vars, posInfo);

      // Làm sạch comment <!-- ... --> bên trong thẻ <style> của biểu mẫu e-Gov
      if (lowerTag === "style") {
        innerHtml = innerHtml
          .replace(/<!--[\s\S]*?-->/g, "")
          .replace(/&lt;!--[\s\S]*?--&gt;/g, "");
      }

      return `<${lowerTag}${attrStr}>${innerHtml}</${lowerTag}>`;
    }

    const rawHtml = applyTemplates([xmlDoc], "", globalVars);
    const sanitizer = globalThis.EGovSanitizer;
    if (!sanitizer || typeof sanitizer.buildSafeDocumentHtml !== "function") {
      throw new Error("EGovSanitizer is required to safely render transformed HTML.");
    }
    const html = sanitizer.buildSafeDocumentHtml(rawHtml, {
      isKagami: Boolean(options.isKagami),
    });

    return {
      html,
      warnings,
      hasSignature,
    };
  }

  function transformXsltToHtml(xmlText, xslText, options = {}) {
    return transformXsltWithMeta(xmlText, xslText, options).html;
  }

  function extractStylesheetHref(xmlText) {
    const m = /<\?xml-stylesheet\b[^>]*\bhref\s*=\s*["']([^"']+)["']/i.exec(xmlText);
    if (m && m[1]) return m[1].trim();
    const m2 = /<STYLESHEET>([^<]+)<\/STYLESHEET>/i.exec(xmlText);
    return m2 && m2[1] ? m2[1].trim() : null;
  }

  globalThis.EGovXslt = {
    transformXsltToHtml,
    transformXsltWithMeta,
    extractStylesheetHref,
    hasXmlSignature,
    detectUnsupportedXsltFeatures,
    evalXPath,
  };
})();
