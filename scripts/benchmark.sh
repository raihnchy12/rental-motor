#!/usr/bin/env bash
set -e

# Pastikan autocannon ter-install
if ! npx --yes autocannon --version >/dev/null 2>&1; then
  echo "📦 Install autocannon sebagai dev dependency dulu:"
  echo "   pnpm add -D autocannon"
  exit 1
fi

echo "🚀 Benchmark POST /api/availability (100 req, 10 koneksi paralel, 30 detik)..."
echo "   Pastikan 'pnpm dev' menyala di terminal lain."
echo ""

npx autocannon \
  -c 10 \
  -d 30 \
  -m POST \
  -H "Content-Type: application/json" \
  -H "x-benchmark-bypass: true" \
  -b '{"mulai":"2026-12-20T10:00:00+07:00","selesai":"2026-12-20T14:00:00+07:00"}' \
  http://localhost:3000/api/availability

echo ""
echo "📊 Catat hasil di README (bagian 'Performance')."
echo "   Fokus pada kolom '97.5%' di baris 'Latency' → proxy p95 (upper bound)."