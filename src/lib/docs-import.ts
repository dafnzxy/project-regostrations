import { grow } from "./capacity.mjs";
import { parse, type DefaultTreeAdapterMap } from "parse5";
import type { FormField } from "../types";

type Node = DefaultTreeAdapterMap["node"];
export class ImportError extends Error {}
const clean = (s: string) =>
  s
    .replace(/[\u200b\ufeff]/g, "")
    .replace(/\s+/g, " ")
    .trim();
const key = (s: string) =>
  clean(s)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
export function documentId(link: string) {
  const m = link
    .trim()
    .match(
      /^https:\/\/docs\.google\.com\/document\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]{15,150})(?:\/(?:edit|preview|view|copy)?)?(?:[?#].*)?$/,
    );
  if (!m)
    throw new ImportError("Gunakan link Google Docs asli dari menu Bagikan.");
  return m[1];
}
export function extract(html: string) {
  const lines: string[][] = [];
  const children = (n: Node) => ("childNodes" in n ? n.childNodes : []);
  function content(n: Node, depth = 0): string {
    if (depth > 80) throw new ImportError("Struktur dokumen terlalu rumit.");
    if ("value" in n) return n.value;
    if (["script", "style", "head"].includes(n.nodeName)) return "";
    return (
      children(n)
        .map((c) => content(c, depth + 1))
        .join("") + (["br", "p", "div"].includes(n.nodeName) ? " " : "")
    );
  }
  function visit(n: Node, depth = 0) {
    if (depth > 80) throw new ImportError("Struktur dokumen terlalu rumit.");
    if (n.nodeName === "tr") {
      const cells = children(n).filter((c) =>
        ["td", "th"].includes(c.nodeName),
      );
      if (
        cells.some(
          (c) =>
            "attrs" in c &&
            c.attrs.some(
              (a) => ["rowspan", "colspan"].includes(a.name) && a.value !== "1",
            ),
        )
      )
        throw new ImportError(
          "Pisahkan sel tabel yang digabung sebelum impor.",
        );
      lines.push(cells.map((c) => clean(content(c))));
    } else if (/^(p|h[1-6]|li)$/.test(n.nodeName)) {
      const s = content(n).trim();
      if (s) lines.push(s.split(/\t|\||;/).map(clean));
    } else children(n).forEach((c) => visit(c, depth + 1));
  }
  visit(parse(html));
  return lines;
}
const labels: Record<string, string> = {
  judul: "title",
  judulacara: "title",
  judulevent: "title",
  title: "title",
  event: "title",
  namaevent: "title",
  namaacara: "title",
  eventtitle: "title",
  subjudul: "subtitle",
  subtitle: "subtitle",
  deskripsi: "description",
  description: "description",
  deskripsiacara: "description",
  tempat: "location",
  lokasi: "location",
  venue: "location",
  location: "location",
  lokasiacara: "location",
  tanggal: "date",
  tanggalacara: "date",
  tanggalevent: "date",
  date: "date",
  haritanggal: "date",
  waktu: "time",
  jam: "time",
  pukul: "time",
  time: "time",
  jamacara: "time",
  waktuacara: "time",
};
function day(s: string) {
  const str = clean(
    s
      .toLowerCase()
      .replace(/^(senin|selasa|rabu|kamis|jumat|sabtu|minggu),?\s+/, ""),
  );
  const m = str.match(/^(\d{1,2})[\s/-](\d{1,2}|[a-z]+)[\s/-](\d{4})$/);
  let iso = str;
  if (m) {
    const months =
      "januari februari maret april mei juni juli agustus september oktober november desember".split(
        " ",
      );
    const month =
      Number(m[2]) ||
      months.findIndex((v) => v === m[2] || v.slice(0, 3) === m[2]) + 1;
    iso =
      m[3] + "-" + String(month).padStart(2, "0") + "-" + m[1].padStart(2, "0");
  }
  if (
    !/^\d{4}-\d\d-\d\d$/.test(iso) ||
    isNaN(Date.parse(iso)) ||
    new Date(iso).toISOString().slice(0, 10) !== iso
  )
    throw new ImportError("Tanggal tidak valid. Contoh 23 Desember 2026.");
  return iso;
}
const local = (d: Date) =>
  new Date(d.getTime() + 7 * 3600000).toISOString().slice(0, 16);
