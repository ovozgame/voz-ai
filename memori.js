'use strict';
// Voz.AI — memori jangka panjang (data/memori.json). Modelnya tidak diubah; yang bertambah pintar adalah memori ini,
// yang dibaca model sebelum menjawab.
//   kind 'web'      : fakta dari halaman web (sumbernya disimpan)
//   kind 'pengguna' : fakta yang kamu ceritakan sendiri di chat (diambil otomatis)
//   kind 'catatan'  : ditulis sendiri lewat /ingat atau halaman Memori; tidak pernah ditimpa otomatis
//   kind 'visual'   : tampilan suatu benda/tokoh/tempat yang dipelajari dari web untuk pembuat gambar (topic = namanya)
// Fakta baru yang mirip fakta lama sejenis MENGGANTI yang lama (= memori diperbarui), bukan menumpuk.
// Ringkasan tiap sesi (percakapan) disimpan terpisah di data/sesi.json, supaya sesi baru bisa nyambung ke sesi lama yang berkaitan.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { tokens, idfScorer, hostOf } = require('./web');

const FILE = path.join(__dirname, 'data', 'memori.json');
const SESI_FILE = path.join(__dirname, 'data', 'sesi.json');
const MAX = 3000;
const SIMILAR = 0.5; // kemiripan kata (Jaccard) untuk dianggap "fakta yang sama, versi baru"

function readAll() {
  try { const j = JSON.parse(fs.readFileSync(FILE, 'utf8')); return Array.isArray(j) ? j : []; } catch { return []; }
}

function writeAll(list) {
  // Kalau penuh, yang dibuang fakta otomatis paling lama; catatan sendiri tetap.
  while (list.length > MAX) {
    let k = list.length - 1;
    while (k >= 0 && list[k].kind === 'catatan') k--;
    if (k < 0) break;
    list.splice(k, 1);
  }
  writeFileSafe(FILE, list);
}

function writeFileSafe(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + '.tmp', JSON.stringify(data, null, 1));
  fs.renameSync(file + '.tmp', file);
}

const tidy = (s, max) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, max);

function similarity(a, b) {
  const A = new Set(tokens(a)), B = new Set(tokens(b));
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const w of A) if (B.has(w)) n++;
  return n / (A.size + B.size - n);
}

function addNote(text) {
  const t = tidy(text, 500);
  if (t.length < 2) throw new Error('Catatannya masih kosong.');
  const list = readAll();
  const i = list.findIndex((m) => m.kind === 'catatan' && m.text.toLowerCase() === t.toLowerCase());
  const e = i >= 0 ? list.splice(i, 1)[0] : { id: crypto.randomUUID(), kind: 'catatan', text: t, url: '', title: '', topic: '' };
  e.time = Date.now();
  list.unshift(e);
  writeAll(list);
  return e;
}

// Angka dalam fakta ("Rp 2.515.000", "5 gram", "2026"), diurutkan: pembeda fakta mirip yang isinya lain.
const angkaDari = (t) => (String(t).match(/\d[\d.,]*/g) || []).map((x) => x.replace(/[.,]+$/, '')).sort().join(' ');

// Fakta kembar dalam satu kelompok (model kecil kadang menulis fakta yang sama 2–3 kali): angkanya harus persis sama,
// dan kalimatnya sama atau sangat mirip. Fakta mirip dengan angka berbeda (5 gram vs 10 gram, harga dari dua situs)
// tetap disimpan semua.
function kembar(a, b) {
  const na = angkaDari(a);
  if (na !== angkaDari(b)) return false;
  if (a.toLowerCase() === b.toLowerCase()) return true;
  if (na) return similarity(a, b) >= 0.5;
  // Tanpa angka: kembar kalau satu kalimat hanya menambah rincian kalimat lain ("di Bekasi" → "di Bekasi, Jawa Barat")
  // atau nyaris sama. "Suka kopi" dan "suka teh" tetap dua fakta.
  const A = new Set(tokens(a)), B = new Set(tokens(b));
  const [kecil, besar] = A.size <= B.size ? [A, B] : [B, A];
  return (kecil.size > 0 && [...kecil].every((w) => besar.has(w))) || similarity(a, b) >= 0.8;
}

