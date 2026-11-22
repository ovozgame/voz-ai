'use strict';
// Voz.AI — pemahaman niat dari ketikan (aturan tetap, tanpa model, jadi seketika):
//   jalur(teks, konteks)  → { jalur: 'foto' | 'kode' | 'chat', kuat, alasan }
//   opsiChat(teks)        → { deep, think, panjang: 'singkat' | 'normal' | 'mendalam' }
//   perluPenulis(teks)    → true kalau permintaan gambar perlu ditulis ulang oleh penulis prompt
// Tujuannya: pengguna cukup mengetik; tombol mode dan centang (Berpikir dulu, Riset mendalam, Pahami & terjemahkan)
// hanya jadi penentu kalau ketikannya benar-benar ambigu.

const kata =(s) => String(s || '').trim().split(/\s+/).filter(Boolean);

// ---------- pertanyaan / obrolan ----------
const RE_SAPA = /^\s*(?:oke|ok|okay|okey|sip|siap|mantap|makasih|makasi|terima\s*kasih|thanks|thx|iya|ya|yap|yoi|tidak|nggak|gak|ga|halo|hai|hi|hello|pagi|siang|sore|malam|wkwk\w*|haha\w*|hehe\w*|test|tes|p)\s*[.!?]*\s*$/i;
const RE_TANYA = /^\s*(?:(?:tolong|coba|eh|btw|bro|bang|min)\s+)*(?:apa|apakah|siapa|kapan|dimana|di\s+mana|kemana|kenapa|mengapa|kok|gimana|bagaimana|berapa|brp|bisakah|bisa\s+(?:nggak|gak|ga|tidak)|apa\s+itu|what|who|when|where|why|how|is|are|can|does|do)\b|\?\s*$|\b(?:nggak|ngga|gak|ga|enggak|tidak|kah)\s*\??\s*$|\b(?:gimana|bagaimana|kenapa|mengapa|apa|berapa|siapa|kapan|dimana|mana)\s*(?:ya|sih|dong|nih|tuh)?\s*\??\s*$/i;
// Kata kerja yang meminta TEKS (bukan gambar): cerita, penjelasan, terjemahan, dan sejenisnya.
const RE_MINTA_TEKS = /\b(?:cerita\w*|ceritain|kisah|cerpen|novel|dongeng|puisi|pantun|lirik|ngobrol|obrol\w*|jelas\w*|terang\w*|arti\w*|maksud\w*|definisi|tips|saran|cara|tutorial|panduan|langkah|menurut\w*|pendapat\w*|caption|kata[- ]kata|quote\w*|teks|tulis\w*|terjemah\w*|translate|ringkas\w*|rangkum\w*|bandingkan|analisis|analisa|review|ulas\w*|rekomendasi\w*|hitung\w*|jadwal|rencana|daftar|list|email|surat|pesan|chat)\b/i;

