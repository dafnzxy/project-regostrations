"use server";

import { revalidatePath } from "next/cache";
import { lockEvent, reserve } from "@/lib/event-capacity";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { sendRsvpEmail } from "@/lib/email";
import { sendWhatsAppTicketViaFonnte } from "@/lib/whatsapp";
import { requireAdminAuth } from "./auth";
import { FormField } from "@/types";

// Anti-spam per-IP rate limiting for public registration endpoint
const registrationRateLimit = new Map<
  string,
  { count: number; windowResetAt: number }
>();
const REG_MAX_PER_WINDOW = 10;
const REG_WINDOW_MS = 5 * 60 * 1000; // 5 minutes

function validateEmail(email: string): boolean {
  const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  return emailRegex.test(email.trim());
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function registerParticipant(
  slug: string,
  data: {
    name: string;
    email: string;
    phone?: string;
    answers?: Record<string, any>;
    honeypot?: string;
    isVip?: boolean;
  }
) {
  // 1. Anti-spam honeypot
  if (data.honeypot) {
    return { success: false, message: "Aktivitas bot terdeteksi." };
  }

  // 2. Per-IP Rate Limiting
  const headerStore = await headers();
  const clientIp =
    headerStore.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    headerStore.get("x-real-ip") ||
    "local-client";
  const now = Date.now();
  const rateEntry = registrationRateLimit.get(clientIp);
  if (rateEntry && rateEntry.windowResetAt > now) {
    if (rateEntry.count >= REG_MAX_PER_WINDOW) {
      return {
        success: false,
        message:
          "Terlalu banyak permintaan pendaftaran dari jaringan Anda. Silakan tunggu beberapa menit lalu coba kembali.",
      };
    }
    rateEntry.count += 1;
  } else {
    registrationRateLimit.set(clientIp, {
      count: 1,
      windowResetAt: now + REG_WINDOW_MS,
    });
  }

  // 3. Strict Input Validation & Sanitization
  const cleanName = (data.name || "").trim();
  const cleanEmail = (data.email || "").toLowerCase().trim();
  const cleanPhone = data.phone ? data.phone.trim() : null;

  if (cleanName.length < 2 || cleanName.length > 150) {
    return {
      success: false,
      message: "Nama lengkap wajib diisi (minimal 2 hingga 150 karakter).",
    };
  }

  const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  if (!emailRegex.test(cleanEmail) || cleanEmail.length > 200) {
    return {
      success: false,
      message: "Format alamat email tidak valid.",
    };
  }

  if (cleanPhone && cleanPhone.length > 30) {
    return {
      success: false,
      message: "Nomor telepon terlalu panjang (maksimal 30 karakter).",
    };
  }

  const serializedAnswers = JSON.stringify(data.answers || {});
  if (serializedAnswers.length > 10000) {
    return {
      success: false,
      message: "Data jawaban formulir melebihi batas ukuran yang diizinkan.",
    };
  }

  const result = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "Event" WHERE slug = ${slug} FOR UPDATE`;
    const event = await tx.event.findUnique({ where: { slug } });
    if (!event) {
      return { success: false, message: "Event tidak ditemukan." };
    }

    if (event.status !== "OPEN") {
      return {
        success: false,
        message: "Pendaftaran untuk event ini sedang ditutup atau belum dibuka.",
      };
    }

    if (event.registrationDeadline && new Date() > new Date(event.registrationDeadline)) {
      return {
        success: false,
        message: "Batas waktu pendaftaran untuk event ini telah berakhir.",
      };
    }

    const isVipRegistration = data.isVip === true;
    if (isVipRegistration && event.vipQuota <= 0)
      return { success: false, message: "Event ini tidak memiliki kuota VIP." };

    // 4. Server-side validation of required custom fields from formSchema
    try {
      const schemaFields: FormField[] = JSON.parse(event.formSchema || "[]");
      const answersObj = data.answers || {};
      for (const field of schemaFields) {
        if (field.required) {
          const val = answersObj[field.id];
          const isEmpty =
            val === undefined ||
            val === null ||
            (typeof val === "string" && val.trim() === "") ||
            (Array.isArray(val) && val.length === 0);
          if (isEmpty) {
            return {
              success: false,
              message: `Kolom "${field.label}" wajib diisi.`,
            };
          }
        }
      }
    } catch {
      // Ignore malformed schema JSON
    }

    // Check duplicate email
    const existing = await tx.registration.findFirst({
      where: {
        eventId: event.id,
        email: {
          equals: cleanEmail,
          mode: "insensitive",
        },
      },
    });

    if (existing) {
      return {
        success: false,
        message: "Email ini sudah terdaftar pada event ini. Silakan periksa kotak masuk email Anda.",
      };
    }

    const isAutoSend = event.rsvpMode === "AUTO";
    const initialStatus = isAutoSend ? "APPROVED" : "PENDING";

    if (!(await reserve(tx, event, isVipRegistration, false))) {
      return { success: false, message: isVipRegistration ? "Kuota VIP penuh." : "Kuota reguler penuh." };
    }
    const registration = await tx.registration.create({
      data: {
        eventId: event.id,
        name: cleanName,
        email: cleanEmail,
        phone: cleanPhone,
        answers: serializedAnswers,
        status: initialStatus,
        isVip: isVipRegistration,
        approvedBy: isAutoSend ? "SYSTEM_AUTO_SEND" : null,
        approvedAt: isAutoSend ? new Date() : null,
      },
    });

    return { event, registration, isAutoSend, initialStatus, isVipRegistration };
  });
  if (!result.registration) return { success: false, message: result.message };
  const { event, registration, isAutoSend, initialStatus, isVipRegistration } = result;

  // If auto-send is active, send RSVP email immediately
  let emailAccepted = false;
  if (isAutoSend) {
    const mail = await sendRsvpEmail({
      registrationId: registration.id,
      recipientEmail: registration.email,
      recipientName: registration.name,
      eventTitle: event.title,
      eventLocation: event.location,
      eventStartsAt: event.startsAt,
      qrToken: registration.qrToken,
      customSubject: event.emailSubject,
      customBody: event.emailBody,
      senderName: event.title,
    }).catch(() => ({success:false}));
    emailAccepted = mail.success;

  }

  revalidatePath(`/e/${slug}`);
  revalidatePath("/dashboard");
  revalidatePath(`/dashboard/events/${event.id}`);
  revalidatePath(`/dashboard/events/${event.id}/registrations`);
  revalidatePath(`/dashboard/events/${event.id}/checkin`);
  revalidatePath(`/dashboard/events/${event.id}/doorprize`);
  return {
    success: true,
    registrationId: registration.id,
    emailAccepted,
    qrToken: initialStatus === "APPROVED" ? registration.qrToken : null,
    status: initialStatus,
    isVip: isVipRegistration,
  };
}

export async function getEventRegistrations(
  eventId: string,
  options?: {
    search?: string;
    status?: string;
  }
) {
  await requireAdminAuth();

  const where: any = { eventId };

  if (options?.status && options.status !== "ALL") {
    where.status = options.status;
  }

  if (options?.search) {
    const s = options.search.trim();
    where.OR = [
      { name: { contains: s, mode: "insensitive" } },
      { email: { contains: s, mode: "insensitive" } },
      { phone: { contains: s } },
    ];
  }

  return await prisma.registration.findMany({
    where,
    orderBy: { createdAt: "desc" },
    include: {
      emailLogs: {
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
  });
}


export async function approveRegistration(
  id: string,
  adminName: string = "Admin",
  templateOverride?: { subject?: string; body?: string }
) {
  await requireAdminAuth();

  const reg = await prisma.registration.findUnique({
    where: { id },
    include: { event: true },
  });

  if (!reg) throw new Error("Pendaftar tidak ditemukan");

  if (!validateEmail(reg.email)) {
    throw new Error(`Format email tidak valid: ${reg.email}`);
  }

  const updated = await activate(id, {
      status: "APPROVED",
      approvedBy: adminName,
      approvedAt: new Date(),
  });

  // Send RSVP email with QR code
  const emailResult = await sendRsvpEmail({
    registrationId: reg.id,
    recipientEmail: reg.email,
    recipientName: reg.name,
    eventTitle: reg.event.title,
    eventLocation: reg.event.location,
    eventStartsAt: reg.event.startsAt,
    qrToken: reg.qrToken,
    customSubject: templateOverride?.subject || reg.event.emailSubject,
    customBody: templateOverride?.body || reg.event.emailBody,
    senderName: reg.event.title,
  });

  revalidatePath("/dashboard");
  revalidatePath(`/dashboard/events/${reg.eventId}/registrations`);
  revalidatePath(`/dashboard/events/${reg.eventId}/checkin`);
  revalidatePath(`/dashboard/events/${reg.eventId}/doorprize`);
  revalidatePath(`/ticket/${reg.qrToken}`);
  return { registration: updated, emailResult };
}


export async function bulkApproveRegistrations(
  ids: string[],
  adminName: string = "Admin",
  templateOverride?: { subject?: string; body?: string }
) {
  await requireAdminAuth();

  const results: { id: string; success: boolean; error?: string }[] = [];

  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    try {
      const result = await approveRegistration(id, adminName, templateOverride);
      results.push({ id, success: result.emailResult.success, error: result.emailResult.error });
      if (!result.emailResult.success) break;

      if (i < ids.length - 1) {
        console.log(`[BULK APPROVE] Waiting 8s before next email... (${i + 1}/${ids.length})`);
        await sleep(8000);
      }
    } catch (e: any) {
      console.error(`Failed to approve ${id}:`, e);
      results.push({ id, success: false, error: e?.message || "Unknown error" });
    }
  }

  revalidatePath("/dashboard");
  return { success: results.length === ids.length && results.every(r => r.success), count: results.filter(r => r.success).length, results };
}

export async function rejectRegistration(id: string) {
  await requireAdminAuth();

  const reg = await prisma.registration.update({
    where: { id },
    data: { status: "REJECTED" },
  });
  revalidatePath("/dashboard");
  revalidatePath(`/dashboard/events/${reg.eventId}/registrations`);
  revalidatePath(`/dashboard/events/${reg.eventId}/checkin`);
  revalidatePath(`/dashboard/events/${reg.eventId}/doorprize`);
  revalidatePath(`/ticket/${reg.qrToken}`);
  return reg;
}

export async function deleteRegistration(id: string) {
  await requireAdminAuth();

  const reg = await prisma.registration.delete({
    where: { id },
  });
  revalidatePath("/dashboard");
  revalidatePath(`/dashboard/events/${reg.eventId}/registrations`);
  revalidatePath(`/dashboard/events/${reg.eventId}/checkin`);
  revalidatePath(`/dashboard/events/${reg.eventId}/doorprize`);
  return reg;
}

export async function resendRsvpEmail(
  id: string,
  templateOverride?: { subject?: string; body?: string },
  failedLogId?: string
) {
  await requireAdminAuth();

  const reg = await prisma.registration.findUnique({
    where: { id },
    include: { event: true },
  });

  if (!reg) throw new Error("Peserta tidak ditemukan");

  const res = await sendRsvpEmail({
    resend:true,
    failedLogId,
    registrationId: reg.id,
    recipientEmail: reg.email,
    recipientName: reg.name,
    eventTitle: reg.event.title,
    eventLocation: reg.event.location,
    eventStartsAt: reg.event.startsAt,
    qrToken: reg.qrToken,
    customSubject: templateOverride?.subject || reg.event.emailSubject,
    customBody: templateOverride?.body || reg.event.emailBody,
    senderName: reg.event.title,
  });

  revalidatePath(`/dashboard/events/${reg.eventId}/registrations`);
  return res;
}

export async function sendWhatsAppTicket(
  id: string,
  templateOverride?: { body?: string }
) {
  await requireAdminAuth();

  const reg = await prisma.registration.findUnique({
    where: { id },
    include: { event: true },
  });

  if (!reg) throw new Error("Peserta tidak ditemukan");
  if (!reg.phone) throw new Error("Nomor WhatsApp peserta tidak tersedia.");

  const res = await sendWhatsAppTicketViaFonnte({
    recipientPhone: reg.phone,
    recipientName: reg.name,
    eventTitle: reg.event.title,
    eventLocation: reg.event.location,
    eventStartsAt: reg.event.startsAt,
    qrToken: reg.qrToken,
    customBody: templateOverride?.body || reg.event.emailBody,
  });

  revalidatePath(`/dashboard/events/${reg.eventId}/registrations`);
  return res;
}

function cleanScannedToken(input: string): string {
  if (!input) return "";
  let clean = input.trim();

  // Strip wrapping quotes
  if (
    (clean.startsWith('"') && clean.endsWith('"')) ||
    (clean.startsWith("'") && clean.endsWith("'"))
  ) {
    clean = clean.slice(1, -1).trim();
  }

  // Extract token from full ticket URLs like https://yorindoregistration.id/ticket/UUID
  if (clean.includes("/ticket/")) {
    const afterTicket = clean.split("/ticket/")[1] || "";
    clean = afterTicket.split("?")[0].split("#")[0].replace(/\/+$/, "").trim();
  }

  // Extract from query string if present
  if (clean.includes("?")) {
    try {
      const url = new URL(clean.startsWith("http") ? clean : `https://dummy.local/${clean}`);
      const qToken =
        url.searchParams.get("token") ||
        url.searchParams.get("t") ||
        url.searchParams.get("qr");
      if (qToken) {
        clean = qToken.trim();
      }
    } catch {
      // keep clean as is
    }
  }

  // Strip trailing slashes or hash
  clean = clean.replace(/\/+$/, "").trim();

  return clean;
}

