# Sistem Rental Motor Yogyakarta (MVP)

Platform rental motor online berbasis web untuk wilayah Yogyakarta dengan sistem ketersediaan real-time, penentuan harga dan denda otomatis (Policy Engine dengan snapshot), serta zero double-booking yang dijamin oleh database constraint PostgreSQL (`EXCLUDE USING gist`).

---

## 🚀 Cara Menjalankan Proyek

### Prasyarat

- **Node.js**: v20+ atau v22+
- **Package Manager**: `pnpm` (disarankan v9+)
- **Database**: PostgreSQL 16+ dengan ekstensi `btree_gist`

### Langkah Instalasi

1. Clone repositori dan masuk ke direktori proyek:
   ```bash
   cd web-rental-motor
   ```
2. Pasang dependensi:
   ```bash
   pnpm install
   ```
3. Siapkan environment file:
   ```bash
   cp .env.example .env.local
   ```
   Sesuaikan `DATABASE_URL` (format Neon connection pooling atau PostgreSQL langsung) dan konfigurasi environment lainnya.
4. Generate Prisma Client & jalankan migrasi database:
   ```bash
   pnpm prisma generate
   pnpm db:migrate
   ```
5. Jalankan server pengembangan (development):
   ```bash
   pnpm dev
   ```
   Buka [http://localhost:3000](http://localhost:3000) di browser.

### Perintah Pengujian & Build

- **Typecheck**: `pnpm typecheck`
- **Linting**: `pnpm lint`
- **Unit & Integration Test**: `pnpm test`
- **Production Build**: `pnpm build` (atau `pnpm next build --webpack` untuk lingkungan bundling spesifik)

---

## 🗄️ Database & Migrasi

Bagian ini menjelaskan arsitektur constraint database anti double-booking, alur migrasi aman, dan panduan bagi developer agar tidak merusak _generated column_ serta _exclusion constraint_.

### 1. Kolom `periode` & Constraint `EXCLUDE` (Migrasi SQL Kustom)

Sistem rental motor ini menjamin **zero double-booking** di layer database PostgreSQL menggunakan:

- Ekstensi `btree_gist` (memungkinkan kombinasi tipe skalar `TEXT` dengan tipe rentang pada indeks GiST).
- Kolom generated `periode` berformat `tstzrange`:
  ```sql
  "periode" tstzrange GENERATED ALWAYS AS (tstzrange("mulai", "bufferSampai", '[)')) STORED
  ```
  Rentang bersifat _half-open_ `[)` (inklusif pada `mulai`, eksklusif pada `bufferSampai`).
- Constraint `no_overlap_bookings`:
  ```sql
  ALTER TABLE "Booking" ADD CONSTRAINT "no_overlap_bookings" EXCLUDE USING gist (
      "unitId" WITH =,
      "periode" WITH &&
  ) WHERE ("status" IN ('PENDING', 'CONFIRMED', 'ACTIVE', 'RETURNED', 'LATE'));
  ```
- **Penting:** Fitur ini dikelola lewat migrasi SQL kustom (`prisma/migrations/20261123034112_add_booking_exclusion/migration.sql`), bukan dibuat otomatis oleh Prisma.
- Di dalam `prisma/schema.prisma`, kolom ini dideklarasikan sebagai:
  ```prisma
  periode Unsupported("tstzrange")?
  ```
  Tipe `Unsupported` memberi tahu Prisma bahwa kolom ini ada di database sehingga Prisma **tidak menganggapnya sebagai _drift_** dan tidak mencoba menghapusnya saat eksekusi migrasi.

---

### 2. Larangan Regenerate / Reset Sembarangan & Penanganan _Drift_ (Catatan N2)

> [!CAUTION]
> **JANGAN PERNAH** menghapus folder migrasi, membuat ulang migrasi dari nol, atau menjalankan `pnpm prisma migrate reset` di environment bersama/produksi tanpa memastikan migrasi kustom ikut terpasang kembali.

#### Mengapa Berbahaya?

Prisma CLI tidak memahami sintaks deklaratif PostgreSQL tingkat lanjut seperti `EXCLUDE USING gist` dan `GENERATED ALWAYS AS (...)`. Jika riwayat migrasi di-reset atau di-generate ulang secara otomatis oleh Prisma tanpa menyertakan SQL kustom:

1. Kolom `periode` atau constraint `no_overlap_bookings` akan **hilang diam-diam** (Catatan Temuan `N2`).
2. Database kehilangan proteksi anti double-booking di level engine PostgreSQL, membuka celah _race condition_.

#### Cara Menangani _Drift_ jika Terjadi

Jika `pnpm prisma migrate dev` atau `pnpm prisma migrate status` melaporkan adanya _drift_:

1. **Jangan pilih opsi reset otomatis** yang menghapus schema database.
2. Periksa apakah `schema.prisma` masih memiliki:
   ```prisma
   periode Unsupported("tstzrange")?
   ```
3. Cek apakah constraint `no_overlap_bookings` masih terdaftar di PostgreSQL:
   ```sql
   SELECT conname, contype, pg_get_constraintdef(oid)
   FROM pg_constraint
   WHERE conrelid = '"Booking"'::regclass AND conname = 'no_overlap_bookings';
   ```
4. Jika constraint hilang karena migrasi lain yang tidak sengaja menghapusnya, pasang kembali melalui migrasi baru (`--create-only`) yang memanggil `ALTER TABLE "Booking" ADD CONSTRAINT "no_overlap_bookings" ...`.

---

### 3. Alur Setup dari Database Kosong & Cara Menambah Migrasi Baru

#### A. Setup Awal dari Database Kosong (Developer Baru / CI)

Untuk menginisialisasi database baru hingga seluruh constraint aktif:

```bash
# 1. Pastikan ekstensi dan tabel dibuat sesuai seluruh riwayat migrasi yang ada
pnpm prisma migrate dev
# (atau gunakan `pnpm prisma migrate deploy` di lingkungan CI/CD / Production)

# 2. Generate Prisma Client
pnpm prisma generate

# 3. Verifikasi status migrasi
pnpm prisma migrate status
```

_Catatan:_ `pnpm prisma migrate status` harus menghasilkan `Database schema is up to date!`.

#### B. Alur Aman Menambah Migrasi Baru

Jika Anda perlu mengubah `prisma/schema.prisma` (misal menambah model atau kolom baru):

1. **Gunakan opsi `--create-only`:**
   ```bash
   pnpm prisma migrate dev --create-only --name nama_perubahan
   ```
2. **Review file SQL hasil generate:**
   Buka file `prisma/migrations/<timestamp>_nama_perubahan/migration.sql`.
   - Pastikan **TIDAK ADA** baris `DROP COLUMN "periode"` atau penghapusan constraint `no_overlap_bookings`.
   - Pastikan tipe kolom `DateTime` baru menggunakan `TIMESTAMPTZ(3)`.
3. **Terapkan migrasi ke database:**
   ```bash
   pnpm prisma migrate dev
   ```
4. **Validasi ulang:**
   Jalankan `pnpm prisma migrate status` untuk memastikan tidak ada _drift_ yang tersisa.

---

### 4. Verifikasi Status Database & Constraint (`pnpm db:check`)

Untuk memastikan integritas database:

- **Verifikasi Status Migrasi:**
  ```bash
  pnpm prisma migrate status
  ```
- **Verifikasi Constraint `no_overlap_bookings` & Kolom `periode`:**
  Proyek menyediakan/mempersiapkan script verifikasi otomatis `pnpm db:check` (diimplementasikan pada task `DB-007` melalui `scripts/check-db-constraints.ts`) yang memeriksa keberadaan constraint tipe `'x'` (_exclusion_) pada tabel `"Booking"`. Skrip ini dijalankan pada alur CI/CD dan pre-deploy agar build gagal jika constraint hilang.

  _Verifikasi manual via SQL query:_

  ```sql
  -- Memeriksa constraint EXCLUDE
  SELECT conname, contype::text, pg_get_constraintdef(oid) AS def
  FROM pg_constraint
  WHERE conrelid = '"Booking"'::regclass AND conname = 'no_overlap_bookings';

  -- Memeriksa kolom generated periode
  SELECT column_name, data_type, is_generated, generation_expression
  FROM information_schema.columns
  WHERE table_name = 'Booking' AND column_name = 'periode';
  ```

  Nilai yang diharapkan: `contype = 'x'` dan `is_generated = 'ALWAYS'`.

---

### 5. Alasan Wajib Menggunakan `timestamptz` (`@db.Timestamptz(3)`)

Semua kolom `DateTime` di schema Prisma wajib dideklarasikan dengan atribut `@db.Timestamptz(3)` (Catatan Temuan `N12`), karena:

1. **Ketentuan PostgreSQL Generated Column (_Immutability_):**
   Fungsi pembentuk rentang waktu `tstzrange(mulai, bufferSampai)` membutuhkan input bertipe `timestamptz`. Jika kolom dibuat dengan tipe default Prisma (`timestamp` tanpa zona waktu), konversi implisit ke `timestamptz` bergantung pada parameter session `TimeZone` database, sehingga fungsi tersebut **tidak bersifat _immutable_** dan PostgreSQL akan menolak pembuatan kolom dengan error:
   ```text
   generation expression is not immutable
   ```
2. **Pencegahan Ambiguitas Zona Waktu:**
   Aplikasi berjalan di berbagai platform (Vercel, container Docker, lokal) yang mungkin memiliki default timezone sistem berbeda. Dengan `timestamptz(3)`, PostgreSQL selalu menyimpan waktu dalam epoch UTC secara presisi (milidetik) dan independen dari zona waktu lokal server aplikasi. Konversi ke WIB (Asia/Jakarta, UTC+7) hanya dilakukan pada layer tampilan/antarmuka.

---

## 📁 Struktur Folder Proyek

```
src/
├── app/
│   ├── (public)/                 # Rute publik (katalog motor, cek booking, dll.)
│   │   ├── page.tsx              # Landing page publik
│   │   ├── motor/
│   │   │   ├── page.tsx          # Katalog motor
│   │   │   └── [id]/page.tsx     # Detail unit motor
│   │   └── cek-status/page.tsx   # Cek status pemesanan
│   ├── (admin)/admin/            # Panel manajemen admin (/admin/*)
│   │   ├── login/page.tsx        # Halaman login admin (tanpa sidebar)
│   │   └── (panel)/              # Halaman ber-layout sidebar admin
│   │       ├── dashboard/page.tsx # Ringkasan metrik & tindakan
│   │       ├── timeline/page.tsx  # Kalender pemesanan armada & buffer
│   │       ├── armada/page.tsx    # Manajemen unit & blackout
│   │       ├── transaksi/page.tsx # Konfirmasi DP, pelunasan & refund
│   │       ├── pelanggan/page.tsx # Data pelanggan & riwayat blacklist
│   │       └── pengaturan/page.tsx# Konfigurasi sistem
│   ├── api/                      # Endpoint API (webhook, cron, dsb.)
│   ├── layout.tsx                # Root layout
│   └── globals.css               # Styling global Tailwind CSS
├── components/
│   ├── ui/                       # Komponen antarmuka dasar shadcn/ui
│   ├── booking/                  # Komponen alur pemesanan
│   ├── admin/                    # Komponen khusus panel admin
│   └── shared/                   # Komponen bersama
├── lib/                          # Modul utilitas & konfigurasi (prisma, auth, pricing, dsb.)
├── server/
│   ├── actions/                  # Server Actions Next.js (mutasi data)
│   └── queries/                  # Query data & data fetching layer
├── types/                        # Definisi tipe TypeScript global (tanpa 'any')
tests/
├── unit/                         # Unit tests logika bisnis & helper
├── integration/                  # Pengujian integrasi komponen & query DB
└── e2e/                          # End-to-end tests alur pengguna
```

---

## 📐 Konvensi Pengembangan & Aturan Utama

1. **Server Actions untuk Mutasi Data**:
   - Seluruh mutasi data (create, update, delete) wajib menggunakan Next.js Server Actions (`"use server"`).
   - API route (`/api/...`) hanya digunakan untuk kebutuhan webhook, Vercel cron job, atau endpoint publik eksternal.

2. **Validasi Server-Side dengan Zod**:
   - Seluruh payload input ke Server Actions dan API route WAJIB divalidasi menggunakan Zod schema sebelum diproses.

3. **Bebas Tipe `any` (Strict TypeScript)**:
   - Dilarang keras menggunakan tipe `any`. Gunakan interface/type eksplisit, `unknown` dengan type-narrowing, atau type inference Prisma/Zod.
   - Pengecualian hanya berlaku untuk raw SQL query PostgreSQL khusus (`$queryRaw`) dengan komentar dokumentasi yang jelas.

4. **Waktu dan Standar UTC di Database**:
   - Semua penyimpanan tanggal dan waktu (`DateTime`) di database PostgreSQL WAJIB bertipe `@db.Timestamptz(3)` dan berada dalam format UTC.
   - Konversi ke Waktu Indonesia Barat (WIB / Asia/Jakarta, UTC+7) HANYA dilakukan pada layer antarmuka pengguna (UI render dan input form).
   - Dilarang memanipulasi timezone secara manual di layer database queries.

5. **Penanganan Uang & Durasi**:
   - Nilai uang disimpan sebagai integer Rupiah (tanpa desimal/float).
   - Durasi sewa dibulatkan ke atas per jam (`Math.ceil`). Keterlambatan dihitung dalam menit.
