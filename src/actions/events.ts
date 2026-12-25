"use server";

import { reconcileCapacity } from "@/lib/capacity.mjs";
import { autoCapacity, lockEvent, occupancy, setAutoCapacity } from "@/lib/event-capacity";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdminAuth } from "./auth";
import { EMAIL_TEMPLATE_PRESETS } from "@/lib/email-templates";
import { parseJakartaDateInput } from "@/lib/event-format";

function normalizeSlug(raw: string): string {
  return (raw || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export async function getEvents() {
  await requireAdminAuth();

  return await prisma.event.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      _count: {
        select: {
          registrations: { where: { status: { not: "REJECTED" } } },
          prizes: true,
        },
      },
    },
  });
}

export async function getEventBySlug(slug: string) {
  return await prisma.event.findUnique({
    where: { slug },
    select: {
      id: true,
      title: true,
      subtitle: true,
      slug: true,
      description: true,
      location: true,
      locationUrl: true,
      startsAt: true,
      endsAt: true,
      timeLabel: true,
      registrationDeadline: true,
      quota: true,
      vipQuota: true,
      status: true,
      posterUrl: true,
      formSchema: true,
      rsvpMode: true,
      _count: {
        select: {
          registrations: { where: { status: { not: "REJECTED" } } },
        },
      },
    },
  });
}

export async function getEventById(id: string) {
  await requireAdminAuth();

  return await prisma.event.findUnique({
    where: { id },
    include: {
      _count: {
        select: {
          registrations: { where: { status: { not: "REJECTED" } } },
          prizes: true,
        },
      },
      prizes: {
        orderBy: { order: "asc" },
      },
    },
  });
}

export async function createEvent(data: {
  title: string;
  subtitle?: string;
  slug: string;
  description?: string;
  location?: string;
  locationUrl?: string;
  startsAt: string;
  endsAt?: string;
  timeLabel?: string;
  registrationDeadline?: string;
  quota: number;
  vipQuota?: number;
  autoCapacity?: boolean;
  status: string;
  posterUrl?: string;
  rsvpMode: string;
  formSchema?: string;
}) {
  await requireAdminAuth();

  const cleanSlug = normalizeSlug(data.slug);
  if (!cleanSlug) {
    throw new Error("Slug URL event tidak boleh kosong.");
  }

  const existing = await prisma.event.findUnique({
    where: { slug: cleanSlug },
  });

  if (existing) {
    throw new Error("Slug URL sudah digunakan oleh event lain. Silakan pilih slug yang berbeda.");
  }

  const defaultSchema = JSON.stringify([
    {
      id: "company",
      label: "Nama Perusahaan / Organisasi",
      type: "text",
      placeholder: "Contoh: PT Maju Bersama",
      required: false,
      options: [],
    },
  ]);

  checkQuota(data.quota, data.vipQuota ?? 0);
  const event = await prisma.$transaction(async tx => {
    const created = await tx.event.create({
      data: {
        title: data.title.trim(),
        subtitle: data.subtitle?.trim() || null,
        slug: cleanSlug,
        description: data.description?.trim() || null,
        location: data.location?.trim() || null,
        locationUrl: data.locationUrl?.trim() || null,
        startsAt: parseJakartaDateInput(data.startsAt),
        endsAt: data.endsAt ? parseJakartaDateInput(data.endsAt) : null,
        timeLabel: data.timeLabel?.trim() || null,
        registrationDeadline: data.registrationDeadline
          ? parseJakartaDateInput(data.registrationDeadline)
          : null,
        quota: data.quota || 100,
        vipQuota: data.vipQuota || 0,
        status: data.status || "OPEN",
        posterUrl:
          data.posterUrl ||
          "https://images.unsplash.com/photo-1540575467063-178a50c2df87?auto=format&fit=crop&w=1200&q=80",
        rsvpMode: data.rsvpMode || "MANUAL",
        formSchema: data.formSchema || defaultSchema,
        emailSubject: EMAIL_TEMPLATE_PRESETS[0].subject,
        emailBody: EMAIL_TEMPLATE_PRESETS[0].body,
      },
    });
    if (data.autoCapacity === true) await setAutoCapacity(tx, created.id, true);
    return created;
  });

  revalidatePath("/dashboard");
  return event;
}

