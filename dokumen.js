'use strict';
// Voz.AI — pembaca isi dokumen tanpa pustaka luar: DOCX dan PDF berteks.
//   bacaDocx(buffer) → { teks, sebab }
//   bacaPdf(buffer)  → { teks, sebab }
// teks = null berarti isinya tidak bisa diambil; sebab menjelaskan kenapa (dipakai sebagai catatan ke pengguna).
// Tidak membaca PDF hasil pindai (gambar saja), PDF terenkripsi, atau font tanpa ToUnicode.

const zlib = require('zlib');

const MAKS_TEKS = 500000;                 // batas panjang teks hasil ekstraksi
const MAKS_DEKOMPRES = 50 * 1024 * 1024;  // batas hasil dekompresi satu aliran (lindungi dari zip/zlib bomb)

// ---------- DOCX (ZIP berisi word/document.xml) ----------
// Paragraf = <w:p>, teks = <w:t>. Tab dan baris baru dari <w:tab/> dan <w:br/>. Teks hapus-tracking dan kode field dibuang.

function bacaEntriZip(buf, nama) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) return null;
  const jumlah = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let k = 0; k < jumlah && p + 46 <= buf.length; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const metode = buf.readUInt16LE(p + 10);
    const ukuranKompres = buf.readUInt32LE(p + 20);
    const lenNama = buf.readUInt16LE(p + 28);
    const lenExtra = buf.readUInt16LE(p + 30);
    const lenKomentar = buf.readUInt16LE(p + 32);
    const offsetLokal = buf.readUInt32LE(p + 42);
    const namaEntri = buf.toString('utf8', p + 46, p + 46 + lenNama).replace(/\\/g, '/');
    p += 46 + lenNama + lenExtra + lenKomentar;
    if (namaEntri !== nama) continue;
    if (buf.readUInt32LE(offsetLokal) !== 0x04034b50) return null;
    const mulai = offsetLokal + 30 + buf.readUInt16LE(offsetLokal + 26) + buf.readUInt16LE(offsetLokal + 28);
    const data = buf.subarray(mulai, mulai + ukuranKompres);
    if (metode === 0) return data;
    if (metode === 8) return zlib.inflateRawSync(data, { maxOutputLength: MAKS_DEKOMPRES });
    return null;
  }
  return null;
}

const ENTITAS = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
function lepasEntitas(s) {
  return s.replace(/&(amp|lt|gt|quot|apos|#x[0-9a-fA-F]+|#\d+);/g, (m, e) => {
    if (ENTITAS[e]) return ENTITAS[e];
    const kode = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return kode > 0 && kode <= 0x10ffff ? String.fromCodePoint(kode) : '';
  });
}

