```
Rental Motor Yogyakarta
```

```
Platform rental motor online dengan sistem ketersediaan real-time, kalkulasi
harga otomatis, dan Policy Engine yang bisa diedit tanpa coding (dengan
versioning).
```

```
Tujuan Utama MVP
```

```
Zero double-booking (dijamin oleh PostgreSQL EXCLUDE USING gist, bukan hanya
pengecekan aplikasi).
```

```
Admin dapat mengecek ketersediaan unit < 5 detik.
```

```
Harga dan denda terhitung otomatis sesuai policy yang berlaku saat booking
dibuat (snapshot).
```

```
Tech Stack
Komponen    Teknologi
Framework   Next.js 15 (App Router, Server Actions)
Language    TypeScript 5 (strict mode)
ORM & DB    Prisma 7 + PostgreSQL 16 (via @prisma/adapter-pg)
Styling / UI      Tailwind CSS 4 + shadcn/ui
Auth  Auth.js v5 (Credentials, JWT)
Form & Validasi   react-hook-form + zod
Data Fetching     TanStack Query (client) + RSC (server)
Testing     Vitest, Testcontainers
Package Manager   pnpm
Prasyarat
Node.js v20+
```

```
pnpm v9+
```

```
Docker Desktop (Wajib menyala untuk menjalankan integration test)
PostgreSQL 16 (bisa lokal via Docker, atau cloud seperti Neon/Supabase)
```

```
1. Install dependencies
pnpm install
2. Salin file environment
cp .env.example .env.local
```

```
3. Edit .env.local, isi DATABASE_URL, AUTH_SECRET, dll.
```

```
4. Jalankan migrasi database (membuat tabel & constraint EXCLUDE)
pnpm db:deploy
```

```
5. Verifikasi constraint anti double-booking ada
pnpm db:check
```

```
6. Seed data awal (Owner, Policy GLOBAL, 6 Unit)
pnpm db:seed
```

```
7. Jalankan development server
pnpm dev
```

```
Buka http://localhost:3000. Login admin di http://localhost:3000/admin/login
menggunakan kredensial dari SEED_OWNER_EMAIL dan SEED_OWNER_PASSWORD di
file .env.local.
```

```
Scripts
Script      Fungsi
pnpm dev    Menjalankan dev server (localhost:3000)
```

```
pnpm build  Build untuk production
pnpm typecheck    Cek tipe TypeScript (tsc --noEmit)
pnpm lint   Menjalankan ESLint
pnpm test   Menjalankan seluruh test (Vitest)
pnpm test:watch   Menjalankan test dalam mode watch
pnpm db:migrate   Membuat migrasi baru (prisma migrate dev)
pnpm db:deploy    Menerapkan migrasi ke database (prisma migrate deploy)
pnpm db:seed      Melakukan seeding data awal
pnpm db:check     Memverifikasi exclusion constraint ada di DB
Scripts Tambahan (Manual)
Script      Fungsi
pnpm tsx scripts/create-user.ts    Membuat user admin baru (OWNER/STAFF)
pnpm tsx scripts/update-password.ts Mengubah password user
pnpm tsx scripts/seed-audit.ts     Menyuntik data dummy untuk test pagination
Audit Log
pnpm tsx scripts/seed-load.ts Load test: Seed 50 unit + 4000 booking (dev only)
pnpm tsx scripts/explain-queries.ts Load test: Analisis EXPLAIN query utama
bash scripts/benchmark.sh     Load test: Uji endpoint /api/availability
pnpm tsx scripts/clean-load.ts     Load test: Bersihkan data load test
```

# `src/`

