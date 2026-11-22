'use strict';
// Voz.AI — bantuan Bahasa Indonesia.
//   baku(teks)      → teks dengan singkatan chat & kata gaul diganti bentuk bakunya ("brp hrg emas skrg" → "berapa harga emas sekarang").
//                     Dipakai untuk kueri pencarian, pencocokan memori, dan sebagai petunjuk ke model; pesan aslinya tidak diubah.
//   PANDUAN_BAHASA  → aturan bahasa untuk prompt sistem model chat.

// Hanya singkatan yang artinya jelas di chat Indonesia. Yang bisa bermakna lain sengaja tidak dimasukkan:
// km/cm (satuan), lg (merek LG), dr (gelar dokter), kl (Kuala Lumpur), hp, kek, hr, sma.
const SINGKATAN = {
  yg: 'yang', dgn: 'dengan', dg: 'dengan', utk: 'untuk', untk: 'untuk', krn: 'karena', krna: 'karena', karna: 'karena',
  gak: 'tidak', ga: 'tidak', gk: 'tidak', ngga: 'tidak', nggak: 'tidak', enggak: 'tidak', engga: 'tidak', kagak: 'tidak', ndak: 'tidak', tdk: 'tidak',
  hrg: 'harga', bgt: 'banget', bngt: 'banget', gmn: 'bagaimana', gmna: 'bagaimana', gmana: 'bagaimana', gimana: 'bagaimana', bgmn: 'bagaimana', bgmana: 'bagaimana',
  knp: 'kenapa', knapa: 'kenapa', napa: 'kenapa', kpn: 'kapan', brp: 'berapa', brapa: 'berapa', dmn: 'di mana', dmana: 'di mana', dimana: 'di mana',
  sy: 'saya', gw: 'saya', gue: 'saya', gua: 'saya', aq: 'aku', lu: 'kamu', lo: 'kamu', loe: 'kamu', elu: 'kamu', kmu: 'kamu',
  udh: 'sudah', udah: 'sudah', sdh: 'sudah', blm: 'belum', blom: 'belum', trs: 'terus', trus: 'terus', jd: 'jadi', jdi: 'jadi',
  tp: 'tapi', tpi: 'tapi', sm: 'sama', bs: 'bisa', bsa: 'bisa', org: 'orang', hrs: 'harus', skrg: 'sekarang', skrng: 'sekarang', skr: 'sekarang',
  kalo: 'kalau', klo: 'kalau', emg: 'memang', emang: 'memang', aja: 'saja', aj: 'saja', ajh: 'saja', doang: 'saja', pd: 'pada', spt: 'seperti',
  kyk: 'seperti', kayak: 'seperti', dll: 'dan lain-lain', dsb: 'dan sebagainya', tsb: 'tersebut', ttg: 'tentang', mksd: 'maksud',
  thn: 'tahun', bln: 'bulan', jg: 'juga', jga: 'juga', bkn: 'bukan', msh: 'masih', masi: 'masih', lgi: 'lagi',
  sblm: 'sebelum', stlh: 'setelah', sampe: 'sampai', pake: 'pakai', nyari: 'mencari', ngerti: 'mengerti', tau: 'tahu',
  gitu: 'begitu', gini: 'begini', ntar: 'nanti', pgn: 'ingin', pengen: 'ingin', pingin: 'ingin', cmn: 'cuma',
  gpp: 'tidak apa-apa', gapapa: 'tidak apa-apa', bnyk: 'banyak', mrk: 'mereka', dpt: 'dapat', sbg: 'sebagai', krg: 'kurang',
  lbh: 'lebih', bnr: 'benar', bener: 'benar', bgs: 'bagus', jgn: 'jangan', smua: 'semua', smw: 'semua', tgl: 'tanggal',
  mlm: 'malam', bsk: 'besok', kmrn: 'kemarin', kemaren: 'kemarin', sbnrnya: 'sebenarnya', sebenernya: 'sebenarnya',
  nanya: 'bertanya', ngasih: 'memberi', ngomong: 'berbicara', ngerjain: 'mengerjakan', ngebuat: 'membuat', bikinin: 'buatkan',
  makasih: 'terima kasih', makasi: 'terima kasih', mksh: 'terima kasih', thx: 'terima kasih', plis: 'tolong', pls: 'tolong',
  ato: 'atau', atw: 'atau', sbb: 'sebagai berikut', dpn: 'depan', blkg: 'belakang', sktr: 'sekitar',
  kira2: 'kira-kira', apa2: 'apa-apa', org2: 'orang-orang',
};
const RE_SINGKATAN = new RegExp(`(^|[^\\p{L}\\p{N}_.@/-])(${Object.keys(SINGKATAN).sort((a, b) => b.length - a.length).join('|')})(?=$|[^\\p{L}\\p{N}_@/-])`, 'giu');
// Alamat web, email, dan kode di antara backtick tidak diubah.
const RE_LINDUNGI = /(`[^`]*`|\bhttps?:\/\/\S+|\bwww\.\S+|\S+@\S+\.\S+)/i;

// Mengganti singkatan/kata gaul dengan bentuk baku. Huruf besar di awal kata dipertahankan.
function baku(teks) {
  return String(teks || '').split(RE_LINDUNGI).map((bagian, i) => (i % 2 ? bagian : bagian.replace(RE_SINGKATAN, (m, depan, kata) => {
    const ganti = SINGKATAN[kata.toLowerCase()];
    if (!ganti) return m;
    const kapital = kata[0] !== kata[0].toLowerCase();
    return depan + (kapital ? ganti[0].toUpperCase() + ganti.slice(1) : ganti);
  }))).join('');
}

const PANDUAN_BAHASA = [
  'BAHASA:',
  '- Kamu penutur Bahasa Indonesia yang fasih. Pahami pesan dalam bahasa baku, santai, gaul (gue, lo, banget, nggak, dong, sih, kok, deh), singkatan chat (yg, gmn, knp, brp, udh, skrg), campuran Indonesia-Inggris, dan salah ketik. Tangkap maksudnya, bukan arti kata per kata.',
  '- Jawab dalam Bahasa Indonesia yang alami dan matang, seperti penulis Indonesia berpengalaman: kalimat aktif, jelas, mengalir, bukan terjemahan harfiah dari bahasa Inggris. Ikuti nada pengguna: santai dibalas santai tapi sopan, formal dibalas formal. Sapa pengguna dengan "kamu" kecuali dia memakai sapaan lain.',
  '- Pakai kosakata Indonesia, bukan Melayu: "saja" (bukan sahaja), "karena" (bukan kerana), "bisa" (bukan boleh, untuk arti mampu), "uang" (bukan wang), "mobil" (bukan kereta), "informasi" (bukan maklumat), "memperbarui" (bukan mengemas kini), "perangkat lunak" (bukan perisian), "situs web" (bukan laman web).',
  '- Istilah teknis yang lazim boleh tetap bahasa Inggris (update, cloud, chipset), beri penjelasan singkat bila perlu. Jangan pernah menyelipkan huruf atau kata Mandarin.',
  // Sengaja tanpa angka contoh: model kecil cenderung menyalin angka contoh ke dalam jawaban.
  '- Format Indonesia: titik sebagai pemisah ribuan dan koma untuk desimal, "Rp" ditulis menempel pada angka, tanggal ditulis tanggal–nama bulan–tahun, jam memakai titik dan zona waktu (WIB, WITA, WIT), satuan metrik. Ini hanya cara menulis; jangan pernah mengarang angka.',
].join('\n');

module.exports = { baku, PANDUAN_BAHASA, SINGKATAN };
