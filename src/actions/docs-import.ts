"use server";
import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdminAuth } from "./auth";
import { plan, ImportError } from "@/lib/docs-import";
import { readSource, type Source } from "@/lib/docs-source";

export async function importDocs(
  eventId: string,
  source: Source,
  details: boolean,
  people: boolean,
  confirm?: string,
) {
  await requireAdminAuth();
  try {
    if (
      typeof eventId !== "string" ||
      typeof details !== "boolean" ||
      typeof people !== "boolean" ||
      (!details && !people)
    )
      throw new ImportError("Pilih event dan jenis data.");
    const lines = await readSource(source);
    if (lines.length > 1200 || JSON.stringify(lines).length > 400000)
      throw new ImportError(
        "Dokumen terlalu besar. Pisahkan menjadi beberapa bagian.",
      );
    const result = await prisma.$transaction(
      async (tx) => {
        if (confirm)
          await tx.$queryRaw`SELECT id FROM "Event" WHERE id=${eventId} FOR UPDATE`;
        const event = await tx.event.findUnique({ where: { id: eventId } });
        if (!event) throw new ImportError("Event tidak ditemukan.");
        const existing = people
          ? await tx.registration.findMany({
              where: { eventId },
              select: { email: true, isVip: true, status: true },
            })
          : [];
        const { patch, changes, rows, warnings } = plan(
          lines,
          event,
          existing,
          details,
          people,
        );
        const digest = createHash("sha256")
          .update(
            JSON.stringify([
              eventId,
              event.updatedAt,
              details,
              people,
              lines,
              changes,
              rows,
              warnings,
            ]),
          )
          .digest("hex");
        if (!confirm)
          return {
            kind: "preview" as const,
            digest,
            changes,
            rows,
            warnings,
            fields: JSON.parse(event.formSchema || "[]") as {
              id: string;
              label: string;
            }[],
          };
        if (confirm !== digest)
          throw new ImportError(
            "Data berubah. Buat pratinjau baru sebelum menyimpan.",
          );
        if (!rows.length && !changes.length)
          throw new ImportError("Tidak ada perubahan.");
        if (changes.length)
          await tx.event.update({ where: { id: eventId }, data: patch });
        if (rows.length)
          await tx.registration.createMany({
            data: rows.map((r) => ({ ...r, eventId, status: "PENDING" })),
          });
        return {
          kind: "saved" as const,
          count: rows.length,
          fields: changes.length,
          slug: event.slug,
        };
      },
      { timeout: 15000 },
    );
    if (result.kind === "saved") {
      revalidatePath("/dashboard");
      revalidatePath("/dashboard/events/" + eventId + "/registrations");
      revalidatePath("/dashboard/events/" + eventId + "/edit");
      revalidatePath("/e/" + result.slug);
    }
    return result;
  } catch (e) {
    return {
      kind: "error" as const,
      message:
        e instanceof ImportError
          ? e.message
          : "Impor tidak selesai. Periksa akses Google Docs dan koneksi, lalu buat pratinjau ulang.",
    };
  }
}
