'use strict';
// Voz.AI — akses dari perangkat lain di WiFi yang sama (misal HP).
//   Laptop sendiri (127.0.0.1) selalu boleh. Perangkat lain di jaringan lokal harus memasukkan KODE AKSES sekali;
//   setelah itu perangkatnya diingat lewat cookie. Alamat di luar jaringan lokal selalu ditolak.
// Kenapa pakai kode: tanpa itu siapa pun yang tersambung ke WiFi yang sama bisa membuka galeri foto, memori, dan
// memakai AI-nya. Ollama dan ComfyUI tetap hanya bisa diakses dari laptop ini; HP hanya berbicara dengan server halaman.
// Setelan disimpan di data/akses.json: { lan: true|false, kode: "6 angka", rahasia: "…" }.

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const FILE = path.join(__dirname, 'data', 'akses.json');
const kodeBaru = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');

function baca() {
  let j = {};
  try { j = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { /* belum ada */ }
  let ubah = false;
  if (typeof j.lan !== 'boolean') { j.lan = true; ubah = true; }
  if (!/^\d{6}$/.test(j.kode || '')) { j.kode = kodeBaru(); ubah = true; }
  if (typeof j.rahasia !== 'string' || j.rahasia.length < 32) { j.rahasia = crypto.randomBytes(24).toString('hex'); ubah = true; }
  if (ubah) simpan(j);
  return j;
}
function simpan(j) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(j, null, 1));
}

const ipDari = (req) => String((req.socket && req.socket.remoteAddress) || '').replace(/^::ffff:/, '');
const lokal = (ip) => ip === '127.0.0.1' || ip === '::1';
// Jaringan pribadi (RFC 1918) dan link-local: hanya perangkat di jaringan rumah / kantor yang sama.
const pribadi = (ip) => /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|169\.254\.)/.test(ip) || /^f[cd][0-9a-f]{2}:|^fe80:/i.test(ip);

// Tanda perangkat yang sudah memasukkan kode: berganti otomatis kalau kode diganti.
const tanda = (j) => crypto.createHmac('sha256', j.rahasia).update(j.kode).digest('hex').slice(0, 40);
function cookie(req, nama) {
  const m = new RegExp('(?:^|;\\s*)' + nama + '=([^;]+)').exec(String(req.headers.cookie || ''));
  return m ? m[1] : '';
}

// Host harus localhost atau alamat IP (bukan nama domain): menutup serangan DNS rebinding dari situs web lain.
function hostSah(req) {
  const h = String(req.headers.host || '').replace(/:\d+$/, '');
  return h === 'localhost' || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(h) || /^\[[0-9a-f:]+\]$/i.test(h);
}
// POST hanya dari halaman Voz.AI sendiri: Origin harus sama dengan alamat yang sedang dibuka.
function asalSah(req) {
  const o = req.headers.origin;
  return !o || o === 'http://' + req.headers.host;
}

const percobaan = new Map(); // ip → { n, mulai }: membatasi tebak-tebakan kode
function bolehCoba(ip) {
  const kini = Date.now();
  const p = percobaan.get(ip);
  if (!p || kini - p.mulai > 10 * 60e3) { percobaan.set(ip, { n: 1, mulai: kini }); return true; }
  p.n++;
  return p.n <= 8;
}

// Hasil: 'boleh' | 'tolak' | 'masuk' (perlu memasukkan kode).
function periksa(req) {
  if (!hostSah(req)) return 'tolak';
  const ip = ipDari(req);
  if (lokal(ip)) return 'boleh';
  const j = baca();
  if (!j.lan || !pribadi(ip)) return 'tolak';
  return cookie(req, 'voz_akses') === tanda(j) ? 'boleh' : 'masuk';
}

