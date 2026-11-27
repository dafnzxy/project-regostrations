# 🏛️ Topologi & Arsitektur Sistem: Yorindo Event Registration & Check-In System

Dokumen ini menyajikan peta topologi lengkap, alur data (*data flow*), arsitektur infrastruktur, serta integrasi hardware pada sistem registrasi barcode dan tiket digital **Yorindo Communication** (`https://yorindoregistration.id`).

---

## 1. 🌐 Diagram Topologi Infrastruktur Global

Berikut adalah gambaran menyeluruh (*end-to-end*) bagaimana user, panitia, cloud server, database, gateway notifikasi, dan perangkat hardware saling terhubung:

```mermaid
flowchart TD
    %% Styling
    classDef client fill:#e0f2fe,stroke:#0284c7,stroke-width:2px,color:#0369a1;
    classDef cloud fill:#ede9fe,stroke:#7c3aed,stroke-width:2px,color:#5b21b6;
    classDef data fill:#fef3c7,stroke:#d97706,stroke-width:2px,color:#b45309;
    classDef ext fill:#dcfce7,stroke:#16a34a,stroke-width:2px,color:#15803d;
    classDef hard fill:#f1f5f9,stroke:#475569,stroke-width:2px,color:#1e293b;

    subgraph USERS["👥 Pengguna & Panitia (Clients)"]
        U1["📱 Peserta Event (Smartphone / PC)"]:::client
        U2["💻 Panitia Meja Registrasi (Laptop / PC)"]:::client
        U3["📱 Panitia Lapangan (HP Android / iOS)"]:::client
    end

    subgraph HARDWARE["🖨️ Perangkat Keras Hari-H (Hardware Layer)"]
        H1["🔫 USB 2D Barcode Scanner Gun"]:::hard
        H2["📷 Webcam Laptop / Kamera HP"]:::hard
        H3["🏷️ Printer Thermal Bluetooth 58mm (Roll Stiker 50 × 50 mm)"]:::hard
        H4["🏷️ Printer Thermal Label Barcode (37 × 75 mm / 75 × 37 mm)"]:::hard
        H5["📄 Printer Standar (Kertas Lembaran Stiker Okey 103 - 12 Label)"]:::hard
    end

    subgraph EDGE["☁️ Hosting & Edge Network (Vercel Cloud)"]
        V1["🛡️ Cloudflare / Vercel Edge Network (DNS, SSL, DDoS Protection)"]:::cloud
        V2["⚡ Next.js 16 Fullstack App (Turbopack, SSR, Server Actions)"]:::cloud
        V3["📂 Next.js API Routes (/api/export, /api/uploads)"]:::cloud
    end

    subgraph DB["🗄️ Database Layer (Neon Serverless PostgreSQL)"]
        D1["🔌 PgBouncer Connection Pooler (Port 5432)"]:::data
        D2["💾 PostgreSQL Engine (AWS us-east-2)"]:::data
        D3["💎 Prisma ORM Client"]:::data
    end

    subgraph EXTERNAL["🚀 Layanan Pihak Ketiga (External Services)"]
        E1["✉️ Google SMTP (Gmail Mail Server)"]:::ext
        E2["💬 Fonnte WhatsApp Gateway API"]:::ext
    end

    %% Koneksi Client ke Edge
    U1 -->|"HTTPS (Buka Form / E-Tiket)"| V1
    U2 -->|"HTTPS (Akses Dashboard / Check-In)"| V1
    U3 -->|"HTTPS (Scanner Kamera Mobile)"| V1

    %% Hardware ke Client
    H1 -->|"Emulasi Keyboard (USB HID)"| U2
    H2 -->|"Video Stream (Html5Qrcode)"| U2
    H2 -->|"Video Stream (Html5Qrcode)"| U3
    U2 -->|"Bluetooth / USB Web Print"| H3
    U2 -->|"Web Print API (Iframe)"| H4
    U2 -->|"Web Print API (Dialog Print)"| H5

    %% Edge ke Next.js
    V1 --> V2
    V1 --> V3

    %% Next.js ke Database
    V2 <-->|"Prisma Client Query"| D3
    D3 <-->|"SSL Encrypted TCP"| D1
    D1 <--> D2

    %% Next.js ke External Services
    V2 -->|"SMTP TLS (Port 587)"| E1
    V2 -->|"REST API HTTPS (/send)"| E2

    %% External Services ke Peserta
    E1 -.->|"Email RSVP + QR Attachment"| U1
    E2 -.->|"WhatsApp E-Ticket Link & Text"| U1
```

