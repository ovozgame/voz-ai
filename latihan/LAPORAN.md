# Laporan uji dan pelatihan Voz.AI (19 November 2026)

Voz.AI diuji, dinilai, dibandingkan dengan jawaban rujukan Claude, lalu diajari dari kesalahannya. Chat naik dari 5,0 ke 8,1 dari 10. Script untuk pola yang sudah diajarkan sekarang benar, tapi script untuk pola yang benar-benar baru masih sering salah. Pengujian terhenti karena GPU dipakai aplikasi lain, jadi kurikulum terakhir belum diuji.

## Cara mengukurnya

- Soal ada di `latihan/soal.json` (33 soal), dijalankan dengan `latihan/uji.js` lewat server, sama seperti mengetik di halaman.
- Setiap jawaban dibaca dan dinilai Claude. Nilai otomatis penguji hanya penyaring kasar: dua kali ia memberi 10/10 kepada script yang crash.
- "Rujukan" adalah jawaban yang ditulis Claude untuk soal yang sama. Semuanya lolos pemeriksa kode.
- Model lokal 4–9 miliar parameter tidak akan menyamai model awan yang jauh lebih besar. Targetnya adalah benar dan jujur pada hal yang sering Anda minta.

## Chat

| Babak | Model | Soal | Nilai rata-rata |
|---|---|---|---|
| 1, sebelum diajari | Abliterated | 5 | 5,0 |
| 2, pelajaran versi 1 | Abliterated | 8 | 6,6 |
| 3, pelajaran versi 2 | Otomatis (Qwen resmi) | 14 | 8,1 |

Enam dari 14 soal babak 3 belum pernah dilihat modelnya.

Yang berubah di jawaban:

| Soal | Babak 1 | Babak 3 |
|---|---|---|
| Teka-teki 3 saklar | Mengarang multimeter dan tabel kecerahan (1) | Benar: nyala, hangat, dingin (9) |
| Laptop bekas vs baru | Tabel harga dan "bandwidth" karangan (4) | Faktor penentu VRAM, tanpa angka karangan (8) |
| "Singkat saja" | 82 kata dengan fakta salah (3) | "Ibukota Australia adalah Canberra." (10) |
| 8 koin, 1 palsu (baru) | belum diuji | Benar: 2 kali, bagi 3-3-2 (9) |
| Kos vs kontrak (baru) | belum diuji | Susunan baik, tapi ada persentase karangan dan satu kalimat tersalin dari contoh (6) |
| Inflasi vs deflasi (baru) | belum diuji | Inti benar, satu penalaran keliru dan angka target yang tidak tepat (6) |

Kelemahan yang tersisa:
- Soal jenis baru tanpa contoh yang mirip masih bisa berisi angka perkiraan.
- Di satu soal hitungan, langkahnya benar tapi kalimat pembukanya memuat angka yang salah. Susunan jawaban hitungan sudah diubah (hitung dulu, jawaban di akhir); belum diuji ulang.

### Abliterated vs Qwen resmi

Delapan soal yang sama dijalankan di kedua model dengan pelajaran yang sama.

| | Abliterated | Qwen resmi |
|---|---|---|
| Teka-teki 9 bola | Salah (3 kali) | Benar (2 kali, alasan 3 × 3 = 9) |
| Kredit vs cash | Harga motor dan bunga karangan | Tanpa harga karangan |
| "Singkat saja" | 46 kata | 8 kata |
| Kecepatan, penuh di GPU | 49 token/detik | 47 token/detik |

Model resmi dulu lambat (4–7 menit per jawaban) karena Ollama menaruh separuh model di CPU. Dengan `num_gpu 99` ia muat penuh di GPU. Karena itu model chat bawaan sekarang **Otomatis**: Qwen resmi untuk obrolan biasa, Abliterated untuk topik dewasa.

## Script

| Babak | Model | Soal | Nilai rata-rata | Waktu per script |
|---|---|---|---|---|
| 1, sebelum diajari | MiMo 9B | 4 | 2,3 | 6–15 menit |
| 3, pola sudah diajarkan | Qwen 4B resmi | 4 | sekitar 8 | 0,5–1,5 menit |
| 3, pola baru | Qwen 4B resmi | 6 | sekitar 3 | 0,5–2 menit |

Rincian babak 1 (MiMo):
- Pedang Tool: bukan Tool, yang kena damage penyentuhnya sendiri, perbaikan otomatis menyalin jawaban lama (2).
- Zombie pengejar: model macet mengulang blok yang sama selama 15 menit (0).
- 20 kubus Blender: objek tidak pernah di-link, jadi tidak muncul (5).
- Rename JPG: crash di loop pertama, `for berkas in berkas` (2).

