'use strict';
// Voz.AI — akses web tanpa dependency: cari (Yahoo Indonesia, lalu DuckDuckGo, DuckDuckGo Lite, Bing; plus Wikipedia),
// buka halaman, ambil teks yang berkaitan dengan pertanyaan.
// Hanya alamat internet publik yang dibuka (bukan 127.0.0.1 / jaringan rumah), maks 1.5 MB per halaman.
// Halaman yang isinya dibuat JavaScript dibuka ulang dengan Edge/Chrome tanpa jendela (lihat renderPage).

const dns = require('dns').promises;
const net = require('net');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5',
  'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8',
};
const MAX_BYTES = 1.5 * 1024 * 1024;
// Situs yang isinya video / butuh login: teksnya hampir kosong, jadi tidak dibuka (cuplikannya tetap dipakai).
const SKIP_HOSTS = /(^|\.)(youtube\.com|youtu\.be|facebook\.com|instagram\.com|tiktok\.com|twitter\.com|x\.com|pinterest\.[a-z.]+|linkedin\.com|threads\.net)$/i;

// ---------- kata kunci (dipakai juga oleh memori) ----------
const STOP = new Set((
  'yang dan di ke dari ini itu untuk dengan pada adalah atau juga tidak akan ada dalam oleh sebagai karena bisa lebih ' +
  'saja sudah agar jadi kalau jika apa siapa kapan dimana mana bagaimana gimana berapa kenapa mengapa apakah tolong coba ' +
  'cari carikan info informasi tentang soal mengenai aku saya kamu anda dia mereka kita kami lah kah sih dong deh yg gak ' +
  'nggak ngga enggak tak tau tahu mau ingin minta jelaskan jelasin sekarang terus lalu kok nih tuh banget sangat masih ' +
  'harus boleh bagi para setiap semua sama antara hingga sampai seperti tapi tetapi namun belum pernah sedang telah ' +
  'cara mekanisme proses penjelasan detail lengkap rinci rincian analisis analisa jelas singkat ' +
  'the and for with are was were been from that this these those its what who when where which how why does did can could ' +
  'should would will about into than then there their your you our they them his her not yes has have had but also just'
).split(/\s+/));

function tokens(s) {
  const out = [];
  for (let w of String(s || '').toLowerCase().normalize('NFKC').split(/[^\p{L}\p{N}]+/u)) {
    if (!w) continue;
    if (w.length > 6) w = w.replace(/nya$/u, ''); // harganya -> harga
    if (STOP.has(w)) continue;
    if (w.length < 3 && !/\d/.test(w)) continue;
    out.push(w);
  }
  return out;
}

// Bobot kata langka (IDF): nama, angka, dan istilah khusus lebih menentukan daripada kata umum.
// docs = array Set token; hasil = fungsi skor(Set token dokumen) untuk kata kunci q.
function idfScorer(q, docs) {
  const N = docs.length || 1;
  const w = new Map();
  for (const t of q) {
    let df = 0;
    for (const d of docs) if (d.has(t)) df++;
    w.set(t, Math.log(1 + N / (df || 1)) + (/\d/.test(t) ? 0.3 : 0));
  }
  return (d) => { let s = 0, n = 0; for (const [t, v] of w) if (d.has(t)) { s += v; n++; } return { s, n }; };
}

// Cache singkat (30 menit) untuk hasil pencarian & halaman: pertanyaan lanjutan / diulang jadi jauh lebih cepat.
const CACHE = new Map();
async function cached(key, fn, ttl = 30 * 60e3) {
  const hit = CACHE.get(key);
  if (hit && Date.now() - hit.t < ttl) return hit.v;
  const v = await fn();
  CACHE.set(key, { t: Date.now(), v });
  if (CACHE.size > 300) CACHE.delete(CACHE.keys().next().value);
  return v;
}

// ---------- url ----------
const URL_RE = /\bhttps?:\/\/[^\s<>"'`]+|\bwww\.[a-z0-9-]+(?:\.[a-z0-9-]+)+[^\s<>"'`]*/gi;

function findUrls(text) {
  const out = [];
  for (let u of String(text || '').match(URL_RE) || []) {
    u = u.replace(/[.,;:!?)\]}>'"]+$/, '');
    if (!/^https?:/i.test(u)) u = 'https://' + u;
    const ok = httpUrl(u);
    if (ok && !out.includes(ok)) out.push(ok);
  }
  return out.slice(0, 2);
}

function httpUrl(s) {
  try { const u = new URL(s); return /^https?:$/.test(u.protocol) ? u.href : null; } catch { return null; }
}

function hostOf(u) {
  try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; }
}

function withTimeout(signal, ms) {
  const t = AbortSignal.timeout(ms);
  return signal ? AbortSignal.any([signal, t]) : t;
}

// ---------- hanya internet publik ----------
function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const x = ip.toLowerCase();
  let m = x.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (m) return isPrivateIp(m[1]);
  m = x.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (m) { const h = parseInt(m[1], 16), l = parseInt(m[2], 16); return isPrivateIp(`${h >> 8}.${h & 255}.${l >> 8}.${l & 255}`); }
  return x === '::1' || x === '::' || /^f[cd]/.test(x) || /^fe[89ab]/.test(x);
}

async function assertPublic(u) {
  if (!/^https?:$/.test(u.protocol)) throw new Error('hanya alamat http/https');
  const h = u.hostname.replace(/^\[|\]$/g, '');
  if (/^localhost$|\.(localhost|local|internal|lan|home)$/i.test(h)) throw new Error('alamat jaringan lokal tidak dibuka');
  const addrs = net.isIP(h) ? [{ address: h }] : await dns.lookup(h, { all: true });
  if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) throw new Error('alamat jaringan lokal tidak dibuka');
}

// ---------- html -> teks ----------
const ENT = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’',
  ldquo: '“', rdquo: '”', laquo: '«', raquo: '»', copy: '©', reg: '®', deg: '°', middot: '·', bull: '•', times: '×', euro: '€',
};

function decodeEntities(s) {
  return String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      try { return String.fromCodePoint(n); } catch { return ' '; }
    }
    const v = ENT[e.toLowerCase()];
    return v == null ? m : v;
  });
}

