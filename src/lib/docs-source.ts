import { privateDoc } from "./docs-private";
import { documentId, extract, ImportError } from "./docs-import";

export type Source = { kind: "link" | "paste" | "excel"; value: string };
export async function readSource(source: Source) {
  if (!source || typeof source.value !== "string" || !source.value.trim())
    throw new ImportError("Masukkan link atau isi dokumen.");
  if (source.kind === "excel") {
    const lines: unknown = JSON.parse(source.value);
    if (!Array.isArray(lines) || !lines.every(row => Array.isArray(row) &&
        row.length <= 100 && row.every(v => typeof v === "string")))
      throw new ImportError("Format data Excel tidak valid.");
    return (lines as string[][]).map(row => row.map(v => v.trim()));
  }
  if (source.kind === "paste") {
    if (source.value.length > 200000)
      throw new ImportError("Tempel maksimal 200.000 karakter.");
    return source.value
      .split(/\r?\n/)
      .filter((s) => s.trim())
      .map((s) =>
        s
          .split(s.includes("\t") ? "\t" : s.includes("|") ? "|" : ";")
          .map((v) => v.trim()),
      );
  }
  if (source.kind !== "link" || source.value.length > 2000)
    throw new ImportError("Link tidak valid.");
  const id = documentId(source.value);
  let url = new URL(
    "https://docs.google.com/document/d/" + id + "/export?format=html",
  );
  const signal = AbortSignal.timeout(14000);
  for (let hop = 0; hop < 4; hop++) {
    const response = await fetch(url, {
      signal,
      redirect: "manual",
      cache: "no-store",
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      await response.body?.cancel();
      if (!location) break;
      const next = new URL(location, url);
      if (
        next.protocol !== "https:" ||
        next.port ||
        next.username ||
        next.password ||
        !(
          next.hostname === "docs.google.com" ||
          next.hostname.endsWith(".googleusercontent.com")
        )
      )
        break;
      url = next;
      continue;
    }
    if (!response.ok || !response.body) break;
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let html = "",
      size = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 5000000) {
        await reader.cancel();
        throw new ImportError(
          "Dokumen melebihi 5 MB. Pisahkan menjadi beberapa bagian.",
        );
      }
      html += decoder.decode(value, { stream: true });
    }
    if (
      !/<(?:html|body|table)[ >]/i.test(html) ||
      /accounts\.google\.com\/ServiceLogin/i.test(html)
    )
      break;
    const lines = extract(html + decoder.decode());
    if (lines.length) return lines;
    break;
  }
  if (process.env.GOOGLE_DOCS_SERVICE_ACCOUNT_JSON)
    return privateDoc(id, process.env.GOOGLE_DOCS_SERVICE_ACCOUNT_JSON, signal);
  throw new ImportError(
    "Google menolak akses atau dokumen kosong. Untuk dokumen privat, gunakan Tempel isi tanpa mengubah izin berbagi.",
  );
}
