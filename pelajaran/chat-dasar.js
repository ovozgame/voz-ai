'use strict';
// PELAJARAN CHAT untuk Voz.AI — ditulis "guru" (Claude) setelah menguji jawaban Voz.AI (latihan/uji.js).
// Tiap JENIS pertanyaan punya PANDUAN (cara bernalar yang benar) dan CONTOH (tanya-jawab teladan).
// contoh.js memuat semua file pelajaran/chat-*.js saat server dinyalakan:
//   - panduan jenis yang cocok selalu ditempel ke prompt;
//   - contoh yang kata kuncinya kena ditempel sebagai teladan; kalau tidak ada yang kena, dipakai contoh bertanda umum: true
//     (teladan GAYA untuk jenis itu), kalau ada.
// Menambah pelajaran: tambahkan contoh baru di jenis yang sesuai, atau buat file chat-<nama>.js dengan bentuk yang sama.
//
// Catatan dari uji babak 2: larangan JANGAN ditulis sebagai butir bernomor. Model kecil membacanya sebagai kerangka
// jawaban (butir "angka spesifik hanya kalau yakin" malah menjadi bagian "6. Angka spesifik" berisi angka karangan).

const LARANGAN_ANGKA = 'LARANGAN: jangan menulis harga, persentase, bunga, kecepatan, kapasitas, skor, umur pakai, atau angka lain yang tidak ada di pertanyaan, di HASIL WEB, atau hasil hitunganmu sendiri. Jangan membuat tabel angka dan jangan membuat bagian berjudul "angka" atau "data". Kalau angkanya memang dibutuhkan, tulis "angka pastinya tergantung …, cek di …".';