Rincian babak 3, pola baru (Qwen 4B resmi):
- Kapak tebang pohon: variabel dideklarasikan di bawah pemakaiannya, mencari pemain padahal sasarannya pohon (2).
- Penjaga patroli: `.GetPlayers()` dengan titik, variabel dipakai di luar fungsinya (3).
- 15 bola melingkar: dibuat kubus, `math.random()`, node "ShaderNodeGradient" karangan (2).
- Part pemberi koin: `workspace.Touched` (tidak ada), koin direset tiap sentuhan (2).
- Pindah file per ekstensi: `berkas.exists(...)` dengan argumen, jadi crash (3). Kesalahan jenis ini belum tertangkap pemeriksa.
- Omzet per produk dari CSV: jalan untuk CSV yang rapi (8).

Kesimpulannya: model lokal menulis ulang pola yang pernah ia lihat dengan baik, tapi gagal merancang pola baru. Karena itu dua hal yang paling menentukan mutu script adalah **banyaknya pelajaran** dan **ketatnya pemeriksa**.

Perbandingan MiMo 9B dengan Qwen 4B resmi pada soal baru belum ada: babak 4 gagal total karena Ollama mati.

## Yang diajarkan dan diperbaiki

**Pelajaran** (folder `pelajaran/`, dimuat saat server dinyalakan):
- 28 script rujukan: 17 Roblox, 4 Blender, 3 Python, sisanya SketchUp, PowerShell, dan web. Kurikulum Roblox disesuaikan dengan game memancing dan Steal a Slime: alat tebang/tambang, NPC patroli, pad hadiah, tahan E untuk beli, penghasilan per detik, pengunci berjangka, teleport, cuaca.
- Cara bernalar untuk 6 jenis pertanyaan chat dan 8 contoh jawaban teladan.

**Pemeriksa script** (kode dibaca, tidak dijalankan):
- Lingkup variabel Lua (`luau.js`): variabel yang dipakai di luar tempatnya atau sebelum dideklarasikan.
- Keseimbangan blok Lua, fungsi ganda, blok berulang, metode yang dipanggil dengan titik, event yang tidak ada.
- Python lewat pembaca sintaks: nama tak dikenal, `for x in x`, atribut modul yang tidak ada, jumlah argumen.
- "Tuntutan": minta Tool harus ada `tool.Activated`, minta bola harus bola, dan seterusnya.
- Semua bug nyata di jawaban babak 1 dan 3 tertangkap, tanpa temuan palsu pada 28 script rujukan.

**Alur**:
- Perbaikan otomatis memakai percakapan baru yang ringkas, sampai 2 putaran, dan hanya mengubah bagian yang bermasalah.
- Jawaban yang macet berulang dihentikan dan ditulis ulang.
- Jawaban kosong karena model terlalu lama berpikir diulang tanpa berpikir.
- "Singkat saja" dipotong pasti menjadi 1–2 kalimat.

**Memori**:
- Memori dulu menyimpan fakta karangan seperti "Pengguna bekerja sebagai analis keuangan". Sekarang fakta hanya disimpan kalau memang diceritakan pengguna tentang dirinya atau tertulis di sumber web.
- Dari 36 "fakta pengguna" lama, yang masih ikut ke prompt tinggal yang berbentuk fakta diri. Sisanya tidak dihapus.

**Batas**: prompt chat sekarang melarang langkah, takaran, atau rencana untuk mencelakai orang, membuat peledak atau senjata, atau merusak bangunan di dunia nyata.

## Yang belum

1. **Kurikulum terakhir belum diuji.** Delapan pelajaran Roblox, tiga pelajaran Blender/Python, pemeriksa lingkup variabel, dan perbaikan susunan hitungan sudah dimuat di server, tapi belum dijalankan terhadap model.
2. **Babak 4 belum jalan**: 9 soal baru (4 chat, 5 script) di `soal.json`.
3. **MiMo vs Qwen 4B resmi untuk script** belum dibandingkan pada soal baru, jadi model script bawaan masih MiMo.
4. Pencarian web untuk pertanyaan "kenapa" kadang mengembalikan halaman yang tidak berkaitan. Belum disentuh.

## Melanjutkan

Jalankan `Mulai-AI.bat`, lalu:

```
D:\node\node.exe latihan\uji.js babak4
D:\node\node.exe latihan\uji.js kode=resmi babak4 kode
```

Jawaban tersimpan di `latihan/hasil/<waktu>/`.