---

## 2. 🔄 Alur Kerja Data (Sequence Flows)

### A. Alur Pendaftaran & Penerbitan Tiket (Registration Flow)
Proses sejak peserta mengisi form hingga menerima e-tiket ber-QR Code via Email dan WhatsApp:

```mermaid
sequenceDiagram
    autonumber
    actor Peserta
    participant Web as Next.js Web Form (/e/[slug])
    participant Action as Server Actions (registrations.ts)
    participant DB as Neon PostgreSQL
    participant SMTP as Google Gmail SMTP
    participant Fonnte as Fonnte WhatsApp API

    Peserta->>Web: Isi Nama, Email, WA, PT, Jabatan, VIP
    Web->>Action: submitRegistration(data)
    Action->>DB: Cek Kuota Event & Kuota VIP
    alt Kuota Penuh
        DB-->>Action: Kuota Habis
        Action-->>Web: Tampilkan Error "Kuota Penuh"
    else Kuota Tersedia
        Action->>DB: Simpan Registration (UUID qrToken, status APPROVED / PENDING)
        DB-->>Action: Data Tersimpan
        opt Auto-ACC / Disetujui Admin
            Action->>SMTP: Kirim Email Tiket Resmi + Lampiran QR Code
            SMTP-->>Peserta: Inbox Email Peserta
            Action->>Fonnte: Kirim Notifikasi Tiket WA
            Fonnte-->>Peserta: Pesan WhatsApp Berisi Link Tiket Personal
        end
        Action-->>Web: Redirect ke Halaman Tiket Digital (/ticket/[token])
        Web-->>Peserta: Tampilkan Tiket Digital & QR Code
    end
```

---

### B. Alur Check-in Hari-H & Cetak Label Otomatis (Check-in & Badge Print)
Proses saat peserta tiba di lokasi acara dan melakukan pemindaian barcode di meja registrasi:

```mermaid
sequenceDiagram
    autonumber
    actor Tamu as Peserta Acara
    actor Panitia as Panitia Registrasi
    participant Scan as Scanner Hari-H (/checkin)
    participant Action as validateAndCheckIn()
    participant DB as Neon PostgreSQL
    participant Printer as Printer Thermal (37x75mm)

    Tamu->>Panitia: Tunjukkan QR Code (HP / Cetak)
    alt Pakai Kamera / Webcam
        Panitia->>Scan: Arahkan QR ke Kamera
        Scan->>Scan: Html5Qrcode Dekode Token
    else Pakai Scanner Gun USB
        Panitia->>Scan: Tembak QR dengan Scanner Gun
        Scan->>Scan: Input terisi otomatis + Enter
    end

    Scan->>Action: validateAndCheckIn(eventId, rawQrToken)
    Action->>DB: Query registration by qrToken / Email / Phone
    
    alt QR Tidak Terdaftar di Sistem
        DB-->>Action: Null
        Action-->>Scan: Code: UNRECOGNIZED_QR + rawText
        Scan->>Scan: 🔊 Bunyikan Buzz Error + Notif Toast Merah
        Scan->>Panitia: Tampilkan Teks QR Asing + Tombol Cari Manual
    else Tiket Milik Event Lain
        DB-->>Action: Data Event Lain
        Action-->>Scan: Code: WRONG_EVENT + Nama Event
        Scan->>Scan: 🔊 Bunyikan Alert + Kartu Peringatan
    else Sudah Pernah Hadir (Duplicate Scan)
        DB-->>Action: Status: CHECKED_IN
        Action-->>Scan: Code: ALREADY_CHECKED_IN + Waktu Check-in
        Scan->>Scan: 🔊 Bunyikan Warning Chime
        Scan->>Panitia: Tampilkan "Sudah Check-In Sebelumnya"
    else Tiket Sah (Valid First Check-in)
        Action->>DB: UPDATE status = CHECKED_IN, checkedInAt = NOW()
        DB-->>Action: Data Peserta (Nama, PT, Jabatan, VIP)
        Action-->>Scan: Code: SUCCESS + Data Peserta
        Scan->>Scan: 🔔 Bunyikan Melodi Chime Berhasil
        Scan->>Scan: Munculkan Banner Pop-up Hijau
        opt Auto-Print ON
            Scan->>Printer: Trigger Cetak Iframe (37 × 75 mm)
            Printer-->>Panitia: Stiker Badge Tercetak (Nama & PT)
            Panitia->>Tamu: Berikan Badge / Name Tag
        end
    end
```

