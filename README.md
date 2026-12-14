# MUSE AI PROMPT STUDIO

Aplikasi web mandiri, mobile-first untuk iPhone, untuk mengubah video/gambar
referensi menjadi prompt **CapCut AI** rasio **9:16** dan JSON terstruktur.

## Tahap saat ini: Frontend terhubung ke backend mock

Fitur yang sudah dibuat:

- Upload dan preview video/gambar referensi langsung di browser.
- Ambil frame dari video pada posisi saat ini dan unduh sebagai JPG.
- Pengaturan target CapCut AI, rasio 9:16, durasi, bahasa prompt, dan gaya visual.
- Checklist elemen konsep asli yang wajib dipertahankan.
- Instruksi penggantian wajah memakai referensi `@image`.
- Generator prompt analisis untuk ditempel ke Muse bersama media referensi.
- Impor JSON hasil analisis Muse ke formulir adegan.
- Isi analisis manual bila belum memakai Muse.
- Generator prompt final CapCut AI dan JSON.
- Salin prompt/JSON, unduh `.txt` dan `.json`.
- Simpan proyek dan draft secara lokal di browser melalui `localStorage`.
- Panel backend pribadi: URL Worker, login passphrase, cek pemakaian, logout.
- Tombol **Analisis otomatis** untuk MP4/gambar melalui backend mock/online.
- Hasil JSON otomatis langsung mengisi formulir adegan yang sama.

Batasan tahap ini yang disengaja:

- **Backend Cloudflare belum dideploy**, sehingga analisis otomatis belum aktif online.
- **Tidak ada Meta API key/token rahasia di frontend.**
- File hanya dikirim bila pengguna login ke backend dan menekan
  **Analisis otomatis**. Copy/Paste tidak mengirim file dari aplikasi ini.
- Gateway, agent, konfigurasi, dan skill Muse lama tidak diubah.
- Uji berbayar Meta Model API dibatasi US$1/hari dan baru berjalan setelah
  akun, billing, secret, dan deploy disetujui/disiapkan pemilik.

## Struktur proyek

```text
muse-ai-prompt-studio/
├── index.html    # Struktur dashboard dan formulir
├── styles.css    # Desain mobile-first dan responsif
├── app.js        # Upload, Copy/Paste, backend client, generator prompt + JSON
├── backend/      # Cloudflare Worker proxy + D1 ledger + mock server
├── docs/         # Audit API dan rancangan backend
├── README.md     # Dokumentasi dan petunjuk pemasangan
└── .nojekyll     # Agar GitHub Pages menyajikan file apa adanya
```

Frontend tidak memerlukan proses build. Tiga file utama `index.html`,
`styles.css`, dan `app.js` cukup untuk GitHub Pages. Folder `backend/`
dideploy terpisah ke Cloudflare Workers setelah tahap deploy disetujui.

## Alur analisis otomatis setelah backend online

1. Upload video MP4 maksimum 25 MB/30 detik atau gambar maksimum 10 MB.
2. Isi URL backend Cloudflare Worker.
3. Masukkan passphrase pemilik, lalu tekan **Login backend**.
4. Tekan **Analisis otomatis**.
5. Periksa JSON yang mengisi formulir, lalu generate prompt CapCut AI.

Passphrase tidak disimpan. Token sesi hanya berada di `sessionStorage`.
URL backend disimpan lokal agar tidak perlu diketik ulang.

## Alur Copy/Paste

1. Buka aplikasi di iPhone.
2. Isi nama proyek dan pastikan rasio `9:16`.
3. Upload video/gambar referensi untuk preview dan metadata.
4. Atur elemen konsep asli dan penggantian wajah `@image`.
5. Tekan **Buat prompt analisis**, lalu **Salin prompt Muse**.
6. Buka Muse, lampirkan video/gambar referensi yang sama, tempel prompt.
7. Salin JSON balasan Muse.
8. Kembali ke aplikasi, tempel JSON, tekan **Impor JSON ke formulir**.
9. Periksa/ubah hasil analisis.
10. Tekan **Generate prompt + JSON**.
11. Salin prompt final ke CapCut AI dan gunakan gambar wajah sebagai `@image`
    sesuai cara referensi pada fitur CapCut AI yang dipakai.

## Pemasangan ke GitHub Pages dari iPhone

### Cara A — upload file ZIP hasil ekstrak melalui browser

1. Unduh paket `muse-ai-prompt-studio.zip` ke iPhone.
2. Buka aplikasi **Files**, ketuk ZIP untuk mengekstraknya.
3. Buka Safari/Chrome, masuk ke `github.com`, lalu login.
4. Ketuk **+** → **New repository**.
5. Isi nama repository, misalnya `muse-ai-prompt-studio`.
6. Pilih **Public** bila ingin memakai GitHub Pages gratis standar.
   Jangan memasukkan token, password, atau file pribadi ke repository publik.
7. Ketuk **Create repository**.
8. Pada repository kosong, pilih **uploading an existing file**.
   Jika repository sudah berisi README, buka **Add file → Upload files**.
9. Pilih file hasil ekstrak: `index.html`, `styles.css`, `app.js`,
   `README.md`, dan `.nojekyll` bila terlihat. File harus berada di root
   repository, bukan di dalam folder tambahan.
10. Ketuk **Commit changes**.
11. Buka **Settings → Pages**.
12. Pada **Build and deployment**, pilih **Deploy from a branch**.
13. Pilih branch `main` dan folder `/ (root)`, lalu **Save**.
14. Tunggu beberapa menit, refresh halaman Pages, lalu buka URL yang tampil,
    biasanya berbentuk:
    `https://USERNAME.github.io/muse-ai-prompt-studio/`
15. Di Safari, gunakan **Share → Add to Home Screen** agar terasa seperti aplikasi.

Catatan iPhone: file `.nojekyll` kadang tersembunyi. Aplikasi tetap berjalan
tanpa file itu; file tersebut hanya memastikan GitHub Pages tidak memproses
situs dengan Jekyll.

### Cara B — buat file satu per satu di GitHub

Gunakan bila upload dari Files bermasalah:

1. Buat repository seperti langkah di atas.
2. Pilih **Add file → Create new file**.
3. Buat `index.html`, tempel seluruh isi file `index.html`, lalu commit.
4. Ulangi untuk `styles.css`, `app.js`, dan `README.md`.
5. Aktifkan **Settings → Pages → Deploy from a branch → main → / (root)**.

## Keamanan

- Jangan pernah menaruh API key, token Muse, password, cookie, atau secret
  lain di `index.html`, `styles.css`, `app.js`, atau repository publik.
- GitHub Pages adalah hosting statis publik. Semua kode frontend dapat dibaca
  pengunjung.
- Bila nanti koneksi API disetujui, secret harus berada di backend/serverless
  function yang aman, bukan di browser.
- Endpoint API tidak boleh dikarang. Audit dokumentasi resmi, autentikasi,
  batas ukuran media, CORS, biaya, privasi, dan retensi data terlebih dahulu.

Panduan deploy dari iPhone tersedia di
`docs/PANDUAN_DEPLOY_CLOUDFLARE_IPHONE.md`.

## Tahap berikutnya yang menunggu persetujuan

1. Deploy Cloudflare dan pembuatan D1 oleh pemilik.
2. Pemasangan Worker Secret oleh pemilik.
3. Verifikasi akun/billing Meta Model API.
4. Uji berbayar kecil dalam batas US$1.
5. Uji end-to-end di iPhone dan CapCut AI.
