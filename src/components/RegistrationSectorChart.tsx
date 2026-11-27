"use client";

import { useState, useMemo } from "react";
import { FormField } from "@/types";
import {
  PieChart,
  BarChart3,
  Building2,
  Briefcase,
  ChevronDown,
  Filter,
  CheckCircle2,
  X,
  Sparkles,
  Layers,
  ArrowUpDown,
} from "lucide-react";

export interface SectorItem {
  name: string;
  count: number;
  percentage: number;
  color: string;
}

interface RegistrationSectorChartProps {
  registrations: Array<{
    id: string;
    name: string;
    status: string;
    answers?: string | null;
  }>;
  formSchema: FormField[];
  selectedSector: string | null;
  onSelectSector: (sector: string | null) => void;
  isOpenDefault?: boolean;
}

// 10 vibrant, elegant colors matching Yorindo styling
const CHART_COLORS = [
  "#17449A", // Yorindo Deep Blue
  "#0ea5e9", // Vivid Sky Blue
  "#10b981", // Emerald
  "#f59e0b", // Amber
  "#8b5cf6", // Violet
  "#ec4899", // Pink
  "#f43f5e", // Rose
  "#06b6d4", // Cyan
  "#6366f1", // Indigo
  "#64748b", // Slate Grey
];

export function extractSectorValue(
  answersJsonOrObj?: any,
  fieldId?: string,
  formSchema?: FormField[]
): string {
  if (!answersJsonOrObj) return "";
  let obj = answersJsonOrObj;
  if (typeof answersJsonOrObj === "string") {
    try {
      obj = JSON.parse(answersJsonOrObj);
    } catch {
      return "";
    }
  }
  if (!obj || typeof obj !== "object") return "";

  // 1. If explicit fieldId provided
  if (fieldId && obj[fieldId] !== undefined) {
    const val = obj[fieldId];
    if (Array.isArray(val)) return val.join(", ").trim();
    return String(val || "").trim();
  }

  // 2. Look for direct standard keys
  const directKeys = [
    "sektor_industri",
    "sektor",
    "industri",
    "bidang_usaha",
    "bidang_perusahaan",
    "bidang",
    "industry",
    "sector",
    "business_sector",
    "kategori_usaha",
    "kategori_perusahaan",
  ];
  for (const k of directKeys) {
    if (obj[k]) {
      return String(obj[k]).trim();
    }
  }

  // 3. Match from formSchema labels
  if (formSchema && Array.isArray(formSchema)) {
    for (const f of formSchema) {
      const lbl = (f.label || "").toLowerCase();
      if (
        lbl.includes("sektor") ||
        lbl.includes("industri") ||
        lbl.includes("bidang") ||
        lbl.includes("industry") ||
        lbl.includes("usaha")
      ) {
        if (obj[f.id]) {
          const val = obj[f.id];
          if (Array.isArray(val)) return val.join(", ").trim();
          return String(val).trim();
        }
      }
    }
  }

  // 4. Case-insensitive key search
  for (const [k, v] of Object.entries(obj)) {
    const lk = k.toLowerCase();
    if (
      (lk.includes("sektor") ||
        lk.includes("industri") ||
        lk.includes("bidang")) &&
      v
    ) {
      return String(v).trim();
    }
  }

  return "";
}

