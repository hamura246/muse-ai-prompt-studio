# Rancangan Backend Meta Model API — MUSE AI PROMPT STUDIO

Tanggal: 14 Desember 2026  
Status: **Cloudflare + MP4 saja + batas uji US$1 disetujui pengguna pada
14 Desember 2026**. Backend mock/lokal kemudian dibuat dan diuji tanpa biaya.
Belum ada akun dibuat, backend dideploy, API key dipasang, billing diaktifkan,
request berbayar dikirim, atau frontend diubah.

## 1. Tujuan

Menambahkan tombol **Analisis Otomatis** pada frontend GitHub Pages tanpa
menaruh secret di browser:

```text
iPhone
  -> GitHub Pages: MUSE AI PROMPT STUDIO
  -> Backend pribadi: auth, validasi, rate limit, batas biaya
       -> Meta Model API Files: upload media sementara
       -> Meta Model API Responses: analisis + JSON Schema
       -> Meta Model API Files: hapus media
  -> JSON analisis mengisi formulir yang sudah ada
  -> Pengguna memeriksa hasil
  -> Generate prompt CapCut AI + @image
```

Alur Copy/Paste ke Wally tetap dipertahankan sebagai fallback gratis/manual.
Backend ini memanggil model Muse melalui Meta Model API, bukan Wally sebagai
personal agent.

## 2. Rekomendasi platform

### Pilihan utama: Cloudflare Workers

Alasan:

- Cocok sebagai proxy tipis: autentikasi, validasi, meneruskan upload, memanggil
  Meta Model API, dan mengembalikan JSON.
- Batas request body Cloudflare Free yang terdokumentasi adalah 100 MB,
  jauh lebih lega daripada batas body fungsi Vercel/Netlify untuk video.
- Secret terenkripsi tersedia melalui konfigurasi Worker.
- Workers KV/D1 dapat dipakai untuk rate limit, ledger pemakaian, dan
  idempotency.
- Frontend tetap di GitHub Pages; backend hanya satu Worker kecil.
- Workers Free menyediakan 100.000 request/hari, tetapi hanya 10 ms CPU per
  invocation. Waktu menunggu `fetch()` ke Meta tidak dihitung sebagai CPU,
  namun parsing multipart/auth/JSON harus dibuat sangat ringan dan diuji.
  Bila CPU free tidak cukup, Workers Paid mulai US$5/bulan menurut snapshot
  dokumentasi 14 Desember 2026. Upgrade hanya setelah bukti uji dan persetujuan.

Batas aplikasi awal yang disarankan jauh di bawah batas platform:

- Video MP4 maksimum **25 MB**.
- Durasi maksimum **30 detik**.
- Gambar maksimum **10 MB**.
- Satu analisis berjalan pada satu waktu per pengguna.
- Maksimum awal **20 analisis/hari**.
- Batas biaya harian yang dapat dikonfigurasi, misalnya US$1/hari untuk uji.

### Alternatif: Supabase Edge Functions

Kelebihan: Auth, Postgres, Storage, dan Edge Functions berada dalam satu
platform; cocok bila nanti proyek memang memakai Supabase sebagai database
studio. Batas terdokumentasi: memori 256 MB, CPU 2 detik, wall clock Free
150 detik, dan request idle timeout 150 detik.

Kekurangan untuk MVP ini: lebih banyak komponen yang harus dibuat dan dijaga,
serta upload video besar harus dirancang hati-hati agar tidak memenuhi memori.
Pilih Supabase bila keputusan studio memang menyatukan backend dan database
di Supabase.

### Tidak direkomendasikan untuk upload video langsung

- **Vercel Functions**: request body default 4,5 MB; opsi 20 MiB masih beta dan
  memiliki syarat tertentu. Video iPhone mudah melewati batas ini.
- **Netlify Functions**: payload buffered 6 MB dan binary efektif sekitar
  4,5 MB. Tidak cocok sebagai jalur upload video utama.