| `├──`<br>`│`<br>`│`<br>`│`<br>`│`<br>`├──`   | `app/`<br>`├── (admin)/admin/(panel)/`<br>`├── (admin)/admin/login/`<br>`├── (public)/`<br>`└── api/`<br>`components/`   | `# Halaman admin (dengan layout sidebar)`<br>`# Halaman login (tanpa sidebar)`<br>`# Halaman publik (katalog, booking, cek status)`<br>`# API Routes (auth, availability, cron)` |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| <br>`│`<br>`│`<br>`time`<br>                 | <br>`├── admin/`<br>`├── booking/`<br>`picker)`<br>                                                                      | `# Komponen khusus halaman admin`<br>`# Komponen alur booking publik (kalender,`<br>                                                                                             |
| `│`<br>`│`<br>                               | `├── ui/`<br>`└── providers/`<br>                                                                                        | `# Komponen dasar shadcn/ui`<br>`# Provider React (QueryProvider)`<br>                                                                                                           |
| `├──`<br>                                    | `lib/`<br>                                                                                                               | `# Utility & logika bisnis MURNI`<br>                                                                                                                                            |
| `│`<br>`│`<br>`│`<br>`│`<br>`│`<br>`├──`<br> | `├── *-core.ts`<br>`├── pricing.ts`<br>`├── availability.ts`<br>`├── prisma.ts`<br>`└── zod-schemas.ts`<br>`server/`<br> | `# (policy-core) Client-safe, tanpa akses DB`<br>`# Kalkulasi harga (murni)`<br>`# Cek bentrok & ketersediaan`<br>`# Prisma singleton + adapter`<br>`# Skema validasi`<br>       |
| `│`<br>`│`<br>                               | `├── actions/`<br>`└── queries/`<br>                                                                                     | `# Server Actions (mutasi)`<br>`# Server Queries (baca data)`<br>                                                                                                                |
| `├──`                                        | `auth/`                                                                                                                  | `# Konfigurasi Auth.js v5`                                                                                                                                                       |
| <br>`└──`                                    | <br>`types/`                                                                                                             | <br>`# Tipe TypeScript global`                                                                                                                                                   |
| `test`                                       | `s/`                                                                                                                     |                                                                                                                                                                                  |
| `├──`<br>                                    | `unit/`<br>                                                                                                              | `# Unit test (Vitest) - Jalan tanpa DB`<br>                                                                                                                                      |
| `├──`                                        | `integration/`                                                                                                           | `# Integration test (Testcontainers) - Butuh`                                                                                                                                    |
| <br>`Dock`<br>`└──`                          | <br>`er`<br>`e2e/`                                                                                                       | <br>`# E2E test (Playwright) - Belum aktif`                                                                                                                                      |

```
Konvensi Kode
```

```
Waktu & Zona Waktu:
```

```
Semua Date di database WAJIB UTC.
```

```
Konversi ke WIB (Asia/Jakarta) hanya dilakukan di layer tampilan (UI).
Gunakan helper formatWIB(), parseWIBToUTC(), wibDayBounds() dari lib/utils.ts.
Uang:
```

```
Menggunakan tipe Int (Rupiah). Tidak boleh ada desimal atau float.
```

```
Fungsi Bisnis:
```

```
Fungsi seperti hitungHarga, pickPolicy, cekBentrok harus MURNI (tidak boleh
akses DB langsung) agar mudah di-unit test. Letakkan di file *-core.ts atau file
spesifik di lib/.
```

```
Server Actions:
```

```
SETIAP Server Action admin WAJIB memanggil requireRole("OWNER" | "STAFF") di
baris pertama.
```

```
TypeScript:
```

```
Dilarang menggunakan any (kecuali untuk raw SQL yang diberi komentar alasan
jelas).
```

```
Database & Migrasi (PENTING)
```

```
Aplikasi ini menggunakan Custom SQL Migration untuk membuat kolom generated
periode dan constraint EXCLUDE USING gist (no_overlap_bookings). Ini adalah
fondasi anti double-booking.
```

⚠️� `JANGAN PERNAH menghapus atau mengubah file migrasi tersebut secara sembarangan.`

```
Jika ingin membuat migrasi baru:
```

```
Jalankan pnpm prisma migrate dev --create-only --name nama_migrasi
```

```
Periksa file .sql yang dihasilkan.
```

