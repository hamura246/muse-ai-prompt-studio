# MUSE AI PROMPT STUDIO

Aplikasi web mandiri, mobile-first, tanpa backend dan tanpa koneksi API langsung ke Muse.

## Menjalankan
Buka `index.html` melalui layanan hosting statis atau server lokal. Untuk pengalaman terbaik, gunakan HTTPS karena fitur clipboard dan Web Share API memerlukan secure context pada sebagian browser.

## Alur
1. Upload video MP4/MOV.
2. Ambil 3 frame pada 15%, 50%, dan 85% durasi.
3. Lampirkan frame secara manual ke percakapan Muse.
4. Salin instruksi analisis dari aplikasi ke Muse.
5. Tempel hasil analisis Muse ke aplikasi.
6. Pilih CapCut AI, rasio, dan pengaturan face reference.
7. Generate prompt + JSON; salin, unduh, atau bagikan.

## Batasan penting
- Tidak ada AI vision otomatis di aplikasi ini. Muse melakukan analisis setelah pengguna mengirim frame dan instruksi.
- Video dan frame diproses lokal di browser. Tidak ada upload otomatis ke server.
- Face replacement adalah instruksi prompt menggunakan `@image`, bukan fitur pengeditan wajah atau jaminan kemampuan CapCut.
- Aplikasi tidak mengubah konfigurasi, skill, gateway, agent, atau file Muse.
