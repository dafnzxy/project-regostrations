import type { Prisma } from "@prisma/client";
import { grow, seats } from "./capacity.mjs";

type DB = Prisma.TransactionClient;
type Capacity = { id: string; quota: number; vipQuota: number };

// Existing deployments do not require a schema change until the first opt-in.
async function hasTable(db: DB) {
  const [row] = await db.$queryRaw<{ present: boolean }[]>
    `SELECT to_regclass('"EventAutoCapacity"') IS NOT NULL AS present`;
  return row.present;
}

export async function autoCapacity(db: DB, id: string) {
  if (!(await hasTable(db))) return false;
  const rows = await db.$queryRaw<{ eventId: string }[]>
    `SELECT "eventId" FROM "EventAutoCapacity" WHERE "eventId" = ${id}`;
  return rows.length > 0;
}

export async function setAutoCapacity(db: DB, id: string, enabled: boolean) {
  if (!enabled) {
    if (await hasTable(db))
      await db.$executeRaw`DELETE FROM "EventAutoCapacity" WHERE "eventId" = ${id}`;
    return;
  }
  if (!(await hasTable(db))) {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(15942761)`;
    await db.$executeRaw`CREATE TABLE IF NOT EXISTS "EventAutoCapacity" (
      "eventId" TEXT PRIMARY KEY REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE
    )`;
  }
  await db.$executeRaw`INSERT INTO "EventAutoCapacity" ("eventId") VALUES (${id}) ON CONFLICT DO NOTHING`;
}

export async function lockEvent(db: DB, id: string) {
  await db.$queryRaw`SELECT id FROM "Event" WHERE id = ${id} FOR UPDATE`;
  return db.event.findUniqueOrThrow({ where: { id } });
}

export async function occupancy(db: DB, eventId: string) {
  const counts = await db.registration.groupBy({
    by: ["isVip"], where: { eventId, status: { not: "REJECTED" } }, _count: { _all: true },
  });
  const count = (vip: boolean) => counts.find(c => c.isVip === vip)?._count._all ?? 0;
  return { regular: count(false), vip: count(true) };
}

// Caller holds the event lock through insertion or reactivation.
export async function reserve(db: DB, event: Capacity, vip: boolean, admin: boolean) {
  const used = await occupancy(db, event.id);
  const free = seats(event, used.regular, used.vip);
  if (!(vip ? free.vip : free.regular) && !admin && !(await autoCapacity(db, event.id))) return false;
  const next = grow(event, used.regular + Number(!vip), used.vip + Number(vip));
  if (next.quota !== event.quota || next.vipQuota !== event.vipQuota)
    await db.event.update({ where: { id: event.id }, data: next });
  return true;
}