Keduanya tetap bisa dipakai bila upload diarahkan dulu ke object storage,
tetapi itu menambah kompleksitas yang tidak dibutuhkan MVP.

## 3. Struktur repository yang diusulkan

Frontend yang sudah ada tidak dipindah. Backend ditambahkan sebagai folder
terpisah dan tidak ikut disajikan sebagai secret oleh GitHub Pages:

```text
muse-ai-prompt-studio/
├── index.html
├── styles.css
├── app.js
├── README.md
├── .nojekyll
├── backend/
│   ├── package.json
│   ├── wrangler.jsonc
│   ├── src/
│   │   ├── index.ts
│   │   ├── auth.ts
│   │   ├── analyze.ts
│   │   ├── meta-model-api.ts
│   │   ├── schema.ts
│   │   ├── limits.ts
│   │   └── errors.ts
│   └── test/
│       ├── auth.test.ts
│       ├── analyze.test.ts
│       └── schema.test.ts
└── docs/
    ├── AUDIT_API_MUSE.md
    └── RANCANGAN_BACKEND_META_MODEL_API.md
```

Tidak ada `.dev.vars`, `.env`, API key, passcode, atau signing key di Git.
File-file tersebut wajib masuk `.gitignore` sebelum implementasi.

## 4. Endpoint backend aplikasi

Base URL contoh setelah deploy:
`https://muse-prompt-api.<subdomain>.workers.dev`

### `GET /health`

Tanpa auth. Hanya mengembalikan status dan versi, tanpa konfigurasi sensitif.

```json
{ "ok": true, "service": "muse-ai-prompt-studio-api", "version": "0.1.0" }
```

### `POST /v1/auth/login`

Untuk pemakaian pribadi satu pemilik. Pengguna memasukkan passphrase panjang
yang hanya ia ketahui. Passphrase tidak disimpan di frontend dan tidak ditulis
di repository.

Request:

```json
{ "passphrase": "..." }
```

Response:

```json
{
  "access_token": "token-bertanda-tangan-berumur-pendek",
  "expires_in": 43200
}
```

Ketentuan:

- Backend membandingkan passphrase dengan hash/secret yang disimpan sebagai
  Worker Secret, memakai perbandingan constant-time.
- Token sesi ditandatangani HMAC dengan `SESSION_SIGNING_KEY`, umur maksimum
  12 jam, disimpan frontend hanya di `sessionStorage`.
- Login dibatasi, misalnya 5 percobaan gagal per 15 menit per IP.
- CORS hanya mengizinkan origin GitHub Pages resmi aplikasi. CORS bukan
  pengganti auth.
- Bila aplikasi nanti dibuka untuk banyak pengguna, ganti login pribadi ini
  dengan auth pengguna sungguhan dan kuota per pengguna.

### `POST /v1/analyze`

Header:

```text
Authorization: Bearer <token-sesi-aplikasi>
Idempotency-Key: <uuid-dari-frontend>
Content-Type: multipart/form-data
```

Form fields:

| Field | Isi |
|---|---|
| `media` | File MP4 atau gambar |
| `settings` | JSON string: judul, target, rasio, durasi, preserve list, @image |
| `client_media` | JSON string: tipe, nama file, ukuran, dimensi, durasi dari browser |

Response sukses:

```json
{
  "request_id": "uuid",
  "analysis": {
    "project": {},
    "scene_analysis": {},
    "face_replacement": {},
    "negative_prompt": ""
  },
  "usage": {
    "model": "muse-spark-1.3",
    "input_tokens": 0,
    "output_tokens": 0,
    "estimated_cost_usd": 0
  },
  "media_deleted": true
}
```

Model tidak boleh dipilih bebas oleh frontend. Backend menetapkan model dari
konfigurasi server, awalnya `muse-spark-1.3` Standard mode.

### `GET /v1/usage`

Memerlukan token sesi. Mengembalikan jumlah analisis hari ini, token, estimasi
biaya, dan sisa batas harian. Tidak mengembalikan media, prompt, atau secret.

