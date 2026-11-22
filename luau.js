'use strict';
// Voz.AI — penganalisis lingkup (scope) Lua/Luau sederhana, tanpa menjalankan kodenya.
//   variabelTakDikenal(kode) → nama-nama yang DIBACA padahal tidak ada di lingkupnya:
//     - dideklarasikan local di fungsi lain ("minDistance" dipakai di luar fungsinya),
//     - dideklarasikan local di BAWAH pemakaiannya ("local daftar = {}" di akhir file),
//     - salah ketik / tidak pernah ada.
// Dibuat setelah uji babak 3 (2026-11-19): dua kesalahan ini paling sering muncul di script Roblox buatan model kecil
// dan membuat script error saat dijalankan, padahal tampilannya rapi.
// Sengaja hati-hati: kalau hasilnya meragukan (terlalu banyak nama), tidak melaporkan apa pun, karena temuan palsu
// memicu putaran perbaikan yang malah merusak kode yang sudah benar.

const KATA_KUNCI = new Set(['and', 'break', 'do', 'else', 'elseif', 'end', 'false', 'for', 'function', 'if', 'in', 'local',
  'nil', 'not', 'or', 'repeat', 'return', 'then', 'true', 'until', 'while', 'continue']);

const GLOBAL = new Set(('game workspace script plugin shared _G _VERSION self Instance Vector3 Vector2 Vector3int16 Vector2int16 CFrame Color3 ' +
  'BrickColor Enum UDim UDim2 Rect Region3 Region3int16 Ray TweenInfo NumberRange NumberSequence NumberSequenceKeypoint ' +
  'ColorSequence ColorSequenceKeypoint PhysicalProperties RaycastParams OverlapParams Random DateTime Font Axes Faces ' +
  'PathWaypoint DockWidgetPluginGuiInfo FloatCurveKey RotationCurveKey SharedTable buffer vector ' +
  'task math string table os coroutine debug utf8 bit32 print warn error assert pcall xpcall select type typeof tostring ' +
  'tonumber pairs ipairs next unpack rawget rawset rawequal rawlen setmetatable getmetatable require tick time wait spawn ' +
  'delay elapsedTime settings stats UserSettings newproxy gcinfo collectgarbage loadstring getfenv setfenv').split(' '));