// POST /api/masuk { kode } dari perangkat di jaringan lokal.
function masuk(req, kode) {
  const ip = ipDari(req);
  const j = baca();
  if (!j.lan || !pribadi(ip)) return { ok: false, status: 403, pesan: 'Akses dari perangkat lain sedang dimatikan.' };
  if (!bolehCoba(ip)) return { ok: false, status: 429, pesan: 'Terlalu banyak percobaan. Coba lagi 10 menit lagi.' };
  const a = Buffer.from(String(kode || '').trim().padEnd(6).slice(0, 6));
  const b = Buffer.from(j.kode);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { ok: false, status: 401, pesan: 'Kode salah.' };
  percobaan.delete(ip);
  return { ok: true, cookie: `voz_akses=${tanda(j)}; Max-Age=31536000; Path=/; HttpOnly; SameSite=Lax` };
}

// Alamat yang bisa dibuka dari HP (alamat IPv4 pribadi laptop ini).
function alamat(port) {
  const out = [];
  for (const [nama, daftar] of Object.entries(os.networkInterfaces())) {
    for (const a of daftar || []) {
      if (a.family === 'IPv4' && !a.internal && pribadi(a.address) && !a.address.startsWith('169.254.')) {
        out.push({ nama, url: `http://${a.address}:${port}`, wifi: /wi-?fi|wlan|wireless/i.test(nama) });
      }
    }
  }
  return out.sort((x, y) => Number(y.wifi) - Number(x.wifi));
}

// Untuk halaman di laptop: status, alamat, dan kode.
function info(port) {
  const j = baca();
  return { lan: j.lan, kode: j.kode, alamat: alamat(port) };
}
function atur({ lan, gantiKode }) {
  const j = baca();
  if (typeof lan === 'boolean') j.lan = lan;
  if (gantiKode) j.kode = kodeBaru(); // semua HP yang sudah masuk harus memasukkan kode baru
  simpan(j);
  return j;
}

const HALAMAN_MASUK = `<!doctype html><html lang="id"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Voz.AI</title>
<style>
  :root { color-scheme: dark; }
  body { margin: 0; min-height: 100dvh; display: grid; place-items: center; background: #0d0d16; color: #ecebf5; font: 16px/1.5 system-ui, sans-serif; }
  form { width: min(320px, 86vw); display: grid; gap: 14px; text-align: center; }
  h1 { font-size: 22px; margin: 0; } p { margin: 0; color: #9a98ad; font-size: 14px; }
  input { font: 600 26px/1 ui-monospace, monospace; letter-spacing: 8px; text-align: center; padding: 14px 10px; border-radius: 14px; border: 1px solid #34334a; background: #16161f; color: inherit; outline: none; }
  input:focus { border-color: #8b5cf6; }
  button { font: 600 16px/1 inherit; padding: 14px; border: 0; border-radius: 14px; background: #7c4dff; color: #fff; }
  button:disabled { opacity: .6; }
  #pesan { min-height: 20px; color: #ff8a8a; }
</style></head><body>
<form id="f">
  <h1>Voz.AI</h1>
  <p>Masukkan kode akses 6 angka. Kodenya ada di Voz.AI di laptop: tombol "Buka di HP".</p>
  <input id="kode" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required autofocus>
  <button id="tombol">Masuk</button>
  <div id="pesan" role="alert"></div>
</form>
<script>
  const f = document.getElementById('f'), pesan = document.getElementById('pesan'), tombol = document.getElementById('tombol');
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); tombol.disabled = true; pesan.textContent = '';
    try {
      const r = await fetch('/api/masuk', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kode: document.getElementById('kode').value }) });
      if (r.ok) { location.reload(); return; }
      pesan.textContent = (await r.json().catch(() => ({}))).error || 'Gagal masuk.';
    } catch { pesan.textContent = 'Tidak bisa menghubungi laptop.'; }
    tombol.disabled = false;
  });
</script></body></html>`;

module.exports = { periksa, masuk, info, atur, asalSah, hostSah, ipDari, lokal, HALAMAN_MASUK };