type Existing = {
  title: string;
  subtitle: string | null;
  description: string | null;
  location: string | null;
  startsAt: Date;
  endsAt: Date | null;
  timeLabel: string | null;
  quota: number;
  vipQuota: number;
  formSchema: string;
};
export function plan(
  lines: string[][],
  event: Existing,
  existing: { email: string; isVip: boolean; status?: string }[],
  details: boolean,
  people: boolean,
) {
  const fields: FormField[] = JSON.parse(event.formSchema || "[]");
  const values: Record<string, string> = {};
  const warnings: string[] = [];
  const rows: {
    name: string;
    email: string;
    phone: string | null;
    answers: string;
    isVip: boolean;
  }[] = [];
  const seen = new Set(existing.map((x) => x.email.trim().toLowerCase()));
  const inFile = new Set<string>();
  let header: string[] = [];
  const names = ["nama", "namalengkap", "namapeserta", "name", "fullname"];
  const emails = [
    "email",
    "alamatemail",
    "emailperusahaan",
    "emailaddress",
    "emailpeserta",
    "emailkantor",
  ];
  const phones = [
    "hp",
    "nohp",
    "nomorhp",
    "telp",
    "telepon",
    "wa",
    "whatsapp",
    "nowa",
    "nomorwa",
    "phone",
    "nomorwhatsapp",
    "nowhatsapp",
    "phonewhatsapp",
    "nowhatsapphp",
    "nomorwhatsapphp",
    "nomortelepon",
    "nohandphone",
    "phonenumber",
  ];
  const reserved = [
    ...names,
    ...emails,
    ...phones,
    "vip",
    "isvip",
    "no",
    "nomor",
  ];
  for (const [i, cells] of lines.entries()) {
    if (!cells.some(Boolean)) continue;
    const keys = cells.map(key);
    if (
      keys.some((k) => names.includes(k)) &&
      keys.some((k) => emails.includes(k))
    ) {
      if (!people) break;
      header = keys;
      for (const group of [names, emails, phones, ["vip", "isvip"]])
        if (keys.filter((k) => group.includes(k)).length > 1)
          throw new ImportError(
            "Judul kolom ganda. Gunakan satu kolom per data.",
          );
      if (new Set(keys).size !== keys.length)
        throw new ImportError("Ada judul kolom yang sama.");
      cells.forEach((v, j) => {
        if (
          !reserved.includes(keys[j]) &&
          !fields.some((f) => key(f.label) === keys[j])
        )
          warnings.push("Kolom dilewati: " + v);
      });
      continue;
    }
    if (!header.length) {
      if (!details) continue;
      const parts =
        cells.length === 2 && !cells[0].includes(":")
          ? cells
          : cells.join(" | ").split(/:(.*)/);
      const k = Object.hasOwn(labels, key(parts[0]))
          ? labels[key(parts[0])]
          : "",
        v = parts[1]?.trim();
      if (k && v) {
        if (values[k] && values[k] !== v)
          throw new ImportError(
            "Ada dua nilai untuk " +
              parts[0] +
              ". Gunakan satu event per dokumen.",
          );
        values[k] = v;
      }
      continue;
    }
    const get = (list: string[]) =>
      cells[header.findIndex((k) => list.includes(k))] || "";
    const name = get(names),
      email = get(emails).toLowerCase(),
      phone = get(phones);
    const skip = (reason: string) =>
      warnings.push(
        "Baris " +
          (i + 1) +
          " • " +
          (name || email || "Tanpa nama") +
          " — " +
          reason,
      );
    if (cells.length !== header.length) {
      skip("jumlah kolom berbeda");
      continue;
    }
    if (
      name.length < 2 ||
      name.length > 150 ||
      email.length > 200 ||
      !/^[-a-z0-9._%+]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email) ||
      phone.length > 30
    ) {
      skip("periksa nama, email atau telepon");
      continue;
    }
    if (seen.has(email)) {
      skip(inFile.has(email) ? "email berulang dalam file" : "email sudah ada");
      continue;
    }
    const flag = key(get(["vip", "isvip"]));
    const isVip = ["vip", "ya", "yes", "true", "1"].includes(flag);
    if (
      !isVip &&
      !["", "tidak", "no", "false", "0", "reguler", "regular"].includes(flag)
    ) {
      skip("status VIP tidak dikenal");
      continue;
    }
    const answers: Record<string, string | string[]> = Object.create(null);
    let bad = "";
    for (const f of fields) {
      const v = get([key(f.label)]);
      if (!v) {
        if (f.required) bad = f.label;
        continue;
      }
      const parts = f.type === "checkbox" ? v.split(/[,;]+/).map(clean) : [v];
      if (
        (["dropdown", "radio", "checkbox"].includes(f.type) &&
          f.options?.length &&
          parts.some((x) => !f.options!.includes(x))) ||
        (f.type === "number" && !Number.isFinite(Number(v))) ||
        (f.type === "date" && isNaN(Date.parse(v)))
      )
        bad = f.label;
      answers[f.id] = f.type === "checkbox" ? parts : v;
    }
    const serialized = JSON.stringify(answers);
    if (bad || serialized.length > 10000) {
      skip("periksa isian " + (bad || "form"));
      continue;
    }
    inFile.add(email);
    seen.add(email);
    rows.push({
      name,
      email,
      phone: phone || null,
      answers: serialized,
      isVip,
    });
  }
  if (people && !header.length)
    warnings.push(
      "Tabel peserta tidak ditemukan. Gunakan judul kolom Nama dan Email.",
    );
  const patch: Partial<
    Pick<
      Existing,
      | "title"
      | "subtitle"
      | "description"
      | "location"
      | "startsAt"
      | "endsAt"
      | "quota"
      | "vipQuota"
      | "timeLabel"
    >
  > = {};
  for (const k of ["title", "subtitle", "description", "location"] as const) {
    const v = values[k];
    if (v && v !== event[k]) {
      if (v.length > (k === "description" ? 12000 : 500))
        throw new ImportError("Teks terlalu panjang: " + k);
      patch[k] = v;
    }
  }
  if (values.date || values.time) {
    const date = values.date
      ? day(values.date)
      : local(event.startsAt).slice(0, 10);
    const m = values.time?.match(
      /^([01]?\d|2[0-3])[.:]([0-5]\d)\s*(?:-|–|—|sampai|s\.d\.)\s*([01]?\d|2[0-3])[.:]([0-5]\d)(?:\s*WIB)?$/i,
    );
    if (values.time && !m)
      throw new ImportError("Format waktu harus seperti 11.30–16.00 WIB.");
    const start = m
      ? new Date(date + "T" + m[1].padStart(2, "0") + ":" + m[2] + ":00+07:00")
      : new Date(date + local(event.startsAt).slice(10) + ":00+07:00");
    const end = m
      ? new Date(date + "T" + m[3].padStart(2, "0") + ":" + m[4] + ":00+07:00")
      : event.endsAt
        ? new Date(+start + (+event.endsAt - +event.startsAt))
        : null;
    if (end && end <= start)
      throw new ImportError("Waktu selesai harus setelah waktu mulai.");
    if (+start !== +event.startsAt) patch.startsAt = start;
    if (end && +end !== Number(event.endsAt)) patch.endsAt = end;
    if (m && values.time !== event.timeLabel) patch.timeLabel = values.time;
  }
  if (rows.length) {
    const active = existing.filter(r => r.status !== "REJECTED");
    const all = [...active, ...rows];
    const vip = all.filter(r => r.isVip).length;
    const next = grow(event, all.length - vip, vip);
    if (next.quota !== event.quota) patch.quota = next.quota;
    if (next.vipQuota !== event.vipQuota) patch.vipQuota = next.vipQuota;
  }
  const changes = Object.entries(patch).map(([k, v]) => {
    const display = (x: unknown) =>
      x instanceof Date
        ? local(x).replace("T", " ") + " WIB"
        : String(x ?? "—");
    return {
      key: k,
      before: display(event[k as keyof Existing]),
      after: display(v),
    };
  });
  return { patch, changes, rows, warnings };
}