const textOf = (html) => decodeEntities(String(html || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

function attr(tag, name) {
  const m = new RegExp('\\s' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i').exec(tag);
  return m ? decodeEntities(m[1] != null ? m[1] : m[2] != null ? m[2] : m[3]) : '';
}

function metaContent(html, name) {
  const re = /<meta\b[^>]*>/gi;
  for (const m of html.matchAll(re)) {
    const tag = m[0];
    if ((attr(tag, 'name') || attr(tag, 'property')).toLowerCase() === name) return textOf(attr(tag, 'content'));
  }
  return '';
}

// Isi <article>/<main> terbesar, kalau ada; di situ biasanya teks utamanya.
function biggest(html, tag) {
  let best = '', bestLen = 0;
  for (const m of html.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'gi'))) {
    const len = m[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').length;
    if (len > bestLen) { best = m[1]; bestLen = len; }
  }
  return bestLen > 400 ? best : '';
}

// Tanggal terbit dan tanggal diperbarui halaman (YYYY-MM-DD) dari meta tag, JSON-LD, atau <time>. '' kalau tidak ada.
// Dipakai riset mendalam untuk membandingkan mana data yang paling baru.
function firstDate(list) {
  const thisYear = new Date().getFullYear();
  for (const c of list) {
    const m = /(\d{4})-(\d{2})-(\d{2})/.exec(c || '');
    if (m && +m[1] >= 1995 && +m[1] <= thisYear + 1 && +m[2] >= 1 && +m[2] <= 12) return `${m[1]}-${m[2]}-${m[3]}`;
  }
  return '';
}
function pageDates(html) {
  const meta = (names) => names.map((n) => metaContent(html, n));
  const ld = (key) => (new RegExp(`"${key}"\\s*:\\s*"([^"]+)"`, 'i').exec(html) || [])[1];
  const time = (/<time\b[^>]*\bdatetime=["']([^"']+)["']/i.exec(html) || [])[1];
  const date = firstDate([...meta(['article:published_time', 'datepublished', 'publishdate', 'pubdate', 'dc.date.issued', 'date']), ld('datePublished'), time]);
  const updated = firstDate([...meta(['article:modified_time', 'og:updated_time', 'datemodified']), ld('dateModified')]);
  return { date, updated: updated && updated > date ? updated : '' };
}

const escHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Tabel data (harga, jadwal, spesifikasi) jadi SATU paragraf: "judul ; kolom | kolom ; nilai | nilai ; …".
// Kalau dipecah per baris, baris seperti "1 | Rp 2.515.000" tidak memuat kata kunci apa pun dan tidak pernah terpilih;
// sebagai satu paragraf, angkanya ikut terpilih bersama judulnya. Tabel tata letak (bersarang, isinya paragraf panjang)
// dibiarkan diproses biasa.
function tablesToParas(body) {
  return body.replace(/<table\b[^>]*>([\s\S]*?)<\/table\s*>/gi, (m, inner, off) => {
    if (/<table\b/i.test(inner)) return m;
    const rows = [];
    for (const tr of inner.split(/<tr\b[^>]*>/i).slice(1)) {
      const cells = tr.split(/<t[dh]\b[^>]*>/i).slice(1).map((c) => textOf(c));
      if (cells.some(Boolean)) rows.push(cells.join(' | '));
    }
    const len = rows.reduce((a, r) => a + r.length, 0);
    if (rows.length < 2 || len > 4000 || rows.some((r) => r.length > 400)) return m;
    let judul = textOf((/<caption\b[^>]*>([\s\S]*?)<\/caption>/i.exec(inner) || [])[1] || '');
    if (!judul) {
      // Judul terdekat sebelum tabel (h1–h4 dalam 2000 karakter), misal "Harga Emas Antam Hari Ini".
      const hs = [...body.slice(Math.max(0, off - 2000), off).matchAll(/<h[1-4]\b[^>]*>([\s\S]*?)<\/h[1-4]\s*>/gi)];
      if (hs.length) judul = textOf(hs[hs.length - 1][1]);
    }
    return `\n<p>${escHtml([judul, ...rows].filter(Boolean).join(' ; '))}</p>\n`;
  });
}

function htmlToParas(html) {
  const title = textOf((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '');
  const { date, updated } = pageDates(html);
  const desc = metaContent(html, 'description') || metaContent(html, 'og:description');
  let body = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|template|iframe|head|nav|footer|aside|form|select|button)\b[\s\S]*?<\/\1\s*>/gi, ' ')
    // Spasi dan baris baru di sumber HTML tidak bermakna (browser meringkasnya jadi satu spasi). Tanpa ini, sel tabel
    // yang ditulis per baris terpecah jadi baris pendek yang terbuang, begitu juga kalimat yang terpotong di sumbernya.
    // Isi <pre> (kode) tetap dengan baris barunya.
    .replace(/<pre\b[^>]*>[\s\S]*?<\/pre\s*>/gi, (m) => m.replace(/\r?\n/g, '<br>'))
    .replace(/\s+/g, ' ');
  const main = biggest(body, 'article') || biggest(body, 'main');
  if (main) body = main;
  body = tablesToParas(body);
  const text = decodeEntities(body
    .replace(/<(?:br|hr)\b[^>]*>/gi, '\n')
    .replace(/<\/?(?:td|th)\b[^>]*>/gi, ' | ')
    .replace(/<\/?(?:p|div|li|ul|ol|h[1-6]|tr|table|section|article|main|blockquote|pre|dd|dt|dl|figcaption|header)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' '));
  return { title, date, updated, paras: toParas(text, desc) };
}

function toParas(text, first = '') {
  const seen = new Set();
  const paras = [];
  for (let line of [first, ...String(text).split(/\n+/)]) {
    line = line.replace(/[ \t\u00a0]+/g, ' ').replace(/^(\s*\|\s*)+|(\s*\|\s*)+$/g, '').trim();
    // Baris pendek biasanya menu; kecuali baris tabel berisi angka (daftar harga, jadwal, skor).
    const tableRow = line.length >= 8 && /\d/.test(line) && line.includes('|');
    if ((line.length < 30 && !tableRow) || seen.has(line)) continue;
    seen.add(line);
    paras.push(line);
    if (paras.length >= 500) break;
  }
  return paras;
}

function decodeBody(buf, type) {
  let cs = (/charset=["']?([\w-]+)/i.exec(type) || [])[1];
  if (!cs) cs = (/<meta[^>]+charset=["']?([\w-]+)/i.exec(buf.subarray(0, 4096).toString('latin1')) || [])[1];
  try { return new TextDecoder(cs || 'utf-8').decode(buf); } catch { return new TextDecoder('utf-8').decode(buf); }
}

async function readLimited(r, max) {
  const chunks = [];
  let size = 0;
  for await (const c of r.body) {
    chunks.push(Buffer.from(c));
    size += c.length;
    if (size >= max) break;
  }
  return Buffer.concat(chunks).subarray(0, max);
}

// Tanda halaman yang isinya baru dibuat JavaScript di browser: teks hasil baca biasa tipis, kerangka aplikasi kosong
// (React/Vue/Next), peringatan "aktifkan JavaScript", atau tabel yang barisnya diisi skrip.
function butuhJs(raw, page) {
  if (!/<script\b/i.test(raw)) return false;
  const teks = page.paras.reduce((a, p) => a + p.length, 0);
  if (page.paras.length < 4 || teks < 800) return true;
  if (/<div\b[^>]*\bid=["'](?:root|app|__next|__nuxt|svelte|q-app)["'][^>]*>\s*<\/div>/i.test(raw)) return true;
  if (teks < 2500 && /<noscript\b[^>]*>[\s\S]{0,400}?(?:enable|aktifkan|activate|nyalakan|turn on)[\s\S]{0,40}?javascript/i.test(raw)) return true;
  return /<tbody\b[^>]*>\s*<\/tbody>/i.test(raw);
}

// Buka satu halaman dengan fetch biasa (ikuti pengalihan, tiap langkah dicek tetap di internet publik).
async function readStatic(url, signal) {
  let u = new URL(url);
  for (let hop = 0; hop < 5; hop++) {
    await assertPublic(u);
    const r = await fetch(u, { headers: HEADERS, redirect: 'manual', signal: withTimeout(signal, 10000) });
    const loc = r.headers.get('location');
    if (r.status >= 300 && r.status < 400 && loc) {
      if (r.body) r.body.cancel().catch(() => {});
      u = new URL(loc, u);
      continue;
    }
    if (!r.ok) { if (r.body) r.body.cancel().catch(() => {}); throw new Error(`halaman membalas ${r.status}`); }
    const type = r.headers.get('content-type') || '';
    if (type && !/text\/html|application\/xhtml|text\/plain/i.test(type)) {
      if (r.body) r.body.cancel().catch(() => {});
      throw new Error('bukan halaman teks (' + type.split(';')[0] + ')');
    }
    const raw = decodeBody(await readLimited(r, MAX_BYTES), type);
    if (/text\/plain/i.test(type)) return { url: u.href, title: '', paras: toParas(raw), js: false };
    const page = htmlToParas(raw);
    return { url: u.href, ...page, js: butuhJs(raw, page) };
  }
  throw new Error('terlalu banyak pengalihan');
}

// ---------- browser tanpa jendela untuk halaman JavaScript ----------
// Edge (bawaan Windows) atau Chrome dijalankan dengan --dump-dom: halaman dimuat, skripnya berjalan, lalu HTML yang
// sudah jadi dibaca seperti biasa. Tiap panggilan memakai profil sementara yang dihapus sesudahnya, paling banyak
// 2 browser bersamaan, dan batas waktu 20 detik.
// Keamanan: semua lalu lintas browser lewat proxy penjaga di bawah, yang hanya meneruskan ke internet publik (port
// 80/443). Halaman jahat tidak bisa menyuruh browser menghubungi Ollama, ComfyUI, Voz.AI, atau perangkat di jaringan rumah.
const BROWSERS = [
  process.env.VOZ_BROWSER,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Google\\Chrome\\Application\\chrome.exe'),
].filter(Boolean);
const RENDER_MS = 20000;      // link yang ditempel pengguna
const RENDER_MS_CARI = 9000;  // halaman hasil pencarian: jawaban tidak boleh tertahan lama oleh satu situs
const RENDER_LUPA = 6 * 3600e3; // situs yang render-nya tidak membantu dilewati selama 6 jam
const RENDER_MAX = 4 * 1024 * 1024;
const RENDER_SLOTS = 2;
const PROFIL_AWAL = 'voz-browser-';

let browserExe;
function findBrowser() {
  if (browserExe === undefined) {
    browserExe = BROWSERS.find((p) => { try { return fs.statSync(p).isFile(); } catch { return false; } }) || null;
  }
  return browserExe;
}

// Antrean: paling banyak RENDER_SLOTS browser berjalan bersamaan (tiap browser ±200 MB RAM).
let renderAktif = 0;
const antreRender = [];
function ambilSlot() {
  if (renderAktif < RENDER_SLOTS) { renderAktif++; return Promise.resolve(); }
  return new Promise((r) => antreRender.push(r)).then(() => { renderAktif++; });
}
function lepasSlot() {
  renderAktif--;
  const next = antreRender.shift();
  if (next) next();
}

// Proxy penjaga (127.0.0.1, port acak). Nama situs di-resolve di sini lalu dicek, dan sambungan dibuat ke IP yang sudah
// dicek itu (bukan di-resolve ulang), jadi trik DNS rebinding juga tertolak.
let penjaga = null;
async function ipPublik(host, port) {
  if (port !== 80 && port !== 443) throw new Error('port tidak diizinkan');
  const h = String(host).replace(/^\[|\]$/g, '');
  if (/^localhost$|\.(localhost|local|internal|lan|home)$/i.test(h)) throw new Error('alamat jaringan lokal tidak dibuka');
  const addrs = net.isIP(h) ? [{ address: h }] : await dns.lookup(h, { all: true });
  if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) throw new Error('alamat jaringan lokal tidak dibuka');
  return addrs[0].address;
}
function mulaiPenjaga() {
  if (penjaga) return penjaga;
  penjaga = new Promise((resolve, reject) => {
    const srv = http.createServer(async (req, res) => {
      // HTTP biasa: browser mengirim alamat lengkap ("GET http://situs/…").
      try {
        const u = new URL(req.url);
        if (u.protocol !== 'http:') throw new Error('protokol');
        const port = Number(u.port || 80);
        const ip = await ipPublik(u.hostname, port);
        const headers = { ...req.headers, host: u.host };
        for (const k of ['proxy-connection', 'proxy-authorization', 'connection', 'keep-alive']) delete headers[k];
        const up = http.request({ host: ip, port, method: req.method, path: u.pathname + u.search, headers, setHost: false }, (r) => {
          res.writeHead(r.statusCode, r.headers);
          r.pipe(res);
        });
        up.setTimeout(RENDER_MS, () => up.destroy());
        up.on('error', () => res.destroy());
        req.pipe(up);
      } catch {
        if (!res.headersSent) res.writeHead(403);
        res.end();
      }
    });
    // HTTPS: browser meminta terowongan ("CONNECT situs:443").
    srv.on('connect', async (req, sock, head) => {
      sock.on('error', () => {});
      try {
        const m = /^\[?([^\]]+?)\]?:(\d+)$/.exec(req.url || '');
        if (!m) throw new Error('alamat');
        const port = Number(m[2]);
        const ip = await ipPublik(m[1], port);
        const up = net.connect(port, ip, () => {
          sock.write('HTTP/1.1 200 Connection Established\r\n\r\n');
          if (head && head.length) up.write(head);
          up.pipe(sock);
          sock.pipe(up);
        });
        up.setTimeout(RENDER_MS, () => up.destroy());
        up.on('error', () => sock.destroy());
        sock.on('close', () => up.destroy());
      } catch {
        sock.end('HTTP/1.1 403 Forbidden\r\n\r\n');
      }
    });
    srv.on('error', (e) => { penjaga = null; reject(e); });
    srv.listen(0, '127.0.0.1', () => { srv.unref(); resolve(srv.address().port); });
  });
  return penjaga;
}

function hapusProfil(dir, coba = 0) {
  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }); } catch {
    // Proses anak browser kadang masih memegang file sebentar setelah keluar.
    if (coba < 5) setTimeout(() => hapusProfil(dir, coba + 1), 3000).unref();
  }
}

// Sisa profil dari Voz.AI yang dimatikan di tengah render dibersihkan sekali.
let sudahSapu = false;
function sapuProfilLama() {
  if (sudahSapu) return;
  sudahSapu = true;
  try {
    for (const n of fs.readdirSync(os.tmpdir())) {
      if (!n.startsWith(PROFIL_AWAL)) continue;
      const p = path.join(os.tmpdir(), n);
      try { if (Date.now() - fs.statSync(p).mtimeMs > 15 * 60e3) hapusProfil(p); } catch { /* abaikan */ }
    }
  } catch { /* abaikan */ }
}

function matikan(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === 'win32') {
    // Browser punya banyak proses anak: seluruh pohonnya dimatikan.
    try { spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); } catch { /* abaikan */ }
  } else child.kill('SIGKILL');
}