export function RegistrationSectorChart({
  registrations,
  formSchema,
  selectedSector,
  onSelectSector,
  isOpenDefault = true,
}: RegistrationSectorChartProps) {
  const [isOpen, setIsOpen] = useState(isOpenDefault);
  const [viewMode, setViewMode] = useState<"both" | "bar" | "donut">("both");
  const [sortBy, setSortBy] = useState<"count" | "name">("count");

  // Find candidate fields from formSchema
  const candidateFields = useMemo(() => {
    return formSchema.filter((f) => {
      const l = (f.label || "").toLowerCase();
      return (
        f.id !== "name" &&
        f.id !== "email" &&
        f.id !== "phone" &&
        f.type !== "textarea" &&
        (l.includes("sektor") ||
          l.includes("industri") ||
          l.includes("bidang") ||
          l.includes("usaha") ||
          l.includes("kategori") ||
          l.includes("perusahaan") ||
          l.includes("pt") ||
          l.includes("jabatan") ||
          l.includes("role") ||
          f.type === "dropdown" ||
          f.type === "radio" ||
          f.type === "checkbox")
      );
    });
  }, [formSchema]);

  // Determine initial active field ID (prefer sektor/industri/bidang)
  const [selectedFieldId, setSelectedFieldId] = useState<string>(() => {
    const bestMatch = candidateFields.find((f) => {
      const l = f.label.toLowerCase();
      return (
        l.includes("sektor") ||
        l.includes("industri") ||
        l.includes("bidang") ||
        l.includes("usaha")
      );
    });
    return bestMatch ? bestMatch.id : candidateFields[0]?.id || "auto";
  });

  // Calculate sector distribution
  const sectorData = useMemo(() => {
    const counts: Record<string, number> = {};
    let totalCounted = 0;

    registrations.forEach((reg) => {
      let rawVal = "";
      if (selectedFieldId === "auto") {
        rawVal = extractSectorValue(reg.answers, undefined, formSchema);
      } else {
        rawVal = extractSectorValue(reg.answers, selectedFieldId, formSchema);
      }

      // Fallback if empty
      const sectorName = rawVal && rawVal !== "-" ? rawVal.trim() : "Lainnya / Belum Mengisi";
      counts[sectorName] = (counts[sectorName] || 0) + 1;
      totalCounted++;
    });

    if (totalCounted === 0) return { sectors: [], totalCounted: 0 };

    let sectors: SectorItem[] = Object.entries(counts).map(([name, count], index) => {
      const percentage = Math.round((count / totalCounted) * 100 * 10) / 10;
      return {
        name,
        count,
        percentage,
        color: CHART_COLORS[index % CHART_COLORS.length],
      };
    });

    // Sort items
    if (sortBy === "count") {
      sectors.sort((a, b) => b.count - a.count);
    } else {
      sectors.sort((a, b) => a.name.localeCompare(b.name));
    }

    // Re-assign distinct colors after sorting for consistent look
    sectors = sectors.map((item, idx) => ({
      ...item,
      color:
        item.name === "Lainnya / Belum Mengisi"
          ? "#94a3b8"
          : CHART_COLORS[idx % (CHART_COLORS.length - 1)],
    }));

    return { sectors, totalCounted };
  }, [registrations, selectedFieldId, formSchema, sortBy]);

  const { sectors, totalCounted } = sectorData;
  const topSector = sectors.length > 0 ? sectors[0] : null;

  // Active label name for the field
  const activeFieldLabel = useMemo(() => {
    if (selectedFieldId === "auto") {
      return "Sektor Industri / Bidang Perusahaan (Otomatis)";
    }
    const found = candidateFields.find((f) => f.id === selectedFieldId);
    return found ? found.label : "Bidang Perusahaan";
  }, [selectedFieldId, candidateFields]);

  // Compute SVG Donut segments (radius 40, circumference = 2 * pi * 40 ≈ 251.327)
  const donutSegments = useMemo(() => {
    if (totalCounted === 0) return [];
    const radius = 40;
    const circumference = 2 * Math.PI * radius;
    let accumulatedOffset = 0;

    return sectors.map((s) => {
      const strokeLength = (s.count / totalCounted) * circumference;
      const strokeSpace = circumference - strokeLength;
      const offset = -accumulatedOffset;
      accumulatedOffset += strokeLength;

      return {
        ...s,
        dashArray: `${strokeLength} ${strokeSpace}`,
        dashOffset: offset,
      };
    });
  }, [sectors, totalCounted]);

  return (
    <div className="rounded-3xl liquid-glass overflow-hidden border border-slate-200/80 shadow-xs transition-all">
      {/* Header Banner */}
      <div className="p-4 sm:p-5 bg-gradient-to-r from-white via-slate-50 to-blue-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200/80">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-[#17449A]/10 border border-[#17449A]/20 flex items-center justify-center text-[#17449A] shadow-xs shrink-0">
            <PieChart className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-extrabold text-slate-900 tracking-tight">
                Grafik Analitik Bidang Perusahaan
              </h2>
              {topSector && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-100/80 text-[#17449A] border border-[#17449A]/20 flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-[#17449A]" />
                  <span>
                    Dominan: {topSector.percentage}% {topSector.name}
                  </span>
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Visualisasi proporsi sektor industri peserta • Klik bar untuk menyortir data peserta di tabel
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-end sm:self-center">
          {/* Field Selector Dropdown if there are options */}
          {candidateFields.length > 0 && (
            <div className="relative">
              <select
                value={selectedFieldId}
                onChange={(e) => setSelectedFieldId(e.target.value)}
                className="pl-2.5 pr-7 py-1.5 rounded-xl liquid-input text-xs font-bold text-slate-800 cursor-pointer appearance-none bg-white shadow-xs"
                title="Pilih data/pertanyaan yang ingin dibuatkan grafik"
              >
                <option value="auto">Deteksi Otomatis (Sektor / Bidang)</option>
                {candidateFields.map((f) => (
                  <option key={f.id} value={f.id}>
                    Kolom: {f.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          )}

          {/* Toggle Accordion */}
          <button
            type="button"
            onClick={() => setIsOpen(!isOpen)}
            className="px-3 py-1.5 rounded-xl liquid-pill text-xs font-bold text-slate-700 hover:text-[#17449A] flex items-center gap-1.5 cursor-pointer"
          >
            <span>{isOpen ? "Tutup Grafik" : "Buka Grafik"}</span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform duration-200 ${
                isOpen ? "rotate-180" : ""
              }`}
            />
          </button>
        </div>
      </div>

      {/* Collapsible Content */}
      {isOpen && (
        <div className="p-4 sm:p-6 space-y-5 animate-fade-in">
          {/* Active Filter Pill Alert */}
          {selectedSector && (
            <div className="p-3 rounded-2xl bg-[#17449A]/10 border border-[#17449A]/20 flex items-center justify-between gap-3 animate-fade-in">
              <div className="flex items-center gap-2 text-xs font-bold text-[#17449A]">
                <Filter className="w-4 h-4 shrink-0" />
                <span>
                  Tabel saat ini disortir hanya menampilkan peserta bidang:{" "}
                  <strong className="underline decoration-[#17449A] underline-offset-2">
                    {selectedSector}
                  </strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => onSelectSector(null)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white hover:bg-slate-100 text-slate-700 hover:text-rose-600 border border-slate-200 text-xs font-bold shadow-xs cursor-pointer transition-colors shrink-0"
              >
                <X className="w-3.5 h-3.5" />
                <span>Hapus Filter</span>
              </button>
            </div>
          )}

          {sectors.length === 0 ? (
            <div className="p-8 text-center text-slate-400 text-xs font-medium">
              Belum ada data pendaftar yang memiliki informasi sektor / bidang perusahaan.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              {/* DONUT CHART (SVG) */}
              <div className="lg:col-span-5 flex flex-col items-center justify-center p-4 sm:p-5 rounded-2xl liquid-card bg-gradient-to-b from-white to-slate-50 border border-slate-200/70">
                <div className="relative w-48 h-48 sm:w-56 sm:h-56 flex items-center justify-center">
                  <svg
                    viewBox="0 0 100 100"
                    className="w-full h-full -rotate-90 transform drop-shadow-xs"
                  >
                    {/* Background track circle */}
                    <circle
                      cx="50"
                      cy="50"
                      r="40"
                      fill="transparent"
                      stroke="#f1f5f9"
                      strokeWidth="14"
                    />

                    {/* Donut segments */}
                    {donutSegments.map((segment, idx) => {
                      const isSelected = selectedSector === segment.name;
                      return (
                        <circle
                          key={idx}
                          cx="50"
                          cy="50"
                          r="40"
                          fill="transparent"
                          stroke={segment.color}
                          strokeWidth={isSelected ? "17" : "14"}
                          strokeDasharray={segment.dashArray}
                          strokeDashoffset={segment.dashOffset}
                          className="transition-all duration-300 cursor-pointer hover:opacity-90"
                          onClick={() =>
                            onSelectSector(
                              selectedSector === segment.name ? null : segment.name
                            )
                          }
                        >
                          <title>
                            {segment.name}: {segment.count} peserta ({segment.percentage}%)
                          </title>
                        </circle>
                      );
                    })}
                  </svg>

                  {/* Center Stat */}
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                    <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 leading-none">
                      {totalCounted}
                    </div>
                    <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mt-1">
                      Peserta
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      {sectors.length} Sektor
                    </div>
                  </div>
                </div>

                <div className="text-center mt-3">
                  <span className="text-[11px] font-semibold text-slate-500">
                    Analisis berdasarkan kolom:{" "}
                    <strong className="text-slate-800">{activeFieldLabel}</strong>
                  </span>
                </div>
              </div>

              {/* BAR DISTRIBUTION LIST */}
              <div className="lg:col-span-7 space-y-2.5">
                <div className="flex items-center justify-between text-xs font-bold text-slate-600 pb-1 border-b border-slate-200/60">
                  <div className="flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-[#17449A]" />
                    <span>Distribusi Bidang / Sektor Industri</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setSortBy(sortBy === "count" ? "name" : "count")}
                      className="px-2 py-0.5 rounded-lg text-[10px] font-bold text-slate-500 hover:text-slate-800 bg-slate-100 hover:bg-slate-200 flex items-center gap-1 cursor-pointer"
                      title="Ubah urutan (Jumlah / Nama)"
                    >
                      <ArrowUpDown className="w-3 h-3" />
                      <span>{sortBy === "count" ? "Tertinggi" : "A - Z"}</span>
                    </button>
                    {selectedSector && (
                      <button
                        type="button"
                        onClick={() => onSelectSector(null)}
                        className="text-[11px] text-[#17449A] hover:underline ml-2 cursor-pointer"
                      >
                        Lihat Semua
                      </button>
                    )}
                  </div>
                </div>

                <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                  {sectors.map((item, index) => {
                    const isSelected = selectedSector === item.name;
                    return (
                      <button
                        key={index}
                        type="button"
                        onClick={() =>
                          onSelectSector(isSelected ? null : item.name)
                        }
                        className={`w-full p-2.5 sm:p-3 rounded-2xl border text-left transition-all cursor-pointer group flex flex-col gap-1.5 ${
                          isSelected
                            ? "bg-[#17449A]/5 border-[#17449A] shadow-xs ring-2 ring-[#17449A]/20"
                            : "liquid-card hover:border-slate-300 bg-white"
                        }`}
                        title={`Klik untuk menyortir tabel peserta: hanya ${item.name}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-3 h-3 rounded-full shrink-0 shadow-xs"
                              style={{ backgroundColor: item.color }}
                            />
                            <span
                              className={`text-xs font-bold truncate ${
                                isSelected ? "text-[#17449A]" : "text-slate-800"
                              }`}
                            >
                              {item.name}
                            </span>
                            {isSelected && (
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#17449A] shrink-0" />
                            )}
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-[11px] font-semibold text-slate-500">
                              {item.count} peserta
                            </span>
                            <span
                              className="px-2 py-0.5 rounded-lg text-xs font-black text-white shrink-0"
                              style={{ backgroundColor: item.color }}
                            >
                              {item.percentage}%
                            </span>
                          </div>
                        </div>

                        {/* Visual Progress Bar */}
                        <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden p-0.5">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{
                              width: `${Math.max(4, item.percentage)}%`,
                              backgroundColor: item.color,
                            }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>

                <p className="text-[11px] text-slate-400 italic pt-1">
                  💡 Tips: Klik salah satu kartu sektor di atas untuk menyaring data peserta di tabel secara instan.
                </p>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