function token(kode) {
  // String, komentar, dan string berinterpolasi dibuang dulu (baris tetap dipertahankan untuk komentar satu baris).
  const s = String(kode || '')
    .replace(/--\[(=*)\[[\s\S]*?\]\1\]/g, ' ').replace(/--[^\n]*/g, ' ')
    .replace(/\[(=*)\[[\s\S]*?\]\1\]/g, '""')
    .replace(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`/g, '""');
  const out = [];
  let baris = 1;
  const re = /\n|[A-Za-z_][A-Za-z0-9_]*|\d[\w.]*|\.\.\.|\.\.|::|==|~=|<=|>=|->|[^\s]/g;
  for (const m of s.matchAll(re)) {
    if (m[0] === '\n') { baris++; continue; }
    out.push({ t: m[0], baris, nama: /^[A-Za-z_]/.test(m[0]) && !KATA_KUNCI.has(m[0]) });
  }
  return out;
}

// Satu lintasan analisis. catat = Set untuk nama yang dibaca di luar lingkup; globalAda = nama global yang sah (dari lintasan 1).
function lintasan(tok, globalAda, catat) {
  const lingkup = [new Set()];
  const blok = [];                 // 'function' | 'if' | 'do' | 'repeat'
  const kurung = [];               // tumpukan ( { [
  const globalBaru = new Set();
  let tungguLoop = null;           // variabel for yang menunggu "do"
  let tungguThen = 0;              // if-pernyataan yang menunggu "then"
  let ifEkspresi = 0;              // then/else milik if-expression Luau (tanpa end)
  let popSetelahBaris = -1;        // "until": lingkup repeat ditutup setelah baris kondisinya

  const adaDiLingkup = (n) => lingkup.some((l) => l.has(n));
  const kenal = (n) => adaDiLingkup(n) || GLOBAL.has(n) || globalAda.has(n) || globalBaru.has(n);
  const awalPernyataan = (i) => i === 0 || tok[i - 1].baris !== tok[i].baris || ['then', 'else', 'do', 'end', ';', 'repeat'].includes(tok[i - 1].t);
  // Lewati anotasi tipe Luau mulai indeks i (setelah ":"), sampai koma / "=" / ")" di kedalaman 0 atau ganti baris.
  const lewatiTipe = (i) => {
    let d = 0;
    const baris = tok[i] ? tok[i].baris : 0;
    for (; i < tok.length; i++) {
      const x = tok[i].t;
      if ('({[<'.includes(x)) d++;
      else if (')}]>'.includes(x)) { if (d === 0) return i; d--; }
      else if (d === 0 && (x === ',' || x === '=' || KATA_KUNCI.has(x) || tok[i].baris !== baris)) return i;
    }
    return i;
  };
  // Parameter fungsi mulai dari "(" di indeks i: mendeklarasikan nama ke lingkup teratas; mengembalikan indeks setelah ")".
  const parameter = (i) => {
    if (!tok[i] || tok[i].t !== '(') return i;
    i++;
    while (i < tok.length && tok[i].t !== ')') {
      if (tok[i].nama) { lingkup[lingkup.length - 1].add(tok[i].t); i++; if (tok[i] && tok[i].t === ':') i = lewatiTipe(i + 1); } else if (tok[i].t === '...') { i++; if (tok[i] && tok[i].t === ':') i = lewatiTipe(i + 1); } else i++;
    }
    i++; // ")"
    if (tok[i] && tok[i].t === ':') i = lewatiTipe(i + 1); // tipe kembalian
    return i;
  };

  for (let i = 0; i < tok.length; i++) {
    const k = tok[i], t = k.t;
    if (popSetelahBaris >= 0 && k.baris > popSetelahBaris) { lingkup.pop(); popSetelahBaris = -1; }

    // Alias tipe Luau: "type X = …" / "export type X = …" → lewati barisnya.
    if ((t === 'type' || t === 'export') && awalPernyataan(i) && tok[i + 1] && (tok[i + 1].nama || tok[i + 1].t === 'type') && tok[i + 1].baris === k.baris) {
      const b = k.baris; let d = 0;
      while (i + 1 < tok.length && (tok[i + 1].baris === b || d > 0)) { i++; if ('{(<'.includes(tok[i].t)) d++; else if ('})>'.includes(tok[i].t)) d--; }
      continue;
    }

    if ('({['.includes(t)) { kurung.push(t); continue; }
    if (')}]'.includes(t)) { kurung.pop(); continue; }

    if (t === 'local') {
      if (tok[i + 1] && tok[i + 1].t === 'function' && tok[i + 2] && tok[i + 2].nama) {
        lingkup[lingkup.length - 1].add(tok[i + 2].t);
        blok.push('function'); lingkup.push(new Set());
        i = parameter(i + 3) - 1;
        continue;
      }
      // local a, b: T = …  → nama dideklarasikan di lingkup sekarang
      let j = i + 1;
      while (tok[j] && tok[j].nama) {
        lingkup[lingkup.length - 1].add(tok[j].t); j++;
        if (tok[j] && tok[j].t === '<') { while (tok[j] && tok[j].t !== '>') j++; j++; } // atribut <const>
        if (tok[j] && tok[j].t === ':') j = lewatiTipe(j + 1);
        if (tok[j] && tok[j].t === ',') j++; else break;
      }
      i = j - 1;
      continue;
    }

    if (t === 'function') {
      // function Nama(…) | function A.b:c(…) | function(…)
      let j = i + 1, metode = false;
      if (tok[j] && tok[j].nama) {
        const dasar = tok[j].t; let rantai = false; j++;
        while (tok[j] && (tok[j].t === '.' || tok[j].t === ':') && tok[j + 1] && tok[j + 1].nama) { if (tok[j].t === ':') metode = true; rantai = true; j += 2; }
        if (!rantai) { if (!adaDiLingkup(dasar)) globalBaru.add(dasar); } else if (catat && !kenal(dasar)) catat.add(dasar);
      }
      blok.push('function'); lingkup.push(new Set(metode ? ['self'] : []));
      i = parameter(j) - 1;
      continue;
    }

    if (t === 'for') {
      const vars = []; let j = i + 1;
      while (tok[j] && tok[j].t !== 'in' && tok[j].t !== '=' && tok[j].baris === k.baris) {
        if (tok[j].nama) { vars.push(tok[j].t); if (tok[j + 1] && tok[j + 1].t === ':') { j = lewatiTipe(j + 2); continue; } }
        j++;
      }
      tungguLoop = vars; i = j - 1; // lanjut dari "in" / "="
      continue;
    }
    if (t === 'while') { if (!tungguLoop) tungguLoop = []; continue; }
    if (t === 'do') { blok.push('do'); lingkup.push(new Set(tungguLoop || [])); tungguLoop = null; continue; }
    if (t === 'repeat') { blok.push('repeat'); lingkup.push(new Set()); continue; }
    if (t === 'until') { if (blok[blok.length - 1] === 'repeat') { blok.pop(); popSetelahBaris = k.baris; } continue; }

    if (t === 'if') { if (awalPernyataan(i)) { blok.push('if'); tungguThen++; } else ifEkspresi++; continue; }
    if (t === 'then') {
      if (ifEkspresi > 0 && !(tungguThen > 0 && blok[blok.length - 1] === 'if' && kurung.length === 0 && ifEkspresi === 0)) { /* milik if-expression */ }
      else if (tungguThen > 0) { tungguThen--; lingkup.push(new Set()); }
      continue;
    }
    if (t === 'elseif') { if (ifEkspresi > 0) continue; if (blok[blok.length - 1] === 'if') { lingkup.pop(); tungguThen++; } continue; }
    if (t === 'else') { if (ifEkspresi > 0) { ifEkspresi--; continue; } if (blok[blok.length - 1] === 'if') { lingkup.pop(); lingkup.push(new Set()); } continue; }
    if (t === 'end') { if (blok.length) { blok.pop(); if (lingkup.length > 1) lingkup.pop(); } continue; }

    if (!k.nama) continue;
    const sebelum = i > 0 ? tok[i - 1].t : '';
    const sesudah = tok[i + 1] ? tok[i + 1].t : '';
    if (sebelum === '.' || sebelum === ':' || sebelum === '::') continue;           // field, metode, atau tipe
    if (kurung[kurung.length - 1] === '{' && sesudah === '=') continue;            // kunci tabel { Nama = … }
    // Penugasan ke nama yang bukan local = membuat global (sah di Lua).
    if (sesudah === '=' && awalPernyataan(i) && kurung.length === 0 && !adaDiLingkup(t)) { globalBaru.add(t); continue; }
    if (catat && !kenal(t)) catat.add(t);
  }
  return globalBaru;
}

function variabelTakDikenal(kode) {
  let tok;
  try { tok = token(kode); } catch { return []; }
  if (tok.length < 8) return [];
  try {
    const globalAda = lintasan(tok, new Set(), null);   // lintasan 1: kumpulkan global yang dibuat script ini
    const catat = new Set();
    lintasan(tok, globalAda, catat);                    // lintasan 2: nama yang dibaca di luar lingkupnya
    const hasil = [...catat];
    // Terlalu banyak = kemungkinan penganalisisnya yang bingung (gaya kode tak biasa): jangan laporkan apa pun.
    return hasil.length > 5 ? [] : hasil;
  } catch { return []; }
}

module.exports = { variabelTakDikenal, token };