// Menjalankan browser untuk satu alamat (tanpa cek alamat: dipanggil lewat renderPage). Hasil: HTML setelah skrip berjalan.
async function bukaDenganBrowser(href, signal, ms = RENDER_MS) {
  const exe = findBrowser();
  if (!exe) throw new Error('Edge/Chrome tidak ditemukan');
  if (!/^(https?|data):/i.test(href)) throw new Error('hanya alamat http/https');
  await ambilSlot();
  let dir = null;
  try {
    if (signal && signal.aborted) throw new Error('Dibatalkan.');
    const port = await mulaiPenjaga();
    sapuProfilLama();
    dir = fs.mkdtempSync(path.join(os.tmpdir(), PROFIL_AWAL));
    const args = [
      '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', `--user-data-dir=${dir}`,
      `--proxy-server=http://127.0.0.1:${port}`, '--proxy-bypass-list=<-loopback>', '--disable-quic',
      '--disable-extensions', '--disable-background-networking', '--disable-sync', '--disable-component-update',
      '--force-webrtc-ip-handling-policy=disable_non_proxied_udp', '--blink-settings=imagesEnabled=false', '--mute-audio',
      `--user-agent=${HEADERS['User-Agent']}`, '--lang=id-ID', '--virtual-time-budget=8000', '--dump-dom', href,
    ];
    return await new Promise((resolve, reject) => {
      const child = spawn(exe, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
      const chunks = [];
      let size = 0, selesai = false;
      const akhiri = (err) => {
        if (selesai) return;
        selesai = true;
        clearTimeout(timer);
        if (signal) signal.removeEventListener('abort', onAbort);
        matikan(child);
        if (err) reject(err);
        else resolve(Buffer.concat(chunks).subarray(0, RENDER_MAX).toString('utf8'));
      };
      const onAbort = () => akhiri(new Error('Dibatalkan.'));
      const timer = setTimeout(() => akhiri(new Error('browser terlalu lama')), ms);
      if (signal) signal.addEventListener('abort', onAbort, { once: true });
      child.stdout.on('data', (c) => {
        chunks.push(c);
        size += c.length;
        if (size >= RENDER_MAX) akhiri(null); // cukup: sisanya diabaikan
      });
      child.on('error', (e) => akhiri(e));
      child.on('close', () => akhiri(size ? null : new Error('browser tidak menghasilkan halaman')));
    });
  } finally {
    lepasSlot();
    if (dir) {
      const d = dir;
      setTimeout(() => hapusProfil(d), 500).unref();
    }
  }
}

async function renderPage(url, signal, ms = RENDER_MS) {
  const u = new URL(url);
  if (!/^https?:$/.test(u.protocol)) throw new Error('hanya alamat http/https');
  await assertPublic(u);
  const html = await bukaDenganBrowser(u.href, signal, ms);
  return { url: u.href, ...htmlToParas(html), render: true };
}

const panjangTeks = (p) => p.paras.reduce((a, x) => a + x.length, 0);
const jumlahAngka = (p) => p.paras.reduce((a, x) => a + (x.match(/\d[\d.,]*/g) || []).length, 0);
const lebihLengkap = (r, s) => panjangTeks(r) > panjangTeks(s) * 1.2 + 200 || jumlahAngka(r) > jumlahAngka(s) + 5;

// Situs yang render-nya gagal / tidak menambah isi (misal diblokir anti-bot): tidak dirender lagi selama RENDER_LUPA.
const renderSia = new Map();
const renderDilewati = (url) => { const t = renderSia.get(hostOf(url)); return !!t && Date.now() - t < RENDER_LUPA; };

// Buka satu halaman. Kalau isinya ternyata dibuat JavaScript (lihat butuhJs), halaman dibuka ulang dengan browser tanpa
// jendela dan hasil yang lebih lengkap yang dipakai. opt.penting = link yang ditempel pengguna: batas waktunya lebih
// panjang, dan kalau baca biasa ditolak (401/403/429/503, sering karena perlindungan anti-bot) atau gagal tersambung,
// browser juga dicoba.
async function readPage(url, signal, opt = {}) {
  let page = null, galat = null;
  try { page = await readStatic(url, signal); } catch (e) {
    if (signal && signal.aborted) throw e;
    galat = e;
  }
  const coba = page ? page.js : !!opt.penting && /membalas (?:401|403|429|503)|fetch failed|timeout|aborted/i.test(galat.message);
  if (coba && findBrowser() && (opt.penting || !renderDilewati(url))) {
    try {
      const r = await renderPage(page ? page.url : url, signal, opt.penting ? RENDER_MS : RENDER_MS_CARI);
      if (page ? lebihLengkap(r, page) : r.paras.length >= 2) return r;
      renderSia.set(hostOf(url), Date.now());
    } catch (e) {
      if (signal && signal.aborted) throw e;
      renderSia.set(hostOf(url), Date.now());
    }
  }
  if (!page) throw galat;
  delete page.js;
  return page;
}

// ---------- mesin pencari ----------
const FORM = { 'Content-Type': 'application/x-www-form-urlencoded' };

async function getHtml(url, signal, init = {}) {
  const r = await fetch(url, { ...init, headers: { ...HEADERS, ...(init.headers || {}) }, signal: withTimeout(signal, 10000) });
  return { status: r.status, html: await r.text() };
}

function ddgTarget(href) {
  try {
    const u = new URL(href, 'https://duckduckgo.com');
    if (/(^|\.)duckduckgo\.com$/i.test(u.hostname)) return u.pathname.startsWith('/l/') ? httpUrl(u.searchParams.get('uddg')) : null;
    return httpUrl(u.href);
  } catch { return null; }
}

function bingTarget(href) {
  try {
    const u = new URL(href, 'https://www.bing.com');
    if (/(^|\.)bing\.com$/i.test(u.hostname)) {
      const v = u.searchParams.get('u');
      return v && v.startsWith('a1') ? httpUrl(Buffer.from(v.slice(2).replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')) : null;
    }
    return httpUrl(u.href);
  } catch { return null; }
}

const blocked = (html) => /anomaly-modal|anomaly\.js|captcha|g-recaptcha/i.test(html);

async function searchDdg(query, signal) {
  const { status, html } = await getHtml('https://html.duckduckgo.com/html/', signal, {
    method: 'POST', headers: FORM, body: new URLSearchParams({ q: query }).toString(),
  });
  if (status !== 200 || blocked(html)) throw new Error('DuckDuckGo menolak (' + status + ')');
  const out = [];
  for (const block of html.split(/<div[^>]+class="[^"]*\bresult\b/i).slice(1)) {
    if (/result--ad\b/.test(block.slice(0, 300))) continue;
    const a = /<a\b[^>]*class="[^"]*\bresult__a\b[^"]*"[^>]*>([\s\S]*?)<\/a>/i.exec(block);
    if (!a) continue;
    const url = ddgTarget(attr(a[0].slice(0, a[0].indexOf('>') + 1), 'href'));
    const sn = /class="[^"]*\bresult__snippet\b[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div|td)>/i.exec(block);
    if (url) out.push({ url, title: textOf(a[1]), snippet: sn ? textOf(sn[1]) : '' });
  }
  return out;
}

async function searchDdgLite(query, signal) {
  const { status, html } = await getHtml('https://lite.duckduckgo.com/lite/', signal, {
    method: 'POST', headers: FORM, body: new URLSearchParams({ q: query }).toString(),
  });
  if (status !== 200 || blocked(html)) throw new Error('DuckDuckGo Lite menolak (' + status + ')');
  const links = [...html.matchAll(/<a\b[^>]*class=['"]result-link['"][^>]*>([\s\S]*?)<\/a>/gi)];
  const snips = [...html.matchAll(/<td\b[^>]*class=['"]result-snippet['"][^>]*>([\s\S]*?)<\/td>/gi)];
  return links.map((m, i) => ({
    url: ddgTarget(attr(m[0].slice(0, m[0].indexOf('>') + 1), 'href')), title: textOf(m[1]), snippet: snips[i] ? textOf(snips[i][1]) : '',
  })).filter((r) => r.url);
}

async function searchBing(query, signal) {
  const { status, html } = await getHtml('https://www.bing.com/search?form=QBLH&q=' + encodeURIComponent(query), signal);
  if (status !== 200 || blocked(html)) throw new Error('Bing menolak (' + status + ')');
  const out = [];
  for (const block of html.split(/<li\b[^>]*class="b_algo/i).slice(1)) {
    const a = /<h2[^>]*>[\s\S]*?(<a\b[^>]*>)([\s\S]*?)<\/a>/i.exec(block);
    if (!a) continue;
    const url = bingTarget(attr(a[1], 'href'));
    const p = /<p\b[^>]*>([\s\S]*?)<\/p>/i.exec(block);
    if (url) out.push({ url, title: textOf(a[2]), snippet: p ? textOf(p[1]) : '' });
  }
  return out;
}

// Yahoo Indonesia (hasilnya dari indeks Bing, tapi kueri utuh dipakai). Tautan hasil dibungkus r.search.yahoo.com/.../RU=<url>/RK=…
function yahooTarget(href) {
  try {
    const m = /\/RU=([^/]+)\/R[KS]=/.exec(href);
    return httpUrl(m ? decodeURIComponent(m[1]) : href);
  } catch { return null; }
}

async function searchYahoo(query, signal) {
  const { status, html } = await getHtml('https://id.search.yahoo.com/search?ei=UTF-8&p=' + encodeURIComponent(query), signal);
  if (status !== 200 || blocked(html)) throw new Error('Yahoo menolak (' + status + ')');
  const out = [];
  for (const block of html.split(/<div\b[^>]*class="[^"]*\balgo-sr\b/i).slice(1)) {
    const a = /<h3\b[^>]*>\s*(<a\b[^>]*>)([\s\S]*?)<\/a>/i.exec(block);
    if (!a) continue;
    const url = yahooTarget(attr(a[1], 'href'));
    if (!url || /(^|\.)yahoo\.com$/i.test(hostOf(url))) continue;
    // Judul bersih ada di aria-label; isi tautan juga memuat jejak alamat (www.situs › folder) di depan judul.
    const title = attr(a[1], 'aria-label') || textOf(a[2].replace(/^\s*<span\b[\s\S]*?<\/span>\s*<\/span>/i, ''));
    const sn = /<div\b[^>]*class="[^"]*\bcompText\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i.exec(block);
    out.push({ url, title, snippet: sn ? textOf(sn[1]) : '' });
  }
  return out;
}

// Wikipedia (API resmi): sumber tambahan untuk riset mendalam, terutama istilah, teknologi, tokoh, dan sejarah.
async function searchWikipedia(query, lang = 'id', signal) {
  const u = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=3&srprop=snippet&srsearch=${encodeURIComponent(query)}`;
  const r = await fetch(u, { headers: { ...HEADERS, Accept: 'application/json' }, signal: withTimeout(signal, 10000) });
  if (!r.ok) throw new Error('Wikipedia membalas ' + r.status);
  const j = await r.json();
  return ((j.query && j.query.search) || []).map((x) => ({
    url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(String(x.title).replace(/ /g, '_'))}`,
    title: x.title, snippet: textOf(x.snippet),
  }));
}

// Urutan mesin: Yahoo dulu (DuckDuckGo diblokir di Indonesia, dan Bing tanpa cookie sering hanya mencari kata pertama),
// lalu DuckDuckGo (untuk jaringan yang tidak memblokirnya), Bing paling akhir.
// Yahoo dicoba ulang sekali kalau gagal sesaat, sebelum jatuh ke mesin lain.
async function searchYahooRetry(query, signal) {
  try { return await searchYahoo(query, signal); } catch (e) {
    if (signal && signal.aborted) throw e;
    await new Promise((r) => setTimeout(r, 700));
    return searchYahoo(query, signal);
  }
}

// Hasil "menurun": mesin pencari yang curiga pada bot kadang hanya mencari kata pertama (Bing: "cara …" → halaman
// kamus kata "cara"). Kalau hampir tidak ada hasil yang memuat kata kunci kueri, hasil itu dibuang dan mesin berikutnya dicoba.
function degraded(list, query) {
  const q = [...new Set(tokens(query))];
  if (q.length < 2 || !list.length) return false;
  const need = Math.min(2, q.length);
  const good = list.filter((r) => { const t = new Set(tokens(`${r.title} ${r.snippet}`)); return q.filter((w) => t.has(w)).length >= need; }).length;
  return good / list.length < 0.3;
}

async function searchWeb(query, signal) {
  const errors = [];
  const engines = [searchYahooRetry, searchDdg, searchDdgLite, searchBing];
  const unique = (list) => {
    const seen = new Set();
    return list.filter((r) => { const k = r.url.replace(/#.*$/, ''); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 8);
  };
  let cadangan = null; // hasil Yahoo/DuckDuckGo yang kurang cocok: tetap lebih baik daripada hasil Bing yang menurun
  for (const fn of engines) {
    try {
      const list = await fn(query, signal);
      if (list.length && degraded(list, query)) {
        if (!cadangan && fn !== searchBing) cadangan = list;
        errors.push(fn.name + ': hasil tidak relevan');
        continue;
      }
      if (list.length) return unique(list);
    } catch (e) {
      if (signal && signal.aborted) throw e;
      errors.push(e.message);
    }
  }
  if (cadangan) return unique(cadangan);
  if (errors.length === engines.length) throw new Error('Pencarian web gagal (' + errors[0] + '). Cek koneksi internet.');
  return [];
}

// ---------- pilih bagian yang berkaitan ----------
// lead = boleh ambil bagian awal halaman kalau tidak ada yang cocok (untuk link yang ditempel, misal "rangkum link ini").
// Hasil pencarian tanpa paragraf yang cocok = '' (tidak dipakai), supaya isi yang tidak berkaitan tidak ikut.
const isTabel = (p) => p.includes(' ; ') && p.includes(' | ');
// Kata kunci yang biasanya dijawab dengan tabel angka.
const KATA_DATA = new Set(('harga kurs jadwal tarif biaya iuran gaji umr ump spesifikasi spek skor klasemen daftar tabel ' +
  'ranking peringkat bunga cicilan pajak ongkir price prices schedule rate rates specs specifications').split(' '));

function pickPassages(paras, qTokens, limit, lead = false) {
  const q = new Set(qTokens);
  const sets = paras.map((p) => new Set(tokens(p)));
  const score = idfScorer(q, sets);
  const scored = paras.map((p, i) => {
    const { s, n } = score(sets[i]);
    // Tabel berangka (harga, kurs, jadwal, spesifikasi) biasanya inti jawaban: bobotnya dinaikkan supaya tidak kalah
    // oleh paragraf FAQ yang kebetulan mengulang semua kata kunci.
    return { i, p, n, s: n ? s * (/\d/.test(p) && isTabel(p) ? 1.5 : 1) + (/\d/.test(p) ? 0.3 : 0) : 0 };
  });
  const best = scored.reduce((m, x) => Math.max(m, x.n), 0);
  let order;
  if (best === 0) {
    if (!lead) return '';
    order = scored;
  } else {
    // Dengan 3+ kata kunci, paragraf harus cocok minimal 2 (kalau ada), supaya yang diambil benar-benar soal itu.
    // Urutan: bobot kata langka paling besar dulu.
    const need = q.size >= 3 && best >= 2 ? 2 : 1;
    order = scored.filter((x) => x.n >= need).sort((a, b) => b.s - a.s || a.i - b.i);
    // Pertanyaan data (harga, kurs, jadwal, …): tabel berangka terbaik yang lolos syarat di atas ditaruh paling depan.
    // Kata seperti "harga" muncul di hampir semua paragraf halaman harga, jadi bobotnya kecil dan tabel kalah oleh FAQ.
    if ([...q].some((t) => KATA_DATA.has(t))) {
      const k = order.findIndex((x) => isTabel(x.p) && /\d/.test(x.p));
      if (k > 0) order.unshift(order.splice(k, 1)[0]);
    }
  }
  const keep = [];
  let used = 0;
  for (const x of order) {
    // Tabel (satu paragraf "judul ; a | b ; …") boleh lebih panjang supaya baris angkanya tidak terpotong.
    const tabel = isTabel(x.p);
    const max = tabel ? 1000 : 700;
    let p = x.p.length > max ? x.p.slice(0, max) + '…' : x.p;
    if (used + p.length > limit) {
      // Tabel yang tidak muat utuh dipotong sesuai sisa tempat (baris atasnya biasanya yang terpenting).
      const sisa = limit - used - 2;
      if (tabel && sisa >= 300) p = x.p.slice(0, sisa) + '…';
      else { if (used > limit * 0.6) break; continue; }
    }
    keep.push({ i: x.i, p });
    used += p.length + 1;
  }
  return keep.sort((a, b) => a.i - b.i).map((x) => x.p).join('\n');
}

// Untuk mesin pencari saja: kata tanya di awal dan partikel di akhir dibuang
// ("siapa presiden indonesia sekarang?" -> "presiden indonesia sekarang"). Pertanyaan ke model tetap utuh.
function searchQuery(q, minWords = 2) {
  let s = String(q).replace(/[?!.]+$/g, '').trim();
  s = s.replace(/^(?:(?:terus|trus|lalu|kalau|kalo|nah|jadi|tolong|coba|bisa|cari\s*ta(?:h)?u|carikan|cariin|cari|kasih\s+ta(?:h)?u|beri(?:kan)?|berikan|jelaskan|jelasin|apakah|apa\s+itu|apa|siapa(?:kah)?|kapan|dimana|di\s+mana|bagaimana|gimana|berapa|kenapa|mengapa|info|informasi|tentang|mengenai)\s+)+/i, '');
  s = s.replace(/(?:\s+(?:ya|dong|sih|deh|nih|kah|gimana|bagaimana|apa|kenapa|mengapa|berapa|siapa|kapan))+$/i, '');
  return s && s.split(/\s+/).length >= minWords ? s : (minWords > 1 ? String(q).trim() : '');
}

// Fokus: buang sumber yang hampir tidak menyebut kata kunci pertanyaan (misal halaman kamus untuk kata "siapa").
// 1–2 kata kunci: semuanya harus ada; 3+: minimal 60%. Kalau tersisa kurang dari 2, ambil 2 terbaik yang cukup dekat.
function focus(sources, qTok) {
  const q = new Set(qTok);
  if (!q.size) return sources;
  const need = q.size <= 2 ? q.size : Math.ceil(q.size * 0.6);
  const scored = sources.map((s) => {
    const t = new Set(tokens(s.title + ' ' + s.text));
    let n = 0;
    for (const w of q) if (t.has(w)) n++;
    return { s, n };
  });
  let kept = scored.filter((x) => x.n >= need);
  if (kept.length < 2) kept = scored.filter((x) => x.n >= Math.max(1, need - 1)).sort((a, b) => b.n - a.n).slice(0, 2);
  return kept.map((x) => x.s);
}

// Beranda situs (/, /index.php, /id/) jarang memuat jawaban yang spesifik.
function isHome(url) {
  try {
    const u = new URL(url);
    return !u.search && /^\/?(?:[a-z]{2}(?:-[a-z]{2})?\/?)?(?:index\.(?:php|html?|aspx?))?$/i.test(u.pathname);
  } catch { return false; }
}

// Kecocokan satu hasil pencarian dengan kata kunci: judul + cuplikan (1 per kata), alamat halaman (0.5 per kata),
// beranda dikurangi. Contoh: harga-emas.co.id/antam menang atas beranda harga-emas.co.id untuk "harga emas antam".
function skorHasil(r, qTok) {
  const t = new Set(tokens(`${r.title} ${r.snippet}`));
  let p = new Set();
  try { p = new Set(tokens(decodeURIComponent(new URL(r.url).pathname).replace(/[-_/.+]+/g, ' '))); } catch { /* abaikan */ }
  let s = 0;
  for (const w of qTok) { if (t.has(w)) s += 1; if (p.has(w)) s += 0.5; }
  return isHome(r.url) ? s - 0.75 : s;
}

// ---------- riset: link yang ditempel, atau cari lalu baca 3 halaman teratas ----------
// opt.topic = topik sesi, opt.context = pesan pengguna sebelumnya. Dipakai kalau pesan sekarang pendek atau merujuk
// ke hal sebelumnya ("terus mekanismenya gimana?", "kapan rilisnya?"), supaya pencarian tetap nyambung.
// Hasil: { query, link, sources: [{ url, title, text }], block } — block = teks bernomor [1], [2] … untuk model chat.
async function research(text, opt = {}) {
  const signal = opt.signal;
  const status = opt.onStatus || (() => {});
  const perPage = opt.perPage || 1000;   // jatah teks per halaman hasil pencarian
  const perLink = opt.perLink || 3200;   // jatah teks untuk satu link yang ditempel
  const urls = findUrls(text);
  const query = String(text || '').replace(URL_RE, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
  const sources = [];

  if (urls.length) {
    const qTok = tokens(query);
    status('Membuka ' + urls.map(hostOf).join(' & ') + '…');
    const pages = await Promise.all(urls.map((u) => cached('page:' + u, () => readPage(u, signal, { penting: true })).catch((e) => ({ url: u, error: e.message }))));
    for (const p of pages) {
      if (p.error || !p.paras.length) continue;
      sources.push({ url: p.url, title: p.title || hostOf(p.url), text: pickPassages(p.paras, qTok, urls.length > 1 ? Math.round(perLink / 2) : perLink, true) });
    }
    if (!sources.length) {
      const e = pages.find((p) => p.error);
      throw new Error('Halaman tidak bisa dibaca' + (e ? ': ' + e.error : ' (isinya kosong / dimuat lewat JavaScript)'));
    }
    return { query: query || hostOf(urls[0]), link: true, sources, block: block(sources) };
  }

  if (!query) throw new Error('Tidak ada yang dicari.');
  let sq = searchQuery(query);
  const prev = String(opt.context || '').replace(URL_RE, ' ').replace(/\s+/g, ' ').trim();
  const lead = String(opt.topic || '').trim() || (prev ? searchQuery(prev) : '');
  const refers = tokens(query).length < 3 || /\b(itu|tersebut|tadi|dia|mereka|beliau)\b|\b\w{3,}nya\b/i.test(query);
  if (lead && refers) {
    // Kata kunci topik yang belum ada di pertanyaan ditaruh di depan.
    const have = new Set(tokens(query));
    if (!tokens(lead).every((w) => have.has(w))) {
      const seen = new Set();
      sq = `${lead} ${searchQuery(query, 1)}`.split(' ').filter((w) => { const k = w.toLowerCase(); if (!w || seen.has(k)) return false; seen.add(k); return true; }).join(' ').slice(0, 200);
    }
  }
  const qTok = [...new Set(tokens(sq))];
  // opt.searchAs: kata yang dikirim ke mesin pencari berbeda dari kata kunci relevansi (misal "<nama> wikipedia").
  if (opt.searchAs) sq = String(opt.searchAs).slice(0, 200);
  // opt.boost: kata tambahan untuk memilih paragraf (misal kata-kata tentang tampilan), tidak dipakai untuk menyaring sumber.
  const pTok = opt.boost ? [...new Set([...qTok, ...opt.boost])] : qTok;
  status(`Mencari di web: “${sq.length > 70 ? sq.slice(0, 70) + '…' : sq}”`);
  const found = await cached('search:' + sq.toLowerCase(), () => searchWeb(sq, signal));
  if (!found.length) { CACHE.delete('search:' + sq.toLowerCase()); throw new Error('Tidak ada hasil pencarian.'); }
  // Satu situs satu sumber, supaya isinya beragam. Dari beberapa hasil satu situs dipilih yang paling cocok (lihat
  // skorHasil), di posisi hasil terbaik situs itu. opt.prefer: situs yang didahulukan (misal Wikipedia).
  const perSitus = new Map();
  found.forEach((r, i) => {
    const h = hostOf(r.url);
    const s = skorHasil(r, qTok) - i * 0.01;
    const c = perSitus.get(h);
    if (!c) perSitus.set(h, { r, s, i });
    else if (s > c.s) Object.assign(c, { r, s });
  });
  const results = [...perSitus.values()].sort((a, b) => a.i - b.i).map((x) => x.r);
  // opt.skip: situs yang tidak dipakai (misal Wikipedia bahasa lain yang tidak terbaca model).
  if (opt.skip) for (let i = results.length - 1; i >= 0; i--) if (opt.skip.test(hostOf(results[i].url))) results.splice(i, 1);
  if (opt.prefer) results.sort((a, b) => Number(opt.prefer.test(hostOf(b.url))) - Number(opt.prefer.test(hostOf(a.url))));
  const cand = results.filter((r) => !SKIP_HOSTS.test(hostOf(r.url))).slice(0, 5);
  status(`Membaca ${cand.length} halaman…`);
  const pages = await Promise.all(cand.map((r) => cached('page:' + r.url, () => readPage(r.url, signal)).catch(() => null)));
  let full = 0;
  const withPage = new Map();
  cand.forEach((r, i) => { if (pages[i] && pages[i].paras.length > 1 && full < 3) { withPage.set(r, pages[i]); full++; } });
  for (const r of results) {
    const page = withPage.get(r);
    if (page) {
      const t = pickPassages(page.paras, pTok, perPage);
      sources.push({ url: page.url, title: page.title || r.title, text: [r.snippet, t].filter(Boolean).join('\n') });
    } else if (r.snippet) {
      sources.push({ url: r.url, title: r.title, text: r.snippet });
    }
  }
  const kept = focus(sources, qTok).slice(0, 5);
  if (!kept.length) throw new Error('Hasil pencarian tidak berkaitan dengan pertanyaan.');
  return { query: sq, link: false, sources: kept, block: block(kept) };
}

function block(sources) {
  return sources.map((s, i) => `[${i + 1}] ${s.title} — ${s.url}\n${s.text}`).join('\n\n');
}

// Pencarian dengan cache 30 menit (dipakai riset mendalam yang menjalankan beberapa kueri).
const search = (q, signal) => cached('search:' + String(q).toLowerCase(), () => searchWeb(q, signal));
// Halaman dengan cache 30 menit.
const page = (url, signal) => cached('page:' + url, () => readPage(url, signal));

module.exports = {
  research, search, page, searchWeb, searchWikipedia, searchQuery, readPage, findUrls, tokens, idfScorer, hostOf, htmlToParas, isPrivateIp,
  pickPassages, focus, SKIP_HOSTS, URL_RE, renderPage, findBrowser, isHome,
  // untuk uji: browser & proxy penjaga
  bukaDenganBrowser, mulaiPenjaga,
};
