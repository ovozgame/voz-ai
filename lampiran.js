'use strict';
// Voz.AI — builder lampiran: file yang dikirim dikenali dari ISINYA (tanda awal file, bukan cuma namanya),
// disimpan di data/lampiran, dan teksnya diambil kalau bisa dibaca.
// Gambar tetap lewat jalur foto (/api/upload → model penglihatan); di sini gambar hanya dikenali.
// Yang dibaca model (dipotong ke TEKS_MAKS karakter): teks biasa, PDF berteks, dan Word (.docx) — lihat dokumen.js.
// PDF terenkripsi atau hasil pindai, Excel/PowerPoint (.xlsx/.pptx), Office lama (.doc/.xls/.ppt), arsip,
// audio, video, dan program dikenali dan disimpan, tapi isinya belum dibaca.
//
//   kenali(buffer, 'laporan.pdf')          → { kind, mime, label, catatan, teks, sebab }
//   bangunLampiran('catatan.txt', buffer)  → { name, kind, label, mime, size, readable, text, truncated, catatan, file }
//   terima({ name, dataUrl })              → sama seperti bangunLampiran, dari data URL yang dikirim halaman

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { bacaPdf, bacaDocx } = require('./dokumen');

const DIR = path.join(__dirname, 'data', 'lampiran');
const MIME_DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const MAKS_BYTES = 15 * 1024 * 1024; // batas ukuran file
const TEKS_MAKS = 6000;              // karakter isi teks yang dikembalikan (dan nanti dikirim ke model)

const ascii = (b, awal, akhir) => b.subarray(awal, akhir).toString('latin1');
const cocok = (b, urutan, at = 0) => urutan.every((v, i) => b[at + i] === v);

