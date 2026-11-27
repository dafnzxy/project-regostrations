export interface EmailTemplatePreset {
  id: string;
  name: string;
  badge: string;
  description: string;
  subject: string;
  body: string;
}

export const EMAIL_TEMPLATE_PRESETS: EmailTemplatePreset[] = [
  {
    id: "formal_id",
    name: "Resmi Bahasa Indonesia (Dinamis)",
    badge: "Default • Otomatis",
    description: "Format surat resmi Bahasa Indonesia yang 100% otomatis mengikuti judul, tanggal, dan lokasi event Anda.",
    subject: "Konfirmasi Registrasi & E-Tiket: {{event}} - [Participant Name]",
    body: `Yth. Bapak/Ibu [Participant Name],

Terima kasih telah melakukan pendaftaran pada acara {{event}}. Kami mengonfirmasi bahwa registrasi Anda telah berhasil diverifikasi dan disetujui.

Berikut adalah rincian pelaksanaan acara:
Acara   : {{event}}
Waktu   : {{date}}
Lokasi  : {{location}}
Kategori: Peserta

QR Code Personal Anda:
Silakan simpan email ini atau tangkap layar (screenshot) QR Code di bawah ini dan tunjukkan kepada tim registrasi kami saat tiba di lokasi acara untuk proses check-in cepat.

[ATTENDEE QR CODE]

Kami menantikan kehadiran Anda di acara {{event}}.

Hormat kami,
Panitia Penyelenggara {{event}}
Organized by Yorindo Communication
Event Organizer | Marketing Agency
www.yorindocommunication.com`,
  },
  {
    id: "formal_general",
    name: "Formal Corporate English (Dinamis)",
    badge: "English • Otomatis",
    description: "Format surat konfirmasi formal berbahasa Inggris yang 100% otomatis mengikuti judul, waktu, dan venue event.",
    subject: "Registration Confirmation & E-Ticket: {{event}} - [Participant Name]",
    body: `Dear Mr./Ms. [Participant Name],

Greetings from {{event}}.

Thank you for registering. We are pleased to confirm that your registration for {{event}} has been successfully confirmed.

Please find your event details below:
Event   : {{event}}
Date    : {{date}}
Venue   : {{location}}
Category: Participant

Your Personal QR Code:
Please find your personal QR Code below. Kindly save this email or take a screenshot of your QR Code and present it to our registration team upon arrival for a smooth and convenient check-in process.

[ATTENDEE QR CODE]

We look forward to welcoming you to {{event}}.

Best regards,
Organizing Committee of {{event}}
Organized by Yorindo Communication
Event Organizer | Marketing Agency
www.yorindocommunication.com`,
  },
  {
    id: "simple_wa",
    name: "Format Ringkas (WhatsApp / Notifikasi Singkat)",
    badge: "Ringkas",
    description: "Pesan konfirmasi ringkas dan padat, sangat ideal untuk kirim via WhatsApp atau email cepat.",
    subject: "E-Tiket & QR Code Masuk: {{event}} - [Participant Name]",
    body: `Halo Bapak/Ibu [Participant Name],

Selamat! Pendaftaran Anda untuk acara *{{event}}* telah berhasil dikonfirmasi.

📅 Waktu: {{date}}
📍 Lokasi: {{location}}

Berikut QR Code Check-In Anda untuk masuk ke lokasi:
[ATTENDEE QR CODE]

Sampai jumpa di lokasi acara!

Salam hangat,
Panitia {{event}}`,
  },
  {
    id: "bssn_legacy",
    name: "BSSN CORE 3 (Legacy Acara Khusus)",
    badge: "Khusus BSSN",
    description: "Template arsip khusus untuk acara BSSN CORE 3 yang terdahulu.",
    subject: "Registration Confirmation: BSSN CORE 3 – CSIRT Operation Readiness for Economics 2026 - [Participant Name]",
    body: `Dear Mr./Ms. [Participant Name],

Greetings from BSSN CORE 3 – CSIRT Operation Readiness for Economics 2026.

Thank you for registering. We are pleased to confirm that your registration for BSSN CORE 3 has been successfully confirmed.

Please find your event details below:
Event: BSSN CORE 3 – CSIRT Operation Readiness for Economics
Date: Thursday, 12 November 2026
Time: 08.00 - 17.00
Venue: Aston Kartika Grogol Hotel, Jakarta
Category: Participant

[ATTENDEE QR CODE]

Best regards,
BSSN CORE 3 – 2026
Organized by Yorindo Communication`,
  },
];

export function resolveEmailTemplateVars(
  templateText: string,
  vars: {
    name: string;
    event: string;
    location?: string | null;
    date?: string;
  }
): string {
  if (!templateText) return "";

  const eventTitle = (vars.event || "Event Kami").trim();
  const eventLoc = (vars.location || "Lokasi Acara").trim();
  const eventDate = (vars.date || "-").trim();
  const attendeeName = (vars.name || "Peserta").trim();

  let text = templateText;

  // 1. If template contains legacy hardcoded BSSN text while this event is NOT BSSN, auto-replace with current event title!
  if (!eventTitle.toLowerCase().includes("bssn")) {
    text = text
      .replace(/BSSN CORE 3 – CSIRT Operation Readiness for Economics 2026/gi, eventTitle)
      .replace(/BSSN CORE 3 – CSIRT Operation Readiness for Economics/gi, eventTitle)
      .replace(/BSSN CORE 3 – 2026/gi, eventTitle)
      .replace(/BSSN CORE 3/gi, eventTitle);

    if (vars.location && !vars.location.toLowerCase().includes("aston")) {
      text = text
        .replace(/Aston Kartika Grogol Hotel, Jakarta/gi, eventLoc)
        .replace(/Aston Kartika Grogol Hotel/gi, eventLoc);
    }
  }

  // 2. Standard placeholders replacement
  return text
    .replace(/\{\{\s*name\s*\}\}/gi, attendeeName)
    .replace(/\[\s*Participant Name\s*\]/gi, attendeeName)
    .replace(/\[\s*Nama Peserta\s*\]/gi, attendeeName)
    .replace(/\{\{\s*event\s*\}\}/gi, eventTitle)
    .replace(/\{\{\s*event_title\s*\}\}/gi, eventTitle)
    .replace(/\{\{\s*title\s*\}\}/gi, eventTitle)
    .replace(/\[\s*Event Name\s*\]/gi, eventTitle)
    .replace(/\[\s*Nama Acara\s*\]/gi, eventTitle)
    .replace(/\{\{\s*location\s*\}\}/gi, eventLoc)
    .replace(/\[\s*Venue\s*\]/gi, eventLoc)
    .replace(/\[\s*Lokasi\s*\]/gi, eventLoc)
    .replace(/\{\{\s*date\s*\}\}/gi, eventDate)
    .replace(/\[\s*Tanggal\s*\]/gi, eventDate)
    .replace(/\[\s*Waktu\s*\]/gi, eventDate);
}