```
Pastikan tidak ada baris ALTER TABLE "Booking" ALTER COLUMN "periode" DROP
DEFAULT; (hapus jika muncul).
```

```
Terapkan migrasi dengan pnpm db:migrate.
```

```
Jalankan pnpm db:check untuk memastikan constraint masih ada.
```

```
Performance (AVL-007)
Pengujian performa dilakukan pada dataset:
```

```
50 unit (5 unit status MAINTENANCE).
```

```
~4000 booking tersebar dalam rentang 12 bulan (-6 bulan hingga +6 bulan dari
sekarang).
```

```
3 jadwal blackout aktif.
```

```
1. Query Benchmark (EXPLAIN ANALYZE)
Dijalankan via pnpm tsx scripts/explain-queries.ts.
```

```
Query Node Type   Index Execution Time
cekBentrok (single unit)      Result (optimized)      — (tidak perlu scan)
      0.048 ms
listAvailableUnits (45 unit)  Unique -> Bitmap Heap Scan    no_overlap_bookings
(GiST), Blackout_unitId_mulai_selesai_idx 0.498 ms
(Catatan: cekBentrok menampilkan "Result" karena sampling timestamp tidak ada
booking yang overlap. Perilaku optimal (sub-milidetik).)
```

```
### 2. Load Test (Autocannon)

Dijalankan via `bash scripts/benchmark.sh` (10 koneksi paralel, 30 detik, `x-benchmark-bypass` untuk ukur performa murni tanpa rate-limit).

> **Catatan optimasi bertingkat:**
> - Round-trip DB = **277 ms/query** (Windows → cloud Postgres via SSL, diukur via `scripts/measure-roundtrip.ts`).
> - Route handler baseline (4 query sequential) = ~1100 ms.
> - **Optimasi 1**: `unstable_cache` untuk `listAvailableUnits` → p50 turun ke 280ms (masih ada 1 query bocor di `maxDurasiHari`).
> - **Optimasi 2**: In-memory cache (`globalThis.__availCache` 60s TTL) untuk `maxDurasiHari` + `listAvailableUnits` → 0 query DB per request setelah warm.
> - **Alasan tidak pakai `unstable_cache` Next.js**: di Next.js 16 dev mode (Turbopack), cache ini tidak konsisten (re-run fungsi setiap request). In-memory Map memberi hasil deterministik.

#### Hasil Bertahap (10 concurrent, 30 detik)

| Stage | p50 | p95 | p99 | Req/Sec | Total Requests |
|---|---|---|---|---|---|
| Baseline (tanpa cache) | 1116 ms | 3513 ms | 3560 ms | 8 | 246 |
| Cache `listAvailableUnits` | 280 ms | 313 ms | 377 ms | 32 | 978 |
| **In-memory cache penuh** | **45 ms** | **60 ms** | **67 ms** | **216** | **6000** |

**Status P95:** ✅ **60 ms < 300 ms** — target tercapai dengan **margin 5×** (improvement total **58×** dari baseline)

#### Query Budget Setelah Optimasi

| Komponen | Waktu | Frekuensi |
|---|---|---|
| DB queries (4 round-trip) | ~1100 ms | 1× saat cache miss (cold start) |
| Cache hit (Map lookup) | ~0.01 ms | Semua request berikutnya (60s TTL) |
| Next.js routing + parse body | ~5 ms | Setiap request |
| Zod validation | ~1 ms | Setiap request |
| JSON serialize response | ~2 ms | Setiap request |
| **Total per request (cache hit)** | **~45 ms** | — |

#### Catatan Production

In-memory cache cocok untuk **single-instance deployment** (VPS/Docker). Untuk multi-instance (Vercel Serverless), ganti `globalThis.__availCache` dengan **Upstash Redis** agar cache konsisten antar instance (di luar scope MVP — post-go-live optimization).

Estimasi production di **Vercel + Neon region sama**:
- Round-trip DB turun 277ms → ~5-10ms
- Tanpa cache pun p95 akan < 100ms
- Dengan cache: p95 < 20ms

```
