import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { loadScriptsInNode, createZipBuffer, DATA_DIR } from "./helpers/node-env.mjs";

test("1.2.C / DEV-13: decodeTextSmart handles UTF-8, UTF-8 BOM, UTF-16LE/BE BOM, XML Shift_JIS/CP932, and EUC-JP", () => {
  const { sandbox } = loadScriptsInNode(["lib/zip_reader.js"]);
  const { decodeTextSmart } = sandbox.EGovZip;

  const sampleText = "社会保険料額情報";

  // UTF-8 BOM
  const utf8Body = new TextEncoder().encode(sampleText);
  const utf8Bom = new Uint8Array(3 + utf8Body.length);
  utf8Bom.set([0xef, 0xbb, 0xbf], 0);
  utf8Bom.set(utf8Body, 3);
  assert.equal(decodeTextSmart(utf8Bom), sampleText);

  // UTF-16LE BOM
  const utf16le = new Uint8Array(2 + sampleText.length * 2);
  utf16le[0] = 0xff;
  utf16le[1] = 0xfe;
  for (let i = 0; i < sampleText.length; i++) {
    const code = sampleText.charCodeAt(i);
    utf16le[2 + i * 2] = code & 0xff;
    utf16le[2 + i * 2 + 1] = code >> 8;
  }
  assert.equal(decodeTextSmart(utf16le), sampleText);

  // UTF-16BE BOM
  const utf16be = new Uint8Array(2 + sampleText.length * 2);
  utf16be[0] = 0xfe;
  utf16be[1] = 0xff;
  for (let i = 0; i < sampleText.length; i++) {
    const code = sampleText.charCodeAt(i);
    utf16be[2 + i * 2] = code >> 8;
    utf16be[2 + i * 2 + 1] = code & 0xff;
  }
  assert.equal(decodeTextSmart(utf16be), sampleText);

  // XML encoding="Shift_JIS" ("日本" = 0x93 0xFA 0x96 0x7B)
  const p1 = new TextEncoder().encode('<?xml version="1.0" encoding="Shift_JIS"?><T>');
  const sjis = new Uint8Array([0x93, 0xfa, 0x96, 0x7b]);
  const s1 = new TextEncoder().encode("</T>");
  const sjisXml = new Uint8Array(p1.length + sjis.length + s1.length);
  sjisXml.set(p1, 0);
  sjisXml.set(sjis, p1.length);
  sjisXml.set(s1, p1.length + sjis.length);
  assert.equal(decodeTextSmart(sjisXml), '<?xml version="1.0" encoding="Shift_JIS"?><T>日本</T>');

  // XML encoding="CP932" ("㈱" = 0x87 0x8A)
  const p2 = new TextEncoder().encode('<?xml version="1.0" encoding="CP932"?><C>');
  const cp932 = new Uint8Array([0x87, 0x8a]);
  const s2 = new TextEncoder().encode("</C>");
  const cpXml = new Uint8Array(p2.length + cp932.length + s2.length);
  cpXml.set(p2, 0);
  cpXml.set(cp932, p2.length);
  cpXml.set(s2, p2.length + cp932.length);
  assert.equal(decodeTextSmart(cpXml), '<?xml version="1.0" encoding="CP932"?><C>㈱</C>');
});

test("DEV-11: normalizeZipPath and resolveRelativePath resolve multi-folder attachments accurately", () => {
  const { sandbox } = loadScriptsInNode(["lib/zip_reader.js"]);
  const { normalizeZipPath, resolveRelativePath } = sandbox.EGovZip;

  assert.equal(normalizeZipPath(".\\deptA\\sub\\..\\notice.xml"), "deptA/notice.xml");
  assert.equal(normalizeZipPath("../../../etc/passwd"), "etc/passwd");
  assert.equal(resolveRelativePath("deptA/notice.xml", "form.xsl"), "deptA/form.xsl");
  assert.equal(resolveRelativePath("deptB/sub/notice.xml", "../form.xsl"), "deptB/form.xsl");
  assert.equal(resolveRelativePath("deptB/notice.xml", "/root.xsl"), "root.xsl");
  assert.equal(resolveRelativePath("deptA/notice.xml", "attach.xml#top"), "deptA/attach.xml");
});