// facts: [{ text, kind: 'web'|'pengguna', url, title }]. Hasil: [{ id, text, kind, url, status: 'baru'|'diperbarui'|'sama' }]
function addFacts(facts, topic = '') {
  const list = readAll();
  const now = Date.now();
  const thisBatch = new Set();
  const saved = [];
  const batch = []; // { entry, rec }: fakta yang sudah disimpan di kelompok ini
  for (const f of facts) {
    const text = tidy(f.text, 400);
    const kind = f.kind === 'pengguna' ? 'pengguna' : 'web';
    if (text.length < 12) continue;
    // Kembar dengan fakta yang baru saja disimpan di kelompok ini: tidak disimpan lagi; yang lebih lengkap dipakai.
    const kembaran = batch.find((b) => b.entry.kind === kind && kembar(b.entry.text, text));
    if (kembaran) {
      if (text.length > kembaran.entry.text.length) kembaran.entry.text = kembaran.rec.text = text;
      continue;
    }
    let best = null, bestSim = 0;
    for (const m of list) {
      if (m.kind !== kind || thisBatch.has(m.id)) continue;
      const s = similarity(m.text, text);
      if (s > bestSim) { best = m; bestSim = s; }
    }
    if (best && bestSim >= SIMILAR) {
      const same = best.text.toLowerCase() === text.toLowerCase();
      list.splice(list.indexOf(best), 1);
      if (!same) best.before = best.text;
      Object.assign(best, { text, url: f.url || best.url, title: f.title || best.title, topic: tidy(topic, 120) || best.topic, time: now });
      list.unshift(best);
      thisBatch.add(best.id);
      const rec = { id: best.id, text, kind, url: best.url, status: same ? 'sama' : 'diperbarui' };
      saved.push(rec);
      batch.push({ entry: best, rec });
    } else {
      const e = { id: crypto.randomUUID(), kind, text, url: f.url || '', title: tidy(f.title, 200), topic: tidy(topic, 120), time: now };
      list.unshift(e);
      thisBatch.add(e.id);
      const rec = { id: e.id, text, kind, url: e.url, status: 'baru' };
      saved.push(rec);
      batch.push({ entry: e, rec });
    }
  }
  if (saved.length) writeAll(list);
  return saved;
}

const fmtDate = (t) => new Date(t).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });

// Teks memori untuk prompt sistem: catatan & fakta tentang pengguna (terbaru dulu), lalu fakta yang
// kata kuncinya cocok dengan pesan. Dibatasi supaya muat di konteks 4096 token.
// Fakta tentang diri pengguna yang layak selalu diingat (nama, tempat tinggal, pekerjaan, perangkat, kesukaan, gaya
// jawaban). Kalimat lain yang berawalan "Pengguna …" biasanya permintaan sesaat atau karangan model, jadi tidak
// ikut otomatis ke setiap prompt (masih bisa muncul kalau memang cocok dengan pertanyaan, lewat pencarian kata).
const RE_FAKTA_DIRI = /^pengguna\s+(?:bernama|dipanggil|tinggal|berdomisili|berasal|bekerja|berprofesi|berusia|berumur|lahir|kuliah|bersekolah|(?:punya|memiliki|mempunyai|memakai|menggunakan)\s+(?:laptop|hp|ponsel|pc|komputer|windows|linux|mac|mobil|motor|usaha|toko|bisnis|kanal|channel|akun|anak|kucing|anjing|gpu|kartu\s+grafis|rtx|gtx)|suka|menyukai|tidak\s+suka|gemar|hobi|lebih\s+suka|ingin\s+(?:dipanggil|jawaban|dijawab|disapa)|meminta\s+(?:dipanggil|jawaban|dijawab)|sedang\s+(?:belajar|mengerjakan|membangun|mengembangkan)|alergi|berbahasa|sudah\s+menikah|belum\s+menikah)\b/i;
const faktaDiri = (teks) => RE_FAKTA_DIRI.test(String(teks || '').trim());

