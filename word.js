import { unzipSync, zipSync, strToU8, strFromU8 } from "./vendor/fflate.js";

export function download(content, name, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.download = name;
  a.href = url;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function docxText(bytes) {
  const files = unzipSync(bytes, {
    filter: (f) => {
      if (f.name !== "word/document.xml") return false;
      if (f.originalSize > 32 * 1024 * 1024)
        throw Error("Document is too large.");
      return true;
    },
  });
  const raw = files["word/document.xml"];
  if (!raw) throw Error("Missing Word document.");
  const xml = new DOMParser().parseFromString(
    strFromU8(raw),
    "application/xml",
  );
  if (xml.querySelector("parsererror")) throw Error("Invalid Word XML.");
  const ns = xml.documentElement.namespaceURI;
  const lines = [];
  for (const p of xml.getElementsByTagNameNS(ns, "p")) {
    let text = "";
    for (const part of p.getElementsByTagNameNS(ns, "*")) {
      if (part.localName === "t") text += part.textContent;
      if (part.localName === "br" || part.localName === "cr") text += "\n";
      if (part.localName === "tab") text += "\t";
    }
    lines.push(text);
  }
  return lines.join("\n");
}

// Word 97–2003 binary documents: read the main story from the FIB and CLX piece table.
export function docText(bytes, cfb = globalThis.CFB) {
  if (bytes[0] !== 0xd0 || bytes[1] !== 0xcf)
    throw Error("Not a compound document.");
  const file = cfb.read(bytes, { type: "array" });
  function stream(name) {
    const data = cfb.find(file, name)?.content;
    if (!data) throw Error("Missing Word stream.");
    return new DataView(Uint8Array.from(data).buffer);
  }
  const word = stream("WordDocument"),
    flags = word.getUint16(10, true);
  if (word.getUint16(0, true) !== 0xa5ec || flags & 0x100)
    throw Error("Unsupported Word document.");
  const table = stream(flags & 0x200 ? "1Table" : "0Table");
  const chars = word.getUint32(76, true);
  let pos = word.getUint32(418, true);
  while (table.getUint8(pos) === 1) pos += 3 + table.getUint16(pos + 1, true);
  if (table.getUint8(pos) !== 2) throw Error("Missing piece table.");
  const pieces = (table.getUint32(pos + 1, true) - 4) / 12;
  pos += 5;
  if (
    !Number.isInteger(pieces) ||
    pieces < 1 ||
    pos + 12 * pieces + 4 > table.byteLength ||
    chars > 16000000
  )
    throw Error("Invalid piece table.");
  const latin = new TextDecoder("windows-1252"),
    unicode = new TextDecoder("utf-16le");
  const text = [];
  let previous = 0;
  for (let i = 0; i < pieces && previous < chars; i++) {
    const end = Math.min(chars, table.getUint32(pos + 4 * (i + 1), true));
    const pointer = table.getUint32(pos + 4 * (pieces + 1) + 8 * i + 2, true);
    const compact = !!(pointer & 0x40000000);
    const start = (pointer & 0x3fffffff) / (compact ? 2 : 1);
    const length = (end - previous) * (compact ? 1 : 2);
    if (start + length > word.byteLength || length < 0)
      throw Error("Invalid Word offsets.");
    text.push(
      (compact ? latin : unicode).decode(
        new Uint8Array(word.buffer, word.byteOffset + start, length),
      ),
    );
    previous = end;
  }
  if (previous !== chars) throw Error("Incomplete Word text.");
  return text
    .join("")
    .replace(/\x13[^\x14\x15]*\x14/g, "")
    .replace(/[\x01\x13-\x15]/g, "");
}

export function parseText(text) {
  let first = true,
    term = "",
    lines = [];
  const entries = [],
    warnings = [];
  function finish() {
    if (!term) return;
    const meaning = lines.join("\n").trim();
    if (!meaning) warnings.push("Missing meaning: " + term);
    entries.push({ expression: term, meaning });
  }
  for (const line of text
    .replace(/\ufeff/g, "")
    .split(/\r\n|[\r\n\v\f\x07\u2028\u2029]/)) {
    const clean = line.trim();
    if (first) {
      if (!clean) continue;
      first = false;
      if (!clean.startsWith("*")) continue;
    }
    if (clean.startsWith("*")) {
      finish();
      lines = [];
      term = clean.slice(1).trim();
      if (!term) warnings.push("Skipped empty expression");
    } else if (term) lines.push(line);
    else if (clean) warnings.push("Skipped text before expression: " + clean);
  }
  finish();
  if (!entries.length) throw Error("Expected at least one *expression.");
  return { entries, warnings };
}

export async function readWord(file) {
  if (
    !file?.size ||
    file.size > 12 * 1024 * 1024 ||
    !/\.docx?$/i.test(file.name)
  )
    throw Error("Choose a .doc or .docx file up to 12 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  let text;
  try {
    text = /\.docx$/i.test(file.name) ? docxText(bytes) : docText(bytes);
  } catch {
    throw Error(
      "Cannot read this document. Try saving an unencrypted .docx copy in Word.",
    );
  }
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const checksum = Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  return { ...parseText(text), filename: file.name, checksum };
}

export function makeDocx(deck) {
  const ns = "http://schemas.openxmlformats.org/";
  const escape = (s) =>
    s
      .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
  const lines = [
    deck.title,
    ...deck.entries.flatMap((e) => [
      "*" + e.expression,
      ...e.meaning.split(/\r\n?|\n/),
    ]),
  ];
  const body = lines
    .map(
      (s) =>
        '<w:p><w:r><w:t xml:space="preserve">' +
        escape(s) +
        "</w:t></w:r></w:p>",
    )
    .join("");
  return zipSync({
    "[Content_Types].xml": strToU8(
      '<Types xmlns="' +
        ns +
        'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    ),
    "_rels/.rels": strToU8(
      '<Relationships xmlns="' +
        ns +
        'package/2006/relationships"><Relationship Id="rId1" Type="' +
        ns +
        'officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    ),
    "word/document.xml": strToU8(
      '<w:document xmlns:w="' +
        ns +
        'wordprocessingml/2006/main"><w:body>' +
        body +
        "</w:body></w:document>",
    ),
  });
}
export function exportSet(deck, format) {
  const name =
    deck.title.replace(/[\\/:*?"<>|]/g, "-").slice(0, 120) + "." + format;
  if (format === "docx")
    return download(
      makeDocx(deck),
      name,
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
  const quote = (s) =>
    '"' + (/^\s*[=+\-@]/.test(s) ? "'" : "") + s.replaceAll('"', '""') + '"';
  download(
    "\ufeffExpression,Meaning\r\n" +
      deck.entries
        .map((e) => quote(e.expression) + "," + quote(e.meaning))
        .join("\r\n"),
    name,
    "text/csv;charset=utf-8",
  );
}
