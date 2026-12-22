const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function main() {
  const events = await prisma.event.findMany({
    select: {
      id: true,
      slug: true,
      title: true,
      status: true,
      startsAt: true,
      _count: {
        select: { registrations: true }
      }
    },
    orderBy: { createdAt: 'desc' }
  });

  console.log('Current events in database:');
  console.log('==============================');
  events.forEach(e => {
    console.log(`ID: ${e.id}`);
    console.log(`Slug: ${e.slug}`);
    console.log(`Title: ${e.title}`);
    console.log(`Status: ${e.status}`);
    console.log(`Starts: ${e.startsAt}`);
    console.log(`Registrations: ${e._count.registrations}`);
    console.log('---');
  });

  await prisma.$disconnect();
}

main().catch(console.error);