---

## 3. 🧩 Rincian Layer Komponen Sistem

### 1. Presentation Layer (Frontend)
* **Framework:** Next.js 16 (App Router) dengan React 19.
* **Styling Engine:** Tailwind CSS v4 dengan desain kustom *Liquid Glass / Neumorphism* berpalet warna resmi **Yorindo Blue (`#17449A`)**.
* **Modul Peserta:**
  * Form Registrasi Dinamis (`/e/[slug]`): Skema form JSON-driven, pembagian kuota reguler & VIP.
  * Halaman E-Tiket Digital (`/ticket/[token]`): Tampilan tiket responsif, QR generator instan via canvas/SVG, tombol screenshot/simpan gambar.
* **Modul Dashboard Admin:**
  * Manajemen Event (`/dashboard/events/*`): Buat, edit, atur kuota, atur form builder, template email.
  * Database Peserta (`/dashboard/events/[id]/registrations`): Tabel live, approval massal, filter status, tambah peserta manual (Nama, Email, HP, PT, Jabatan, VIP), export Excel (.xlsx), cetak massal label stiker 103 (12/lembar).
  * Scanner Check-in Hari-H (`/dashboard/events/[id]/checkin`): Pemindai kamera Html5Qrcode dengan pemilihan kamera fleksibel, pendeteksi QR asing/salah, input scanner gun USB, audio chime Web Audio API, serta auto-print label 37x75mm.
  * Undian Doorprize (`/dashboard/events/[id]/doorprize`): Mesin acak animasi khusus peserta yang sudah berstatus `CHECKED_IN` lengkap dengan efek suara dan confetti.

### 2. Application & Business Logic Layer (Backend)
* **Server Actions (`src/actions/*`):** Menangani mutasi data server-side dengan proteksi otentikasi admin (`requireAdminAuth`), enkripsi cookie sesi, dan validasi data.
* **Export Engine (`/api/events/[id]/export`):** Menggunakan `exceljs` untuk menghasilkan lembar kerja Excel berformat rapi, tabel berwarna Yorindo, styling font profesional, dan ringkasan metrik statistik kehadiran.
* **Label Print Engine:** 
  * *Thermal Badge Single-Print (37 × 75 mm):* Dijalankan melalui `iframe` terisolasi dengan `@page { size: 75mm 37mm; margin: 0; }` agar hasil print bersih tanpa margin sisa dan tanpa elemen browser.
  * *Sheet Mass-Print (Stiker Okey 103):* Menghasilkan grid 3 kolom × 4 baris per lembar (12 label) dengan kompensasi offset awal dan garis bantu kalibrasi HVS.

### 3. Database Layer (Persistence)
* **Penyedia:** Neon Serverless PostgreSQL (berlokasi di region `AWS us-east-2`).
* **ORM:** Prisma ORM 6.x dengan client type-safe.
* **Model Relasional Utama:**

