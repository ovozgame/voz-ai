# Voz.AI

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

```bat
set "OLLAMA_EXE=D:\AI\Ollama\ollama.exe"
set "OLLAMA_MODELS=D:\AI\ollama-models"
set "COMFY_DIR=E:\AI\ComfyUI"
set "NODE_EXE=D:\node\node.exe"
```
