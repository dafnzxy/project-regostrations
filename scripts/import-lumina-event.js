const fs = require('fs');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

// Parse CSV with quotes and multiline support
function parseCSV(text) {
  const rows = [];
  let currentRow = [];
  let currentField = '';
  let insideQuotes = false;
  
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const nextChar = text[i + 1];
    
    if (char === '"') {
      if (insideQuotes && nextChar === '"') {
        currentField += '"';
        i++;
      } else {
        insideQuotes = !insideQuotes;
      }
    } else if (char === ',' && !insideQuotes) {
      currentRow.push(currentField);
      currentField = '';
    } else if ((char === '\r' || char === '\n') && !insideQuotes) {
      if (char === '\r' && nextChar === '\n') {
        i++;
      }
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
    } else {
      currentField += char;
    }
  }
  if (currentField || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }
  return rows.filter(r => r.length > 1);
}

// Convert "19/12/2026 14:08:24" to Date object
function parseTimestamp(ts) {
  if (!ts) return new Date();
  try {
    const [datePart, timePart] = ts.trim().split(' ');
    if (!datePart) return new Date();
    const [d, m, y] = datePart.split('/');
    if (!d || !m || !y) return new Date();
    
    let hours = 0, minutes = 0, seconds = 0;
    if (timePart) {
      const parts = timePart.split(':');
      hours = parseInt(parts[0], 10) || 0;
      minutes = parseInt(parts[1], 10) || 0;
      seconds = parseInt(parts[2], 10) || 0;
    }
    // Jakarta is UTC+7 -> subtract 7 hours for UTC
    const date = new Date(Date.UTC(parseInt(y, 10), parseInt(m, 10) - 1, parseInt(d, 10), hours - 7, minutes, seconds));
    return isNaN(date.getTime()) ? new Date() : date;
  } catch {
    return new Date();
  }
}

// Standardize phone number
function cleanPhone(raw) {
  if (!raw) return null;
  let p = raw.trim().replace(/[^0-9+]/g, '');
  if (p.startsWith('+62')) {
    p = '0' + p.slice(3);
  } else if (p.startsWith('62')) {
    p = '0' + p.slice(2);
  }
  return p || null;
}

// Extract clean email (prefer Gmail, fallback to company email)
function extractEmail(gmail, companyEmail) {
  const g = (gmail || '').trim().toLowerCase();
  const c = (companyEmail || '').trim().toLowerCase();
  if (g && g.includes('@')) return g;
  if (c && c.includes('@')) return c;
  return g || c;
}

const formSchema = [
  {
    id: "nama_perusahaan",
    label: "Nama Perusahaan / Institusi",
    type: "text",
    placeholder: "Contoh: PT Teknologi Indonesia",
    required: true
  },
  {
    id: "jabatan",
    label: "Jabatan / Role",
    type: "text",
    placeholder: "Contoh: Engineering Lead",
    required: true
  },
  {
    id: "email_perusahaan",
    label: "Email Perusahaan",
    type: "email",
    placeholder: "Contoh: email@perusahaan.com",
    required: false
  },
  {
    id: "jenis_industri",
    label: "Jenis Industri",
    type: "text",
    placeholder: "Contoh: Sistem Integrator",
    required: false
  },
  {
    id: "lokasi_perusahaan",
    label: "Lokasi Perusahaan",
    type: "text",
    placeholder: "Contoh: Jakarta Barat",
    required: false
  },
  {
    id: "sumber_info",
    label: "Dari mana Anda mengetahui Acara ini?",
    type: "text",
    placeholder: "Contoh: APTIKNAS / Email Yorindo",
    required: false
  },
  {
    id: "produk_solusi",
    label: "Product/Services/Solutions",
    type: "text",
    placeholder: "Contoh: IT Solution, Cloud Provider",
    required: false
  },
  {
    id: "persetujuan_data",
    label: "Persetujuan Pengumpulan dan Penggunaan Data Pribadi",
    type: "checkbox",
    required: true,
    options: [
      "Saya telah membaca, memahami, dan menyetujui bahwa data pribadi yang saya berikan dapat dikumpulkan, dikelola, dan digunakan oleh Yorindo Communication untuk keperluan administrasi dan absensi acara."
    ]
  },
  {
    id: "sektor_target",
    label: "Sektor Industri Target Customer",
    type: "text",
    placeholder: "Contoh: Pendidikan, Retail",
    required: false
  },
  {
    id: "online_zoom",
    label: "Khusus Peserta Luar Jakarta - Ingin bergabung Online via Zoom?",
    type: "text",
    placeholder: "Contoh: Ya, kirimkan Link Zoom / Saya akan hadir Offline",
    required: false
  }
];

