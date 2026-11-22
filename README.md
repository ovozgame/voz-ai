# Voz.AI

AI lokal pribadi: chat, pembuatan gambar, dan penulisan script. Semuanya berjalan di PC sendiri, tanpa layanan luar.

Repo ini hanya berisi **kode aplikasi**. Mesin dan model (sekitar 34 GB) terlalu besar untuk GitHub, jadi di PC baru
diunduh ulang oleh `Pasang-AI.bat`.

## Memasang di PC baru

Syarat: Windows 10/11 64-bit, kartu grafis NVIDIA minimal 4 GB VRAM dengan driver terbaru, RAM 16 GB,
ruang kosong sekitar 45 GB, dan internet untuk unduhan pertama.

1. Di halaman repo ini klik **Code > Download ZIP**, lalu ekstrak ke folder dengan nama pendek, misalnya `D:\VozAI`.
2. Jalankan **`Pasang-AI.bat`**. Ia mengunduh Node.js, Ollama + 4 model chat, dan ComfyUI + 6 file model gambar
   ke subfolder `mesin\`. Kalau terputus, jalankan lagi: yang sudah terunduh tidak diulang.
3. Jalankan **`Mulai-AI.bat`**. Voz.AI terbuka di browser (`http://127.0.0.1:3210`).

`Stop-AI.bat` mematikan semuanya. `Pasang-AI.bat -Cek` hanya menampilkan apa yang sudah ada dan yang belum.

Catatan:
- Saat pertama dinyalakan, Windows Firewall bisa bertanya soal Node.js. Izinkan hanya kalau ingin membuka Voz.AI
  dari HP di WiFi yang sama (tombol "Buka di HP").
- Kalau Ollama sudah terpasang di PC itu, tutup dulu (ikon di pojok kanan bawah > Quit) sebelum `Mulai-AI.bat`.
- Kalau arsip ComfyUI gagal dibuka otomatis, pasang 7-Zip lalu jalankan lagi `Pasang-AI.bat`.

## Yang tidak ikut ke repo ini

Memori, galeri foto, riwayat sesi, kode akses HP, dan cadangan tidak diunggah (lihat `.gitignore`).
PC baru mulai dari kosong dan membuat kode akses sendiri. Riwayat chat tersimpan di browser masing-masing perangkat.

## Isi

| Berkas | Guna |
| --- | --- |
| `server.js` | server halaman, chat, antrean gambar, pemeriksaan konten |
| `gambar.js` | alur kerja ComfyUI (FLUX.3 Klein, Z-Image Turbo) dan penyusun prompt |
| `niat.js` | menentukan jalur (chat / foto / kode) dari ketikan |
| `kode.js`, `resep.js`, `luau.js`, `pelajaran/` | mode kode: pegangan, resep, pemeriksa |
| `memori.js`, `web.js`, `riset.js` | memori, pencarian web, riset |
| `akses.js` | gerbang akses dari HP (kode 6 angka) |
| `public/index.html` | tampilan |
| `alat/pasang.ps1` | pemasang mesin dan model (dipanggil `Pasang-AI.bat`) |
| `alat/comfy-node/` | node ComfyUI kecil untuk text encoder FLUX.3 dari GGUF |
| `latihan/` | soal uji dan laporan evaluasi |

## PC yang mesinnya ada di tempat lain

`Mulai-AI.bat` mencari mesin di subfolder `mesin\`. Kalau Ollama, ComfyUI, atau Node.js sudah ada di lokasi lain,
buat `setelan-lokal.bat` di sebelah `Mulai-AI.bat` (file ini tidak ikut ke GitHub):

```bat
set "OLLAMA_EXE=D:\AI\Ollama\ollama.exe"
set "OLLAMA_MODELS=D:\AI\ollama-models"
set "COMFY_DIR=E:\AI\ComfyUI"
set "NODE_EXE=D:\node\node.exe"
```