## 5. Alur analisis backend

1. Periksa method, origin, token sesi, dan `Idempotency-Key`.
2. Periksa ledger: request yang sama tidak boleh menimbulkan panggilan berbayar
   kedua.
3. Periksa kuota harian dan batas biaya sebelum upload.
4. Validasi multipart, ukuran, MIME, ekstensi, dan magic bytes.
   - Video: hanya `video/mp4` pada MVP.
   - Gambar: JPEG, PNG, WebP, atau GIF.
   - Tolak MOV/HEVC dengan pesan yang jelas; jangan diam-diam mengganti ekstensi.
5. Buat instruksi analisis di server dari settings yang sudah divalidasi.
   Instruksi wajib mempertahankan konsep asli dan instruksi `@image`.
6. Upload media ke `POST https://api.meta.ai/v1/files` dengan
   `purpose=user_data` dan `expires_after` 1 jam.
7. Panggil `POST https://api.meta.ai/v1/responses` dengan:
   - `model: "muse-spark-1.3"`;
   - `input_text` berisi instruksi analisis;
   - `input_video` atau `input_image` berisi `file_id`;
   - `text.format` JSON Schema strict;
   - reasoning effort awal `medium` untuk diuji terhadap kualitas/biaya;
   - `max_output_tokens` awal 4.000.
8. Parse dan validasi JSON terhadap skema aplikasi.
9. Catat `usage` dan estimasi biaya ke ledger.
10. Hapus file Meta dengan `DELETE /v1/files/{file_id}` dalam blok `finally`.
11. Kembalikan JSON analisis ke frontend.

Bila penghapusan gagal, backend tetap melaporkan `media_deleted: false`,
mencatat file ID untuk pembersihan terjadwal, dan mengandalkan kedaluwarsa
1 jam sebagai pengaman kedua. File ID tidak ditampilkan ke pengguna biasa.

## 6. Skema JSON analisis

Skema dibuat strict: semua field wajib, `additionalProperties: false`, dan
timeline berupa array objek.

```json
{
  "project": {
    "title": "string",
    "target": "CapCut AI",
    "aspect_ratio": "9:16",
    "duration_seconds": 8
  },
  "scene_analysis": {
    "subject": "string",
    "action": "string",
    "setting": "string",
    "camera_shot": "string",
    "camera_movement": "string",
    "lighting": "string",
    "mood": "string",
    "dialogue": "string",
    "timeline": [
      { "time": "0-2s", "event": "string" }
    ]
  },
  "face_replacement": {
    "enabled": true,
    "reference": "@image",
    "subject": "main character",
    "instruction": "string"
  },
  "negative_prompt": "string"
}
```

Aturan prompt server:

- Pertahankan konsep, komposisi, aksi, timing, ekspresi, latar, kamera, dan
  pencahayaan referensi sesuai checklist pengguna.
- Jangan mengarang dialog yang tidak terdengar; tulis string kosong atau
  penanda tidak terdeteksi sesuai skema final.
- Pisahkan fakta visual dari dugaan.
- Instruksi `@image` harus mempertahankan identitas wajah referensi secara
  konsisten tanpa mengubah konsep adegan.
- Hasil analisis adalah draf yang wajib diperiksa pengguna sebelum generate.

## 7. Secret dan konfigurasi

Worker Secrets:

```text
MODEL_API_KEY
APP_PASSPHRASE_HASH
SESSION_SIGNING_KEY
```

Variabel non-secret:

```text
ALLOWED_ORIGIN=https://<username>.github.io
META_MODEL=muse-spark-1.3
MAX_VIDEO_BYTES=26214400
MAX_IMAGE_BYTES=10485760
MAX_DURATION_SECONDS=30
MAX_ANALYSES_PER_DAY=20
DAILY_BUDGET_USD=1
```

Catatan:

- `MODEL_API_KEY` hanya dimasukkan pemilik melalui dashboard/CLI resmi
  Cloudflare sebagai secret. Jangan mengirimnya melalui chat.
