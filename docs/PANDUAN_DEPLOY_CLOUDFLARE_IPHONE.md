# Panduan Deploy Cloudflare dari iPhone — MUSE AI PROMPT STUDIO

Tanggal disiapkan: 14 Desember 2026  
Status: **panduan saja**. Panduan ini tidak membuat akun, tidak mendeploy,
tidak memasang secret, tidak mengaktifkan billing, dan tidak memakai saldo.

Target akhir tahap ini:

```text
GitHub Pages frontend
  -> Cloudflare Worker: muse-ai-prompt-studio-api
  -> D1: muse-ai-prompt-studio-api
  -> Meta Model API (baru setelah akun/billing/key disetujui)
```

Batas yang tetap berlaku:

- Video otomatis hanya MP4, maksimum 25 MB dan 30 detik.
- Maksimum 20 analisis/hari.
- Batas biaya uji US$1/hari.
- Jangan kirim passphrase, signing key, atau Meta API key melalui chat.
- Jangan menaruh secret di GitHub, `wrangler.jsonc`, screenshot, atau frontend.

## Gambaran urutan yang aman

1. Pastikan frontend sudah online di GitHub Pages dan catat origin-nya.
2. Buat akun Cloudflare dan database D1.
3. Jalankan SQL ledger di D1 Console.
4. Edit `backend/wrangler.jsonc` di GitHub: origin + binding D1.
5. Hubungkan repository ke Cloudflare Workers Builds.
6. Deploy Worker.
7. Pasang secret login melalui dashboard Cloudflare.
8. Uji `/health`, login frontend, dan pemakaian.
9. Berhenti sebelum Meta API key/billing bila belum siap.

Urutan ini menghindari Worker online tanpa ledger D1 yang benar.

---

## Tahap 0 — Siapkan data yang akan dipakai

Catat empat nilai berikut di aplikasi Notes iPhone. Jangan catat secret di
catatan yang dibagikan.

| Data | Contoh | Catatan |
|---|---|---|
| URL frontend | `https://USERNAME.github.io/muse-ai-prompt-studio/` | URL GitHub Pages final |
| Origin frontend | `https://USERNAME.github.io` | Hanya skema + host, tanpa nama repository |
| Nama Worker | `muse-ai-prompt-studio-api` | Harus sama dengan `name` di `wrangler.jsonc` |
| Nama D1 | `muse-ai-prompt-studio-api` | Database ledger |

Siapkan juga:

- Passphrase pemilik yang panjang dan unik. Ini yang nanti diketik di frontend.
- `SESSION_SIGNING_KEY`: teks acak panjang yang berbeda dari passphrase.
  Simpan di password manager. Nilai ini tidak pernah diketik di frontend.
- Akses ke akun GitHub pemilik repository.
- Akses ke email untuk membuat/verifikasi akun Cloudflare.

Jangan memakai passphrase GitHub, Cloudflare, email, atau Meta sebagai
passphrase aplikasi.

## Tahap 1 — Pastikan repository dan GitHub Pages benar

Repository harus berisi struktur ini di root:

```text
index.html
styles.css
app.js
README.md
.nojekyll
backend/
  package.json
  wrangler.jsonc
  migrations/0001_ledger.sql
  src/
docs/
```

Dari iPhone:

1. Buka Safari dan masuk ke `github.com`.
2. Buka repository `muse-ai-prompt-studio`.
3. Pastikan folder `backend` terlihat. Bila belum, upload isi paket terbaru
   melalui **Add file → Upload files**.
4. Buka **Settings → Pages**.
5. Pastikan sumbernya branch `main`, folder `/ (root)`.
6. Buka URL GitHub Pages dan pastikan panel **Analisis otomatis via backend
   pribadi** terlihat.
7. Catat origin. Contoh URL
   `https://hamura246.github.io/muse-ai-prompt-studio/` berarti origin-nya
   hanya `https://hamura246.github.io`.

Repository publik tidak masalah selama tidak ada secret di dalamnya. Database
ID D1 dan origin bukan secret, tetapi passphrase/signing key/API key adalah
secret.

## Tahap 2 — Buat akun Cloudflare

1. Buka `dash.cloudflare.com` di Safari.
2. Pilih **Sign up** bila belum punya akun.
3. Buat akun dengan email yang Anda kendalikan.
4. Verifikasi email bila diminta.
5. Aktifkan autentikasi dua faktor pada akun Cloudflare bila tersedia.
6. Jangan membeli paket berbayar pada tahap ini. Mulai dari Workers Free dan
   D1 Free; upgrade hanya bila bukti pemakaian menunjukkan perlu dan setelah
   persetujuan biaya terpisah.