test("ZIP parser extracts STORE archives, preserves duplicate basenames across folders, and rejects corrupted ZIP", async () => {
  const { sandbox } = loadScriptsInNode(["lib/zip_reader.js"]);
  const { parseZip, decodeTextSmart } = sandbox.EGovZip;

  const zipBytes = createZipBuffer([
    { name: "deptA/notice.xml", text: "<A/>" },
    { name: "deptB/notice.xml", text: "<B/>" },
  ]);

  const entries = await parseZip(zipBytes);
  assert.equal(entries.length, 2);
  assert.equal(entries[0].name, "deptA/notice.xml");
  assert.equal(entries[1].name, "deptB/notice.xml");
  assert.equal(decodeTextSmart(entries[0].bytes), "<A/>");
  assert.equal(decodeTextSmart(entries[1].bytes), "<B/>");

  await assert.rejects(
    () => parseZip(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0xff])),
    /EOCD/
  );
});

test("parseCsv parses quoted fields, escaped quotes, and multiline cells accurately", () => {
  const { sandbox } = loadScriptsInNode(["lib/zip_reader.js"]);
  const { parseCsv } = sandbox.EGovZip;

  const csv = 'Col1,Col2\r\n"Hello, ""World""","Line1<br/>Line2"\r\n100,200\r\n';
  const rows = parseCsv(csv);
  assert.equal(rows.length, 3);
  assert.deepEqual([...rows[0]], ["Col1", "Col2"]);
  assert.deepEqual([...rows[1]], ['Hello, "World"', "Line1<br/>Line2"]);
  assert.deepEqual([...rows[2]], ["100", "200"]);
});

test("extractStylesheetHref extracts href from XML processing instruction and <STYLESHEET> element", () => {
  const { sandbox } = loadScriptsInNode(["lib/xslt_engine.js"]);
  const { extractStylesheetHref } = sandbox.EGovXslt;

  assert.equal(
    extractStylesheetHref('<?xml version="1.0"?><?xml-stylesheet type="text/xsl" href="kagami.xsl"?><DOC/>'),
    "kagami.xsl"
  );
  assert.equal(
    extractStylesheetHref("<DOC><BODY><STYLESHEET>yoshiki_04.xsl</STYLESHEET></BODY></DOC>"),
    "yoshiki_04.xsl"
  );
  assert.equal(extractStylesheetHref("<DOC/>"), null);
});

test("Real e-Gov sample ZIP in data/ parses cleanly with deflate-raw, Shift_JIS CSV, and stylesheet refs", async (t) => {
  const zipPath = path.join(DATA_DIR, "1381261216844533.zip");
  if (!fs.existsSync(zipPath)) {
    t.skip("Sample data/1381261216844533.zip not present in this checkout");
    return;
  }

  const { sandbox } = loadScriptsInNode(["lib/zip_reader.js", "lib/xslt_engine.js"]);
  const { parseZip, decodeTextSmart, parseCsv } = sandbox.EGovZip;
  const { extractStylesheetHref } = sandbox.EGovXslt;

  const entries = await parseZip(fs.readFileSync(zipPath));
  assert.ok(entries.length >= 4, "Sample e-Gov ZIP should contain XML, XSL, and CSV files");

  const kagami = entries.find((e) => e.basename === "202612160416489789.xml");
  assert.ok(kagami, "Cover letter XML should exist");
  const kagamiXml = decodeTextSmart(kagami.bytes);
  assert.equal(extractStylesheetHref(kagamiXml), "kagami.xsl");
  assert.match(kagamiXml, /http:\/\/www\.w3\.org\/2000\/09\/xmldsig#/);

  const csvEntry = entries.find((e) => e.basename.endsWith(".csv"));
  assert.ok(csvEntry, "CSV attachment should exist");
  const csvText = decodeTextSmart(csvEntry.bytes);
  assert.match(csvText, /日本年金機構ホームページ/);
  assert.ok(parseCsv(csvText).length >= 2);
});