export async function validateAndCheckIn(eventId: string, rawQrInput: string) {
  await requireAdminAuth();

  const originalInput = (rawQrInput || "").trim();
  if (!originalInput) {
    return {
      success: false,
      code: "UNRECOGNIZED_QR",
      scannedText: "",
      message: "Tidak ada data QR Code yang terbaca.",
    };
  }

  const cleanedToken = cleanScannedToken(originalInput);

  // 1. Search in current event by qrToken, id, email, or phone
  let reg = await prisma.registration.findFirst({
    where: {
      eventId,
      OR: [
        { qrToken: cleanedToken },
        { qrToken: originalInput },
        { id: cleanedToken },
        { email: { equals: cleanedToken, mode: "insensitive" } },
      ],
    },
    include: {
      event: true,
    },
  });

  // 2. If not found in current event, check if it belongs to another event
  if (!reg) {
    const otherEvent = await prisma.registration.findFirst({
      where: {
        OR: [
          { qrToken: cleanedToken },
          { qrToken: originalInput },
          { id: cleanedToken },
        ],
      },
      include: { event: true },
    });

    if (otherEvent) {
      return {
        success: false,
        code: "WRONG_EVENT",
        scannedText: originalInput,
        otherEventTitle: otherEvent.event.title,
        message: `Tiket terdeteksi milik event lain: "${otherEvent.event.title}" (Peserta: ${otherEvent.name})`,
        registration: otherEvent,
      };
    }

    // Completely unrecognized QR
    return {
      success: false,
      code: "UNRECOGNIZED_QR",
      scannedText: originalInput,
      message: `QR Code tidak dikenali oleh sistem (Bukan tiket resmi atau format tidak terdaftar di database).`,
    };
  }

  if (reg.status === "CHECKED_IN") {
    return {
      success: false,
      code: "ALREADY_CHECKED_IN",
      scannedText: originalInput,
      message: `Peserta telah melakukan check-in pada ${new Intl.DateTimeFormat("id-ID", {
        timeStyle: "medium",
        dateStyle: "short",
      }).format(reg.checkedInAt || new Date())}`,
      registration: reg,
    };
  }

  if (reg.status === "REJECTED") {
    return {
      success: false,
      code: "REJECTED",
      scannedText: originalInput,
      message: "Pendaftaran peserta ini berstatus DITOLAK.",
      registration: reg,
    };
  }

  if (reg.status === "PENDING") {
    return {
      success: false,
      code: "PENDING",
      scannedText: originalInput,
      message: "Pendaftaran peserta ini masih PENDING (belum disetujui oleh admin).",
      registration: reg,
    };
  }

  // Update to CHECKED_IN
  const updated = await prisma.registration.update({
    where: { id: reg.id },
    data: {
      status: "CHECKED_IN",
      checkedInAt: new Date(),
    },
  });

  revalidatePath("/dashboard");
  revalidatePath(`/dashboard/events/${eventId}/checkin`);
  revalidatePath(`/dashboard/events/${eventId}/registrations`);
  revalidatePath(`/dashboard/events/${eventId}/doorprize`);
  revalidatePath(`/ticket/${reg.qrToken}`);
  return {
    success: true,
    code: "SUCCESS",
    scannedText: originalInput,
    message: "Check-in BERHASIL! Selamat datang di acara.",
    registration: updated,
  };
}