function xmlKeTeks(xml) {
  const bersih = xml
    .replace(/<w:instrText\b[^>]*>[\s\S]*?<\/w:instrText>/g, '')
    .replace(/<w:delText\b[^>]*>[\s\S]*?<\/w:delText>/g, '')
    .replace(/<w:tab\b[^>]*\/>/g, '\t')
    .replace(/<w:(?:br|cr)\b[^>]*\/>/g, '\n')
    .replace(/<\/w:p>/g, '\n');
  const teks = lepasEntitas(bersih.replace(/<[^>]+>/g, ''));
  return teks.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

function bacaDocx(buf) {
  try {
    const xml = bacaEntriZip(buf, 'word/document.xml');
    if (!xml) return { teks: null, sebab: 'Isi DOCX tidak bisa dibuka (file rusak atau terkompresi dengan cara yang tidak didukung).' };
    const teks = xmlKeTeks(xml.toString('utf8'));
    if (!teks) return { teks: null, sebab: 'Dokumen Word ini tidak punya teks.' };
    return { teks, sebab: '' };
  } catch (e) {
    if (process.env.VOZ_DEBUG) console.error('[docx]', e);
    return { teks: null, sebab: 'Dokumen Word tidak bisa dibaca (file rusak?).' };
  }
}

// ---------- PDF ----------
// Parser PDF kecil: objek (langsung dan di dalam ObjStm), pohon halaman, font (ToUnicode), lalu teks dari
// operator Tj / TJ / ' / " dengan posisi baris dari Td / TD / Tm / T*. Cukup untuk PDF berteks dari Word,
// LibreOffice, Chrome, dan sejenisnya.

class PdfNama { constructor(n) { this.n = n; } }
class PdfRujukan { constructor(r) { this.r = r; } }
class PdfString { constructor(b) { this.b = b; } }   // b: isi byte sebagai string latin1
class PdfKata { constructor(k) { this.k = k; } }      // kata kunci atau operator

const RE_ANGKA = /[+-]?(?:\d+\.?\d*|\.\d+)/y;
const RE_RUJUKAN = /\s+(\d+)\s+R(?![A-Za-z])/y;
const RE_KATA = /[A-Za-z]+\*?|['"]/y;
const RE_NAMA = /[^\s/[\]<>(){}%]*/y;
const BYTE1 = Array.from({ length: 256 }, (_, b) => new TextDecoder('windows-1252').decode(Buffer.from([b])));
const BAWAAN = { lebar: 1, peta: null, wMap: null, dw: 1000, widths: null, first: 0 };

function lewati(s, i) {
  while (i < s.length) {
    const c = s.charCodeAt(i);
    if (c === 37) { while (i < s.length && s.charCodeAt(i) !== 10 && s.charCodeAt(i) !== 13) i++; }
    else if (c === 32 || c === 9 || c === 10 || c === 13 || c === 12 || c === 0) i++;
    else break;
  }
  return i;
}

// Membaca satu nilai mulai dari posisi i. Mengembalikan { v, i } (nilai dan posisi sesudahnya).
function nilai(s, i, tanpaRujukan = false) {
  i = lewati(s, i);
  if (i >= s.length) return { v: null, i };
  const c = s[i];
  if (c === '<') return s[i + 1] === '<' ? kamus(s, i + 2) : hexString(s, i + 1);
  if (c === '[') return larik(s, i + 1, tanpaRujukan);
  if (c === '(') return litString(s, i + 1);
  if (c === '/') {
    RE_NAMA.lastIndex = i + 1;
    const m = RE_NAMA.exec(s);
    return { v: new PdfNama(m[0].replace(/#([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))), i: i + 1 + m[0].length };
  }
  if (c === ']' || c === '>' || c === ')' || c === '{' || c === '}') return { v: null, i: i + 1 };
  RE_ANGKA.lastIndex = i;
  const m = RE_ANGKA.exec(s);
  if (m) {
    const j = i + m[0].length;
    if (!tanpaRujukan && /^\d+$/.test(m[0])) {
      RE_RUJUKAN.lastIndex = j;
      const r = RE_RUJUKAN.exec(s);
      if (r) return { v: new PdfRujukan(Number(m[0])), i: j + r[0].length };
    }
    return { v: parseFloat(m[0]), i: j };
  }
  RE_KATA.lastIndex = i;
  const k = RE_KATA.exec(s);
  if (k) {
    const w = k[0];
    if (w === 'true') return { v: true, i: i + 4 };
    if (w === 'false') return { v: false, i: i + 5 };
    if (w === 'null') return { v: null, i: i + 4 };
    return { v: new PdfKata(w), i: i + w.length };
  }
  return { v: null, i: i + 1 };
}

function kamus(s, i) {
  const d = {};
  for (;;) {
    i = lewati(s, i);
    if (i >= s.length) return { v: d, i };
    if (s.startsWith('>>', i)) return { v: d, i: i + 2 };
    const k = nilai(s, i, true);
    i = k.i;
    if (!(k.v instanceof PdfNama)) continue;
    i = lewati(s, i);
    if (s.startsWith('>>', i)) { d[k.v.n] = null; continue; }
    const v = nilai(s, i);
    i = v.i;
    d[k.v.n] = v.v;
  }
}

function larik(s, i, tanpaRujukan) {
  const a = [];
  for (;;) {
    i = lewati(s, i);
    if (i >= s.length) return { v: a, i };
    if (s[i] === ']') return { v: a, i: i + 1 };
    const v = nilai(s, i, tanpaRujukan);
    a.push(v.v);
    i = v.i;
  }
}

function hexString(s, i) {
  const j = s.indexOf('>', i);
  const hex = (j < 0 ? s.slice(i) : s.slice(i, j)).replace(/[^0-9A-Fa-f]/g, '');
  const h = hex.length % 2 ? hex + '0' : hex;
  const out = [];
  for (let k = 0; k < h.length; k += 2) out.push(String.fromCharCode(parseInt(h.substr(k, 2), 16)));
  return { v: new PdfString(out.join('')), i: j < 0 ? s.length : j + 1 };
}

const ESC = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', '(': '(', ')': ')', '\\': '\\' };
function litString(s, i) {
  let depth = 1;
  const out = [];
  while (i < s.length) {
    const c = s[i];
    if (c === '\\') {
      const n = s[i + 1];
      if (n !== undefined && Object.prototype.hasOwnProperty.call(ESC, n)) { out.push(ESC[n]); i += 2; continue; }
      if (n === '\r' || n === '\n') { i += 2; if (n === '\r' && s[i] === '\n') i++; continue; }
      if (n !== undefined && n >= '0' && n <= '7') {
        let k = i + 1, v = 0, cnt = 0;
        while (cnt < 3 && s[k] >= '0' && s[k] <= '7') { v = v * 8 + (s.charCodeAt(k) - 48); k++; cnt++; }
        out.push(String.fromCharCode(v & 255));
        i = k;
        continue;
      }
      if (n !== undefined) out.push(n);
      i += 2;
      continue;
    }
    if (c === '(') depth++;
    else if (c === ')') { depth--; if (depth === 0) return { v: new PdfString(out.join('')), i: i + 1 }; }
    out.push(c);
    i++;
  }
  return { v: new PdfString(out.join('')), i };
}

// Membaca objek "N G obj ... endobj". Objek dengan aliran (stream) dilompati supaya byte binernya tidak dikira objek.
function indeksObjek(pdf) {
  const s = pdf.s;
  const re = /(?<!\d)(\d+)\s+(\d+)\s+obj(?![A-Za-z])/g;
  let m;
  while ((m = re.exec(s))) {
    const pos = m.index + m[0].length;
    let end = s.indexOf('endobj', pos);
    const body = s.slice(pos, end < 0 ? s.length : end);
    const sIdx = body.search(/(?<![A-Za-z])stream\b/);
    if (sIdx >= 0) {
      const es = s.indexOf('endstream', pos + sIdx);
      if (es >= 0) { re.lastIndex = es; end = s.indexOf('endobj', es); }
    }
    pdf.idx.set(Number(m[1]), { s, pos, end: end < 0 ? s.length : end });
  }
}

// Objek di dalam ObjStm (PDF 1.5+): header berisi pasangan nomor objek dan offset.
function indeksObjStm(pdf) {
  for (const num of [...pdf.idx.keys()]) {
    const d = objek(pdf, num);
    if (!d || typeof d !== 'object' || !(d.Type instanceof PdfNama) || d.Type.n !== 'ObjStm') continue;
    const b = aliranObjek(pdf, num);
    if (!b) continue;
    const teks = b.toString('latin1');
    const n = Number(d.N) || 0, first = Number(d.First) || 0;
    const header = teks.slice(0, first);
    const re = /(\d+)\s+(\d+)/g;
    let m, k = 0;
    while (k < n && (m = re.exec(header))) {
      const objNum = Number(m[1]);
      if (!pdf.idx.has(objNum)) pdf.idx.set(objNum, { s: teks, pos: first + Number(m[2]), end: teks.length });
      k++;
    }
  }
}

function objek(pdf, num) {
  if (pdf.cache.has(num)) return pdf.cache.get(num);
  const e = pdf.idx.get(num);
  const v = e ? nilai(e.s, e.pos).v : null;
  pdf.cache.set(num, v);
  return v;
}

function ambil(pdf, v) {
  return v instanceof PdfRujukan ? objek(pdf, v.r) : v;
}

function inflate(buf) {
  const opsi = { finishFlush: zlib.constants.Z_SYNC_FLUSH, maxOutputLength: MAKS_DEKOMPRES };
  try { return zlib.inflateSync(buf, opsi); } catch { /* bukan zlib: coba raw */ }
  try { return zlib.inflateRawSync(buf, opsi); } catch { return null; }
}

// Isi aliran objek (sudah didekompresi). Hanya FlateDecode yang didukung; filter lain (gambar JPEG, dll.) dilewati.
function aliranObjek(pdf, num) {
  if (pdf.aliran.has(num)) return pdf.aliran.get(num);
  let hasil = null;
  const e = pdf.idx.get(num);
  if (e) {
    const s = e.s;
    const hdr = nilai(s, e.pos);
    const d = hdr.v;
    const kw = lewati(s, hdr.i);
    if (d && typeof d === 'object' && s.startsWith('stream', kw)) {
      let a = kw + 6;
      if (s[a] === '\r' && s[a + 1] === '\n') a += 2;
      else if (s[a] === '\n' || s[a] === '\r') a += 1;
      let b = -1;
      const len = d.Length;
      if (typeof len === 'number' && len >= 0 && /^\s*endstream/.test(s.slice(a + len, a + len + 20))) b = a + len;
      if (b < 0) {
        b = s.indexOf('endstream', a);
        if (b < 0) b = s.length;
        while (b > a && (s[b - 1] === '\n' || s[b - 1] === '\r')) b--;
      }
      const filtr = d.Filter;
      const daftar = Array.isArray(filtr) ? filtr : filtr ? [filtr] : [];
      let buf = Buffer.from(s.slice(a, b), 'latin1');
      let ok = true;
      for (const f of daftar) {
        if (f instanceof PdfNama && (f.n === 'FlateDecode' || f.n === 'Fl')) {
          buf = inflate(buf);
          if (!buf) { ok = false; break; }
        } else { ok = false; break; }
      }
      hasil = ok ? buf : null;
    }
  }
  pdf.aliran.set(num, hasil);
  return hasil;
}

function aliranDari(pdf, v) {
  return v instanceof PdfRujukan ? aliranObjek(pdf, v.r) : null;
}

// CMap ToUnicode: pemetaan kode font -> teks, dan panjang kode (dari codespacerange).
function dariHex(h) {
  if (!h) return '';
  if (h.length <= 2) return String.fromCharCode(parseInt(h, 16));
  const pad = h.length % 4 ? h.padStart(h.length + (4 - (h.length % 4)), '0') : h;
  let out = '';
  for (let k = 0; k < pad.length; k += 4) out += String.fromCharCode(parseInt(pad.substr(k, 4), 16));
  return out;
}
function tambahHex(h, tambah) {
  if (h.length <= 2) return String.fromCharCode(parseInt(h, 16) + tambah);
  const pad = h.length % 4 ? h.padStart(h.length + (4 - (h.length % 4)), '0') : h;
  const unit = [];
  for (let k = 0; k < pad.length; k += 4) unit.push(parseInt(pad.substr(k, 4), 16));
  unit[unit.length - 1] += tambah;
  return String.fromCharCode(...unit);
}
function parseCMap(t) {
  const peta = new Map();
  let lebar = 0;
  const cs = /begincodespacerange([\s\S]*?)endcodespacerange/.exec(t);
  if (cs) { const m = /<([0-9A-Fa-f]+)>/.exec(cs[1]); if (m) lebar = m[1].length >> 1; }
  for (const blok of t.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const m of blok[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]*)>/g)) peta.set(parseInt(m[1], 16), dariHex(m[2]));
  }
  for (const blok of t.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const m of blok[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(<[0-9A-Fa-f]*>|\[[\s\S]*?\])/g)) {
      const lo = parseInt(m[1], 16), hi = parseInt(m[2], 16);
      if (!(hi >= lo) || hi - lo > 65535) continue;
      if (m[3][0] === '[') {
        [...m[3].matchAll(/<([0-9A-Fa-f]*)>/g)].forEach((x, k) => { if (lo + k <= hi) peta.set(lo + k, dariHex(x[1])); });
      } else {
        const dasar = m[3].slice(1, -1);
        for (let k = 0; k <= hi - lo; k++) peta.set(lo + k, tambahHex(dasar, k));
      }
    }
  }
  return { lebar, peta };
}

// Array /W font Type0: "cid [w1 w2 …]" atau "cawal cakhir w".
function parseW(w) {
  const m = new Map();
  if (!Array.isArray(w)) return m;
  for (let i = 0; i < w.length;) {
    const a = w[i];
    if (typeof a !== 'number') { i++; continue; }
    const b = w[i + 1];
    if (Array.isArray(b)) { b.forEach((x, k) => { if (typeof x === 'number') m.set(a + k, x); }); i += 2; }
    else if (typeof b === 'number' && typeof w[i + 2] === 'number') {
      for (let c = a; c <= b && c - a < 65536; c++) m.set(c, w[i + 2]);
      i += 3;
    } else i++;
  }
  return m;
}

// Font: ukuran kode (1 atau 2 byte), pemetaan ToUnicode, dan lebar glyph (1/1000 em) untuk melacak posisi kursor.
function bangunFont(pdf, fd) {
  const type0 = fd.Subtype instanceof PdfNama && fd.Subtype.n === 'Type0';
  let lebar = type0 ? 2 : 1;
  let peta = null;
  const cm = aliranDari(pdf, fd.ToUnicode);
  if (cm) {
    const p = parseCMap(cm.toString('latin1'));
    if (p.peta.size) peta = p.peta;
    if (p.lebar) lebar = p.lebar;
  }
  const f = { lebar, peta, wMap: null, dw: 1000, widths: null, first: 0 };
  if (type0) {
    const df = ambil(pdf, fd.DescendantFonts);
    const cf = Array.isArray(df) && df.length ? ambil(pdf, df[0]) : null;
    if (cf && typeof cf === 'object') {
      if (typeof cf.DW === 'number') f.dw = cf.DW;
      f.wMap = parseW(ambil(pdf, cf.W));
    }
  } else {
    f.first = Number(ambil(pdf, fd.FirstChar)) || 0;
    const ws = ambil(pdf, fd.Widths);
    if (Array.isArray(ws)) f.widths = ws.map((x) => (typeof x === 'number' ? x : 0));
  }
  return f;
}

function fontDari(pdf, res, nama) {
  const fm = res ? ambil(pdf, res.Font) : null;
  if (!fm || typeof fm !== 'object') return BAWAAN;
  const fd = ambil(pdf, fm[nama]);
  if (!fd || typeof fd !== 'object') return BAWAAN;
  if (!pdf.fonts.has(fd)) pdf.fonts.set(fd, bangunFont(pdf, fd));
  return pdf.fonts.get(fd);
}

function lebarKode(font, kode) {
  if (font.wMap) return font.wMap.has(kode) ? font.wMap.get(kode) : font.dw;
  if (font.widths) {
    const k = kode - font.first;
    return k >= 0 && k < font.widths.length ? font.widths[k] : 0;
  }
  return 0;
}

// Mengubah byte string menjadi teks sesuai font, sekaligus total lebarnya (1/1000 em).
// Kode tanpa padanan ToUnicode di font berbyte satu jatuh ke Windows-1252.
function dekode(font, b) {
  const w = font.lebar || 1;
  let teks = '';
  let adv = 0;
  for (let i = 0; i < b.length; i += w) {
    let kode = 0;
    for (let k = 0; k < w; k++) kode = kode * 256 + (b.charCodeAt(i + k) || 0);
    adv += lebarKode(font, kode);
    if (font.peta && font.peta.has(kode)) teks += font.peta.get(kode);
    else if (w === 1) teks += BYTE1[kode];
  }
  return { teks, adv };
}

// Menjalankan aliran isi halaman (atau form XObject) dan mengumpulkan teksnya.
function tafsirIsi(pdf, isi, res, ctx, kedalaman) {
  let font = BAWAAN;
  let fs = 10;            // ukuran font (Tf)
  let lx = 0, ly = 0;     // awal baris sekarang
  let cx = 0;             // posisi kursor sesudah teks terakhir (dihitung dari lebar glyph)
  const tumpukan = [];
  const tulisStr = (v) => {
    if (!(v instanceof PdfString)) return;
    const r = dekode(font, v.b);
    ctx.tulis(r.teks);
    cx += (r.adv / 1000) * fs;
  };
  // Pindah ke awal baris baru: beda y = baris baru; celah besar di baris yang sama = spasi kata.
  const pindah = (nx, ny) => {
    if (Math.abs(ny - ly) > 1) ctx.baris();
    else if (nx - cx > 0.2 * fs) ctx.spasi();
    lx = nx; ly = ny; cx = nx;
  };
  const angka = (v) => (typeof v === 'number' ? v : 0);
  let i = 0;
  while (i < isi.length && !ctx.penuh) {
    const t = nilai(isi, i, true);
    i = t.i;
    if (!(t.v instanceof PdfKata)) {
      tumpukan.push(t.v);
      if (tumpukan.length > 64) tumpukan.shift();
      continue;
    }
    const a = tumpukan;
    switch (t.v.k) {
      case 'BT': lx = 0; ly = 0; cx = 0; break;
      case 'ET': ctx.baris(); break;
      case 'Tf': font = a[0] instanceof PdfNama ? fontDari(pdf, res, a[0].n) : BAWAAN; if (typeof a[1] === 'number') fs = a[1]; break;
      case 'Tm': pindah(angka(a[4]), angka(a[5])); break;
      case 'Td': case 'TD': pindah(lx + angka(a[0]), ly + angka(a[1])); break;
      case 'T*': ctx.baris(); cx = lx; break;
      case 'Tj': tulisStr(a[0]); break;
      case 'TJ':
        if (Array.isArray(a[0])) for (const x of a[0]) {
          if (x instanceof PdfString) tulisStr(x);
          else if (typeof x === 'number') { cx -= (x / 1000) * fs; if (x < -150) ctx.spasi(); }
        }
        break;
      case "'": ctx.baris(); cx = lx; tulisStr(a[0]); break;
      case '"': ctx.baris(); cx = lx; tulisStr(a[2]); break;
      case 'Do': {
        const xo = res ? ambil(pdf, res.XObject) : null;
        const x = a[0] instanceof PdfNama && xo && typeof xo === 'object' ? xo[a[0].n] : null;
        const xd = x instanceof PdfRujukan ? objek(pdf, x.r) : null;
        if (xd && xd.Subtype instanceof PdfNama && xd.Subtype.n === 'Form' && kedalaman < 3) {
          const b = aliranDari(pdf, x);
          if (b) tafsirIsi(pdf, b.toString('latin1'), ambil(pdf, xd.Resources) || res, ctx, kedalaman + 1);
        }
        break;
      }
      case 'ID': { const e = isi.indexOf('EI', i); i = e < 0 ? isi.length : e + 2; break; } // gambar sebaris: lewati datanya
      default: break;
    }
    tumpukan.length = 0;
  }
}

function gabungIsi(pdf, v) {
  let daftar = [];
  if (Array.isArray(v)) daftar = v;
  else if (v instanceof PdfRujukan) { const x = objek(pdf, v.r); daftar = Array.isArray(x) ? x : [v]; }
  const bagian = [];
  for (const item of daftar) {
    const b = aliranDari(pdf, item);
    if (b) bagian.push(b.toString('latin1'));
  }
  return bagian.join('\n');
}

function kumpulHalaman(pdf, root) {
  const hasil = [];
  const telah = new Set();
  const turun = (node, res, dalam) => {
    if (!node || typeof node !== 'object' || telah.has(node) || dalam > 40) return;
    telah.add(node);
    const r = node.Resources !== undefined ? ambil(pdf, node.Resources) : res;
    const tipe = node.Type instanceof PdfNama ? node.Type.n : '';
    if (tipe === 'Page') { hasil.push({ isi: node.Contents, res: r }); return; }
    const kids = ambil(pdf, node.Kids);
    if (Array.isArray(kids)) for (const k of kids) turun(ambil(pdf, k), r, dalam + 1);
  };
  turun(ambil(pdf, root.Pages), null, 0);
  if (!hasil.length) {
    // Pohon halaman rusak: pakai semua objek bertipe /Page.
    for (const num of pdf.idx.keys()) {
      const d = objek(pdf, num);
      if (d && typeof d === 'object' && d.Type instanceof PdfNama && d.Type.n === 'Page') {
        hasil.push({ isi: d.Contents, res: ambil(pdf, d.Resources) });
      }
    }
  }
  return hasil;
}

// Mencari kamus trailer (atau kamus aliran XRef), lalu katalog. Mengembalikan { root } atau { terenkripsi: true }.
function cariAkar(pdf) {
  let tr = null;
  const t = pdf.s.lastIndexOf('trailer');
  if (t >= 0) { const v = nilai(pdf.s, t + 7).v; if (v && typeof v === 'object') tr = v; }
  if (!tr || !('Root' in tr)) {
    for (const num of pdf.idx.keys()) {
      const d = objek(pdf, num);
      if (d && typeof d === 'object' && d.Type instanceof PdfNama && d.Type.n === 'XRef') tr = d;
    }
  }
  if (tr && 'Encrypt' in tr) return { terenkripsi: true };
  let root = tr && tr.Root instanceof PdfRujukan ? objek(pdf, tr.Root.r) : null;
  if (!root || typeof root !== 'object' || !root.Pages) {
    for (const num of pdf.idx.keys()) {
      const d = objek(pdf, num);
      if (d && typeof d === 'object' && d.Type instanceof PdfNama && d.Type.n === 'Catalog') { root = d; break; }
    }
  }
  return { root: root && typeof root === 'object' ? root : null };
}

function rapikan(t) {
  return t.replace(/\u0000/g, '').replace(/[ \t\f\v]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

function bacaPdf(buf) {
  try {
    const pdf = { s: buf.toString('latin1'), idx: new Map(), cache: new Map(), aliran: new Map(), fonts: new WeakMap() };
    indeksObjek(pdf);
    indeksObjStm(pdf);
    const { root, terenkripsi } = cariAkar(pdf);
    if (terenkripsi) return { teks: null, sebab: 'PDF ini terenkripsi, isinya tidak bisa dibaca.' };
    if (!root) return { teks: null, sebab: 'Struktur PDF tidak terbaca (file rusak?).' };
    const ctx = {
      out: [], akhir: '', panjang: 0, penuh: false,
      tulis(t) {
        if (!t || this.penuh) return;
        this.out.push(t);
        this.akhir = t[t.length - 1];
        this.panjang += t.length;
        if (this.panjang > MAKS_TEKS) this.penuh = true;
      },
      baris() { if (this.out.length && this.akhir !== '\n') this.tulis('\n'); },
      spasi() { if (this.out.length && !/\s/.test(this.akhir)) this.tulis(' '); },
    };
    let adaIsi = false; // ada aliran isi halaman yang terbaca (kalau tidak ada sama sekali, file-nya rusak/terpotong)
    for (const h of kumpulHalaman(pdf, root)) {
      if (ctx.penuh) break;
      const isi = gabungIsi(pdf, h.isi);
      if (isi) adaIsi = true;
      tafsirIsi(pdf, isi, h.res, ctx, 0);
      ctx.baris();
    }
    const teks = rapikan(ctx.out.join(''));
    if (!teks && !adaIsi) return { teks: null, sebab: 'Isi halaman PDF tidak terbaca (file rusak atau terpotong?).' };
    if (!teks) return { teks: null, sebab: 'Tidak ada teks yang bisa diambil (mungkin hasil pindai atau gambar).' };
    return { teks, sebab: '' };
  } catch (e) {
    if (process.env.VOZ_DEBUG) console.error('[pdf]', e);
    return { teks: null, sebab: 'PDF tidak bisa dibaca (file rusak?).' };
  }
}

module.exports = { bacaDocx, bacaPdf, MAKS_TEKS };