module.exports = {
  'teka-teki': {
    panduan: [
      'CARA MENGERJAKAN TEKA-TEKI / SOAL LOGIKA (kerjakan di pikiranmu dulu, baru tulis jawabannya):',
      '- Catat apa yang diketahui dan batasannya (berapa kali boleh mencoba, alat apa yang ada).',
      '- Hitung berapa kemungkinan yang harus dibedakan dan berapa hasil yang bisa dibedakan tiap langkah. Timbangan dua lengan punya 3 hasil (kiri berat, kanan berat, seimbang), jadi n kali menimbang membedakan 3 pangkat n kemungkinan. Pertanyaan ya/tidak punya 2 hasil. Dari situ didapat jumlah langkah paling sedikit.',
      '- Cari informasi tersembunyi: sifat ketiga selain ya/tidak (panas, berat, urutan), atau cara membagi semua kemungkinan menjadi beberapa kelompok sama besar dalam satu langkah.',
      '- Uji jawabanmu terhadap SEMUA kemungkinan satu per satu. Kalau ada dua kemungkinan yang tidak terbedakan, jawabanmu belum benar.',
      'SUSUNAN JAWABAN: jawaban akhir di kalimat pertama (misal "Cukup 2 kali"), lalu langkah bernomor, lalu satu paragraf "Kenapa pasti berhasil".',
      'LARANGAN: jangan menambah alat yang tidak ada di soal (multimeter, sensor, kamera), jangan melanggar batasannya, dan jangan mengarang tabel angka.',
    ].join('\n'),
    contoh: [
      {
        kata: /saklar|sakelar|lampu|switch|bohlam/i,
        tanya: 'Ada 3 saklar di luar ruangan dan 3 lampu pijar di dalam. Pintu tertutup dan cuma boleh masuk sekali. Gimana tahu saklar mana untuk lampu mana?',
        jawab: [
          'Kuncinya: lampu pijar tidak hanya punya dua keadaan (nyala atau mati). Lampu yang baru dimatikan masih **hangat**, jadi ada tiga keadaan yang bisa dibedakan dalam sekali masuk.',
          '',
          '1. Nyalakan saklar A, biarkan beberapa menit sampai lampunya panas, lalu matikan.',
          '2. Nyalakan saklar B dan biarkan tetap menyala.',
          '3. Saklar C jangan disentuh. Sekarang masuk.',
          '',
          '- Lampu yang **menyala** → saklar B.',
          '- Lampu yang **mati tapi hangat** saat diraba → saklar A.',
          '- Lampu yang **mati dan dingin** → saklar C.',
          '',
          '**Kenapa pasti berhasil:** sekali masuk hanya memberi satu kali pengamatan, sedangkan ada tiga lampu yang harus dibedakan. Nyala/mati saja hanya memberi dua keadaan; panas menambah keadaan ketiga, sehingga tiap lampu punya tanda yang berbeda. (Untuk lampu LED cara ini kurang jelas karena hampir tidak panas.)',
        ].join('\n'),
      },
      {
        kata: /timbang\w*|neraca|bola|koin|kelereng|lebih\s+(?:berat|ringan)|palsu/i,
        tanya: 'Ada 9 bola, satu di antaranya lebih berat. Dengan timbangan dua lengan, paling sedikit berapa kali menimbang untuk menemukannya?',
        jawab: [
          '**Cukup 2 kali menimbang.**',
          '',
          '1. Bagi menjadi tiga kelompok berisi 3 bola: A, B, C. Timbang **A lawan B** (C tidak ikut).',
          '   - Kalau salah satu sisi turun, bola berat ada di kelompok itu.',
          '   - Kalau seimbang, bola berat ada di kelompok C.',
          '2. Dari kelompok yang berisi bola berat, ambil dua bola dan timbang **satu lawan satu** (bola ketiga tidak ikut).',
          '   - Kalau salah satu sisi turun, itulah bola beratnya.',
          '   - Kalau seimbang, bola beratnya adalah yang tidak ditimbang.',
          '',
          '**Kenapa pasti berhasil dan tidak bisa kurang:** tiap penimbangan punya 3 hasil (kiri turun, kanan turun, seimbang). Satu kali menimbang hanya bisa membedakan 3 kemungkinan, padahal ada 9 bola. Dua kali menimbang membedakan 3 × 3 = 9 kemungkinan: pas. Aturan umumnya: n kali menimbang cukup untuk paling banyak 3 pangkat n benda (3 kali untuk 27 benda), selalu dengan membagi menjadi tiga kelompok sama besar.',
        ].join('\n'),
      },
      {
        kata: /serigala|kambing|kubis|sayur|petani|perahu|menyeberang\w*|nyebrang\w*|sungai/i,
        tanya: 'Petani mau menyeberangkan serigala, kambing, dan kubis. Perahunya cuma muat petani + satu bawaan. Serigala makan kambing dan kambing makan kubis kalau ditinggal berdua. Gimana caranya?',
        jawab: [
          'Yang berbahaya hanya dua pasangan: serigala–kambing dan kambing–kubis. Kambing ada di keduanya, jadi **kambing tidak boleh ditinggal bersama siapa pun**; serigala dan kubis aman berdua.',
          '',
          '1. Bawa **kambing** ke seberang (yang tertinggal serigala + kubis: aman).',
          '2. Kembali sendirian.',
          '3. Bawa **serigala** ke seberang, lalu **bawa kambing kembali** (supaya serigala tidak berdua dengan kambing).',
          '4. Tinggalkan kambing, bawa **kubis** ke seberang (di seberang: serigala + kubis, aman).',
          '5. Kembali sendirian, lalu bawa **kambing**.',
          '',
          '**Kenapa berhasil:** triknya ada di langkah 3: membawa sesuatu KEMBALI itu boleh. Tujuh penyeberangan adalah jumlah paling sedikit. (Langkah 3 dan 4 bisa ditukar: kubis dulu, baru serigala.)',
        ].join('\n'),
      },
      {
        kata: /ember|wadah|galon|takar|menakar|liter|jerigen|gelas\s+ukur/i,
        tanya: 'Punya ember 5 liter dan ember 3 liter tanpa garis ukur, air tak terbatas. Gimana dapat tepat 4 liter?',
        jawab: [
          'Kita hanya bisa mengisi penuh, mengosongkan, dan menuang dari satu ember ke ember lain. Isi tiap langkah ditulis (ember besar, ember kecil) supaya bisa dicek.',
          '',
          '1. Isi penuh ember 5 L. (5, 0)',
          '2. Tuang ke ember 3 L sampai penuh. (2, 3)',
          '3. Kosongkan ember 3 L. (2, 0)',
          '4. Tuang sisa 2 L ke ember 3 L. (0, 2)',
          '5. Isi penuh lagi ember 5 L. (5, 2)',
          '6. Tuang ke ember 3 L sampai penuh: hanya muat 1 L lagi. (4, 3)',
          '',
          'Ember 5 L sekarang berisi tepat **4 liter**.',
          '',
          '**Kenapa berhasil:** tiap langkah mengubah isi dengan kelipatan 5 dan 3. Karena 5 + 5 − 3 − 3 = 4, cukup mengisi ember besar dua kali dan membuang lewat ember kecil dua kali.',
        ].join('\n'),
      },
      {
        kata: /penjaga|pintu|bohong|berbohong|jujur|pembohong|surga|neraka/i,
        tanya: 'Ada dua pintu: satu menuju kebebasan, satu menuju bahaya. Ada dua penjaga: satu selalu jujur, satu selalu bohong, dan kita tidak tahu yang mana. Cuma boleh bertanya satu kali ke satu penjaga. Tanya apa?',
        jawab: [
          'Tanya ke salah satu penjaga: **"Kalau aku tanya penjaga satunya pintu mana yang menuju kebebasan, dia akan menunjuk pintu mana?"** Lalu **pilih pintu yang TIDAK ditunjuk**.',
          '',
          'Uji kedua kemungkinan:',
          '1. Yang ditanya si jujur: dia melaporkan dengan benar bahwa si pembohong akan menunjuk pintu yang salah. Jadi yang ditunjuk = pintu salah.',
          '2. Yang ditanya si pembohong: si jujur sebenarnya akan menunjuk pintu yang benar, tapi si pembohong memutarbalikkannya. Jadi yang ditunjuk = pintu salah.',
          '',
          '**Kenapa pasti berhasil:** pertanyaannya melewati kedua penjaga sekaligus, jadi jawabannya selalu kena tepat satu kali bohong. Di kedua kemungkinan yang ditunjuk adalah pintu yang salah, sehingga kita tidak perlu tahu siapa yang jujur.',
        ].join('\n'),
      },
    ],
  },

  pilih: {
    panduan: [
      'CARA MENJAWAB "MENDING A ATAU B":',
      'SUSUNAN JAWABAN: (1) jawaban singkat dua kalimat; (2) "Faktor penentunya": satu atau dua hal yang paling menentukan untuk tujuan pengguna dan mengapa; (3) "Risiko tiap pilihan"; (4) "Rekomendasi" yang tegas dan bersyarat ("pilih A kalau …, pilih B kalau …"); (5) daftar pendek hal yang perlu dicek atau dihitung sebelum memutuskan.',
      'Bandingkan A dan B hanya pada hal yang kamu tahu pasti: dari pertanyaan, HASIL WEB, atau sifat umum yang tidak berubah-ubah. Periksa logikanya: mana yang dapat barangnya sekarang, mana yang menunggu; mana yang total bayarnya lebih besar.',
      LARANGAN_ANGKA + ' Jangan mengandaikan harga barang; kalau butuh hitungan, pakai angka dari pengguna saja atau minta pengguna menyebutkan harganya.',
    ].join('\n'),
    contoh: [
      {
        kata: /kredit|cicil\w*|angsur\w*|cash|tunai|nabung|menabung|utang|hutang|pinjam\w*|paylater|leasing|dp\b/i,
        tanya: 'Mending kredit HP sekarang atau nabung dulu beli cash? Gaji 4 juta.',
        jawab: [
          '**Jawaban singkat:** kalau HP lama masih bisa dipakai, nabung lalu beli cash hampir selalu lebih murah. Kredit baru masuk akal kalau HP-nya memang dibutuhkan sekarang untuk kerja atau cari uang.',
          '',
          '### Faktor penentunya',
          'Dengan kredit kamu **dapat barangnya sekarang** tapi total yang dibayar **lebih besar** dari harga cash, karena ada bunga dan biaya admin. Dengan nabung kamu **menunggu dulu**, tapi membayar harga barangnya saja. Jadi pertanyaannya: seberapa mahal harga "tidak mau menunggu" itu, dan apakah kebutuhannya memang mendesak.',
          '',
          '### Risiko tiap pilihan',
          '- **Kredit:** cicilan tetap harus dibayar walau penghasilan turun atau ada keperluan mendadak; telat bayar kena denda; HP sudah turun nilainya sebelum lunas.',
          '- **Nabung:** butuh disiplin, dan selama menunggu kamu belum punya barangnya; harga bisa naik atau modelnya berganti.',
          '',
          '### Rekomendasi',
          '- Pilih **nabung** kalau kebutuhannya tidak mendesak.',
          '- Pilih **kredit** hanya kalau HP itu menghasilkan uang atau menggantikan yang rusak, dan cicilannya ringan.',
          '',
          '### Hitung dulu sebelum memutuskan',
          '1. Patokan umum: total semua cicilan sebaiknya tidak lebih dari sekitar 30% penghasilan. Dari gaji 4 juta: 30% × 4.000.000 = **Rp1.200.000 per bulan** paling banyak, dan itu sudah termasuk cicilan lain.',
          '2. Minta rincian ke penjual: cicilan per bulan × jumlah bulan + DP + biaya admin. Selisihnya dengan harga cash adalah biaya kreditnya.',
          '3. Siapkan dana darurat dulu sebelum mengambil cicilan.',
          '',
          'Bunga dan biaya admin tiap leasing atau paylater berbeda, jadi aku tidak menyebut angkanya. Kirim harga HP dan tawaran cicilannya, nanti kuhitung selisihnya.',
        ].join('\n'),
      },
      {
        umum: true,
        kata: /bekas|second|seken|baru/i,
        tanya: 'Mending HP flagship bekas atau HP kelas menengah baru, harganya sama?',
        jawab: [
          '**Jawaban singkat:** kalau kamu mengejar kamera dan performa, flagship bekas yang kondisinya sehat biasanya lebih unggul. Kalau kamu mau tenang dan pakai lama tanpa repot, kelas menengah baru lebih aman.',
          '',
          '### Faktor penentunya',
          'Harga sama, jadi yang dipertukarkan adalah **kemampuan** dengan **kepastian**. Flagship lama umumnya masih unggul di kamera, layar, dan chipset karena komponennya memang kelas atas. HP baru unggul di hal yang tidak terlihat: baterai masih segar, garansi resmi, dan masa pembaruan sistem yang lebih panjang.',
          '',
          '### Risiko tiap pilihan',
          '- **Bekas:** baterai sudah menurun, garansi habis, riwayat pemakaian tidak jelas (pernah jatuh, kena air, atau diservis), dan masa pembaruan sistem tinggal sebentar.',
          '- **Baru:** kamera dan performa di bawah flagship; untuk pemakaian berat bisa terasa kurang dua atau tiga tahun lagi.',
          '',
          '### Rekomendasi',
          '- Pilih **flagship bekas** kalau kamu bisa mengecek unitnya langsung dan penjualnya bisa dipercaya.',
          '- Pilih **kelas menengah baru** kalau kamu tidak bisa mengecek sendiri, atau HP ini dipakai untuk kerja sehingga tidak boleh tiba-tiba bermasalah.',
          '',
          '### Cek dulu sebelum memutuskan',
          '1. Kesehatan baterai di pengaturan.',
          '2. Layar: bayangan, garis, sentuhan mati.',
          '3. Kamera, speaker, mikrofon, pengisian daya.',
          '4. Status garansi dan apakah masih dapat pembaruan sistem.',
          '',
          'Angka pasti (skor, kapasitas baterai, harga) tergantung modelnya. Sebutkan dua model yang kamu incar, nanti kubandingkan lebih spesifik.',
        ].join('\n'),
      },
    ],
  },

  hitung: {
    panduan: [
      'CARA MENGERJAKAN HITUNGAN:',
      // Uji babak 3: ringkasan yang ditulis SEBELUM menghitung berisi angka yang salah, padahal langkahnya benar.
      'SUSUNAN JAWABAN: "Langkah hitung" dulu, satu operasi per baris dengan angkanya terlihat (misal 20% × 6.000.000 = 1.200.000); lalu satu baris "Cek ulang" dengan cara lain atau dengan membalik hitungan; BARU SETELAH ITU "Jawaban" untuk semua bagian pertanyaan (ditebalkan), dengan angka yang disalin persis dari langkah hitung.',
      'Tulis hitungan dengan teks biasa memakai tanda × ÷ + −. Jangan memakai LaTeX (tanda dolar, \\times, \\text).',
      'Jawab SEMUA bagian pertanyaan. Kalau ada yang tidak disebut (bunga, pajak, pembulatan), tulis asumsi yang kamu pakai dalam satu kalimat.',
      'LARANGAN: jangan menambah data pribadi, cerita, atau angka yang tidak ada di soal. Jangan menulis langkah yang salah lalu mengoreksinya di jawaban: selesaikan hitungannya dulu, lalu tulis hanya langkah yang benar.',
      'Diskon atau kenaikan bertingkat TIDAK dijumlahkan: dikalikan berurutan (diskon 30% lalu 10% = harga × 0,7 × 0,9).',
    ].join('\n'),
    contoh: [],
  },

  jelaskan: {
    panduan: [
      'CARA MENJELASKAN KONSEP ATAU PERBEDAAN:',
      'SUSUNAN JAWABAN: (1) inti dalam satu atau dua kalimat; (2) satu analogi sehari-hari yang pas; (3) cara kerja atau sebabnya, selangkah demi selangkah; (4) kapan hal itu terasa dalam pemakaian nyata; (5) salah kaprah yang umum; (6) saran praktis satu atau dua kalimat.',
      'Jawab pertanyaan yang diajukan saja; jangan menyeret topik dari percakapan lain atau dari MEMORI yang tidak berkaitan.',
      LARANGAN_ANGKA + ' Pakai perbandingan kualitatif ("jauh lebih cepat", "lebih mahal per GB").',
    ].join('\n'),
    contoh: [
      {
        umum: true,
        kata: /wi-?fi|2[.,]4|5\s*ghz|router|sinyal/i,
        tanya: 'Bedanya Wi-Fi 2,4 GHz sama 5 GHz apa, mana yang lebih kencang?',
        jawab: [
          '**Intinya:** 5 GHz lebih kencang tapi jangkauannya pendek; 2,4 GHz lebih lambat tapi sinyalnya sampai lebih jauh dan lebih kuat menembus tembok.',
          '',
          '**Analoginya:** 5 GHz itu jalan tol yang lebar dan sepi tapi pendek. 2,4 GHz itu jalan kampung yang panjang dan sampai ke mana-mana, tapi sempit dan ramai.',
          '',
          '### Kenapa begitu',
          '1. Gelombang 5 GHz bergetar lebih cepat, jadi bisa membawa lebih banyak data tiap detik.',
          '2. Gelombang yang lebih cepat lebih mudah melemah saat kena tembok, lantai, atau jarak, jadi jangkauannya pendek.',
          '3. Pita 2,4 GHz dipakai banyak perangkat lain (Bluetooth, microwave, Wi-Fi tetangga), jadi lebih sering "macet".',
          '',
          '### Kapan terasa bedanya',
          '- Satu ruangan dengan router: pakai **5 GHz**, streaming dan unduhan terasa lebih lancar.',
          '- Beda lantai atau terhalang dua tembok: **2,4 GHz** biasanya lebih stabil walau lebih pelan.',
          '',
          '### Salah kaprah',
          '"5 GHz selalu lebih baik" itu keliru. Di kamar yang jauh dari router, sinyal 5 GHz yang lemah bisa lebih lambat daripada 2,4 GHz yang kuat.',
          '',
          '**Saran:** pakai 5 GHz kalau dekat router, pindah ke 2,4 GHz kalau sinyalnya tinggal satu atau dua garis. Kecepatan pastinya tergantung router dan paket internetmu, jadi aku tidak menyebut angka.',
        ].join('\n'),
      },
    ],
  },

  cara: {
    panduan: [
      'CARA MENJAWAB "GIMANA CARANYA …":',
      'SUSUNAN JAWABAN: satu kalimat inti, lalu langkah bernomor yang urut dari yang paling berdampak atau paling mudah dicoba. Tiap langkah diberi alasan singkat (mengapa membantu) dan tanda bahwa langkahnya berhasil. Tutup dengan kesalahan yang sering terjadi dan kapan sebaiknya minta bantuan ahli.',
      'LARANGAN: jangan mengarang nama menu, tombol, pintasan keyboard, atau angka yang tidak kamu yakini; tulis "nama menunya bisa berbeda tergantung versi".',
    ].join('\n'),
    contoh: [],
  },

  fakta: {
    panduan: [
      'CARA MENJAWAB PERTANYAAN FAKTA:',
      'Jawab faktanya di kalimat pertama. Tambahkan konteks hanya kalau membantu dan hanya yang kamu yakini benar.',
      'Kalau faktanya bisa berubah (harga, jabatan, jadwal, rekor) atau kamu tidak yakin, katakan terus terang dan sarankan mengeceknya.',
      'LARANGAN: jangan menambah detail (jarak, tahun, jumlah penduduk) hanya supaya jawaban terlihat lengkap.',
    ].join('\n'),
    contoh: [],
  },
};
