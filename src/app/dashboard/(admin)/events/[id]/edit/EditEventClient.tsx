"use client";

import { useState, useRef, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { updateEvent } from "@/actions/events";
import { EventQrModal } from "@/components/EventQrModal";
import {
  formatEventSchedule,
  toJakartaDatetimeLocal,
} from "@/lib/event-format";
import {
  ArrowLeft,
  Save,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  UploadCloud,
  Trash2,
  RefreshCw,
  FileImage,
  ExternalLink,
  Copy,
  Check,
  QrCode,
  Calendar,
  MapPin,
  Clock,
  Users,
  Link2,
  Lock,
  Unlock,
  Sparkles,
  Sliders,
  Eye,
  Type,
  AlignLeft,
  Ticket,
  Crown,
} from "lucide-react";

interface EditableEventData {
  id: string;
  title: string;
  subtitle: string | null;
  slug: string;
  description: string | null;
  location: string | null;
  locationUrl: string | null;
  startsAt: string;
  endsAt: string | null;
  timeLabel: string | null;
  quota: number;
  vipQuota: number;
  autoCapacity: boolean;
  status: string;
  posterUrl: string | null;
  rsvpMode: string;
  registrationsCount: number;
  prizesCount: number;
}

interface EditEventClientProps {
  event: EditableEventData;
}

export function EditEventClient({ event }: EditEventClientProps) {
  const router = useRouter();
  const [origin, setOrigin] = useState("https://yorindoregistration.id");

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  // Editable Fields State
  const [title, setTitle] = useState(event.title || "");
  const [subtitle, setSubtitle] = useState(event.subtitle || "");
  const [slug, setSlug] = useState(event.slug || "");
  const [unlockSlug, setUnlockSlug] = useState(false);
  const [description, setDescription] = useState(event.description || "");
  const [location, setLocation] = useState(event.location || "");
  const [locationUrl, setLocationUrl] = useState(event.locationUrl || "");
  const [startsAt, setStartsAt] = useState(() =>
    toJakartaDatetimeLocal(event.startsAt)
  );
  const [endsAt, setEndsAt] = useState(() =>
    toJakartaDatetimeLocal(event.endsAt)
  );
  const [timeLabel, setTimeLabel] = useState(event.timeLabel || "");
  const [quota, setQuota] = useState<number>(event.quota || 100);
  const [autoCapacity, setAutoCapacity] = useState(event.autoCapacity);
  const [vipQuota, setVipQuota] = useState<number>(event.vipQuota || 0);
  const [status, setStatus] = useState(event.status || "OPEN");
  const [rsvpMode, setRsvpMode] = useState(event.rsvpMode || "MANUAL");
  const [posterUrl, setPosterUrl] = useState(event.posterUrl || "");

  // Banner Upload States
  const [posterPreview, setPosterPreview] = useState<string | null>(
    event.posterUrl || null
  );
  const [uploadingPoster, setUploadingPoster] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [useUrlFallback, setUseUrlFallback] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const descriptionRef = useRef<HTMLTextAreaElement>(null);

  // UI & Save States
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);

  // Saved snapshot for dirty state detection
  const [savedSnapshot, setSavedSnapshot] = useState(() =>
    JSON.stringify({
      title: event.title || "",
      subtitle: event.subtitle || "",
      slug: event.slug || "",
      description: event.description || "",
      location: event.location || "",
      locationUrl: event.locationUrl || "",
      startsAt: toJakartaDatetimeLocal(event.startsAt),
      endsAt: toJakartaDatetimeLocal(event.endsAt),
      timeLabel: event.timeLabel || "",
      quota: event.quota || 100,
      vipQuota: event.vipQuota || 0,
      autoCapacity: event.autoCapacity,
      status: event.status || "OPEN",
      rsvpMode: event.rsvpMode || "MANUAL",
      posterUrl: event.posterUrl || "",
    })
  );

  const isDirty = useMemo(() => {
    const current = JSON.stringify({
      title,
      subtitle,
      slug,
      description,
      location,
      locationUrl,
      startsAt,
      endsAt,
      timeLabel,
      quota,
      vipQuota,
      autoCapacity,
      status,
      rsvpMode,
      posterUrl,
    });
    return current !== savedSnapshot;
  }, [
    title,
    subtitle,
    slug,
    description,
    location,
    locationUrl,
    startsAt,
    endsAt,
    timeLabel,
    quota,
    vipQuota,
    autoCapacity,
    status,
    rsvpMode,
    posterUrl,
    savedSnapshot,
  ]);

  const cleanSlug = useMemo(() => {
    return slug
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "");
  }, [slug]);

  const schedulePreview = useMemo(() => {
    const startIso = startsAt ? `${startsAt}:00+07:00` : null;
    const endIso = endsAt ? `${endsAt}:00+07:00` : null;
    return formatEventSchedule(startIso, endIso, timeLabel);
  }, [startsAt, endsAt, timeLabel]);

  const handleFileChange = async (file: File) => {
    if (!file) return;

    const validTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/gif",
      "image/svg+xml",
    ];
    if (!validTypes.includes(file.type)) {
      setUploadError(
        "Format file tidak didukung. Harap pilih gambar JPG, PNG, WebP, atau GIF."
      );
      return;
    }

    if (file.size > 4 * 1024 * 1024) {
      setUploadError(
        "Ukuran file terlalu besar. Maksimal ukuran gambar adalah 4MB."
      );
      return;
    }

    setUploadError(null);
    const localUrl = URL.createObjectURL(file);
    setPosterPreview(localUrl);
    setUploadingPoster(true);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Gagal mengunggah file banner.");
      }

      setPosterUrl(data.url);
      setPosterPreview(data.url);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Gagal mengunggah banner.";
      setUploadError(msg);
      setPosterPreview(posterUrl || null);
    } finally {
      setUploadingPoster(false);
    }
  };

  const handleRemoveBanner = () => {
    setPosterPreview(null);
    setPosterUrl("");
    setUploadError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const insertDescriptionSnippet = (snippet: string) => {
    const el = descriptionRef.current;
    if (!el) {
      setDescription((prev) => (prev ? `${prev}\n${snippet}` : snippet));
      return;
    }
    const start = el.selectionStart || 0;
    const end = el.selectionEnd || 0;
    const next =
      description.slice(0, start) + snippet + description.slice(end);
    setDescription(next);
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + snippet.length, start + snippet.length);
    }, 10);
  };

  const handleCopyLink = () => {
    const targetSlug = cleanSlug || event.slug;
    const url = `${origin}/e/${targetSlug}`;
    navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    if (!title.trim()) {
      setError("Judul Event wajib diisi.");
      return;
    }
    if (!cleanSlug) {
      setError("Slug Link Event tidak boleh kosong.");
      return;
    }
    if (!startsAt) {
      setError("Tanggal & Waktu Mulai wajib diisi.");
      return;
    }
    if (uploadingPoster) {
      setError("Mohon tunggu hingga upload banner selesai.");
      return;
    }

    setSaving(true);
    setError(null);
    setSaveSuccess(false);

    try {
      if (!Number.isInteger(quota) || quota < 1 || !Number.isInteger(vipQuota) || vipQuota < 0 || vipQuota > quota)
        throw new Error("Kuota VIP harus berada antara 0 dan kuota total.");
      const saved = JSON.parse(savedSnapshot);
      const updated = await updateEvent(event.id, {
        capacitySnapshot: {
          quota: saved.quota, vipQuota: saved.vipQuota,
          autoCapacity: saved.autoCapacity, status: saved.status,
        },
        title: title.trim(),
        subtitle: subtitle.trim() || null,
        slug: cleanSlug,
        description: description.trim() || null,
        location: location.trim() || null,
        locationUrl: locationUrl.trim() || null,
        startsAt,
        endsAt: endsAt || null,
        timeLabel: timeLabel.trim() || null,
        quota: Number(quota),
        vipQuota: Number(vipQuota) || 0,
        autoCapacity,
        status,
        posterUrl: posterUrl.trim() || null,
        rsvpMode,
      });

      const latest = {
        quota: updated.quota, vipQuota: updated.vipQuota,
        autoCapacity: updated.autoCapacity, status: updated.status,
      };
      if (updated.capacityIssue) {
        if (saved.quota !== latest.quota || saved.vipQuota !== latest.vipQuota ||
            saved.autoCapacity !== latest.autoCapacity || saved.status !== latest.status) {
          setQuota(latest.quota);
          setVipQuota(latest.vipQuota);
          setAutoCapacity(latest.autoCapacity);
          setStatus(latest.status);
          setSavedSnapshot(JSON.stringify({ ...saved, ...latest }));
        }
        setError(updated.capacityIssue);
        return;
      }
      setQuota(latest.quota);
      setVipQuota(latest.vipQuota);
      setAutoCapacity(latest.autoCapacity);
      setStatus(latest.status);
      setSlug(updated.slug);
      setUnlockSlug(false);
      setSavedSnapshot(
        JSON.stringify({
          title: title.trim(),
          subtitle: subtitle.trim(),
          slug: updated.slug,
          description: description.trim(),
          location: location.trim(),
          locationUrl: locationUrl.trim(),
          startsAt,
          endsAt,
          timeLabel: timeLabel.trim(),
          ...latest,
          rsvpMode,
          posterUrl: posterUrl.trim(),
        })
      );
      setSaveSuccess(true);
      router.refresh();
      setTimeout(() => setSaveSuccess(false), 3500);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Gagal menyimpan perubahan.";
      setError(msg);
    } finally {
      setSaving(false);
    }
  };

  const activePublicSlug = cleanSlug || event.slug;

  return (
    <div className="space-y-6 pb-12">
      {/* Top Sticky Editorial Header */}
      <div className="p-4 sm:p-6 rounded-3xl liquid-glass space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="min-w-0">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-[#17449A] mb-2 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Kembali ke Dashboard</span>
            </Link>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight break-words">
                Editorial Event: {title || event.title}
              </h1>
              {isDirty && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                  Belum Disimpan
                </span>
              )}
              {saveSuccess && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-700 border border-emerald-200 inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" />
                  Tersimpan ke Halaman Publik!
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 mt-1">
              Edit judul, sub-judul, banner, deskripsi, jam, lokasi, maupun link event kapan saja tanpa menghapus peserta atau link yang sudah disebar.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyLink}
              className="px-3 py-2 rounded-xl liquid-pill text-xs font-bold text-slate-800 hover:text-[#17449A] inline-flex items-center gap-1.5 cursor-pointer"
            >
              {copiedLink ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-[#17449A]" />
              )}
              <span>{copiedLink ? "Link Tersalin" : "Salin Link"}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowQrModal(true)}
              className="px-3 py-2 rounded-xl liquid-pill text-xs font-bold text-slate-800 hover:text-[#17449A] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <QrCode className="w-3.5 h-3.5 text-[#17449A]" />
              <span>QR Link</span>
            </button>

            <Link
              href={`/e/${event.slug}`}
              target="_blank"
              className="px-3 py-2 rounded-xl liquid-pill text-xs font-bold text-[#17449A] inline-flex items-center gap-1.5"
            >
              <span>Lihat Publik</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>

            <button
              type="button"
              onClick={() => handleSave()}
              disabled={saving || uploadingPoster}
              className="px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-[#17449A] hover:bg-[#12367B] shadow-lg shadow-[#17449A]/25 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-all"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>{saving ? "Menyimpan..." : "Simpan Perubahan"}</span>
            </button>
          </div>
        </div>

        {/* Quick Sub-navigation across Event Workspace */}
        <div className="pt-3 border-t border-slate-200/70 flex flex-wrap items-center gap-2 text-xs font-bold">
          <span className="px-3 py-1.5 rounded-xl bg-[#17449A] text-white inline-flex items-center gap-1.5">
            <Type className="w-3.5 h-3.5" />
            <span>Editorial Info & Banner</span>
          </span>
          <Link
            href={`/dashboard/events/${event.id}/form-builder`}
            className="px-3 py-1.5 rounded-xl liquid-pill text-slate-700 hover:text-[#17449A] inline-flex items-center gap-1.5"
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Custom Form Builder</span>
          </Link>
          <Link
            href={`/dashboard/events/${event.id}/registrations`}
            className="px-3 py-1.5 rounded-xl liquid-pill text-slate-700 hover:text-[#17449A] inline-flex items-center gap-1.5"
          >
            <Users className="w-3.5 h-3.5 text-[#17449A]" />
            <span>Data Peserta ({event.registrationsCount})</span>
          </Link>
          <Link
            href={`/dashboard/events/${event.id}/checkin`}
            className="px-3 py-1.5 rounded-xl liquid-pill text-slate-700 hover:text-[#17449A] inline-flex items-center gap-1.5"
          >
            <QrCode className="w-3.5 h-3.5 text-[#17449A]" />
            <span>Scanner Hari-H</span>
          </Link>
          <Link
            href={`/dashboard/events/${event.id}/doorprize`}
            className="px-3 py-1.5 rounded-xl liquid-pill text-slate-700 hover:text-[#17449A] inline-flex items-center gap-1.5"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Spin Wheel ({event.prizesCount})</span>
          </Link>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-rose-500" />
          <span>{error}</span>
        </div>
      )}

      {/* Main Split Workspace: Editor (Left) + Live Preview (Right) */}
      <form
        onSubmit={handleSave}
        className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
      >
        {/* LEFT COLUMN: EDITORIAL FORM */}
        <div className="lg:col-span-7 space-y-5">
          {/* 1. Banner / Poster Card */}
          <div className="p-5 sm:p-6 rounded-3xl liquid-glass space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <FileImage className="w-4 h-4 text-[#17449A]" />
                  <span>1. Banner / Poster Event</span>
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Ganti atau hapus banner kapan saja tanpa mengubah link event{" "}
                  <code className="font-mono text-[#17449A]">/e/{event.slug}</code>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUseUrlFallback(!useUrlFallback)}
                className="text-[11px] font-bold text-[#17449A] hover:underline cursor-pointer"
              >
                {useUrlFallback
                  ? "← Upload File Komputer"
                  : "Pakai Link URL Gambar"}
              </button>
            </div>

            {useUrlFallback ? (
              <div className="space-y-2">
                <input
                  type="url"
                  value={posterUrl}
                  onChange={(e) => {
                    setPosterUrl(e.target.value);
                    setPosterPreview(e.target.value || null);
                  }}
                  placeholder="https://contoh.com/banner-event.jpg"
                  className="w-full px-4 py-2.5 rounded-xl liquid-input text-slate-900 placeholder-slate-400 font-mono text-xs"
                />
                {posterUrl && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleRemoveBanner}
                      className="text-xs font-bold text-rose-600 hover:underline cursor-pointer"
                    >
                      Hapus Banner
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div>
                <input
                  type="file"
                  ref={fileInputRef}
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      handleFileChange(e.target.files[0]);
                    }
                  }}
                />

                {!posterPreview && !posterUrl ? (
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={(e) => {
                      e.preventDefault();
                      setIsDragging(false);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDragging(false);
                      if (e.dataTransfer.files?.[0]) {
                        handleFileChange(e.dataTransfer.files[0]);
                      }
                    }}
                    onClick={() => fileInputRef.current?.click()}
                    className={`border-2 border-dashed rounded-2xl p-6 flex flex-col items-center justify-center text-center cursor-pointer transition-all ${
                      isDragging
                        ? "border-[#17449A] bg-blue-50/70"
                        : "border-slate-300 hover:border-[#17449A] bg-white/70"
                    }`}
                  >
                    <div className="w-11 h-11 rounded-2xl bg-[#17449A]/10 flex items-center justify-center text-[#17449A] mb-2">
                      <UploadCloud className="w-5 h-5" />
                    </div>
                    <div className="text-xs font-bold text-slate-900">
                      Klik untuk upload banner baru atau seret ke sini
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      PNG, JPG, WebP, GIF • Maksimal 4MB
                    </p>
                  </div>
                ) : (
                  <div className="relative rounded-2xl overflow-hidden border border-slate-200 bg-slate-50 p-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={posterPreview || posterUrl}
                      alt="Banner Event"
                      className="w-auto max-w-full max-h-60 object-contain mx-auto rounded-xl block"
                    />
                    {uploadingPoster && (
                      <div className="absolute inset-0 bg-white/80 backdrop-blur-xs flex flex-col items-center justify-center gap-2 z-10">
                        <Loader2 className="w-6 h-6 text-[#17449A] animate-spin" />
                        <span className="text-xs font-bold text-slate-800">
                          Mengunggah banner...
                        </span>
                      </div>
                    )}
                    <div className="flex flex-wrap items-center justify-end gap-2 mt-2.5 pt-2 border-t border-slate-200/80">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={uploadingPoster}
                        className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-xs font-bold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5 text-[#17449A]" />
                        <span>Ganti Banner</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleRemoveBanner}
                        disabled={uploadingPoster}
                        className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-xs font-bold text-rose-700 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Hapus Banner</span>
                      </button>
                    </div>
                  </div>
                )}

                {uploadError && (
                  <div className="mt-2 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{uploadError}</span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 2. Adjustable Title, Optional Subtitle & Description */}
          <div className="p-5 sm:p-6 rounded-3xl liquid-glass space-y-4">
            <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <Type className="w-4 h-4 text-[#17449A]" />
              <span>2. Judul, Sub-Judul (Opsional) & Deskripsi</span>
            </h2>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Judul Event (Adjustable Title) <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: Indonesia Industrial Automation Summit 2026"
                className="w-full px-4 py-2.5 rounded-xl liquid-input text-slate-900 text-sm font-bold"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  Sub-Judul / Tagline{" "}
                  <span className="text-slate-400 font-medium">(Opsional)</span>
                </label>
                {subtitle && (
                  <button
                    type="button"
                    onClick={() => setSubtitle("")}
                    className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                  >
                    Kosongkan Subtitle
                  </button>
                )}
              </div>
              <input
                type="text"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder="Contoh: Strengthening Cyber Resilience & Smart Manufacturing Ecosystem"
                className="w-full px-4 py-2.5 rounded-xl liquid-input text-slate-900 placeholder-slate-400 text-sm"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Tampil tepat di bawah judul utama pada halaman pendaftaran. Kosongkan jika tidak diperlukan.
              </p>
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <AlignLeft className="w-3.5 h-3.5 text-[#17449A]" />
                  <span>Deskripsi Editorial Event</span>
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => insertDescriptionSnippet("\n• ")}
                    className="px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-bold text-slate-700 cursor-pointer"
                  >
                    + Poin (•)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      insertDescriptionSnippet(
                        "\n\n📌 Rundown Singkat:\n• 08.00 - 09.00: Registrasi & Coffee Break\n• 09.00 - 12.00: Sesi Utama\n"
                      )
                    }
                    className="px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-bold text-slate-700 cursor-pointer"
                  >
                    + Template Rundown
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      insertDescriptionSnippet(
                        "\n\n📞 Info Panitia:\n• WhatsApp: 08xx-xxxx-xxxx"
                      )
                    }
                    className="px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-bold text-slate-700 cursor-pointer"
                  >
                    + Kontak Panitia
                  </button>
                </div>
              </div>
              <textarea
                ref={descriptionRef}
                rows={6}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Tuliskan latar belakang acara, agenda pembicara, dresscode, atau fasilitas yang didapatkan peserta..."
                className="w-full px-4 py-3 rounded-xl liquid-input text-slate-900 placeholder-slate-400 text-xs sm:text-sm leading-relaxed"
              />
            </div>
          </div>

          {/* 3. Jam, Tanggal & Lokasi Fleksibel */}
          <div className="p-5 sm:p-6 rounded-3xl liquid-glass space-y-4">
            <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#17449A]" />
              <span>3. Jam, Tanggal & Lokasi Pelaksanaan</span>
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Tanggal & Jam Mulai (WIB) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="datetime-local"
                  required
                  value={startsAt}
                  onChange={(e) => setStartsAt(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl liquid-input text-slate-900 text-xs sm:text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Tanggal & Jam Selesai (Opsional)
                </label>
                <input
                  type="datetime-local"
                  value={endsAt}
                  onChange={(e) => setEndsAt(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl liquid-input text-slate-900 text-xs sm:text-sm"
                />
              </div>
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <label className="text-xs font-bold text-slate-700">
                  Teks Tampilan Jam Fleksibel{" "}
                  <span className="text-slate-400 font-medium">(Opsional)</span>
                </label>
                {timeLabel && (
                  <button
                    type="button"
                    onClick={() => setTimeLabel("")}
                    className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                  >
                    Pakai Jam Otomatis
                  </button>
                )}
              </div>
              <input
                type="text"
                value={timeLabel}
                onChange={(e) => setTimeLabel(e.target.value)}
                placeholder="Kosongkan untuk otomatis, atau tulis misal: 08.00 - 17.00 WIB (Open Gate 07.30)"
                className="w-full px-4 py-2.5 rounded-xl liquid-input text-slate-900 placeholder-slate-400 text-xs sm:text-sm"
              />
              <div className="flex flex-wrap items-center gap-1.5 mt-2">
                {[
                  "08.00 - 17.00 WIB",
                  "09.00 - 16.00 WIB",
                  "08.30 WIB - Selesai",
                  "13.00 - 17.00 WIB",
                ].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setTimeLabel(preset)}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-[#17449A]/10 hover:text-[#17449A] text-[11px] font-semibold text-slate-600 cursor-pointer transition-colors"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200/70 space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Nama Lokasi / Venue Acara
                </label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Contoh: Ballroom Hotel Grand Sahid Jaya, Jakarta"
                  className="w-full px-4 py-2.5 rounded-xl liquid-input text-slate-900 placeholder-slate-400 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Link Lokasi / Google Maps / Zoom{" "}
                  <span className="text-slate-400 font-medium">(Opsional)</span>
                </label>
                <input
                  type="url"
                  value={locationUrl}
                  onChange={(e) => setLocationUrl(e.target.value)}
                  placeholder="https://maps.app.goo.gl/... atau https://zoom.us/j/..."
                  className="w-full px-4 py-2.5 rounded-xl liquid-input text-slate-900 placeholder-slate-400 font-mono text-xs"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Jika diisi, peserta bisa langsung klik tombol &ldquo;Buka Peta / Link Lokasi&rdquo; di halaman pendaftaran.
                </p>
              </div>
            </div>
          </div>

          {/* 4. Pengaturan Link Publik Event */}
          <div className="p-5 sm:p-6 rounded-3xl liquid-glass space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <Link2 className="w-4 h-4 text-[#17449A]" />
                <span>4. Pengaturan Link Publik Event</span>
              </h2>
              <button
                type="button"
                onClick={() => setUnlockSlug(!unlockSlug)}
                className={`px-3 py-1 rounded-xl text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  unlockSlug
                    ? "bg-amber-100 text-amber-800 border border-amber-200"
                    : "liquid-pill text-slate-700 hover:text-[#17449A]"
                }`}
              >
                {unlockSlug ? (
                  <>
                    <Unlock className="w-3 h-3" />
                    <span>Mode Edit Link Aktif</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-3 h-3" />
                    <span>Ubah Slug Link</span>
                  </>
                )}
              </button>
            </div>

            <div className="flex items-center">
              <span className="px-3.5 py-2.5 rounded-l-xl bg-slate-100 border border-r-0 border-slate-300/80 text-xs font-bold text-slate-600 select-none">
                {origin.replace(/^https?:\/\//, "")}/e/
              </span>
              <input
                type="text"
                required
                readOnly={!unlockSlug}
                value={slug}
                onChange={(e) =>
                  setSlug(
                    e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, "-")
                  )
                }
                className={`w-full px-3.5 py-2.5 rounded-r-xl text-sm font-mono border border-slate-300/80 focus:outline-none ${
                  unlockSlug
                    ? "bg-white text-slate-900 focus:border-[#17449A]"
                    : "bg-slate-50 text-slate-600 cursor-not-allowed"
                }`}
              />
            </div>

            {cleanSlug !== event.slug ? (
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[11px] flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                <span>
                  Link akan berubah dari <strong>/e/{event.slug}</strong> menjadi{" "}
                  <strong>/e/{cleanSlug}</strong> setelah disimpan. Data peserta yang sudah terdaftar tetap aman.
                </span>
              </div>
            ) : (
              <p className="text-[11px] text-slate-500">
                Link tetap aman dan tidak berubah selama slug di atas tidak diganti.
              </p>
            )}
          </div>

          {/* 5. Kuota, Status & RSVP */}
          <div className="p-5 sm:p-6 rounded-3xl liquid-glass space-y-4">
            <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <Users className="w-4 h-4 text-[#17449A]" />
              <span>5. Kuota, Status & Mode RSVP</span>
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Kuota Total Peserta <span className="text-rose-500">*</span>
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={quota}
                  onChange={(e) => setQuota(Number(e.target.value))}
                  className="w-full px-4 py-2.5 rounded-xl liquid-input text-slate-900 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Kuota VIP (0 = Tanpa VIP)
                </label>
                <input
                  type="number"
                  min={0}
                  value={vipQuota}
                  onChange={(e) => setVipQuota(Number(e.target.value))}
                  className="w-full px-4 py-2.5 rounded-xl liquid-input text-slate-900 text-sm"
                />
              </div>
              <label className="sm:col-span-2 flex items-start gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-950">
                <input type="checkbox" checked={autoCapacity} onChange={e => setAutoCapacity(e.target.checked)} className="mt-1 accent-blue-800" />
                <span><strong>Tambah kuota otomatis dari form publik</strong>
                  <span className="block text-xs mt-1">Saat penuh, setiap pendaftaran baru menambah satu kursi di kategori yang dipilih, termasuk VIP jika tersedia. Aktifkan hanya jika kapasitas tempat fleksibel. Tambah manual dan impor admin selalu otomatis.</span>
                </span>
              </label>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Status Event
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl liquid-input text-slate-900 text-sm font-semibold"
                >
                  <option value="OPEN">OPEN (Pendaftaran Dibuka)</option>
                  <option value="CLOSED">CLOSED (Pendaftaran Ditutup)</option>
                  <option value="DRAFT">DRAFT (Disembunyikan)</option>
                  <option value="COMPLETED">COMPLETED (Selesai)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Mode Persetujuan (RSVP)
                </label>
                <select
                  value={rsvpMode}
                  onChange={(e) => setRsvpMode(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl liquid-input text-slate-900 text-sm font-semibold"
                >
                  <option value="MANUAL">Manual Approval (Review Admin)</option>
                  <option value="AUTO">Auto-Send (QR Langsung Terbit)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Bottom Save CTA */}
          <div className="flex items-center justify-end gap-3 pt-2">
            <Link
              href="/dashboard"
              className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-700 liquid-pill"
            >
              Kembali
            </Link>
            <button
              type="submit"
              disabled={saving || uploadingPoster}
              className="px-6 py-3 rounded-xl text-xs sm:text-sm font-bold text-white bg-[#17449A] hover:bg-[#12367B] shadow-lg shadow-[#17449A]/25 inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>{saving ? "Menyimpan..." : "Simpan Semua Perubahan"}</span>
            </button>
          </div>
        </div>

        {/* RIGHT COLUMN: LIVE EDITORIAL PREVIEW */}
        <div className="lg:col-span-5 lg:sticky lg:top-20 space-y-3">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-extrabold uppercase tracking-wider text-[#17449A] flex items-center gap-1.5">
              <Eye className="w-4 h-4" />
              <span>Pratinjau Langsung Halaman Publik</span>
            </span>
            <span className="text-[11px] font-mono text-slate-500 truncate max-w-[180px]">
              /e/{activePublicSlug}
            </span>
          </div>

          <div className="p-4 sm:p-5 rounded-3xl liquid-glass border border-slate-200/90 space-y-4 shadow-md">
            {/* Preview Banner */}
            {posterPreview || posterUrl ? (
              <div className="w-fit max-w-full mx-auto rounded-2xl bg-white p-1.5 border border-slate-200/80 shadow-xs">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={posterPreview || posterUrl}
                  alt={title || "Preview Banner"}
                  className="w-auto max-w-full max-h-56 object-contain block rounded-xl"
                />
              </div>
            ) : (
              <div className="rounded-2xl h-32 bg-slate-100 border border-dashed border-slate-300 flex flex-col items-center justify-center text-slate-400">
                <Ticket className="w-7 h-7 mb-1 opacity-50 text-[#17449A]" />
                <span className="text-[11px] font-medium">
                  Tanpa Banner (Menggunakan Header Teks)
                </span>
              </div>
            )}

            {/* Preview Status & Title & Subtitle */}
            <div className="space-y-2 pb-3 border-b border-slate-200/80">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                    status === "OPEN"
                      ? "bg-[#17449A] text-white"
                      : "bg-slate-200 text-slate-700"
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      status === "OPEN" ? "bg-emerald-300" : "bg-slate-500"
                    }`}
                  />
                  {status === "OPEN"
                    ? "Pendaftaran Terbuka"
                    : status === "DRAFT"
                    ? "Draft"
                    : "Pendaftaran Ditutup"}
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-700">
                  <Users className="w-3 h-3 text-[#17449A]" />
                  <span>
                    {autoCapacity ? "Kuota fleksibel" : Math.max(0, quota - event.registrationsCount) + " kursi tersisa"}
                  </span>
                </span>
                {vipQuota > 0 && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                    <Crown className="w-3 h-3" />
                    <span>VIP: {vipQuota}</span>
                  </span>
                )}
              </div>

              <h3 className="text-lg font-extrabold text-slate-900 leading-snug break-words">
                {title || "Judul Event Anda"}
              </h3>

              {subtitle.trim() && (
                <p className="text-xs sm:text-sm font-semibold text-[#17449A]/90 leading-snug break-words">
                  {subtitle}
                </p>
              )}
            </div>

            {/* Preview Schedule & Location */}
            <div className="grid grid-cols-1 gap-2.5">
              <div className="flex items-start gap-2.5 p-3 rounded-2xl liquid-card">
                <div className="w-8 h-8 rounded-xl bg-[#17449A]/10 flex items-center justify-center text-[#17449A] shrink-0">
                  <Calendar className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] text-slate-500 font-semibold">
                    Waktu Acara
                  </div>
                  <div className="text-xs font-bold text-slate-900 mt-0.5">
                    {schedulePreview.dateText}
                  </div>
                  <div className="text-[11px] font-semibold text-[#17449A] mt-0.5">
                    {schedulePreview.timeText}
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-2.5 p-3 rounded-2xl liquid-card">
                <div className="w-8 h-8 rounded-xl bg-slate-100 flex items-center justify-center text-slate-800 shrink-0">
                  <MapPin className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] text-slate-500 font-semibold">
                    Lokasi / Venue
                  </div>
                  <div className="text-xs font-bold text-slate-900 mt-0.5 break-words">
                    {location.trim() || "Akan diumumkan"}
                  </div>
                  {locationUrl.trim() && (
                    <span className="inline-flex items-center gap-1 mt-1 text-[11px] font-bold text-[#17449A]">
                      <span>Buka Peta / Link Lokasi</span>
                      <ExternalLink className="w-3 h-3" />
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Preview Description */}
            {description.trim() && (
              <div className="pt-3 border-t border-slate-200/80">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#17449A] mb-1.5">
                  Tentang Event
                </div>
                <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line break-words max-h-48 overflow-y-auto">
                  {description}
                </p>
              </div>
            )}
          </div>
        </div>
      </form>

      <EventQrModal
        isOpen={showQrModal}
        onClose={() => setShowQrModal(false)}
        slug={activePublicSlug}
        eventTitle={title || event.title}
      />
    </div>
  );
}
