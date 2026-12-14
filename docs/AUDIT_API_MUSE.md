# Audit API Muse — MUSE AI PROMPT STUDIO

Tanggal audit: 14 Desember 2026  
Status: **read-only**. Tidak ada API key dibuat, tidak ada request berbayar
dikirim, tidak ada Gateway/agent/konfigurasi/skill Muse lama diubah, dan
frontend Tahap 1 tidak diubah.

## Kesimpulan utama

Ada dua hal berbeda yang sama-sama memakai nama Muse:

1. **Muse personal agent** — produk tempat Wally berjalan, lengkap dengan
   memori, skill, komputer, connector, dan persetujuan pengguna.
   Dokumentasi internal yang tersedia **tidak mendokumentasikan API publik**
   agar aplikasi web eksternal dapat mengirim pesan/media langsung ke Wally
   atau memanggil memori/skill Wally. Connector Muse adalah arah sebaliknya:
   Muse menghubungi layanan eksternal melalui API/MCP layanan tersebut.
   Karena itu, endpoint untuk “chat ke Wally dari GitHub Pages” tidak boleh
   dikarang.

2. **Meta Model API** — API inferensi resmi untuk model Muse seperti
   Muse Spark dan Muse Wonder. API ini dapat dipakai aplikasi sendiri untuk
   menganalisis gambar/video dan mengembalikan JSON. Namun API ini memanggil
   **model**, bukan Wally sebagai personal agent; ia tidak otomatis membawa
   memori pengguna, skill studio, Gateway, atau konteks percakapan Muse.

Jadi pilihannya:

- **Copy/Paste ke Wally** bila ingin analisis oleh personal agent yang sama.
- **Meta Model API melalui backend** bila ingin tombol analisis otomatis di
  aplikasi. Ini layanan dan billing terpisah dari langganan Muse personal.

## Endpoint resmi Meta Model API yang terverifikasi

Base URL: `https://api.meta.ai/v1`

| Kebutuhan | Endpoint | Catatan |
|---|---|---|
| Analisis gambar/video + JSON | `POST /v1/responses` | Jalur yang direkomendasikan untuk video |
| Upload media | `POST /v1/files` | `purpose=user_data`, hasil berupa `file_id` |
| Hapus media terunggah | `DELETE /v1/files/{file_id}` | Wajib untuk kebersihan/privasi |
| Alternatif teks/gambar | `POST /v1/chat/completions` | Video tidak tersedia pada permukaan ini menurut panduan coding agents |
| Alternatif format Anthropic | `POST /v1/messages` | Tidak diperlukan untuk aplikasi ini |

Autentikasi memakai header `Authorization: Bearer $MODEL_API_KEY`.
API key dibuat di dashboard Meta Model API. Dokumentasi resmi secara eksplisit
melarang menaruh key di kode browser/mobile dan menyuruh mem-proxy request
melalui server yang dikendalikan pengembang.

## Kemampuan media

- Model Muse Spark/Wonder menerima input teks, gambar, video, audio, dan PDF,
  lalu mengembalikan teks.
- Gambar dapat dikirim sebagai URL publik, base64 data URL, atau `file_id`.
- Video diunggah melalui Files API lalu dirujuk dengan `input_file` atau
  `input_video` berisi `file_id` pada Responses API. URL publik/base64 juga
  didokumentasikan untuk `input_video`.
- Format video yang didokumentasikan hanya **`video/mp4`**.
  Video iPhone berformat MOV/HEVC belum tentu diterima; backend perlu menolak
  dengan pesan jelas atau mengonversinya ke MP4.
- Inline file maksimum 50 MB. Upload Files API maksimum 1 GiB, dengan total
  penyimpanan tim 100 GiB.
- File terunggah secara default **tidak kedaluwarsa**. Gunakan
  `expires_after` minimum 1 jam dan tetap hapus file setelah analisis selesai.
- Maksimum 50 gambar per request.
- Audio pada Muse Spark 1.3 dinyatakan belum sepenuhnya didukung dan kualitas
  respons dapat menurun. Untuk dialog penting, uji Muse Spark 1.2 atau
  layanan transkripsi terpisah; jangan menganggap transkrip 1.3 selalu akurat.

## JSON terstruktur

Meta Model API mendukung structured output dengan JSON Schema:

- Responses API: gunakan `text.format`.
- Chat Completions: gunakan `response_format`.
- Jangan memakai `response_format` untuk structured output di Responses API.
- Gunakan `strict: true`, `additionalProperties: false`, dan daftar `required`
  lengkap agar bentuk JSON stabil.

Structured output menjamin bentuk JSON, bukan kebenaran analisis visual.
Hasil tetap perlu QC dan dapat diedit pengguna sebelum dipakai di CapCut AI.

## Model dan biaya snapshot 14 Desember 2026

Harga pay-as-you-go per 1 juta token:

| Model | Input | Output | Catatan |
|---|---:|---:|---|
| `muse-spark-1.3` Standard | US$1,25 | US$4,25 | Rekomendasi awal untuk uji analisis |
| `muse-wonder-1.0` Standard | US$4,00 | US$20,00 | Masih preview; jauh lebih mahal |
| `muse-spark-1.3-contributor` | US$0,10 | US$0,20 | Murah, tetapi konten boleh dipakai melatih model Meta |
| `muse-ember-1.1` Standard | US$0,07 | US$0,35 | Perlu uji media sebelum dipilih |