export async function updateEvent(
  id: string,
  data: {
    title?: string;
    subtitle?: string | null;
    slug?: string;
    description?: string | null;
    location?: string | null;
    locationUrl?: string | null;
    startsAt?: string;
    endsAt?: string | null;
    timeLabel?: string | null;
    quota?: number;
    vipQuota?: number;
    autoCapacity?: boolean;
    capacitySnapshot?: { quota: number; vipQuota: number; status: string; autoCapacity: boolean };
    status?: string;
    posterUrl?: string | null;
    rsvpMode?: string;
    formSchema?: string;
    emailSubject?: string;
    emailBody?: string;
  }
) {
  await requireAdminAuth();

  const currentEvent = await prisma.event.findUnique({
    where: { id },
    select: { slug: true },
  });

  if (!currentEvent) {
    throw new Error("Event tidak ditemukan.");
  }

  const updatePayload: any = {};
  if (data.title !== undefined) updatePayload.title = data.title.trim();
  if (data.subtitle !== undefined) {
    updatePayload.subtitle = data.subtitle ? data.subtitle.trim() : null;
  }
  if (data.slug !== undefined) {
    const cleanSlug = normalizeSlug(data.slug);
    if (!cleanSlug) {
      throw new Error("Slug URL event tidak boleh kosong.");
    }
    if (cleanSlug !== currentEvent.slug) {
      const conflict = await prisma.event.findFirst({
        where: {
          slug: cleanSlug,
          NOT: { id },
        },
        select: { id: true },
      });
      if (conflict) {
        throw new Error(
          `Slug URL "/e/${cleanSlug}" sudah dipakai oleh event lain. Silakan pilih slug lain.`
        );
      }
      updatePayload.slug = cleanSlug;
    }
  }
  if (data.description !== undefined) {
    updatePayload.description = data.description ? data.description.trim() : null;
  }
  if (data.location !== undefined) {
    updatePayload.location = data.location ? data.location.trim() : null;
  }
  if (data.locationUrl !== undefined) {
    updatePayload.locationUrl = data.locationUrl ? data.locationUrl.trim() : null;
  }
  if (data.startsAt !== undefined) {
    updatePayload.startsAt = parseJakartaDateInput(data.startsAt);
  }
  if (data.endsAt !== undefined) {
    updatePayload.endsAt = data.endsAt ? parseJakartaDateInput(data.endsAt) : null;
  }
  if (data.timeLabel !== undefined) {
    updatePayload.timeLabel = data.timeLabel ? data.timeLabel.trim() : null;
  }
  if (data.posterUrl !== undefined) {
    updatePayload.posterUrl = data.posterUrl ? data.posterUrl.trim() : null;
  }
  if (data.rsvpMode !== undefined) updatePayload.rsvpMode = data.rsvpMode;
  if (data.formSchema !== undefined) updatePayload.formSchema = data.formSchema;
  if (data.emailSubject !== undefined) updatePayload.emailSubject = data.emailSubject;
  if (data.emailBody !== undefined) updatePayload.emailBody = data.emailBody;

  const updated = await prisma.$transaction(async tx => {
    const current = await lockEvent(tx, id);
    const enabled = await autoCapacity(tx, id);
    const editingCapacity = data.quota !== undefined || data.vipQuota !== undefined || data.autoCapacity !== undefined;
    if (editingCapacity) {
      const used = await occupancy(tx, id);
      const decision = reconcileCapacity({ ...current, autoCapacity: enabled }, data, used);
      if (!decision.next) return { ...current, autoCapacity: enabled, capacityIssue: decision.issue };
      const next = decision.next;
      checkQuota(next.quota, next.vipQuota);
      updatePayload.quota = next.quota;
      updatePayload.vipQuota = next.vipQuota;
      updatePayload.status = next.status;
      if (next.autoCapacity !== enabled) await setAutoCapacity(tx, id, next.autoCapacity === true);
      const saved = await tx.event.update({ where: { id }, data: updatePayload });
      return { ...saved, autoCapacity: next.autoCapacity === true, capacityIssue: null };
    }
    if (data.status !== undefined) updatePayload.status = data.status;
    const saved = await tx.event.update({ where: { id }, data: updatePayload });
    return { ...saved, autoCapacity: enabled, capacityIssue: null };
  });

  if (updated.capacityIssue) return updated;
  revalidatePath("/dashboard");
  revalidatePath(`/dashboard/events/${id}`);
  revalidatePath(`/dashboard/events/${id}/edit`);
  revalidatePath(`/dashboard/events/${id}/registrations`);
  revalidatePath(`/dashboard/events/${id}/form-builder`);
  revalidatePath(`/dashboard/events/${id}/checkin`);
  revalidatePath(`/dashboard/events/${id}/doorprize`);
  revalidatePath(`/e/${currentEvent.slug}`);
  revalidatePath(`/e/${updated.slug}`);
  return updated;
}

export async function duplicateEvent(id: string) {
  await requireAdminAuth();

  const source = await prisma.event.findUnique({
    where: { id },
    include: { prizes: true },
  });

  if (!source) throw new Error("Event tidak ditemukan");

  const newSlug = `${source.slug}-copy-${Math.floor(1000 + Math.random() * 9000)}`;

  const duplicated = await prisma.event.create({
    data: {
      title: `${source.title} (Salinan)`,
      subtitle: source.subtitle,
      slug: newSlug,
      description: source.description,
      location: source.location,
      locationUrl: source.locationUrl,
      startsAt: source.startsAt,
      endsAt: source.endsAt,
      timeLabel: source.timeLabel,
      quota: source.quota,
      vipQuota: source.vipQuota,
      status: "DRAFT",
      posterUrl: source.posterUrl,
      formSchema: source.formSchema,
      rsvpMode: source.rsvpMode,
      emailSubject: source.emailSubject,
      emailBody: source.emailBody,
    },
  });

  // Duplicate prizes as well
  for (const p of source.prizes) {
    await prisma.prize.create({
      data: {
        eventId: duplicated.id,
        name: p.name,
        quantity: p.quantity,
        order: p.order,
      },
    });
  }

  revalidatePath("/dashboard");
  return duplicated;
}

export async function deleteEvent(id: string) {
  await requireAdminAuth();

  const deleted = await prisma.event.delete({
    where: { id },
  });

  revalidatePath("/dashboard");
  return deleted;
}

function checkQuota(total: number, vip: number) {
  if (!Number.isSafeInteger(total) || total < 1 || !Number.isSafeInteger(vip) || vip < 0 || vip > total)
    throw new Error("Periksa kuota total dan kuota VIP.");
}
