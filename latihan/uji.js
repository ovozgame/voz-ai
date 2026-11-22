'use strict';
// Voz.AI — penguji: menjalankan soal di latihan/soal.json lewat server (sama seperti mengetik di halaman),
// menyimpan jawabannya, dan memberi nilai otomatis. Voz.AI harus sedang jalan (Mulai-AI.bat).
//
//   node latihan/uji.js                 → semua soal babak 1
//   node latihan/uji.js chat            → soal chat babak 1        node latihan/uji.js kode   → soal script babak 1
//   node latihan/uji.js babak2          → semua soal babak 2       node latihan/uji.js k1-pedang c1-hitung → soal tertentu
//
// Hasil: latihan/hasil/<waktu>/<id>.md (jawaban) + ringkasan.json. Nilai otomatis hanya menyaring kesalahan kasar;
// penilaian isi tetap perlu dibaca.

const fs = require('fs');
const path = require('path');
const kode = require('../kode');

const BASE = 'http://127.0.0.1:3210';
const { soal: SEMUA } = JSON.parse(fs.readFileSync(path.join(__dirname, 'soal.json'), 'utf8'));
// model=vision → chat dijawab Qwen3.5 4B resmi (bawaan: abliterated). Dipakai untuk membandingkan model.
const MODEL = (process.argv.slice(2).find((a) => /^model=/.test(a)) || 'model=otomatis').slice(6);
// kode=resmi → script ditulis Qwen3.5 4B resmi (bawaan: teliti = MiMo 9B).
const KODE = (process.argv.slice(2).find((a) => /^kode=/.test(a)) || 'kode=teliti').slice(5);
const ARGS = process.argv.slice(2).filter((a) => !/^(?:model|kode)=/.test(a));
const kata = (s) => String(s).trim().split(/\s+/).filter(Boolean).length;

function pilih(args) {
  if (!args.length) return SEMUA.filter((s) => s.babak === 1);
  const babak = args.map((a) => /^babak(\d)$/.exec(a)).filter(Boolean).map((m) => Number(m[1]));
  const jenis = args.filter((a) => a === 'chat' || a === 'kode');
  const id = args.filter((a) => SEMUA.some((s) => s.id === a));
  if (id.length) return SEMUA.filter((s) => id.includes(s.id));
  return SEMUA.filter((s) => (babak.length ? babak.includes(s.babak) : s.babak === 1) && (!jenis.length || jenis.includes(s.jenis)));
}

async function tanya(s) {
  const t0 = Date.now();
  const r = await fetch(BASE + '/api/chat', {
    method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(25 * 60e3),
    body: JSON.stringify({
      messages: [{ role: 'user', content: s.pesan }], model: MODEL, think: false, learn: true, web: false,
      mode: s.jenis === 'kode' ? 'kode' : 'chat', kodeModel: KODE, deep: false,
      uji: true, // mode uji: jawaban tidak dicatat ke memori maupun sesi pengguna
      session: { id: 'uji-' + s.id + '-' + Date.now(), title: 'uji', topic: '', summary: '' },
    }),
  });
  if (!r.ok) throw new Error('HTTP ' + r.status + ': ' + (await r.text()).slice(0, 200));
  let buf = '', isi = '', pikir = '', galat = '', cekAkhir = null, lolos = false, perbaikan = false;
  const dec = new TextDecoder();
  for await (const chunk of r.body) {
    buf += dec.decode(chunk, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line) continue;
      let j; try { j = JSON.parse(line); } catch { continue; }
      if (j.voz) {
        if (j.voz.kodeCek) cekAkhir = j.voz.kodeCek;
        if (j.voz.kodeLolos) lolos = true;
        if (j.voz.status && /memperbaiki/i.test(j.voz.status)) perbaikan = true;
        continue;
      }
      if (j.error) galat = j.error;
      if (j.message) { if (j.message.thinking) pikir += j.message.thinking; if (j.message.content) isi += j.message.content; }
    }
  }
  return { isi, pikir, galat, cekAkhir, lolos, perbaikan, detik: Math.round((Date.now() - t0) / 1000) };
}