Untuk referensi wajah/video pribadi, **Standard mode** adalah pilihan yang
tepat karena konten tidak dipakai untuk melatih model Meta. Contributor mode
tidak direkomendasikan untuk aplikasi ini.

Biaya per video belum dapat dijanjikan dari dokumentasi saja karena token
media bergantung pada resolusi, durasi, frame, audio, reasoning, dan output.
Endpoint token counting dan `usage` pada respons harus dipakai saat uji
berbayar pertama. Reasoning token ikut dihitung sebagai output.

Rate limit dokumentasi untuk `muse-spark-1.3` dan `muse-wonder-1.0` adalah
3.000 request/menit dan 4.000.000 token/menit per tim. Batas aplikasi sendiri
tetap harus jauh lebih kecil untuk mencegah penyalahgunaan dan biaya tak
terkendali.

## Ketersediaan wilayah dan akun

- Indonesia tidak tercantum dalam daftar Restricted Territories pada kebijakan
  geografis yang diaudit.
- Itu **belum membuktikan** akun/billing Meta Model API pasti dapat dibuat dari
  Indonesia, karena layanan hanya boleh diakses di yurisdiksi yang diaktifkan
  Meta dan ketersediaan dapat berubah.
- Verifikasi berikutnya bersifat manual oleh pemilik akun: masuk ke dashboard
  resmi, periksa akses Model API dan billing. Jangan mengirim API key ke chat.

## CORS dan GitHub Pages

Audit tidak menemukan dokumentasi CORS yang mengizinkan pemanggilan langsung
yang aman dari browser. Terlepas dari CORS, pemanggilan langsung tetap tidak
boleh dilakukan karena API key akan terlihat oleh siapa pun yang membuka
GitHub Pages.

Arsitektur aman yang direkomendasikan:

```text
iPhone
  -> GitHub Pages (frontend statis, tanpa secret)
  -> Backend pribadi/serverless (auth pengguna, rate limit, validasi file)
       -> POST https://api.meta.ai/v1/files
       -> POST https://api.meta.ai/v1/responses
       -> DELETE https://api.meta.ai/v1/files/{file_id}
  -> JSON analisis kembali ke frontend
```

Backend dapat berupa Cloudflare Workers, Vercel/Netlify Functions, Supabase
Edge Functions, atau server kecil. Pilihan final perlu persetujuan terpisah,
terutama bila ada biaya, akun baru, atau kebutuhan konversi MOV ke MP4.

Backend minimal harus memiliki:

- `MODEL_API_KEY` hanya sebagai environment secret.
- Autentikasi pemilik aplikasi; endpoint publik tanpa auth dapat disalahgunakan
  untuk menghabiskan saldo.
- Batas ukuran file, durasi, tipe MIME, jumlah request, dan biaya harian.
- Origin allowlist sebagai lapisan tambahan, bukan satu-satunya keamanan.
- Validasi MP4 dan pesan jelas untuk MOV/HEVC.
- `expires_after` pada upload dan penghapusan file setelah analisis.
- Timeout, retry terbatas untuk 429/5xx, dan pesan error tanpa membocorkan key.
- Log metadata secukupnya tanpa menyimpan media atau prompt pribadi.

## Rancangan request analisis

1. Frontend mengirim media dan pengaturan proyek ke backend pribadi.
2. Backend memvalidasi auth, ukuran, durasi, dan format.
3. Backend mengunggah MP4/gambar ke `POST /v1/files` dengan
   `purpose=user_data` dan masa kedaluwarsa pendek.
4. Backend memanggil `POST /v1/responses` dengan:
   - model awal `muse-spark-1.3`;
   - `input_text` berisi instruksi mempertahankan konsep asli dan `@image`;
   - `input_video` atau `input_image` berisi `file_id`;
   - `text.format` JSON Schema strict sesuai skema aplikasi;
   - batas `max_output_tokens` dan reasoning effort yang diuji.
5. Backend memvalidasi JSON, menghapus file, lalu mengembalikan JSON ke frontend.
6. Frontend mengisi formulir yang sudah ada; pengguna tetap memeriksa sebelum
   generate prompt CapCut AI.

## Keputusan yang dibutuhkan sebelum implementasi

1. Tetap Copy/Paste ke Wally, atau lanjut otomatis melalui Meta Model API?
2. Bila otomatis: setujui pembuatan/pemeriksaan akun dan billing Meta Model API.
3. Pilih backend/serverless dan batas biaya uji pertama.
4. Setujui uji berbayar kecil dengan satu gambar dan satu video MP4 pendek.
5. Tentukan apakah MOV iPhone harus dikonversi otomatis atau pengguna diminta
   menyediakan MP4.

## Sumber resmi

- Meta Model API overview: https://dev.meta.ai/docs/overview
- Authentication: https://dev.meta.ai/docs/authentication
- Media understanding: https://dev.meta.ai/docs/media-understanding
- File handling: https://dev.meta.ai/docs/file-handling
- Structured output: https://dev.meta.ai/docs/structured-output
- Pricing and rate limits: https://dev.meta.ai/docs/pricing-rate-limits
- Muse Wonder: https://dev.meta.ai/docs/muse-wonder
- Geographic Use Policy: https://dev.meta.ai/legal/geographic-use-policy