- Origin GitHub Pages final harus diketahui sebelum deploy.
- Token sesi aplikasi bukan Meta API key dan tidak dapat dipakai memanggil Meta
  secara langsung.
- Rotasi secret harus menjadi prosedur tertulis sebelum produksi.

## 8. Rate limit, biaya, dan idempotency

Gunakan D1 untuk ledger yang konsisten, atau KV untuk MVP sangat sederhana.
Rekomendasi: **D1**, karena pencatatan request/biaya dan idempotency lebih
mudah diaudit.

Tabel konseptual:

```text
analysis_requests
- request_id (primary key)
- idempotency_key_hash
- status: processing | completed | failed
- media_type
- media_bytes
- model
- input_tokens
- output_tokens
- estimated_cost_usd
- created_at
- completed_at
- error_code
```

Tidak menyimpan file media, passphrase, Meta API key, atau prompt lengkap.
Menyimpan hasil JSON untuk pemulihan respons yang terputus adalah keputusan
privasi terpisah; MVP awal tidak menyimpannya. Bila request selesai tetapi
respons hilang, pengguna harus menjalankan analisis baru dan dapat terkena
biaya lagi. Alternatifnya adalah cache hasil terenkripsi/terbatas 24 jam.

Pengaman biaya:

- Periksa kuota sebelum upload dan sebelum panggilan model.
- Satu request aktif per pemilik.
- Timeout backend yang jelas dan retry hanya untuk kegagalan jaringan/429/5xx
  yang aman; jangan retry otomatis panggilan model yang status biayanya tidak
  diketahui.
- Setelah `usage` diterima, hitung estimasi dari tarif server-side dan kunci
  analisis berikutnya bila batas harian tercapai.
- Dashboard billing Meta tetap menjadi sumber kebenaran biaya.

## 9. Error handling

Format error aplikasi:

```json
{
  "error": {
    "code": "UNSUPPORTED_MEDIA_TYPE",
    "message": "Video harus berformat MP4 untuk analisis otomatis.",
    "request_id": "uuid"
  }
}
```

Kode minimum:

| HTTP | Kode | Arti |
|---:|---|---|
| 400 | `INVALID_REQUEST` | Settings/multipart tidak valid |
| 401 | `UNAUTHORIZED` | Token sesi tidak ada/kedaluwarsa |
| 403 | `FORBIDDEN_ORIGIN` | Origin tidak diizinkan |
| 409 | `REQUEST_IN_PROGRESS` | Idempotency key sedang diproses |
| 413 | `MEDIA_TOO_LARGE` | File melewati batas aplikasi |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | Bukan MP4/gambar yang didukung |
| 429 | `DAILY_LIMIT_REACHED` | Kuota/budget harian habis |
| 502 | `MODEL_API_ERROR` | Meta Model API mengembalikan error |
| 504 | `MODEL_API_TIMEOUT` | Analisis melewati timeout |

Pesan ke pengguna tidak boleh memuat API key, header Authorization, stack
trace, atau respons mentah yang sensitif.

## 10. Perubahan frontend pada tahap implementasi

Belum dilakukan pada tahap rancangan ini. Nanti frontend ditambah:

- Pengaturan **Backend URL**.
- Login passphrase dan status sesi.
- Tombol **Analisis Otomatis dengan Meta Model API**.
- Indikator upload/analisis dan tombol batal bila memungkinkan.
- Peringatan MP4, ukuran, durasi, dan estimasi bahwa analisis memakai saldo API.
- Hasil JSON otomatis mengisi formulir yang sama seperti impor Copy/Paste.
- Fallback Copy/Paste tetap terlihat bila backend/API gagal.
- Feature flag agar tombol otomatis dapat dimatikan tanpa menghapus frontend.

Backend URL bukan secret. Passphrase dan token sesi tidak boleh ditulis ke
kode atau `localStorage` permanen.

## 11. MOV/HEVC dari iPhone