// Tanda awal file (magic bytes). Urutan penting: yang lebih spesifik di atas.
const BINER = [
  { tes: (b) => cocok(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), kind: 'gambar', mime: 'image/png', label: 'Gambar PNG' },
  { tes: (b) => cocok(b, [0xff, 0xd8, 0xff]), kind: 'gambar', mime: 'image/jpeg', label: 'Gambar JPEG' },
  { tes: (b) => /^GIF8[79]a/.test(ascii(b, 0, 6)), kind: 'gambar', mime: 'image/gif', label: 'Gambar GIF' },
  { tes: (b) => ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP', kind: 'gambar', mime: 'image/webp', label: 'Gambar WebP' },
  { tes: (b) => ascii(b, 0, 2) === 'BM' && b.length > 14 && b.readUInt32LE(6) === 0, kind: 'gambar', mime: 'image/bmp', label: 'Gambar BMP' },
  { tes: (b) => ascii(b, 0, 5) === '%PDF-', kind: 'pdf', mime: 'application/pdf', label: 'PDF' },
  { tes: (b) => cocok(b, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), kind: 'dokumen', mime: 'application/x-ole-storage', label: 'Dokumen Office lama (.doc/.xls/.ppt)' },
  { tes: (b) => cocok(b, [0x1f, 0x8b]), kind: 'arsip', mime: 'application/gzip', label: 'Arsip GZIP' },
  { tes: (b) => cocok(b, [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]), kind: 'arsip', mime: 'application/x-7z-compressed', label: 'Arsip 7z' },
  { tes: (b) => cocok(b, [0x52, 0x61, 0x72, 0x21, 0x1a]), kind: 'arsip', mime: 'application/vnd.rar', label: 'Arsip RAR' },
  { tes: (b) => cocok(b, [0x4d, 0x5a]), kind: 'program', mime: 'application/x-msdownload', label: 'Program Windows (EXE/DLL)' },
  { tes: (b) => cocok(b, [0x7f, 0x45, 0x4c, 0x46]), kind: 'program', mime: 'application/x-elf', label: 'Program Linux (ELF)' },
  { tes: (b) => ascii(b, 0, 4) === 'OggS', kind: 'audio', mime: 'audio/ogg', label: 'Audio Ogg' },
  { tes: (b) => ascii(b, 0, 4) === 'fLaC', kind: 'audio', mime: 'audio/flac', label: 'Audio FLAC' },
  { tes: (b) => ascii(b, 0, 3) === 'ID3' || (b[0] === 0xff && [0xfb, 0xfa, 0xf3, 0xf2].includes(b[1])), kind: 'audio', mime: 'audio/mpeg', label: 'Audio MP3' },
  { tes: (b) => ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WAVE', kind: 'audio', mime: 'audio/wav', label: 'Audio WAV' },
  { tes: (b) => ascii(b, 4, 8) === 'ftyp' && ascii(b, 8, 11) === 'M4A', kind: 'audio', mime: 'audio/mp4', label: 'Audio M4A' },
  { tes: (b) => ascii(b, 4, 8) === 'ftyp', kind: 'video', mime: 'video/mp4', label: 'Video MP4/MOV' },
  { tes: (b) => cocok(b, [0x1a, 0x45, 0xdf, 0xa3]), kind: 'video', mime: 'video/webm', label: 'Video WebM/MKV' },
];

// Berkas ZIP. Dokumen Office (.docx/.xlsx/.pptx) juga ZIP, jadi dibedakan dari nama isi di dalamnya.
// Sebagian pembuat ZIP di Windows menulis "\" sebagai pemisah folder, jadi keduanya diterima.
function kenaliZip(b) {
  const contoh = (ascii(b, 0, 65536) + ascii(b, Math.max(0, b.length - 65536), b.length)).replace(/\\/g, '/');
  if (contoh.includes('word/document.xml')) return { kind: 'dokumen', mime: MIME_DOCX, label: 'Dokumen Word (.docx)' };
  if (contoh.includes('xl/workbook.xml')) return { kind: 'dokumen', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', label: 'Spreadsheet Excel (.xlsx)' };
  if (contoh.includes('ppt/presentation.xml')) return { kind: 'dokumen', mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', label: 'Presentasi PowerPoint (.pptx)' };
  return { kind: 'arsip', mime: 'application/zip', label: 'Arsip ZIP' };
}

// Label dan MIME teks, menurut ekstensi. Yang tidak ada di sini tetap dikenali sebagai "Teks biasa".
const TEKS = {
  txt: 'Teks biasa', log: 'Log', md: 'Markdown', markdown: 'Markdown', csv: 'CSV (tabel)', tsv: 'TSV (tabel)',
  json: 'JSON', xml: 'XML', html: 'HTML', htm: 'HTML', css: 'CSS', yml: 'YAML', yaml: 'YAML', ini: 'Konfigurasi', env: 'Konfigurasi',
  sql: 'SQL', sh: 'Skrip shell', bat: 'Skrip batch', ps1: 'Skrip PowerShell',
  js: 'Kode JavaScript', ts: 'Kode TypeScript', jsx: 'Kode JSX', tsx: 'Kode TSX', py: 'Kode Python', java: 'Kode Java',
  c: 'Kode C', h: 'Kode C/C++', cpp: 'Kode C++', cs: 'Kode C#', go: 'Kode Go', rs: 'Kode Rust', php: 'Kode PHP', rb: 'Kode Ruby',
};
const MIME_TEKS = {
  json: 'application/json', csv: 'text/csv', md: 'text/markdown', markdown: 'text/markdown', html: 'text/html', htm: 'text/html',
  xml: 'application/xml', css: 'text/css', js: 'text/javascript',
};

// Jenis yang diharapkan dari ekstensi (untuk mendeteksi nama yang tidak cocok dengan isinya).
const EXT_BINER = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp',
  pdf: 'application/pdf', doc: 'application/x-ole-storage', xls: 'application/x-ole-storage', ppt: 'application/x-ole-storage',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  zip: 'application/zip', rar: 'application/vnd.rar', '7z': 'application/x-7z-compressed', gz: 'application/gzip',
  exe: 'application/x-msdownload', dll: 'application/x-msdownload',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', flac: 'audio/flac', m4a: 'audio/mp4',
  mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mkv: 'video/x-matroska',
};
const sama = (harapan, j) => harapan === j.mime
  || (['audio', 'video'].includes(j.kind) && harapan.split('/')[0] === j.mime.split('/')[0]);

// Teks biasa: UTF-8 (atau UTF-16 ber-BOM, atau Windows-1252 kalau bukan UTF-8). Tanpa byte NUL dan hampir tanpa kontrol.
function bacaTeks(b) {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b.subarray(2));
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b.subarray(2));
  const contoh = b.subarray(0, 8192);
  if (contoh.includes(0)) return null;
  let kontrol = 0;
  for (const v of contoh) if (v < 0x20 && ![0x09, 0x0a, 0x0c, 0x0d, 0x1b].includes(v)) kontrol++;
  if (kontrol > Math.max(2, contoh.length * 0.01)) return null;
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); }
  catch { return new TextDecoder('windows-1252').decode(b); }
}

