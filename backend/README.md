# Backend MUSE AI PROMPT STUDIO

Cloudflare Worker proxy pribadi untuk Meta Model API. Status saat ini:
**frontend sudah terhubung ke backend mock/lokal dan teruji; backend belum
dideploy dan belum memakai saldo.**

## Keputusan yang sudah diterapkan

- Platform: Cloudflare Workers.
- Model server-side: `muse-spark-1.3` Standard mode.
- Video: MP4 saja, maksimum 25 MB dan 30 detik menurut metadata browser.
- Gambar: JPEG/PNG/WebP/GIF, maksimum 10 MB.
- Maksimum 20 analisis/hari.
- Batas biaya uji: US$1/hari.
- Media Meta diberi kedaluwarsa 1 jam dan dihapus setelah analisis.
- Hasil JSON tidak disimpan di backend.
- Frontend GitHub Pages tidak memegang Meta API key.

## Endpoint

- `GET /health`
- `POST /v1/auth/login`
- `POST /v1/analyze`
- `GET /v1/usage`

## Secret yang wajib dipasang pemilik

Pasang sebagai **Worker Secret** di dashboard Cloudflare, bukan di GitHub,
bukan di `wrangler.jsonc`, dan jangan kirim nilainya melalui chat:

```text
MODEL_API_KEY
APP_PASSPHRASE
SESSION_SIGNING_KEY
```

Alternatif `APP_PASSPHRASE_HASH` berisi SHA-256 hex dari passphrase juga
didukung. Untuk kemudahan dari iPhone, `APP_PASSPHRASE` sebagai Worker Secret
lebih sederhana; backend membandingkannya melalui hash dan perbandingan
constant-time.

`SESSION_SIGNING_KEY` harus berupa teks acak panjang yang berbeda dari
passphrase dan Meta API key.

Panduan lengkap dari iPhone:
`../docs/PANDUAN_DEPLOY_CLOUDFLARE_IPHONE.md`.

## Sebelum deploy

1. Tentukan origin GitHub Pages final, lalu ganti `ALLOWED_ORIGIN` di
   `wrangler.jsonc`. Contoh: `https://USERNAME.github.io`.
2. Buat database D1 bernama `muse-ai-prompt-studio-api`.
3. Jalankan `migrations/0001_ledger.sql` pada database tersebut.
4. Aktifkan blok `d1_databases` di `wrangler.jsonc` dan isi `database_id`
   dari Cloudflare. Tanpa D1, ledger hanya berada di memori Worker dan tidak
   cukup kuat untuk batas biaya produksi.
5. Hubungkan repository ke Cloudflare Workers Builds dengan root directory
   `backend`, atau deploy memakai Wrangler dari lingkungan pengembangan.
6. Pasang tiga Worker Secret di atas melalui dashboard Cloudflare.
7. Periksa `GET /health` dari browser.
8. Baru hubungkan frontend dan lakukan uji berbayar kecil dalam batas US$1.

## Pengujian lokal tanpa biaya

```bash
npm test
npm run check
npm run mock
```

`npm run mock` menyajikan frontend dan API mock pada
`http://127.0.0.1:8787`. Di frontend, isi URL backend yang sama dan
passphrase mock lokal yang ditampilkan server. Test dan mock memakai Meta
client palsu dan tidak menghubungi `api.meta.ai`.

## Catatan keamanan dan batas MVP

- Durasi video saat ini berasal dari metadata browser; backend belum
  mem-parse durasi MP4 secara mandiri. Batas ukuran, jumlah request, output
  token, dan budget harian tetap menjadi pengaman biaya.
- Request yang gagal setelah panggilan model dimulai tidak di-retry otomatis,
  untuk menghindari biaya ganda yang tidak diketahui.
- Idempotency key yang sama tidak dapat dipakai ulang, termasuk setelah gagal.
  Frontend harus membuat key baru hanya setelah pengguna sengaja mencoba lagi.
- Bila penghapusan file Meta gagal, file tetap memiliki kedaluwarsa 1 jam.
- MOV/HEVC ditolak. Konversi otomatis memerlukan layanan FFmpeg terpisah.