export async function manualCheckInById(registrationId: string) {
  await requireAdminAuth();

  const reg = await activate(registrationId, { status: "CHECKED_IN", checkedInAt: new Date() });
  revalidatePath("/dashboard");
  revalidatePath(`/dashboard/events/${reg.eventId}/checkin`);
  revalidatePath(`/dashboard/events/${reg.eventId}/registrations`);
  revalidatePath(`/dashboard/events/${reg.eventId}/doorprize`);
  revalidatePath(`/ticket/${reg.qrToken}`);
  return reg;
}

export async function addManualAttendee(
  eventId: string,
  data: {
    name: string;
    email: string;
    phone?: string;
    answers?: Record<string, any>;
    status?: string;
    isVip?: boolean;
  }
) {
  await requireAdminAuth();

  const email = data.email.trim().toLowerCase();
  if (!data.name.trim() || !validateEmail(email)) return { error: "Periksa nama dan email peserta." };
  const reg = await prisma.$transaction(async tx => {
    const event = await lockEvent(tx, eventId);
    const duplicate = await tx.registration.findFirst({
      where: { eventId, email: { equals: email, mode: "insensitive" } },
    });
    if (duplicate) return { error: "Email sudah terdaftar di event ini. Cari peserta di semua status." };
    await reserve(tx, event, !!data.isVip, true);
    return tx.registration.create({
      data: {
        eventId,
        name: data.name.trim(),
        email,
        phone: data.phone?.trim() || null,
        answers: JSON.stringify(data.answers || {}),
        status: data.status || "APPROVED",
        isVip: data.isVip || false,
        approvedBy: "Manual Admin Input",
        approvedAt: new Date(),
      },
    });
  });
  if ("error" in reg) return reg;
  revalidatePath("/e/[slug]", "page");

  revalidatePath("/dashboard");
  revalidatePath(`/dashboard/events/${eventId}/registrations`);
  revalidatePath(`/dashboard/events/${eventId}/checkin`);
  revalidatePath(`/dashboard/events/${eventId}/doorprize`);
  return reg;
}

async function activate(id: string, data: {status: string; approvedBy?: string; approvedAt?: Date; checkedInAt?: Date}) {
  return prisma.$transaction(async tx => {
    const target = await tx.registration.findUniqueOrThrow({ where: { id }, select: { eventId: true } });
    const event = await lockEvent(tx, target.eventId);
    const current = await tx.registration.findUniqueOrThrow({ where: { id } });
    if (data.status === "APPROVED" && (current.status === "APPROVED" || current.status === "CHECKED_IN"))
      return current;
    if (current.status === "REJECTED") await reserve(tx, event, current.isVip, true);
    return tx.registration.update({ where: { id }, data });
  });
}