// Nilai otomatis 0–10: pola wajib (6), tanpa temuan pemeriksa / panjang sesuai (2), susunan (2).
function nilai(s, h) {
  const catatan = [];
  const harus = (s.harus || []).map((p) => ({ p, ada: new RegExp(p, 'i').test(h.isi) }));
  const kena = harus.filter((x) => x.ada).length;
  let skor = harus.length ? 6 * kena / harus.length : 6;
  for (const x of harus) if (!x.ada) catatan.push('tidak ada: ' + x.p);
  for (const p of s.jangan || []) if (new RegExp(p, 'i').test(h.isi)) { skor -= 2; catatan.push('ada yang dilarang: ' + p); }
  if (s.jenis === 'kode') {
    // Jawaban bisa berisi kode awal + perbaikan otomatis: yang dinilai blok kode TERAKHIR (versi final).
    const blok = [...h.isi.matchAll(/```[\w+-]*[^\n]*\n[\s\S]*?```/g)].map((m) => m[0]);
    const final = blok.length ? blok[blok.length - 1] : '';
    const temuan = final ? kode.periksa(final, kode.platformDari(s.pesan), s.pesan) : [{ pesan: 'tidak ada blok kode' }];
    skor += temuan.length ? Math.max(0, 2 - temuan.length) : 2;
    for (const t of temuan) catatan.push('cek: ' + t.pesan);
    const susunan = ['### Rancangan', '### Cara pasang', '### Cara menguji'].filter((j) => h.isi.includes(j)).length;
    skor += 2 * susunan / 3;
    if (susunan < 3) catatan.push('susunan kurang lengkap (' + susunan + '/3 bagian)');
    if (h.perbaikan) catatan.push('perbaikan otomatis dijalankan' + (h.lolos ? ' dan lolos' : ''));
  } else {
    const n = kata(h.isi);
    if (s.maksKata) { if (n <= s.maksKata) skor += 4; else catatan.push(`terlalu panjang: ${n} kata (maks ${s.maksKata})`); } else {
      skor += n >= 150 ? 2 : n >= 80 ? 1 : 0;
      if (n < 150) catatan.push(`pendek: ${n} kata`);
      skor += /^#{2,4} /m.test(h.isi) || /^\s*(?:\d+\.|[-*]) /m.test(h.isi) ? 2 : 0;
    }
  }
  if (h.galat) { skor = 0; catatan.push('ERROR: ' + h.galat); }
  return { skor: Math.max(0, Math.min(10, Math.round(skor * 10) / 10)), catatan };
}

(async () => {
  const daftar = pilih(ARGS);
  if (!daftar.length) { console.log('Tidak ada soal yang cocok.'); process.exit(1); }
  try { await fetch(BASE + '/api/status', { signal: AbortSignal.timeout(4000) }); } catch { console.log('Voz.AI belum jalan. Jalankan Mulai-AI.bat dulu.'); process.exit(1); }
  const waktu = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16) + (MODEL === 'otomatis' ? '' : '-' + MODEL) + (KODE === 'teliti' ? '' : '-kode-' + KODE);
  const dir = path.join(__dirname, 'hasil', waktu);
  fs.mkdirSync(dir, { recursive: true });
  const ringkasan = [];
  for (const s of daftar) {
    process.stdout.write(`${s.id} … `);
    let h;
    try { h = await tanya(s); } catch (e) { h = { isi: '', pikir: '', galat: e.message, detik: 0 }; }
    const n = nilai(s, h);
    fs.writeFileSync(path.join(dir, s.id + '.md'), `> ${s.pesan}\n\n${h.isi}\n`, 'utf8');
    ringkasan.push({ id: s.id, jenis: s.jenis, skor: n.skor, detik: h.detik, kata: kata(h.isi), kataPikir: kata(h.pikir), catatan: n.catatan });
    console.log(`${n.skor}/10 · ${h.detik} dtk · ${kata(h.isi)} kata${n.catatan.length ? ' · ' + n.catatan.join(' ; ') : ''}`);
    fs.writeFileSync(path.join(dir, 'ringkasan.json'), JSON.stringify(ringkasan, null, 1), 'utf8');
  }
  const rata = (j) => { const x = ringkasan.filter((r) => !j || r.jenis === j); return x.length ? (x.reduce((a, r) => a + r.skor, 0) / x.length).toFixed(1) : '-'; };
  console.log(`\nRata-rata otomatis: chat ${rata('chat')}/10 · script ${rata('kode')}/10 · semua ${rata()}/10`);
  console.log('Jawaban tersimpan di ' + dir);
})().catch((e) => { console.log('ERROR', e.message); process.exit(1); });