// ---------- gambar ----------
const RE_FOTO_CMD = /^\s*(?:(?:tolong|coba|eh|bro|bang)\s+)*(?:buat|buatin|buatkan|bikin|bikinin|bikinkan|generate|ciptakan|hasilkan|gambar|gambarin|gambarkan|lukis\w*|create|make|draw|render)\s+(?:aku\s+|saya\s+|gue\s+|gw\s+|dong\s+)?(?:sebuah\s+|satu\s+|1\s+|a\s+|an\s+)?(?:foto|gambar|potret|image|photo|picture|pic|ilustrasi|lukisan|sketsa|logo|poster|wallpaper|banner|stiker|sticker|ikon|icon|thumbnail|cover|karikatur|meme|avatar|maskot|desain)\b/i;
// Kata kerja yang artinya memang menggambar: tidak perlu menyebut "foto"/"gambar" lagi ("gambar kucing", "lukis naga").
const RE_FOTO_KERJA = /^\s*(?:(?:tolong|coba|eh|bro|bang)\s+)*(?:gambar|gambarin|lukis|lukisin|lukiskan|sketsa|sketsain|draw|paint)\s+\S/i;
// Medium gambar di AWAL ketikan (2 kata pertama): "logo kopi minimalis", "poster diskon", "pov …", "selfie …".
const RE_MEDIUM = /^\s*(?:\S+\s+){0,1}?(?:foto|gambar|potret|image|photo|picture|pic|ilustrasi|lukisan|sketsa|logo|poster|wallpaper|banner|stiker|sticker|ikon|icon|thumbnail|karikatur|avatar|maskot|pov|selfie|swafoto|3d\s*render|render\s*3d|pixel\s*art)\b/i;
// Lanjutan / revisi foto terakhir.
const RE_LANJUT_FOTO = /^\s*(?:(?:tolong|coba|sekarang|terus|lalu|nah|oke|ok)\s*,?\s+)*(?:ganti\w*|ubah\w*|tambah\w*|hapus\w*|hilangkan|buang|jangan|tanpa|buat(?:kan|in)?\s+(?:dia|jadi|lebih|agar|supaya|lagi)|bikin(?:in)?\s+(?:dia|jadi|lebih|lagi)|jadi(?:kan|in)?|perbesar|perkecil|zoom\w*|kurangi|pakai(?:kan|in)?|pake(?:in)?|kasih|lagi|variasi|versi|yang\s+lain|lebih|kurang|dari\s+(?:depan|belakang|samping|atas|bawah|dekat|jauh)|pose\w*|posisi\w*|gaya|dia|rambut\w*|baju\w*|latar\w*|background|warna\w*|sekarang)\b/i;
const RE_EDIT_FOTO = /^\s*(?:(?:tolong|coba|sekarang|terus|lalu|nah)\s+)*(?:ganti\w*|ubah\w*|tambah\w*|hapus\w*|hilangkan|buang|jadi(?:kan|in)?|perbesar|perkecil|buat(?:kan|in)?\s+(?:dia|jadi|lebih)|bikin(?:in)?\s+(?:dia|jadi|lebih)|pakai(?:kan|in)?|pake(?:in)?|kasih|edit\w*|revisi\w*|rapikan|perbaiki\s+(?:foto|gambar)|upscale|hd(?:kan|in)?|remove|change|add|make)\b/i;