function forPrompt(query, maxChars = 1100) {
  const list = readAll();
  if (!list.length) return '';
  const lines = [];
  const used = new Set();
  let size = 0;
  const push = (m, cap) => {
    const line = `- (${fmtDate(m.time)}) ${m.text}${m.url ? ` [sumber: ${hostOf(m.url)}]` : ''}`;
    if (size + line.length > cap) return false;
    lines.push(line); used.add(m.id); size += line.length + 1;
    return true;
  };
  for (const m of list) if (m.kind === 'catatan' || (m.kind === 'pengguna' && faktaDiri(m.text))) { if (!push(m, 500)) break; }
  const q = new Set(tokens(query));
  if (q.size) {
    const need = q.size >= 4 ? 2 : 1;
    // Kalimat "Pengguna …" yang bukan fakta diri (permintaan sesaat / karangan lama) tidak dipakai sama sekali.
    const pool = list.filter((m) => !used.has(m.id) && m.kind !== 'visual' && (m.kind !== 'pengguna' || faktaDiri(m.text)));
    const sets = pool.map((m) => new Set(tokens(m.text + ' ' + (m.topic || ''))));
    const score = idfScorer(q, sets);
    const scored = [];
    pool.forEach((m, i) => { const { s, n } = score(sets[i]); if (n >= need) scored.push({ m, s }); });
    // Kata langka yang cocok dulu (nama, angka, istilah), lalu yang paling baru.
    scored.sort((a, b) => b.s - a.s || b.m.time - a.m.time);
    for (const x of scored.slice(0, 14)) push(x.m, maxChars);
  }
  return lines.join('\n');
}

// ---------- tampilan untuk pembuat gambar ----------
const nameKey = (s) => tokens(s).join(' ');

function visualFor(name) {
  const k = nameKey(name);
  if (!k) return null;
  return readAll().find((m) => m.kind === 'visual' && nameKey(m.topic) === k) || null;
}

function saveVisual(name, text, url = '', title = '') {
  const list = readAll();
  const k = nameKey(name);
  const i = list.findIndex((m) => m.kind === 'visual' && nameKey(m.topic) === k);
  const e = i >= 0 ? list.splice(i, 1)[0] : { id: crypto.randomUUID(), kind: 'visual' };
  const t = tidy(text, 400);
  if (i >= 0 && e.text !== t) e.before = e.text;
  Object.assign(e, { text: t, url, title: tidy(title, 200), topic: tidy(name, 120), time: Date.now() });
  list.unshift(e);
  writeAll(list);
  return e;
}

// ---------- sesi (percakapan) ----------
function readSessions() {
  try { const j = JSON.parse(fs.readFileSync(SESI_FILE, 'utf8')); return j && typeof j === 'object' && !Array.isArray(j) ? j : {}; } catch { return {}; }
}

function saveSession(id, s) {
  const all = readSessions();
  all[id] = { title: tidy(s.title, 80), topic: tidy(s.topic, 80), summary: tidy(s.summary, 700), time: Date.now() };
  const old = Object.keys(all).sort((a, b) => all[b].time - all[a].time).slice(200);
  for (const k of old) delete all[k];
  writeFileSafe(SESI_FILE, all);
}

function removeSession(id) {
  const all = readSessions();
  if (all[id]) { delete all[id]; writeFileSafe(SESI_FILE, all); }
}

// Sesi lain yang topik/ringkasannya cocok dengan pesan sekarang (paling banyak 2, pendek).
function relatedSessions(query, excludeId, maxChars = 450) {
  const q = new Set(tokens(query));
  if (!q.size) return '';
  const need = q.size >= 3 ? 2 : 1;
  const pool = Object.entries(readSessions()).filter(([id, s]) => id !== excludeId && s.summary).map(([, s]) => s);
  const sets = pool.map((s) => new Set(tokens(s.topic + ' ' + s.summary)));
  const score = idfScorer(q, sets);
  const scored = [];
  pool.forEach((s, i) => { const r = score(sets[i]); if (r.n >= need) scored.push({ s, n: r.s }); });
  scored.sort((a, b) => b.n - a.n || b.s.time - a.s.time);
  const lines = [];
  let size = 0;
  for (const { s } of scored.slice(0, 2)) {
    const line = `- (${fmtDate(s.time)}) ${s.topic || s.title}: ${s.summary.length > 220 ? s.summary.slice(0, 220) + '…' : s.summary}`;
    if (size + line.length > maxChars) break;
    lines.push(line); size += line.length + 1;
  }
  return lines.join('\n');
}

function remove(id) {
  const list = readAll();
  const next = list.filter((m) => m.id !== id);
  if (next.length !== list.length) writeAll(next);
}

function clear() { writeAll([]); }

function stats() {
  const list = readAll();
  return { total: list.length, web: list.filter((m) => m.kind === 'web').length };
}

module.exports = {
  readAll, writeAll, addNote, addFacts, forPrompt, remove, clear, stats, similarity, faktaDiri,
  visualFor, saveVisual, saveSession, removeSession, relatedSessions, readSessions,
};