async function main() {
  console.log('Connecting to database...');
  await prisma.$connect();
  console.log('Database connected successfully!');

  const eventSlug = 'lumina-night-connecting-innovation-ecosystem-business-growth';

  // Get the existing event
  const event = await prisma.event.findUnique({
    where: { slug: eventSlug }
  });

  if (!event) {
    console.error(`Event with slug "${eventSlug}" not found!`);
    process.exit(1);
  }

  console.log(`Found event: "${event.title}" (ID: ${event.id})`);

  // Remove strict unique constraint on (eventId, email) so all spreadsheet rows can be stored 1:1
  await prisma.$executeRawUnsafe('DROP INDEX IF EXISTS "Registration_eventId_email_key";');
  await prisma.$executeRawUnsafe('CREATE INDEX IF NOT EXISTS "Registration_eventId_email_idx" ON "Registration"("eventId", "email");');

  // Fetch existing registrations for this event
  const existingRegs = await prisma.registration.findMany({
    where: { eventId: event.id },
    orderBy: { createdAt: 'asc' }
  });
  const usedExistingIds = new Set();

  // 2. Read and parse CSV
  const csvContent = fs.readFileSync('lumina-sheet.csv', 'utf8');
  const rows = parseCSV(csvContent);
  const dataRows = rows.slice(1); // Skip header row
  console.log(`Found ${dataRows.length} participants in CSV.`);

  let insertedCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;

  for (let i = 0; i < dataRows.length; i++) {
    const r = dataRows[i];
    
    // Skip empty rows
    if (!r[1] || !r[1].trim()) {
      continue;
    }

    const timestampStr = r[0];
    const name = (r[1] || '').trim();
    const namaPerusahaan = (r[2] || '').trim();
    const jabatan = (r[3] || '').trim();
    const emailGmail = (r[4] || '').trim();
    const emailPerusahaan = (r[5] || '').trim();
    const rawPhone = r[6];
    const jenisIndustri = (r[7] || '').trim();
    const lokasiPerusahaan = (r[8] || '').trim();
    const sumberInfo = (r[9] || '').trim();
    const produkSolusi = (r[10] || '').trim();
    const persetujuan = (r[11] || '').trim();
    const sektorTarget = (r[12] || '').trim();
    const onlineZoom = (r[13] || '').trim();

    const email = extractEmail(emailGmail, emailPerusahaan);

    if (!name || !email) {
      console.warn(`Row ${i + 2} skipped: missing name or email (name="${name}", email="${email}")`);
      skippedCount++;
      continue;
    }

    const createdAt = parseTimestamp(timestampStr);
    const phone = cleanPhone(rawPhone);

    const answersObj = {
      nama_perusahaan: namaPerusahaan,
      jabatan: jabatan,
      email_perusahaan: emailPerusahaan,
      jenis_industri: jenisIndustri,
      lokasi_perusahaan: lokasiPerusahaan,
      sumber_info: sumberInfo,
      produk_solusi: produkSolusi,
      persetujuan_data: persetujuan ? [persetujuan] : [],
      sektor_target: sektorTarget,
      online_zoom: onlineZoom
    };

    // Find an unused existing record with the same email
    const existing = existingRegs.find(
      (reg) => reg.email.toLowerCase() === email && !usedExistingIds.has(reg.id)
    );

    if (existing) {
      usedExistingIds.add(existing.id);
      await prisma.registration.update({
        where: { id: existing.id },
        data: {
          name: name,
          phone: phone || existing.phone,
          answers: JSON.stringify(answersObj),
          status: existing.status || 'APPROVED',
          approvedBy: existing.approvedBy || 'Admin Yorindo (Import Lumina)',
          approvedAt: existing.approvedAt || new Date(),
          createdAt: createdAt
        }
      });
      updatedCount++;
    } else {
      await prisma.registration.create({
        data: {
          eventId: event.id,
          name: name,
          email: email,
          phone: phone,
          answers: JSON.stringify(answersObj),
          status: 'APPROVED',
          approvedBy: 'Admin Yorindo (Import Lumina)',
          approvedAt: new Date(),
          createdAt: createdAt
        }
      });
      insertedCount++;
    }
  }

  console.log(`\n========================================`);
  console.log(`IMPORT COMPLETED SUCCESSFULLY!`);
  console.log(`Total New Inserted : ${insertedCount}`);
  console.log(`Total Updated      : ${updatedCount}`);
  console.log(`Total Skipped      : ${skippedCount}`);
  console.log(`Total Records      : ${insertedCount + updatedCount}`);
  console.log(`Event Slug         : ${event.slug}`);
  console.log(`Event Title        : ${event.title}`);
  console.log(`========================================\n`);

  await prisma.$disconnect();
}

main().catch(err => {
  console.error('Import failed with error:', err);
  process.exit(1);
});