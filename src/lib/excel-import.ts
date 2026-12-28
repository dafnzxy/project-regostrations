// Read only the relevant XML parts locally. Never evaluate formulas or follow external links.
const invalid = "File tidak terbaca. Simpan ulang sebagai Excel (.xlsx) tanpa password.";
const large = "Pisahkan file menjadi beberapa bagian (maksimal 5 MB, 1.200 baris dan 100 kolom).";
const decode = new TextDecoder("utf-8", { fatal: true });
const elements = (root: Document | Element, tag: string) =>
  Array.from(root.getElementsByTagNameNS("*", tag));
const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

async function workbook(file: File) {
  if (!/\.xlsx$/i.test(file.name)) throw Error(invalid);
  if (file.size > 5 * 1024 * 1024) throw Error(large);
  const bytes = await file.arrayBuffer();
  const view = new DataView(bytes);
  const short = (i: number) => view.getUint16(i, true);
  const long = (i: number) => view.getUint32(i, true);
  let end = bytes.byteLength - 22;
  while (end >= 0 && long(end) !== 0x06054b50) end--;
  if (end < 0 || short(end + 10) > 4096) throw Error(invalid);
  const entries = new Map<string, number>();
  let pos = long(end + 16);
  for (let i = 0; i < short(end + 10); i++) {
    if (long(pos) !== 0x02014b50) throw Error(invalid);
    const n = short(pos + 28);
    const path = decode.decode(bytes.slice(pos + 46, pos + 46 + n));
    if (entries.has(path)) throw Error(invalid);
    entries.set(path, pos);
    pos += 46 + n + short(pos + 30) + short(pos + 32);
  }
  let budget = 12 * 1024 * 1024;
  async function xml(path: string) {
    const p = entries.get(path);
    if (p === undefined || (short(p + 8) & 1)) throw Error(invalid);
    const local = long(p + 42);
    if (long(local) !== 0x04034b50) throw Error(invalid);
    const start = local + 30 + short(local + 26) + short(local + 28);
    const method = short(p + 10);
    if (![0, 8].includes(method)) throw Error(invalid);
    const size = long(p + 24);
    if (size > budget) throw Error(large);
    budget -= size;
    const data = new Blob([bytes.slice(start, start + long(p + 20))]).stream();
    const reader = (method ? data.pipeThrough(new DecompressionStream("deflate-raw")) : data).getReader();
    const out = new Uint8Array(size);
    let offset = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (offset + value.length > size) { await reader.cancel(); throw Error(invalid); }
      out.set(value, offset);
      offset += value.length;
    }
    const text = decode.decode(out);
    if (offset !== size || /<!DOCTYPE|<!ENTITY/i.test(text)) throw Error(invalid);
    const doc = new DOMParser().parseFromString(text, "application/xml");
    if (elements(doc, "parsererror").length) throw Error(invalid);
    return doc;
  }
  const sheets = elements(await xml("xl/workbook.xml"), "sheet");
  const sheet = sheets.find(s => s.getAttribute("name") === "Data Peserta") || sheets[0];
  const id = sheet?.getAttribute("r:id");
  const rels = elements(await xml("xl/_rels/workbook.xml.rels"), "Relationship");
  const target = rels.find(r => r.getAttribute("Id") === id)?.getAttribute("Target") || "";
  const path = target.startsWith("/") ? target.slice(1) : "xl/" + target;
  if (!/^xl\/worksheets\/[^/]+\.xml$/.test(path)) throw Error(invalid);
  const rich = (el: Element) => elements(el, "t").map(t => t.textContent).join("");
  const strings = entries.has("xl/sharedStrings.xml")
    ? elements(await xml("xl/sharedStrings.xml"), "si").map(rich) : [];
  const rows: string[][] = [];
  let width = 0, chars = 0;
  for (const row of elements(await xml(path), "row")) {
    const index = Number(row.getAttribute("r") || rows.length + 1) - 1;
    if (!Number.isInteger(index) || index < rows.length || index >= 1200) throw Error(large);
    const values: string[] = [];
    for (const cell of elements(row, "c")) {
      const ref = cell.getAttribute("r") || "";
      const col = (ref.match(/^[A-Z]+/)?.[0] || "").split("").reduce((a, c) => a * 26 + c.charCodeAt(0) - 64, 0) - 1;
      const type = cell.getAttribute("t");
      const raw = elements(cell, "v")[0]?.textContent ?? "";
      if (elements(cell, "f").length || type === "e")
        throw Error("Baris " + (index + 1) + " berisi rumus atau error. Tempel sebagai nilai dahulu.");
      const value = type === "s" ? strings[Number(raw)] : type === "inlineStr" ? rich(cell) : raw;
      if (value === undefined || col < 0) throw Error(invalid);
      if (!value.trim()) continue;
      chars += value.length;
      if (col >= 100 || chars > 350000) throw Error(large);
      values[col] = value.replace(/\s+/g, " ").trim();
    }
    rows[index] = values;
    width = Math.max(width, values.length);
  }
  const header = rows.findIndex(row => row?.some(v => ["nama","namalengkap","namapeserta","name","fullname"].includes(key(v)))
    && row.some(v => ["email","alamatemail","emailperusahaan","emailaddress","emailpeserta","emailkantor"].includes(key(v))));
  if (header < 0) throw Error("Kolom Nama dan Email tidak ditemukan pada lembar " + sheet.getAttribute("name") + ".");
  const keys = Array.from({length: width}, (_, i) => key(rows[header][i] || ""));
  const report = keys.includes("tokenqrcode") && keys.includes("statuspeserta");
  const ignored = new Set(["tokenqrcode","linketiketdigital","statusemailtiket","waktupendaftaran","disetujuioleh","waktudisetujuiacc","waktucheckinharih","statuspeserta"]);
  const cols = keys.flatMap((k,i) => k && !(report && ignored.has(k)) ? [i] : []);
  const lines = Array.from({length: rows.length}, (_, i) => i < header || !rows[i] ? [] :
    cols.map(j => {
      const v = rows[i][j] || "";
      return report && v === "-" ? "" : v;
    }));
  if (new Blob([JSON.stringify(lines)]).size > 650000) throw Error(large);
  return { lines, sheet: sheet.getAttribute("name") };
}

export async function readExcel(file: File) {
  try { return await workbook(file); }
  catch (e) {
    if (e instanceof Error && /^(File |Pisahkan |Baris |Kolom )/.test(e.message)) throw e;
    throw Error(invalid);
  }
}