// ---------- kode ----------
// Kata yang pasti soal kode.
const RE_KODE_KUAT = /\b(?:script|skrip|scripting|koding|ngoding|coding|source\s*code|pemrograman|programming|regex|sql|stack\s*trace|traceback|syntax\s*error|nil\s+value|null\s*pointer|localscript|modulescript|remoteevent|remotefunction|datastore\w*|leaderstats|userscript|cronjob|webhook|compile\w*|kompilasi|debug\w*|refactor\w*|bpy|luau)\b/i;
// Kata yang bisa soal kode, bisa juga bukan ("program diet", "fungsi hati", "kode pos"): baru dihitung kalau ada kata kerja membuat/memperbaiki.
const RE_KODE_LEMAH = /\b(?:kode(?!\s+(?:pos|promo|voucher|unik|etik|area|negara|redeem|otp|verifikasi|rahasia|morse|warna|referral))|code(?!\s+(?:promo|redeem))|program\s+(?:python|java\w*|c\+\+|c#|komputer|kasir|kalkulator|aplikasi|sederhana)|aplikasi|website|web\s*app|fungsi|function|method|algoritma|query|database|api|endpoint|bot|plugin|add-?on|addon|macro|makro|otomasi|automasi|automation|bug|exception|json|csv|html|css|gui|game)\b/i;
const RE_KODE_AKSI = /\b(?:buat\w*|bikin\w*|tulis\w*|perbaiki|benerin|betulkan|fix\w*|optimalkan|rapikan|convert|konversi|porting|implementasi\w*|rancang\w*|develop\w*)\b/i;
// Platform / bahasa pemrograman.
const RE_PLATFORM = /\b(?:roblox|luau|lua|blender|sketchup|powershell|ps1|javascript|typescript|node\.?js|python|react|vue|express|django|flask|fastapi|php|golang|rust|kotlin|swift|unity|godot|arduino|c\+\+|c#)\b|\.(?:bat|py|lua|js|rb)\b/i;
// Teks yang isinya kode (ditempel pengguna).
const RE_ISI_KODE = /```|^\s*(?:local\s+\w+\s*=|function\s+\w*\s*\(|def\s+\w+\s*\(|import\s+\w+|from\s+\w+\s+import|class\s+\w+|const\s+\w+\s*=|let\s+\w+\s*=|var\s+\w+\s*=|#include\s*<|public\s+(?:static\s+)?\w+|\$\w+\s*=|<\?php|<html|<div|SELECT\s+.+\s+FROM)\b/im;
const RE_EKSTENSI_KODE = /\.(?:lua|luau|py|rb|js|mjs|cjs|ts|tsx|jsx|ps1|bat|cmd|sh|html?|css|json|ya?ml|xml|sql|c|cpp|h|cs|java|go|rs|php|gd|rbxlx?)$/i;

function jalur(teksMentah, k = {}) {
  const teks = String(teksMentah || '').trim();
  const mode = ['chat', 'foto', 'kode'].includes(k.mode) ? k.mode : 'chat';
  const n = kata(teks).length;
  const tanya = RE_TANYA.test(teks);
  const mintaTeks = RE_MINTA_TEKS.test(teks);
  const isiKode = RE_ISI_KODE.test(teks);
  const hasil = (jalurnya, kuat, alasan) => ({ jalur: jalurnya, kuat, alasan });

  if (!teks) return hasil(k.adaFoto ? 'chat' : mode, false, 'kosong');
  if (RE_SAPA.test(teks)) return hasil('chat', false, 'sapaan');

  // 1) Kode yang ditempel atau file kode terlampir: pasti urusan script.
  if (isiKode) return hasil('kode', true, 'ada kode di pesan');
  if (k.namaFile && RE_EKSTENSI_KODE.test(k.namaFile)) return hasil('kode', true, 'file kode terlampir');

  // 2) Foto terlampir: perintah mengubah = revisi foto; selain itu ditanyakan ke model penglihatan.
  if (k.adaFoto) {
    if (RE_EDIT_FOTO.test(teks) && !tanya) return hasil('foto', true, 'perintah mengubah foto terlampir');
    if (mode === 'foto' && !tanya && !mintaTeks) return hasil('foto', false, 'foto terlampir di mode Foto');
    return hasil('chat', true, 'bertanya soal foto terlampir');
  }

  // 3) Script: kata kunci kode yang pasti, atau kata kode yang samar / platform (Roblox, Blender, …) + kata kerja membuat.
  const adaPlatform = RE_PLATFORM.test(teks);
  const aksi = RE_KODE_AKSI.test(teks);
  // "buatkan rencana belajar python" = minta rencana (teks), bukan script.
  const bukanKode = /\b(?:rencana|jadwal|roadmap|kurikulum|silabus|belajar|kursus|materi|tips)\b/i.test(teks);
  const mintaKode = RE_KODE_KUAT.test(teks) || ((RE_KODE_LEMAH.test(teks) || adaPlatform) && aksi && !tanya && !bukanKode);
  const perintahFoto = RE_FOTO_CMD.test(teks) || RE_FOTO_KERJA.test(teks);
  if (mintaKode && !perintahFoto) return hasil('kode', true, 'permintaan script');

  // 4) Perintah gambar yang jelas ("buat gambar …", "bikin logo …", "gambar kucing …").
  if (perintahFoto && !tanya) return hasil('foto', true, 'perintah membuat gambar');

  // 5) Konten visual eksplisit (dewasa) tanpa kata yang meminta teks = gambar.
  if (k.eksplisit && !mintaTeks && !tanya) return hasil('foto', true, 'deskripsi gambar dewasa');

  // 6) Lanjutan foto terakhir ("ganti bajunya", "lebih dekat", "dari belakang").
  if (k.terakhirFoto && RE_LANJUT_FOTO.test(teks) && !tanya && !mintaTeks && n <= 16) return hasil('foto', true, 'lanjutan foto terakhir');

  // 7) Medium gambar di awal ketikan (foto, logo, poster, pov, selfie, …) tanpa bertanya.
  if (RE_MEDIUM.test(teks) && !tanya && !mintaTeks) return hasil('foto', true, 'menyebut medium gambar');

  // 8) Pertanyaan atau permintaan teks: di mode Kode tetap urusan kode (lanjutan obrolan script); selain itu chat.
  //    kuat = false: tombol mode tidak ikut pindah (di mode Foto, "kenapa hasilnya gelap?" dijawab di chat saja).
  if (tanya || mintaTeks) return hasil(mode === 'kode' ? 'kode' : 'chat', false, tanya ? 'pertanyaan' : 'permintaan teks');

  // 9) Ambigu (misal "kucing oranye di jendela"): ikut tombol mode.
  return hasil(mode, false, 'ikut mode');
}

// ---------- opsi chat ----------
const RE_SINGKAT = /\b(?:singkat(?:\s+saja|\s+aja)?|ringkas(?:nya)?|pendek(?:\s+saja|\s+aja)?|to\s+the\s+point|tl;?dr|intinya(?:\s+saja|\s+aja)?|(?:1|satu)\s+kalimat|jawab\s+cepat|cepat\s+(?:saja|aja)|langsung\s+(?:saja|aja)|ya\s+atau\s+tidak)\b/i;
const RE_MENDALAM = /\b(?:riset\w*|research|dalami|perdalam|mendalam|sedalam\w*|mendetail|sedetail\w*|detail\s+(?:banget|sekali|lengkap)|selengkap\w*|lengkap\s+(?:banget|sekali)|kupas\s+tuntas|tuntas|komprehensif|menyeluruh|bandingkan|perbandingan|banding(?:in)?|versus|vs\.?|analisis\s+(?:lengkap|mendalam)|review\s+lengkap|kelebihan\s+(?:dan|&)\s+kekurangan|pro(?:s)?\s+(?:dan|&)\s+kon(?:tra)?|plus\s+minus|mana\s+yang\s+(?:lebih|paling)|terbaik\s+(?:20\d\d|tahun\s+ini|saat\s+ini|sekarang)|paling\s+bagus\s+(?:20\d\d|sekarang)|tren\s+\w+|laporan|studi\s+kasus|data\s+terbaru)\b/i;
const RE_PIKIR = /\b(?:kenapa|mengapa|kok|bagaimana|gimana|jelaskan|jelasin|terangkan|analisis|analisa|hitung\w*|berapa|matematika|logika|teka-?teki|buktikan|strategi|rencana\w*|langkah|sebaiknya|mending|lebih\s+baik|pilih\s+mana|menurut\w*|pendapat\w*|solusi|masalah|penyebab|dampak|risiko|untung|rugi|optimal\w*|evaluasi|bandingkan|beda\w*|perbedaan|cara\s+kerja|why|how|explain|compare|plan|should)\b/i;

function opsiChat(teksMentah) {
  const teks = String(teksMentah || '').trim();
  const n = kata(teks).length;
  if (!teks || RE_SAPA.test(teks)) return { deep: false, think: false, panjang: 'normal' };
  const singkat = RE_SINGKAT.test(teks);
  const mendalam = !singkat && RE_MENDALAM.test(teks);
  // Berpikir dulu: otomatis untuk pertanyaan yang butuh penalaran; tidak untuk sapaan dan permintaan "singkat saja".
  const think = !singkat && (mendalam || RE_PIKIR.test(teks) || n >= 10);
  return { deep: mendalam && n >= 3, think, panjang: singkat ? 'singkat' : mendalam ? 'mendalam' : 'normal' };
}

// ---------- gambar: perlu penulis prompt? ----------
// Prompt bahasa Inggris yang sudah panjang dan rinci dikirim apa adanya; ketikan pendek / berbahasa Indonesia ditulis ulang.
const RE_KATA_ID = /\b(?:yang|dan|di|ke|dari|dengan|pakai|pake|lagi|sedang|cewek|cowok|wanita|pria|gadis|orang|rambut|baju|warna|merah|biru|hijau|kuning|hitam|putih|besar|kecil|cantik|ganteng|duduk|berdiri|tiduran|malam|siang|pagi|sore|hujan|pantai|gunung|rumah|kamar|jalan|kota|desa|buat|bikin|gambar|foto|tanpa|sama|kucing|anjing|mobil|motor|makan|minum|langit|laut|hutan|bunga|pohon)\b/gi;
function perluPenulis(teksMentah) {
  const teks = String(teksMentah || '').trim();
  const n = kata(teks).length;
  if (n < 30) return true;
  return (teks.match(RE_KATA_ID) || []).length >= 2;
}

module.exports = { jalur, opsiChat, perluPenulis, RE_SAPA };
