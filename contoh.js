'use strict';
// Voz.AI — pelajaran chat: memilih PANDUAN cara bernalar (per jenis pertanyaan) dan CONTOH jawaban teladan yang mirip.
//   jenis(teks)      → 'teka-teki' | 'hitung' | 'pilih' | 'cara' | 'jelaskan' | 'fakta' | ''
//   untuk(teks)      → teks siap tempel ke prompt sistem ('' kalau tidak ada yang cocok)
// Sumbernya file pelajaran/chat-*.js (ditulis guru setelah menguji Voz.AI). Menambah file di sana = menambah pelajaran;
// berlaku setelah server dinyalakan ulang.

const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, 'pelajaran');
const PELAJARAN = {}; // jenis → { panduan, contoh: [] }

function muat() {
  let files = [];
  try { files = fs.readdirSync(DIR).filter((f) => /^chat-.*\.js$/i.test(f)).sort(); } catch { return; }
  for (const f of files) {
    try {
      const isi = require(path.join(DIR, f));
      for (const [jenisnya, p] of Object.entries(isi || {})) {
        const ada = PELAJARAN[jenisnya] || (PELAJARAN[jenisnya] = { panduan: '', contoh: [] });
        if (p && typeof p.panduan === 'string' && p.panduan) ada.panduan = p.panduan; // file yang lebih baru menang
        for (const c of (p && p.contoh) || []) {
          if (c && c.kata instanceof RegExp && c.tanya && c.jawab) ada.contoh.push(c);
        }
      }
    } catch (e) { console.warn(`Pelajaran chat ${f} dilewati: ${e.message}`); }
  }
}
muat();

// ---------- jenis pertanyaan (aturan tetap) ----------
const RE_TEKA = /\b(?:teka-?teki|tebak-?tebakan|puzzle|soal\s+logika|asah\s+otak)\b|\b(?:cuma|hanya)\s+(?:boleh|bisa|punya)\b|\bpaling\s+sedikit\s+berapa\s+kali\b|\b(?:minimal|minimum)\s+berapa\s+(?:kali|langkah)\b|\btanpa\s+(?:melihat|membuka|menimbang|mengukur|menghitung)\b|\b(?:gimana|bagaimana)\s+cara(?:nya)?\s+(?:tau|tahu|mengetahui|menentukan|membedakan|nemuin|menemukan)\b|\btimbangan\b|\bmenyeberang\w*\b|\bsiapa\s+yang\s+(?:bohong|berbohong|jujur)\b/i;
const RE_HITUNG = /\d[\d.,]*\s*(?:%|persen|juta|ribu|rb|jt|rupiah|bulan|tahun|kg|km|liter|meter)\b[\s\S]*\b(?:berapa|hitung\w*|total|jumlah\w*|sisa\w*|kurang\w*|butuh|dapat|dapet|jadi\w*)\b|\b(?:berapa|hitung\w*)\b[\s\S]*\d[\d.,]*\s*(?:%|persen|juta|ribu|rb|jt|x|kali)\b|\d\s*[x×*/+\-]\s*\d/i;
const RE_PILIH = /\b(?:mending|mendingan|lebih\s+baik|lebih\s+bagus|bagusan|pilih\s+(?:mana|yang\s+mana)|mana\s+yang\s+(?:lebih|paling)|worth\s*it)\b|\b\S+\s+(?:atau|vs\.?|versus)\s+\S+[\s\S]*\?|\b(?:atau|vs\.?|versus)\b[\s\S]*\b(?:mana|mending|bagus\w*|baik)\b/i;
const RE_CARA = /\b(?:cara(?:nya)?|gimana\s+cara\w*|bagaimana\s+cara\w*|tips|langkah(?:-langkah)?|tutorial|panduan|how\s+to)\b|\b(?:biar|supaya|agar)\s+(?:nggak|gak|ga|tidak|lebih)\b/i;
const RE_JELAS = /\b(?:beda\w*|perbedaan|apa\s+itu|apa\s+sih|jelaskan|jelasin|terangkan|maksud\w*|arti\w*|cara\s+kerja|kenapa|mengapa|kok\s+bisa|fungsi\w*|penyebab)\b/i;
const RE_FAKTA = /^\s*(?:(?:eh|btw|bro|bang|min)\s+)*(?:siapa|kapan|dimana|di\s+mana|berapa|apa\s+(?:nama|ibu\s*kota)|ibu\s*kota|presiden|tahun\s+berapa)\b|\b(?:siapa|kapan|dimana|di\s+mana)\b[^?]{0,40}\??\s*$/i;

function jenis(teksMentah) {
  const t = String(teksMentah || '').trim();
  if (!t) return '';
  if (RE_TEKA.test(t)) return 'teka-teki';
  if (RE_HITUNG.test(t)) return 'hitung';
  if (RE_PILIH.test(t)) return 'pilih';
  if (RE_CARA.test(t)) return 'cara';
  if (RE_JELAS.test(t)) return 'jelaskan';
  if (RE_FAKTA.test(t)) return 'fakta';
  return '';
}

// Contoh yang paling mirip: jumlah kata kunci yang kena. Tanpa kata kunci yang kena = tidak ada contoh (hanya panduan),
// supaya isi contoh tidak tersalin ke pertanyaan yang topiknya berbeda.
function contohMirip(daftar, teks) {
  let terbaik = null, skor = 0;
  for (const c of daftar) {
    const kena = (teks.match(new RegExp(c.kata.source, 'gi')) || []).length;
    if (kena > skor) { terbaik = c; skor = kena; }
  }
  // Tidak ada yang mirip: pakai contoh bertanda umum (teladan gaya untuk jenis ini), kalau ada; ditandai supaya
  // yang dikirim hanya kerangkanya.
  if (terbaik) return terbaik;
  const umum = daftar.find((c) => c.umum);
  return umum ? { ...umum, hanyaKerangka: true } : null;
}

function untuk(teksMentah, opsi = {}) {
  const teks = String(teksMentah || '');
  const j = jenis(teks);
  const p = j && PELAJARAN[j];
  if (!p) return '';
  const bagian = [];
  if (p.panduan) bagian.push(p.panduan);
  const c = opsi.tanpaContoh ? null : contohMirip(p.contoh, teks);
  if (c && c.hanyaKerangka) {
    // Kerangka = judul bagian + kalimat pertama tiap bagian dari contoh, tanpa isi lengkapnya.
    const kerangka = c.jawab.split('\n').filter((b) => /^#{2,4} |^\*\*[^*]+:\*\*/.test(b.trim())).map((b) => b.replace(/(\*\*[^*]+:\*\*).*/, '$1 …').trim());
    if (kerangka.length >= 2) {
      bagian.push('KERANGKA JAWABAN YANG BAIK untuk jenis pertanyaan ini (isi sendiri sesuai pertanyaan pengguna):\n' + kerangka.join('\n'));
    }
  } else if (c) {
    bagian.push([
      'CONTOH JAWABAN TELADAN untuk pertanyaan yang mirip (tiru cara bernalar, kejujuran, dan susunannya; kalau pertanyaan pengguna berbeda, sesuaikan isinya, jangan menyalin):',
      'Pertanyaan: ' + c.tanya,
      'Jawaban:\n' + c.jawab,
    ].join('\n'));
  }
  return bagian.join('\n\n');
}

module.exports = { jenis, untuk, PELAJARAN };
