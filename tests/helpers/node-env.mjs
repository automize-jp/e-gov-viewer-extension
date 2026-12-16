import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, "../..");
export const EXT_DIR = path.join(ROOT_DIR, "extension");
export const DATA_DIR = path.join(ROOT_DIR, "data");

export function createChromeMock(initialStorage = {}) {
  const store = { ...initialStorage };
  const removedKeys = [];
  const setCalls = [];
  const dnrCalls = [];
  const installedListeners = [];
  const startupListeners = [];
  const alarmListeners = [];
  const messageListeners = [];

  const chrome = {
    i18n: {
      getUILanguage: () => "en-US",
    },
    storage: {
      local: {
        async get(keys) {
          if (Array.isArray(keys)) {
            const out = {};
            for (const k of keys) {
              if (k in store) out[k] = store[k];
            }
            return out;
          }
          if (typeof keys === "string") {
            return keys in store ? { [keys]: store[keys] } : {};
          }
          return { ...store };
        },
        async set(obj) {
          setCalls.push(obj);
          Object.assign(store, obj);
        },
        async remove(keys) {
          const list = Array.isArray(keys) ? keys : [keys];
          for (const k of list) {
            removedKeys.push(k);
            delete store[k];
          }
        },
      },
      onChanged: {
        addListener() {},
      },
    },
    runtime: {
      onMessage: {
        addListener(fn) {
          messageListeners.push(fn);
        },
      },
      onInstalled: {
        addListener(fn) {
          installedListeners.push(fn);
        },
      },
      onStartup: {
        addListener(fn) {
          startupListeners.push(fn);
        },
      },
    },
    declarativeNetRequest: {
      async updateDynamicRules(arg) {
        dnrCalls.push(arg);
      },
    },
    alarms: {
      create() {},
      onAlarm: {
        addListener(fn) {
          alarmListeners.push(fn);
        },
      },
    },
  };

  return {
    chrome,
    store,
    removedKeys,
    setCalls,
    dnrCalls,
    installedListeners,
    startupListeners,
    messageListeners,
  };
}

export function loadScriptsInNode(scripts, options = {}) {
  const chromeMock = createChromeMock(options.initialStorage || {});

  const sandbox = {
    console,
    URL,
    TextDecoder,
    TextEncoder,
    Blob,
    Response,
    DecompressionStream,
    CompressionStream,
    Uint8Array,
    DataView,
    ArrayBuffer,
    setTimeout,
    clearTimeout,
    navigator: { language: options.language || "en-US" },
    chrome: chromeMock.chrome,
  };
  sandbox.globalThis = sandbox;

  const ctx = vm.createContext(sandbox);
  for (const relPath of scripts) {
    const fullPath = path.join(EXT_DIR, relPath);
    const code = fs.readFileSync(fullPath, "utf8");
    vm.runInContext(code, ctx, { filename: fullPath });
  }

  return { sandbox, chromeMock };
}

// Pure Node.js spec-compliant ZIP builder (STORE method 0) for test fixtures
const CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tbl[i] = c >>> 0;
  }
  return tbl;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function createZipBuffer(entries) {
  const enc = new TextEncoder();
  const localParts = [];
  const cdParts = [];
  let offset = 0;

  for (const item of entries) {
    const nameBytes =
      item.nameBytes instanceof Uint8Array ? item.nameBytes : enc.encode(item.name);
    const dataBytes =
      item.bytes instanceof Uint8Array
        ? item.bytes
        : enc.encode(String(item.text ?? ""));
    const flags = item.utf8 === false ? 0 : 0x0800;
    const crc = crc32(dataBytes);

    const lfh = new Uint8Array(30 + nameBytes.length);
    const lfhView = new DataView(lfh.buffer);
    lfhView.setUint32(0, 0x04034b50, true);
    lfhView.setUint16(4, 20, true);
    lfhView.setUint16(6, flags, true);
    lfhView.setUint16(8, 0, true); // STORE
    lfhView.setUint32(14, crc, true);
    lfhView.setUint32(18, dataBytes.length, true);
    lfhView.setUint32(22, dataBytes.length, true);
    lfhView.setUint16(26, nameBytes.length, true);
    lfh.set(nameBytes, 30);

    const cd = new Uint8Array(46 + nameBytes.length);
    const cdView = new DataView(cd.buffer);
    cdView.setUint32(0, 0x02014b50, true);
    cdView.setUint16(4, 20, true);
    cdView.setUint16(6, 20, true);
    cdView.setUint16(8, flags, true);
    cdView.setUint16(10, 0, true); // STORE
    cdView.setUint32(16, crc, true);
    cdView.setUint32(20, dataBytes.length, true);
    cdView.setUint32(24, dataBytes.length, true);
    cdView.setUint16(28, nameBytes.length, true);
    cdView.setUint32(42, offset, true);
    cd.set(nameBytes, 46);

    localParts.push(lfh, dataBytes);
    cdParts.push(cd);
    offset += lfh.length + dataBytes.length;
  }

  const cdSize = cdParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  eocdView.setUint32(0, 0x06054b50, true);
  eocdView.setUint16(8, entries.length, true);
  eocdView.setUint16(10, entries.length, true);
  eocdView.setUint32(12, cdSize, true);
  eocdView.setUint32(16, offset, true);

  const totalLen = offset + cdSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const part of [...localParts, ...cdParts, eocd]) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}