// Mengenali jenis file dari isinya. Teks penuh (sebelum dipotong) ada di `teks` kalau isinya bisa dibaca
// (teks biasa, PDF berteks, .docx); kalau PDF/.docx tidak terbaca, `sebab` menjelaskan kenapa.
function kenali(buf, nama = '') {
  const ext = path.extname(String(nama)).slice(1).toLowerCase();
  let j = null;
  let teks = null;
  let sebab = '';
  if (cocok(buf, [0x50, 0x4b, 0x03, 0x04]) || cocok(buf, [0x50, 0x4b, 0x05, 0x06])) j = kenaliZip(buf);
  else j = BINER.find((s) => s.tes(buf)) || null;
  if (!j) {
    teks = bacaTeks(buf);
    if (teks !== null) j = { kind: 'teks', mime: MIME_TEKS[ext] || 'text/plain', label: TEKS[ext] || 'Teks biasa' };
  } else if (j.kind === 'pdf') ({ teks, sebab } = bacaPdf(buf));
  else if (j.mime === MIME_DOCX) ({ teks, sebab } = bacaDocx(buf));
  if (!j) j = { kind: 'lainnya', mime: 'application/octet-stream', label: 'Berkas biner' + (ext ? ` (.${ext})` : '') };

  let catatan = '';
  const harapan = EXT_BINER[ext];
  if (harapan && !sama(harapan, j)) catatan = `Namanya .${ext}, tapi isinya ${j.label.toLowerCase()}.`;
  else if (TEKS[ext] && j.kind !== 'teks') catatan = `Namanya .${ext} (teks), tapi isinya ${j.label.toLowerCase()}.`;
  return { kind: j.kind, mime: j.mime, label: j.label, catatan, teks, sebab };
}

// Nama file yang aman dipakai (tanpa folder, tanpa karakter terlarang Windows).
function namaAman(nama) {
  const dasar = path.basename(String(nama || '')).replace(/[\x00-\x1f<>:"/\\|?*]/g, '_').trim().slice(0, 100);
  return dasar && dasar !== '.' && dasar !== '..' ? dasar : 'berkas';
}

// Menyimpan salinan file di data/lampiran. Nama diberi awalan waktu + acak supaya tidak tertimpa.
function simpan(buf, nama) {
  fs.mkdirSync(DIR, { recursive: true });
  const berkas = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}_${namaAman(nama)}`;
  fs.writeFileSync(path.join(DIR, berkas), buf);
  return `lampiran/${berkas}`;
}

// Membuat catatan lampiran: jenis, label, ukuran, teks (kalau bisa dibaca), dan tempat file disimpan.
// Gambar tidak disimpan di sini (sudah ada jalur fotonya sendiri).
function bangunLampiran(nama, buf) {
  const info = kenali(buf, nama);
  const readable = info.teks !== null;
  return {
    name: namaAman(nama),
    kind: info.kind,
    label: info.label,
    mime: info.mime,
    size: buf.length,
    readable,
    text: readable ? info.teks.slice(0, TEKS_MAKS) : null,
    truncated: readable && info.teks.length > TEKS_MAKS,
    catatan: [info.catatan, readable ? '' : info.sebab].filter(Boolean).join(' '),
    file: info.kind === 'gambar' ? null : simpan(buf, nama),
  };
}

// Dari halaman: { name, dataUrl }, dataUrl hasil FileReader.readAsDataURL. Ditolak kalau kosong, terlalu besar, atau rusak.
function terima(body) {
  const dataUrl = String((body && body.dataUrl) || '');
  if (dataUrl.length > MAKS_BYTES * 1.4) throw new Error('File terlalu besar (maks 15 MB).');
  const m = /^data:[^,]*;base64,([A-Za-z0-9+/=\s]*)$/.exec(dataUrl);
  if (!m) throw new Error('File tidak bisa dibaca.');
  const buf = Buffer.from(m[1], 'base64');
  if (!buf.length) throw new Error('File kosong.');
  if (buf.length > MAKS_BYTES) throw new Error('File terlalu besar (maks 15 MB).');
  return bangunLampiran(body.name, buf);
}

module.exports = { kenali, bangunLampiran, terima, TEKS_MAKS, MAKS_BYTES };
