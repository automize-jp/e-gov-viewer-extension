(() => {
  "use strict";

  const EOCD_SIG = 0x06054b50;
  const CD_SIG = 0x02014b50;
  const LFH_SIG = 0x04034b50;

  function normalizeZipPath(rawPath) {
    const slash = String(rawPath || "").replace(/\\/g, "/");
    const parts = [];
    for (const seg of slash.split("/")) {
      if (!seg || seg === ".") continue;
      if (seg === "..") {
        if (parts.length > 0) parts.pop();
        continue;
      }
      parts.push(seg);
    }
    return parts.join("/");
  }

  function resolveRelativePath(baseEntryPath, relativeHref) {
    const rawHref = String(relativeHref || "").trim();
    if (!rawHref) return "";
    const cleanedHref = rawHref.split("#")[0].split("?")[0];
    if (!cleanedHref) return "";
    const normalizedBase = normalizeZipPath(baseEntryPath);
    const lastSlash = normalizedBase.lastIndexOf("/");
    const baseDir = lastSlash >= 0 ? normalizedBase.slice(0, lastSlash) : "";
    if (cleanedHref.startsWith("/")) {
      return normalizeZipPath(cleanedHref);
    }
    return normalizeZipPath(baseDir ? `${baseDir}/${cleanedHref}` : cleanedHref);
  }

  function normalizeEncodingLabel(rawLabel) {
    const label = String(rawLabel || "")
      .trim()
      .toLowerCase()
      .replace(/[_\s]+/g, "-");
    if (!label) return null;
    if (label === "utf-8" || label === "utf8") return "utf-8";
    if (
      label === "shift-jis" ||
      label === "shiftjis" ||
      label === "sjis" ||
      label === "x-sjis" ||
      label === "ms932" ||
      label === "ms-kanji" ||
      label === "cp932" ||
      label === "windows-31j" ||
      label === "cswindows31j"
    ) {
      return "shift_jis";
    }
    if (label === "euc-jp" || label === "x-euc-jp") return "euc-jp";
    if (label === "iso-2022-jp") return "iso-2022-jp";
    if (label === "utf-16" || label === "utf-16le") return "utf-16le";
    if (label === "utf-16be") return "utf-16be";
    return label;
  }

  function detectXmlDeclaredEncoding(bytes) {
    const headLen = Math.min(bytes.length, 256);
    let ascii = "";
    for (let i = 0; i < headLen; i++) {
      ascii += String.fromCharCode(bytes[i]);
    }
    const match = /<\?xml\b[^>]*\bencoding\s*=\s*["']([^"']+)["']/i.exec(ascii);
    return match && match[1] ? normalizeEncodingLabel(match[1]) : null;
  }

  function decodeFilename(bytes, utf8Flag) {
    if (utf8Flag) {
      return new TextDecoder("utf-8").decode(bytes);
    }
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      return new TextDecoder("shift_jis").decode(bytes);
    }
  }

  async function inflateRaw(compressedBytes) {
    if (typeof DecompressionStream !== "function") {
      throw new Error("Trình duyệt không hỗ trợ DecompressionStream('deflate-raw').");
    }
    const stream = new Blob([compressedBytes])
      .stream()
      .pipeThrough(new DecompressionStream("deflate-raw"));
    const buf = await new Response(stream).arrayBuffer();
    return new Uint8Array(buf);
  }

  function findEocdOffset(view, len) {
    const minOffset = Math.max(0, len - 65557);
    for (let i = len - 22; i >= minOffset; i--) {
      if (view.getUint32(i, true) === EOCD_SIG) {
        return i;
      }
    }
    return -1;
  }

  /**
   * Giải nén tệp ZIP thành danh sách các entry { name, basename, size, bytes }.
   */
  async function parseZip(arrayBuffer) {
    const bytes = arrayBuffer instanceof Uint8Array ? arrayBuffer : new Uint8Array(arrayBuffer);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

    const eocdOff = findEocdOffset(view, bytes.length);
    if (eocdOff < 0) {
      throw new Error("Không tìm thấy cấu trúc ZIP hợp lệ (EOCD missing).");
    }

    const totalEntries = view.getUint16(eocdOff + 10, true);
    const cdOffset = view.getUint32(eocdOff + 16, true);
    const entries = [];

    let ptr = cdOffset;
    for (let idx = 0; idx < totalEntries; idx++) {
      if (ptr + 46 > bytes.length || view.getUint32(ptr, true) !== CD_SIG) {
        throw new Error("Cấu trúc Central Directory của tệp ZIP không hợp lệ.");
      }

      const flags = view.getUint16(ptr + 8, true);
      const method = view.getUint16(ptr + 10, true);
      const compSize = view.getUint32(ptr + 20, true);
      const uncompSize = view.getUint32(ptr + 24, true);
      const nameLen = view.getUint16(ptr + 28, true);
      const extraLen = view.getUint16(ptr + 30, true);
      const commentLen = view.getUint16(ptr + 32, true);
      const localHeaderOffset = view.getUint32(ptr + 42, true);

      const nameBytes = bytes.subarray(ptr + 46, ptr + 46 + nameLen);
      const rawName = decodeFilename(nameBytes, (flags & 0x0800) !== 0);
      ptr += 46 + nameLen + extraLen + commentLen;

      if (rawName.endsWith("/") || rawName.endsWith("\\")) continue;
      const name = normalizeZipPath(rawName);
      if (!name) continue;

      if (localHeaderOffset + 30 > bytes.length || view.getUint32(localHeaderOffset, true) !== LFH_SIG) {
        throw new Error(`Local header không hợp lệ cho tệp: ${name}`);
      }
      const lfhNameLen = view.getUint16(localHeaderOffset + 26, true);
      const lfhExtraLen = view.getUint16(localHeaderOffset + 28, true);
      const dataStart = localHeaderOffset + 30 + lfhNameLen + lfhExtraLen;
      const compSlice = bytes.subarray(dataStart, dataStart + compSize);

      let outBytes;
      if (method === 0) {
        outBytes = compSlice.slice();
      } else if (method === 8) {
        outBytes = await inflateRaw(compSlice);
      } else {
        throw new Error(`Phương thức nén ZIP (${method}) chưa được hỗ trợ: ${name}`);
      }

      const basename = name.split("/").pop() || name;
      entries.push({
        name,
        basename,
        size: uncompSize || outBytes.length,
        bytes: outBytes,
      });
    }

    return entries;
  }

  function decodeTextSmart(input) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
      return new TextDecoder("utf-8").decode(bytes.subarray(3));
    }
    if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
      return new TextDecoder("utf-16le").decode(bytes.subarray(2));
    }
    if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
      return new TextDecoder("utf-16be").decode(bytes.subarray(2));
    }

    const declared = detectXmlDeclaredEncoding(bytes);
    if (declared) {
      try {
        return new TextDecoder(declared).decode(bytes);
      } catch {
        // Fall through to UTF-8 / Shift_JIS detection
      }
    }

    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      return new TextDecoder("shift_jis").decode(bytes);
    }
  }

  function parseCsv(text) {
    const rows = [];
    let row = [];
    let field = "";
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') {
            field += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          field += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(field);
        field = "";
      } else if (ch === "\r" || ch === "\n") {
        if (ch === "\r" && text[i + 1] === "\n") i++;
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
      } else {
        field += ch;
      }
    }

    if (field.length > 0 || row.length > 0) {
      row.push(field);
      rows.push(row);
    }
    return rows.filter((r) => r.some((cell) => cell.length > 0));
  }

  globalThis.EGovZip = {
    parseZip,
    decodeTextSmart,
    parseCsv,
    normalizeZipPath,
    resolveRelativePath,
  };
})();
