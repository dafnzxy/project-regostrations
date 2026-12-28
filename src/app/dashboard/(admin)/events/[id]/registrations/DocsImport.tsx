"use client";

import { useState } from "react";
import { FileInput, ChevronDown } from "lucide-react";
import { importDocs } from "@/actions/docs-import";

import { readExcel } from "@/lib/excel-import";

type Result = Awaited<ReturnType<typeof importDocs>>;
const names: Record<string, string> = {
  title: "Judul",
  subtitle: "Subjudul",
  location: "Lokasi",
  description: "Deskripsi",
  startsAt: "Mulai",
  endsAt: "Selesai",
  quota: "Kuota total",
  vipQuota: "Kuota VIP",
  timeLabel: "Label waktu",
};
const button =
  "rounded-xl bg-[#17449A] px-4 py-2.5 font-bold text-white hover:bg-blue-900 disabled:opacity-50";
const sample =
  "Judul: Forum Bisnis\nTanggal: 23 Desember 2026\nWaktu: 11.30–16.00 WIB\nLokasi: Jakarta\nDeskripsi: Diskusi lintas industri\n\nNama | Email | No HP | VIP\nNama Contoh | contoh@example.org | 08123456789 | Tidak";
export function DocsImport({
  eventId,
  title,
}: {
  eventId: string;
  title: string;
}) {
  const [mode, setMode] = useState(0);
  const excel = mode === 2;
  const [sheet, setSheet] = useState("");
  async function upload(file?: File) {
    setValue("");
    setSheet("");
    setResult(undefined);
    if (!file) return;
    setBusy(true);
    try {
      const data = await readExcel(file);
      setSheet(data.sheet || "");
      setValue(JSON.stringify(data.lines));
    } catch (e) {
      setResult({ kind: "error", message: e instanceof Error ? e.message : "Periksa file Excel." });
    } finally {
      setBusy(false);
    }
  }
  const [value, setValue] = useState("");
  const [details, setDetails] = useState(true);
  const [people, setPeople] = useState(true);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result>();
  const preview = result?.kind === "preview" ? result : null;
  async function run(digest?: string) {
    if (busy) return;
    setBusy(true);
    try {
      const res = await importDocs(
        eventId,
        { kind: excel ? "excel" : mode === 1 ? "paste" : "link", value },
        !excel && details,
        excel || people,
        digest,
      );
      setResult(res);
      if (res.kind === "saved") {
        window.location.reload();
      }
    } catch {
      setResult({
        kind: "error",
        message:
          "Periksa koneksi dan sesi admin. Muat ulang untuk memeriksa data sebelum mencoba lagi.",
      });
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="liquid-glass rounded-3xl text-sm text-slate-800">
      <summary className="flex cursor-pointer items-center gap-2 p-5 font-bold text-[#17449A]">
        <FileInput size={18} />
        Impor peserta dari Excel atau Google Docs
        <ChevronDown className="ml-auto" size={16} />
      </summary>
      <div className="space-y-4 px-5 pb-5">
        <p>
          Tujuan <strong>{title}</strong>
        </p>
        <fieldset disabled={busy} className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {["Link Google Docs", "Tempel isi", "Excel (.xlsx)"].map((label, i) => (
              <button
                type="button"
                key={label}
                aria-pressed={mode === i}
                className={
                  "rounded-xl px-3 py-2 font-semibold " +
                  (mode === i
                    ? "bg-blue-100 text-blue-900"
                    : "text-slate-600")
                }
                onClick={() => {
                  if (mode !== i) {
                    setMode(i);
                    setSheet("");
                    setValue("");
                    setResult(undefined);
                  }
                }}
              >
                {label}
              </button>
            ))}
          </div>
          {excel ? (
            <div className="space-y-2">
              <p>Gunakan kolom <strong>Nama</strong> dan <strong>Email</strong>. No HP dan VIP (Ya/Tidak) opsional. Samakan kolom tambahan dengan label formulir. Simpan nomor HP sebagai teks.</p>
              <p className="text-xs">Pilih laporan Yorindo atau file .xlsx hingga 5 MB dan 1.200 baris. Sistem membaca lembar Data Peserta atau lembar pertama. Tanpa kolom VIP, peserta baru masuk sebagai reguler.</p>
              <input type="file" accept=".xlsx" aria-label="File Excel peserta"
                className="block w-full rounded-xl bg-white p-3 file:mr-3 file:font-semibold file:text-blue-900"
                onChange={e => upload(e.currentTarget.files?.[0])} />
              {sheet && <p>Lembar terpilih <strong>{sheet}</strong></p>}
              <p className="text-xs">Email yang sudah ada di event ini atau berulang dalam file dilewati. Hanya kemunculan valid pertama yang diambil.</p>
            </div>
          ) : mode === 1 ? (
            <textarea
              aria-label="Isi dokumen"
              className="w-full bg-white rounded-xl border border-slate-300 p-3"
              value={value}
              rows={8}
              placeholder={sample}
              onChange={(e) => {
                setValue(e.target.value);
                setResult(undefined);
              }}
            />
          ) : (
            <input
              aria-label="Link Google Docs"
              type="url"
              autoComplete="off"
              placeholder="https://docs.google.com/document/d/…/edit"
              value={value}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-3"
              onChange={(e) => {
                setValue(e.target.value);
                setResult(undefined);
              }}
            />
          )}
          {!excel && <>
          <p className="text-xs text-slate-600">
            Dokumen privat perlu akses Viewer untuk akun layanan Google. Jika
            belum tersedia, gunakan Tempel isi. Jangan buka akses publik untuk
            data peserta.
          </p>
          <details className="rounded-xl bg-white/70 p-3">
            <summary className="font-semibold cursor-pointer">
              Contoh format dokumen
            </summary>
            <p className="mt-2">
              Tulis detail di atas tabel. Gunakan tabel Google Docs atau
              pisahkan kolom dengan | atau tab. Untuk kolom tambahan, samakan
              judulnya dengan label Form Builder. Waktu dalam WIB.
            </p>
            <pre className="mt-2 overflow-auto text-xs leading-5">{sample}</pre>
          </details>
          <div className="flex flex-wrap gap-5 font-semibold">
            <label>
              <input
                type="checkbox"
                checked={details}
                onChange={(e) => {
                  setDetails(e.target.checked);
                  setResult(undefined);
                }}
              />{" "}
              Detail event
            </label>
            <label>
              <input
                type="checkbox"
                checked={people}
                onChange={(e) => {
                  setPeople(e.target.checked);
                  setResult(undefined);
                }}
              />{" "}
              Daftar peserta
            </label>
          </div>
          </>}
          <p className="text-xs">
            Kuota otomatis bertambah sesuai kebutuhan saat disimpan. Peserta baru berstatus Pending. Data peserta lama tidak ditimpa.
            Tidak ada email atau WhatsApp yang dikirim.
          </p>
          <button
            type="button"
            disabled={!value.trim() || (!excel && !details && !people) || busy}
            className={button}
            onClick={() => run()}
          >
            {busy ? "Memproses…" : "Lihat pratinjau"}
          </button>
        </fieldset>
        <div aria-live="polite">
          {result?.kind === "error" && (
            <p className="text-red-800 bg-red-50 rounded-xl p-3">
              {result.message}
            </p>
          )}
          {result?.kind === "saved" && (
            <p>
              Berhasil menyimpan {result.count} peserta dan {result.fields}{" "}
              perubahan detail.
            </p>
          )}
        </div>
        {preview && (
          <div className="space-y-3">
            <h3 className="font-bold">
              {preview.changes.length} perubahan detail · {preview.rows.length}{" "}
              peserta baru
            </h3>
            {excel && <p className="text-sm">Duplikat dilewati <strong>{preview.warnings.filter(w => w.endsWith(" — email sudah ada") || w.endsWith(" — email berulang dalam file")).length}</strong></p>}
            {preview.changes.map((c) => (
              <div key={c.key} className="bg-white rounded-xl p-3 break-words">
                <strong>{names[c.key]}</strong>
                <div className="text-slate-500 line-through">{c.before}</div>
                <div className="text-emerald-800">{c.after}</div>
              </div>
            ))}
            {!!preview.warnings.length && (
              <div className="max-h-44 overflow-auto rounded-xl bg-amber-50 p-3 text-amber-900">
                <strong>Perlu diperiksa ({preview.warnings.length})</strong>
                {preview.warnings.map((w, i) => (
                  <p key={i}>{w}</p>
                ))}
              </div>
            )}
            {!!preview.rows.length && (
              <div className="max-h-72 overflow-auto rounded-xl bg-white">
                <table className="w-full whitespace-nowrap text-left text-xs">
                  <thead className="sticky top-0 bg-blue-50">
                    <tr>
                      {[
                        "Nama",
                        "Email",
                        "Telepon",
                        "Kategori",
                        ...preview.fields.map((f) => f.label),
                      ].map((label, i) => (
                        <th className="p-3" key={i}>
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.map((row) => {
                      const answers = JSON.parse(row.answers);
                      return (
                        <tr
                          key={row.email}
                          className="border-t border-slate-100"
                        >
                          {[
                            row.name,
                            row.email,
                            row.phone,
                            row.isVip ? "VIP" : "Reguler",
                            ...preview.fields.map((f) =>
                              String(answers[f.id] ?? ""),
                            ),
                          ].map((v, i) => (
                            <td className="p-3" key={i}>
                              {v || "—"}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {preview.rows.length + preview.changes.length > 0 ? (
              <button
                type="button"
                disabled={busy}
                className={button}
                onClick={() => run(preview.digest)}
              >
                Simpan perubahan ke event
              </button>
            ) : (
              <p>
                Tidak ada data baru yang bisa disimpan. Periksa keterangan di atas.
              </p>
            )}
          </div>
        )}
      </div>
    </details>
  );
}
