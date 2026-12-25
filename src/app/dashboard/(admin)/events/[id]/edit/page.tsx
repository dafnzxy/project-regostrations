import { autoCapacity } from "@/lib/event-capacity";
import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import { getEventById } from "@/actions/events";
import { EditEventClient } from "./EditEventClient";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function EditEventPage({ params }: PageProps) {
  const { id } = await params;
  const event = await getEventById(id);

  if (!event) {
    notFound();
  }

  return (
    <EditEventClient
      event={{
        id: event.id,
        title: event.title,
        subtitle: event.subtitle,
        slug: event.slug,
        description: event.description,
        location: event.location,
        locationUrl: event.locationUrl,
        startsAt: event.startsAt.toISOString(),
        endsAt: event.endsAt ? event.endsAt.toISOString() : null,
        timeLabel: event.timeLabel,
        autoCapacity: await autoCapacity(prisma, event.id),
        quota: event.quota,
        vipQuota: event.vipQuota,
        status: event.status,
        posterUrl: event.posterUrl,
        rsvpMode: event.rsvpMode,
        registrationsCount: event._count.registrations,
        prizesCount: event._count.prizes,
      }}
    />
  );
}