Meta Model API hanya mendokumentasikan `video/mp4`. Pilihan bertahap:

1. **MVP:** terima MP4 saja; frontend memberi petunjuk ekspor/konversi.
2. **Tahap lanjut:** layanan konversi FFmpeg di container/server kecil.
   Cloudflare Worker biasa bukan tempat yang tepat untuk transcode video.
3. Alternatif: analisis beberapa frame gambar + audio terpisah, tetapi ini
   menurunkan pemahaman gerakan/timing dan bukan pengganti penuh video.

Keputusan konversi otomatis memerlukan rancangan dan persetujuan biaya
terpisah.

## 12. Rencana pengujian

### Tanpa biaya API

- Unit test auth, CORS, validasi file, schema, error mapping, dan ledger.
- Mock Meta Files/Responses untuk sukses, 400, 401, 429, 500, timeout, JSON
  tidak valid, dan kegagalan hapus file.
- Uji CPU/memori Worker dengan MP4 mendekati 25 MB.
- Uji iPhone Safari: login, upload, error MOV, file terlalu besar, sesi
  kedaluwarsa, dan fallback Copy/Paste.
- Pastikan tidak ada secret di bundle frontend, log, atau repository.

### Uji berbayar terkendali, setelah persetujuan budget

1. Satu gambar kecil.
2. Satu MP4 5–8 detik, 9:16, tanpa dialog penting.
3. Satu MP4 dengan dialog untuk menilai audio Muse Spark 1.3.
4. Bandingkan JSON, timeline, instruksi `@image`, token, biaya, dan latensi.
5. Verifikasi file Meta terhapus dan ledger biaya cocok dengan dashboard.
6. Baru putuskan model/reasoning effort dan batas harian produksi.

## 13. Rollout bertahap

1. **Rancangan ini** — selesai, menunggu keputusan platform.
2. **Backend mock lokal** — tanpa akun Meta dan tanpa biaya.
3. **Deploy backend pribadi** — memerlukan akun Cloudflare/Supabase dan secret
   yang dimasukkan pemilik.
4. **Verifikasi akun/billing Meta Model API** — manual oleh pemilik.
5. **Uji berbayar kecil** — batas biaya eksplisit sebelum request pertama.
6. **Hubungkan frontend** — feature flag, fallback Copy/Paste tetap aktif.
7. **QC iPhone + CapCut AI** — hasil prompt diuji pada generate nyata.

## 14. Keputusan yang dibutuhkan

1. Platform: **Cloudflare Workers** direkomendasikan, atau Supabase?
2. Batas uji: misalnya maksimum **US$1** untuk uji pertama dan **US$1/hari**
   selama masa percobaan?
3. MVP hanya MP4 maksimum 25 MB/30 detik, tanpa konversi MOV otomatis?
4. Login passphrase pribadi satu pemilik diterima untuk MVP?
5. Hasil JSON tidak disimpan di backend pada MVP, demi privasi?

## Sumber resmi

- Meta Model API overview: https://dev.meta.ai/docs/overview
- Meta authentication: https://dev.meta.ai/docs/authentication
- Meta media understanding: https://dev.meta.ai/docs/media-understanding
- Meta file handling: https://dev.meta.ai/docs/file-handling
- Meta structured output: https://dev.meta.ai/docs/structured-output
- Meta pricing/rate limits: https://dev.meta.ai/docs/pricing-rate-limits
- Cloudflare Workers limits: https://developers.cloudflare.com/workers/platform/limits/
- Cloudflare Workers pricing: https://developers.cloudflare.com/workers/platform/pricing/
- Cloudflare Workers secrets: https://developers.cloudflare.com/workers/configuration/secrets/
- Supabase Edge Functions limits: https://supabase.com/docs/guides/functions/limits
- Vercel Functions request body: https://vercel.com/changelog/vercel-functions-now-support-request-bodies-up-to-20mib
- Netlify Functions configuration: https://docs.netlify.com/build/functions/configuration/