Bila dashboard mobile terasa sempit, putar iPhone ke landscape atau aktifkan
**Request Desktop Website** di Safari.

## Tahap 3 — Buat database D1

1. Di dashboard Cloudflare, buka **Storage & Databases → D1 SQL database**.
   Pada beberapa tampilan menu ini dapat bernama **D1 SQL database**.
2. Pilih **Create Database**.
3. Isi nama:

   ```text
   muse-ai-prompt-studio-api
   ```

4. Pilih **Create**.
5. Buka database yang baru dibuat.
6. Catat **Database ID** dari halaman overview/settings database.
   ID ini nanti dimasukkan ke `backend/wrangler.jsonc`.

Jangan membuat tabel manual satu per satu. Gunakan SQL migrasi pada tahap
berikutnya.

## Tahap 4 — Jalankan SQL ledger di D1 Console

1. Di database D1, buka tab **Console**.
2. Di GitHub, buka file:

   ```text
   backend/migrations/0001_ledger.sql
   ```

3. Salin seluruh isi file SQL tersebut.
4. Kembali ke D1 Console, tempel SQL, lalu jalankan **Execute**/**Run**.
5. Setelah selesai, jalankan query verifikasi berikut:

   ```sql
   SELECT name
   FROM sqlite_master
   WHERE type IN ('table', 'index')
     AND name IN (
       'analysis_requests',
       'login_failures',
       'idx_analysis_requests_created_at',
       'idx_login_failures_ip_time'
     )
   ORDER BY name;
   ```

6. Hasil yang diharapkan memuat dua tabel dan dua index di atas.

SQL memakai `CREATE TABLE IF NOT EXISTS` dan `CREATE INDEX IF NOT EXISTS`,
sehingga menjalankannya ulang tidak menghapus data yang sudah ada.

## Tahap 5 — Edit `backend/wrangler.jsonc` di GitHub

1. Buka repository di GitHub.
2. Masuk ke folder `backend`, lalu buka `wrangler.jsonc`.
3. Ketuk ikon pensil **Edit this file**.
4. Ganti origin contoh:

   ```jsonc
   "ALLOWED_ORIGIN": "https://USERNAME.github.io"
   ```

   menjadi origin GitHub Pages Anda, misalnya:

   ```jsonc
   "ALLOWED_ORIGIN": "https://hamura246.github.io"
   ```

   Jangan menambahkan `/muse-ai-prompt-studio/` di belakang origin.

5. Aktifkan binding D1 dengan menghapus tanda komentar `//` pada blok
   `d1_databases`, lalu ganti `ISI_DATABASE_ID_DARI_CLOUDFLARE` dengan
   Database ID dari Tahap 3.

   Bentuk akhirnya harus seperti ini:

   ```jsonc
   "d1_databases": [
     {
       "binding": "DB",
       "database_name": "muse-ai-prompt-studio-api",
       "database_id": "DATABASE-ID-ANDA",
       "migrations_dir": "migrations"
     }
   ]
   ```

6. Pastikan nilai berikut tidak berubah tanpa persetujuan baru:

   ```jsonc
   "name": "muse-ai-prompt-studio-api",
   "META_MODEL": "muse-spark-1.3",
   "MAX_VIDEO_BYTES": "26214400",
   "MAX_IMAGE_BYTES": "10485760",
   "MAX_DURATION_SECONDS": "30",
   "MAX_ANALYSES_PER_DAY": "20",
   "DAILY_BUDGET_USD": "1"
   ```

7. Commit perubahan ke branch `main` dengan pesan misalnya:

   ```text
   Configure Cloudflare D1 and Pages origin
   ```

Jangan memasukkan `MODEL_API_KEY`, `APP_PASSPHRASE`, atau
`SESSION_SIGNING_KEY` ke file ini.

## Tahap 6 — Hubungkan repository ke Workers Builds

1. Di Cloudflare dashboard, buka **Workers & Pages**.
2. Pilih **Create application**.
3. Pilih **Get started** pada **Import a repository**.
4. Pilih **GitHub**.
5. Bila diminta, install/authorize aplikasi GitHub Cloudflare.
   Pilih **Only select repositories** dan beri akses hanya ke repository
   `muse-ai-prompt-studio` bila pilihan itu tersedia.
6. Pilih repository `muse-ai-prompt-studio`.
7. Isi konfigurasi proyek:

   | Pengaturan | Nilai |
   |---|---|
   | Project/Worker name | `muse-ai-prompt-studio-api` |
   | Production branch | `main` |
   | Root directory / Path | `backend` |
   | Build command | `npm test` |
   | Deploy command | `npx wrangler deploy` |

   Catatan:

   - Root directory harus menunjuk folder yang berisi `wrangler.jsonc`.
     Bila UI meminta path dengan garis miring, gunakan `/backend`.
   - `npm test` adalah gerbang kualitas; bila test gagal, deploy harus berhenti.
   - Preview command boleh memakai default Cloudflare.

8. Pilih **Save and Deploy**.
9. Tunggu build selesai. Bila gagal, buka log build dan catat pesan error
   terakhir. Jangan mengubah secret untuk mengatasi error build.
10. Setelah berhasil, catat URL Worker, biasanya berbentuk:

    ```text
    https://muse-ai-prompt-studio-api.<subdomain>.workers.dev
    ```

URL Worker ini bukan secret.

## Tahap 7 — Uji health sebelum memasang secret

Di Safari, buka:

```text
https://muse-ai-prompt-studio-api.<subdomain>.workers.dev/health
```

Hasil yang diharapkan:

```json
{
  "ok": true,
  "service": "muse-ai-prompt-studio-api",
  "version": "0.1.0"
}
```

Bila halaman ini tidak tampil, jangan lanjut ke secret/Meta. Periksa status
build, nama Worker, root directory, dan log deploy terlebih dahulu.

## Tahap 8 — Pasang secret login

Secret dipasang hanya melalui dashboard Cloudflare:

1. Buka **Workers & Pages**.
2. Pilih Worker `muse-ai-prompt-studio-api`.
3. Buka **Settings → Variables and Secrets**.
4. Pilih **Add**.
5. Pilih type **Secret**.
6. Tambahkan secret pertama:

   ```text
   Variable name: APP_PASSPHRASE
   Value: passphrase pemilik yang Anda buat
   ```

7. Tambahkan secret kedua:

   ```text
   Variable name: SESSION_SIGNING_KEY
   Value: teks acak panjang dari password manager
   ```

8. Pilih **Deploy** untuk menerapkan perubahan.

Penting:

- Nama variabel harus persis sama, termasuk huruf besar dan garis bawah.
- Jangan memilih type **Text** untuk passphrase/signing key.
- Setelah disimpan, nilai secret tidak ditampilkan lagi oleh dashboard.
- Jangan screenshot halaman saat nilai secret masih terlihat.
- `MODEL_API_KEY` belum dipasang pada tahap ini kecuali akun/billing Meta
  sudah diverifikasi dan uji berbayar disetujui.

## Tahap 9 — Hubungkan frontend dan uji tanpa biaya Meta

1. Buka URL GitHub Pages frontend di iPhone.
2. Upload satu MP4 pendek untuk preview, atau gambar kecil.
3. Pada panel backend, isi **URL backend** dengan URL Worker tanpa `/health`:

   ```text
   https://muse-ai-prompt-studio-api.<subdomain>.workers.dev
   ```

4. Masukkan passphrase pemilik.
5. Tekan **Login backend**.
6. Hasil yang diharapkan:
   - Badge berubah menjadi **Login aktif**.
   - Pemakaian hari ini tampil.
   - Tombol **Analisis otomatis** aktif.
7. Tekan **Cek pemakaian** untuk memastikan D1 ledger dapat dibaca.
8. Jangan tekan **Analisis otomatis** sebelum `MODEL_API_KEY` dipasang dan
   uji berbayar disetujui. Tanpa key, backend akan menolak dengan pesan bahwa
   Meta Model API belum dikonfigurasi; itu perilaku yang benar.

Login dan cek pemakaian tidak memanggil Meta Model API dan tidak memakai
saldo Meta.

## Tahap 10 — Gerbang Meta Model API dan uji US$1

Tahap ini terpisah dan memerlukan keputusan pemilik:

1. Verifikasi akses Meta Model API dan billing dari Indonesia melalui
   dashboard resmi Meta.
2. Buat API key khusus aplikasi ini.
3. Di Cloudflare Worker, tambahkan type **Secret**:

   ```text
   Variable name: MODEL_API_KEY
   Value: API key dari dashboard Meta
   ```

4. Deploy ulang perubahan secret.
5. Uji berurutan:
   - Satu gambar kecil.
   - Satu MP4 5–8 detik, 9:16, maksimum 25 MB.
   - Satu MP4 dengan dialog bila perlu menilai audio.
6. Setelah setiap uji, periksa:
   - JSON mengisi formulir.
   - Estimasi biaya tampil.
   - Sisa budget berkurang wajar.
   - Status penghapusan file Meta.
   - Dashboard billing Meta cocok dengan ledger aplikasi.
7. Berhenti bila total uji mendekati US$1 atau hasil tidak sesuai.

Jangan menaikkan `DAILY_BUDGET_USD` hanya karena satu uji berhasil. Naikkan
batas hanya setelah kualitas, biaya per video, dan kebutuhan produksi jelas.

---

## Checklist selesai deploy

- [ ] Frontend GitHub Pages online dan panel backend terlihat.
- [ ] Origin di `wrangler.jsonc` hanya `https://USERNAME.github.io`.
- [ ] D1 `muse-ai-prompt-studio-api` dibuat.
- [ ] SQL migrasi berhasil dan dua tabel terverifikasi.
- [ ] Binding D1 `DB` aktif dengan Database ID yang benar.
- [ ] Workers Builds root directory menunjuk `backend`.
- [ ] Build command `npm test` lulus.
- [ ] Deploy command `npx wrangler deploy` berhasil.
- [ ] Endpoint `/health` mengembalikan `ok: true`.
- [ ] `APP_PASSPHRASE` dipasang sebagai Secret.
- [ ] `SESSION_SIGNING_KEY` dipasang sebagai Secret.
- [ ] Login dari frontend berhasil.
- [ ] Cek pemakaian berhasil membaca D1.
- [ ] `MODEL_API_KEY` hanya dipasang setelah gerbang Meta/billing.
- [ ] Uji berbayar pertama tetap dalam batas US$1.

## Troubleshooting

| Gejala | Penyebab paling mungkin | Tindakan |
|---|---|---|
| Repository tidak muncul di Cloudflare | Aplikasi GitHub Cloudflare belum diberi akses repo | Ubah repository access pada instalasi aplikasi GitHub Cloudflare, lalu refresh |
| Build tidak menemukan `wrangler.jsonc` | Root directory masih root repository | Ubah root directory/path menjadi `backend` atau `/backend` |
| Nama Worker tidak cocok | Project name berbeda dari `name` di `wrangler.jsonc` | Samakan menjadi `muse-ai-prompt-studio-api` |
| Deploy gagal karena D1 | Binding belum aktif atau Database ID salah | Periksa blok `d1_databases`, nama database, dan ID |
| `/health` 404 | URL Worker salah atau deploy belum berhasil | Salin URL dari halaman Worker dan periksa log build |
| Login gagal: backend belum dikonfigurasi | Secret login belum dipasang/deploy | Periksa nama secret dan tekan Deploy setelah menambahkannya |
| Login gagal: passphrase salah | Nilai frontend berbeda dari `APP_PASSPHRASE` | Ketik ulang perlahan; bila lupa, ganti secret di Cloudflare |
| Browser memblokir request/CORS | `ALLOWED_ORIGIN` salah | Pastikan hanya skema + host GitHub Pages, tanpa path repo |
| Cek pemakaian error | Tabel D1 belum dibuat atau binding salah | Jalankan SQL verifikasi dan periksa binding `DB` |
| Analisis ditolak: Meta belum dikonfigurasi | `MODEL_API_KEY` belum dipasang | Ini normal sebelum gerbang Meta; jangan masukkan key ke frontend |
| MOV ditolak | MVP hanya menerima MP4 | Konversi ke MP4 atau gunakan Copy/Paste |
| Budget harian tercapai | Ledger sudah mencapai US$1 | Tunggu hari berikutnya atau minta persetujuan menaikkan batas |

## Yang harus dilaporkan kembali setelah deploy

Kirim hanya informasi non-secret berikut:

- URL GitHub Pages.
- URL Worker `workers.dev`.
- Status `/health`.
- Apakah login frontend berhasil.
- Apakah cek pemakaian berhasil.
- Screenshot error hanya bila tidak memuat secret.

Jangan kirim passphrase, signing key, Meta API key, cookie, atau screenshot
halaman secret.