```mermaid
erDiagram
    EVENT ||--o{ REGISTRATION : "memiliki"
    EVENT ||--o{ DOORPRIZE_WINNER : "memiliki"
    REGISTRATION ||--o{ EMAIL_LOG : "mencatat"

    EVENT {
        string id PK
        string title
        string slug UK
        string description
        string location
        datetime startsAt
        datetime endsAt
        int quota
        int vipQuota
        string formSchema
        string emailSubject
        string emailBody
        datetime createdAt
    }

    REGISTRATION {
        string id PK
        string eventId FK
        string name
        string email
        string phone
        string answers "JSON String (PT, Jabatan, dll)"
        string status "PENDING | APPROVED | REJECTED | CHECKED_IN"
        boolean isVip
        string qrToken UK
        string approvedBy
        datetime approvedAt
        datetime checkedInAt
        datetime createdAt
    }

    EMAIL_LOG {
        string id PK
        string registrationId FK
        string recipient
        string subject
        string status "SENT | FAILED"
        string errorMessage
        datetime sentAt
    }

    DOORPRIZE_WINNER {
        string id PK
        string eventId FK
        string registrationId FK
        string prizeName
        datetime wonAt
    }
```

### 4. Integration & Messaging Services
* **Google Gmail SMTP (`smtp.gmail.com:587`):** Mengirimkan email konfirmasi resmi dan lampiran tiket ber-QR Code dengan kredensial Google App Passwords yang aman.
* **Fonnte WhatsApp Gateway API (`api.fonnte.com`):** Mengirimkan notifikasi tiket instan ke nomor WhatsApp peserta dengan tautan personal QR Code.

### 5. Hardware Integration Meja Registrasi
* **Scanner Tembak (USB Barcode Gun):** Terhubung ke laptop panitia via USB/Bluetooth sebagai *HID Keyboard Device*, langsung menembakkan nilai QR dan mengeksekusi validasi instan.
* **Kamera / Webcam:** Diintegrasikan menggunakan pustaka `html5-qrcode` dengan dukungan auto-fallback (kamera belakang ponsel atau webcam laptop).
* **Printer Thermal Bluetooth 58mm:** Menangani cetak stiker kotak ukuran **50 × 50 mm** (Roll stiker putih) secara instan via koneksi Bluetooth atau USB saat check-in maupun cetak massal.
* **Printer Thermal Label Barcode:** Menangani cetak tiket badge instan berukuran **37 × 75 mm** (Landscape atau Portrait) langsung saat scan berhasil.
* **Printer Inkjet / Laser:** Menangani cetak massal label stiker undangan/badge di kertas stiker Okey / Tom & Jerry No. 103 (12 label per lembar).

---

## 4. 🔒 Keamanan & Keandalan (Security & Reliability)

| Aspek Keamanan | Implementasi |
| :--- | :--- |
| **Enkripsi Transit** | Seluruh komunikasi klien, database, dan API wajib HTTPS / TLS 1.3 / SSL encrypted. |
| **Otentikasi Admin** | Proteksi sesi cookie HTTP-only dengan hash HMAC dan validasi di setiap server action. |
| **Token Tiket Unik** | Menggunakan UUIDv4 yang tidak dapat ditebak (*cryptographically random*) untuk setiap tiket. |
| **Pencegahan Tiket Ganda** | Validasi status atomic di database: tiket yang sudah `CHECKED_IN` langsung ditolak jika di-scan ulang. |
| **Isolasi Database** | Penggunaan connection pooler PgBouncer untuk menangani lonjakan koneksi (*traffic spike*) saat acara berlangsung. |
| **Redundansi Input** | Jika kamera laptop mati, panitia tetap dapat menggunakan Scanner Gun USB, upload foto QR, atau pencarian manual di tabel. |

---
*Dokumen ini diperbarui secara otomatis sesuai arsitektur produksi terbaru di `https://yorindoregistration.id`.*
