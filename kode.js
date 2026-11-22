'use strict';
// Voz.AI — mode Kode: menulis & memperbaiki script.
//   platformDari(teks)   → daftar platform yang dibahas (roblox, blender, sketchup, powershell, web, python)
//   panduanKode(platform)→ aturan menjawab + pegangan API yang benar untuk platform itu (masuk ke prompt sistem)
//   periksa(jawaban)     → kesalahan umum yang ditemukan di blok kode jawaban: [{ bahasa, pesan }]
//
// Kenapa ada pegangan API: model lokal kecil (4–9B) sering mengarang API (misal Instance.new("Debounce") di Roblox).
// Dengan daftar pola yang benar di prompt, MiMo 9B menulis script Roblox yang benar (diuji 2026-11-16).
// Pemeriksa di akhir menangkap kesalahan yang masih lolos, tanpa memanggil model lagi.

const resep = require('./resep');
const luau = require('./luau');

const PANDUAN = [
  'MODE KODE: kamu engineer senior. Kamu menulis script kelas produksi yang langsung jalan, lalu menjelaskannya dalam Bahasa Indonesia.',
  '- Pahami dulu: platform atau bahasanya (Roblox Luau, Blender Python, SketchUp Ruby, PowerShell, JavaScript/Node, Python), di mana script dijalankan (server atau klien, add-on atau console), data yang masuk dan keluar, dan hasil yang diminta. Ketikan pengguna sering singkat: tangkap maksudnya dari kata kunci. Kalau ada yang ambigu, pilih asumsi paling masuk akal, tulis asumsinya, dan langsung kerjakan; jangan balik bertanya kecuali benar-benar tidak bisa dikerjakan.',
  '- Rancang sebelum menulis. Di "### Rancangan" tulis 3–6 poin pendek: objek atau komponen yang terlibat, alur kerjanya langkah demi langkah, dan kasus tepi yang ditangani (objek belum ada, pemain keluar di tengah proses, fungsi terpanggil dua kali, nilai kosong atau salah tipe, layanan atau jaringan gagal).',
  '- Kualitas kode: (a) semua angka, nama, dan durasi yang bisa diatur dikumpulkan sebagai konstanta atau tabel konfigurasi di bagian atas; (b) fungsi kecil bernama jelas, satu tugas tiap fungsi; (c) input divalidasi (tipe, rentang, nil/None) sebelum dipakai; (d) setiap operasi yang bisa gagal dibungkus (pcall, try/except, begin/rescue, try/catch) dengan pesan gagal yang jelas; (e) koneksi event, timer, dan objek sementara dibersihkan supaya tidak bocor; (f) tidak ada variabel global yang tidak perlu; (g) logika penting (uang, skor, damage, izin) diputuskan di sisi server atau pihak yang berwenang, tidak pernah percaya angka kiriman klien.',
  '- Lengkap tapi tidak berlebihan: penuhi SEMUA yang diminta dengan kokoh. Fitur di luar permintaan tidak ditambahkan; tawarkan saja di Catatan dalam satu kalimat.',
  '- Susunan jawaban: 1–2 kalimat tentang apa yang dibuat → "### Rancangan" → kode LENGKAP dalam blok bertanda bahasa (lua, python, ruby, powershell, javascript) → "### Cara pasang" (di mana script ditaruh atau cara menjalankannya, paling banyak 5 langkah) → "### Cara menguji" (paling banyak 4 langkah, termasuk satu uji kasus gagal) → "### Catatan" bila perlu (paling banyak 3 poin: batasan, keamanan, pengembangan lanjut).',
  '- Kode harus lengkap dan langsung bisa dijalankan: jangan memakai "..." atau "isi sendiri" kecuali diminta. Jangan mengarang API, class, properti, atau fungsi; kalau tidak yakin sebuah API ada, katakan dan pakai alternatif yang pasti ada. Kalau ada CONTOH SCRIPT YANG BENAR di bawah, ikuti struktur dan polanya.',
  '- Nama variabel jelas, komentar singkat berbahasa Indonesia yang menjelaskan MENGAPA (bukan mengulang apa yang sudah jelas dari kodenya).',
  '- Kalau pengguna mengirim script, file, atau pesan error: baca pesannya, tunjuk baris penyebabnya, jelaskan mengapa itu salah, lalu berikan versi perbaikan yang lengkap. Tandai baris yang diubah dengan komentar "DIUBAH:". Bagian Rancangan boleh dilewati untuk perbaikan kecil.',
  '- Sebelum mengirim, periksa sendiri kodenya: nama API benar dan memang ada, setiap objek yang dipakai sudah dibuat atau ditunggu, tidak ada variabel yang dipakai sebelum didefinisikan, kurung dan blok (end, }, indentasi) seimbang, dan jalur gagal sudah ditangani.',
  '- Script yang menghapus file, mengubah sistem, atau mematikan keamanan harus diberi peringatan yang jelas dan langkah konfirmasi.',
].join('\n');

const PEGANGAN = {
  roblox: [
    'ROBLOX LUAU — pola API yang benar (pakai ini, jangan mengarang API lain):',
    '- Script (server) di ServerScriptService; LocalScript (klien) di StarterPlayerScripts, StarterGui, atau StarterCharacterScripts; ModuleScript dipanggil dengan require(). Players.LocalPlayer HANYA ada di LocalScript.',
    '- Service: local Players = game:GetService("Players"). Objek yang sudah ada: workspace:WaitForChild("Nama"); jangan membuat ulang dengan Instance.new.',
    '- Pemain dari sentuhan: part.Touched:Connect(function(hit) local player = Players:GetPlayerFromCharacter(hit.Parent) if not player then return end … end). hit.Parent adalah Model karakter, bukan BasePart.',
    '- Debounce = variabel boolean: if sibuk then return end; sibuk = true; …; sibuk = false. Tidak ada class "Debounce".',
    '- Menunggu: task.wait(detik), task.delay(detik, fungsi), task.spawn(fungsi). Jangan wait(), spawn(), atau delay() lama.',
    '- Properti: Transparency angka 0–1; CanCollide, Anchored, CanTouch true/false; Position Vector3.new(x, y, z); warna Color3.fromRGB(r, g, b).',
    '- Atribut: obj:SetAttribute("Nama", nilai) / obj:GetAttribute("Nama"). Tidak ada obj.UserData.',
    '- Tween: TweenService:Create(obj, TweenInfo.new(detik, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), { Properti = nilai }):Play().',
    '- Klien↔server: RemoteEvent di ReplicatedStorage; server remote.OnServerEvent:Connect(function(player, …) … end); klien remote:FireServer(…). Jangan percaya angka dari klien (jumlah koin, damage): server yang menentukan jumlahnya.',
    '- Klik pada part di Workspace: ClickDetector (detector.MouseClick:Connect(function(player) … end)) atau ProximityPrompt (prompt.Triggered:Connect(function(player) … end)). MouseButton1Click HANYA untuk TextButton/ImageButton di ScreenGui.',
    '- DataStore (server saja): local store = DataStoreService:GetDataStore("Nama"); kuncinya string, misal local key = "Player_" .. player.UserId (bukan objek player). Muat: local ok, data = pcall(function() return store:GetAsync(key) end); pakai (data or 0) kalau kosong. Simpan nilai sekarang: pcall(function() store:SetAsync(key, coins.Value) end). Di UpdateAsync nilai lama bisa nil: function(old) return (old or 0) + n end. Simpan saat Players.PlayerRemoving dan di game:BindToClose.',
    '- leaderstats: Folder bernama "leaderstats" di dalam player, berisi IntValue/NumberValue; dibuat dan diubah di Script server (Players.PlayerAdded). Perubahan .Value dari LocalScript tidak sampai ke server dan tidak tersimpan.',
    '- Karakter: player.CharacterAdded:Connect(function(char) local hum = char:WaitForChild("Humanoid") … end).',
    '- Pemain yang sudah ada sebelum script jalan: setelah Players.PlayerAdded:Connect(fungsi), panggil juga for _, p in Players:GetPlayers() do task.spawn(fungsi, p) end.',
    '- Loop: while true do … end WAJIB berisi task.wait(); untuk per frame pakai RunService.Heartbeat:Connect(function(dt) … end) di server atau RenderStepped di klien.',
    '- Hasil FindFirstChild bisa nil: simpan dulu lalu cek (local x = obj:FindFirstChild("A"); if not x then return end). WaitForChild("A", 5) dengan batas waktu juga bisa nil.',
    '- Animasi: local animator = humanoid:FindFirstChildOfClass("Animator"); local track = animator:LoadAnimation(animasi); track:Play(). Humanoid:LoadAnimation sudah usang.',
    '- Input pemain (klien): UserInputService.InputBegan:Connect(function(input, diprosesGame) if diprosesGame then return end … end) atau ContextActionService.',
    '- Raycast: local params = RaycastParams.new(); params.FilterDescendantsInstances = { karakter }; params.FilterType = Enum.RaycastFilterType.Exclude; local hasil = workspace:Raycast(asal, arah * jarak, params); hasil bisa nil.',
    '- Menandai banyak objek sejenis: CollectionService:GetTagged("Nama") dan GetInstanceAddedSignal("Nama"), satu script untuk semua objek bertag.',
    '- Hapus objek sementara: Debris:AddItem(obj, detik) atau obj:Destroy(). Putuskan koneksi yang tidak dipakai lagi: local kon = event:Connect(…); kon:Disconnect().',
    '- CARA PASANG yang benar di Roblox Studio (jangan mengarang tombol atau pintasan lain): di jendela Explorer arahkan ke tempatnya (misal ServerScriptService), klik tanda + lalu pilih Script (atau LocalScript / ModuleScript), hapus isi bawaannya, tempel kode. Uji dengan tombol Play (F5) di tab Test; keluaran print/warn terlihat di jendela Output (View > Output). DataStore di Studio baru jalan setelah game dipublikasikan dan Game Settings > Security > "Enable Studio Access to API Services" dinyalakan.',
    '- Event Roblox ditulis :Connect (C besar), :Wait, :Once. Operator gabungan (+=, -=) boleh. Pakai typeof(x) untuk tipe Roblox, type(x) untuk tipe Lua dasar.',
  ].join('\n'),
  blender: [
    'BLENDER PYTHON (bpy, Blender 4.x) — pola yang benar:',
    '- import bpy, math. Utamakan data API (bpy.data …) daripada bpy.ops; bpy.ops butuh konteks yang tepat. Untuk mengganti konteks di 4.x: with bpy.context.temp_override(...): (kamus override lama sudah dihapus).',
    '- Objek baru: mesh = bpy.data.meshes.new("Nama"); obj = bpy.data.objects.new("Nama", mesh); bpy.context.collection.objects.link(obj). Untuk mesh dari titik: mesh.from_pydata(verts, edges, faces); mesh.update().',
    '- Pilih & aktifkan: obj.select_set(True); bpy.context.view_layer.objects.active = obj (bukan obj.select = True / scene.objects.active).',
    '- Material: mat = bpy.data.materials.new("M"); mat.use_nodes = True; bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"); bsdf.inputs["Base Color"].default_value = (r, g, b, 1); obj.data.materials.append(mat). Cari node berdasarkan type, bukan nama (nama ikut bahasa antarmuka).',
    '- Satuan meter; rotasi dalam radian (math.radians). Lokasi: obj.location = (x, y, z).',
    '- Add-on: bl_info, class turunan bpy.types.Operator/Panel dengan bl_idname, lalu register()/unregister() memakai bpy.utils.register_class.',
    '- Operator: bl_options = {"REGISTER", "UNDO"}; poll() untuk syarat; execute() mengembalikan {"FINISHED"} atau {"CANCELLED"}; pesan ke pengguna lewat self.report({"INFO"}, "…").',
    '- Koleksi: kol = bpy.data.collections.new("Nama"); bpy.context.scene.collection.children.link(kol); kol.objects.link(obj).',
    '- Modifier: mod = obj.modifiers.new("Nama", "SUBSURF"); mod.levels = 2. Keyframe: obj.keyframe_insert(data_path="location", frame=1).',
    '- Mengedit mesh: import bmesh; bm = bmesh.new(); bm.from_mesh(mesh); …; bm.to_mesh(mesh); bm.free(); mesh.update().',
    '- Hapus objek: bpy.data.objects.remove(obj, do_unlink=True). Nama bisa otomatis berakhiran .001, jadi simpan referensi objeknya, jangan mencari ulang lewat nama.',
    '- Setiap objek baru WAJIB di-link supaya muncul di scene: bpy.context.collection.objects.link(obj) tepat setelah bpy.data.objects.new(...).',
    '- CARA MENJALANKAN yang benar (jangan mengarang tombol atau pintasan lain): buka workspace "Scripting" di deretan tab atas, klik "New" di Text Editor, tempel kode, lalu klik tombol Run Script (ikon ▶) atau tekan Alt+P. Keluaran print terlihat di Window > Toggle System Console. Add-on dipasang lewat Edit > Preferences > Add-ons > Install.',
  ].join('\n'),
  sketchup: [
    'SKETCHUP RUBY API — pola yang benar:',
    '- model = Sketchup.active_model; ents = model.active_entities.',
    '- Bungkus perubahan dengan model.start_operation("Nama", true) … model.commit_operation (abort_operation kalau gagal) supaya bisa di-undo sekali.',
    '- Satuan internal inci: pakai metode satuan Numeric, misal 100.mm, 2.5.cm, 3.m. Titik: Geom::Point3d.new(x, y, z).',
    '- Bidang & ekstrusi: face = ents.add_face(p1, p2, p3, p4); face.reverse! if face.normal.z < 0; face.pushpull(tinggi).',
    '- Grup: grp = ents.add_group; grp.entities.add_face(…); grp.name = "Nama". Komponen: definisi di model.definitions, instance lewat ents.add_instance(definisi, transformasi).',
    '- Material: mat = model.materials.add("Nama"); mat.color = Sketchup::Color.new(r, g, b); face.material = mat.',
  ].join('\n'),
  powershell: [
    'POWERSHELL / WINDOWS — pola yang benar:',
    '- Windows PowerShell 5.1 (bawaan Windows) tidak mendukung && dan ||: pakai ";" atau if ($?) { … }. PowerShell 7 mendukungnya.',
    '- Path pakai Join-Path dan tanda kutip; cek dulu dengan Test-Path. Tulis teks dengan Set-Content/Out-File -Encoding utf8.',
    '- Perintah yang bisa gagal: try { … -ErrorAction Stop } catch { … }. Hapus/ubah file dengan -WhatIf dulu atau minta konfirmasi.',
    '- Batch (.bat/.cmd): @echo off, chcp 65001 untuk UTF-8, %~dp0 untuk folder script, call :label untuk subrutin.',
  ].join('\n'),
  web: [
    'JAVASCRIPT / NODE — pola yang benar:',
    '- Bedakan CommonJS (require/module.exports, file .js tanpa "type":"module") dan ES Module (import/export, .mjs atau "type":"module"); jangan mencampur.',
    '- Node 18+ punya fetch bawaan. Operasi asinkron pakai async/await dengan try/catch.',
    '- Di browser, akses DOM setelah halaman siap (script di akhir body atau DOMContentLoaded); jangan memakai innerHTML untuk teks dari pengguna (pakai textContent).',
    '- Pakai const dan let (bukan var), perbandingan === dan !==. Permintaan jaringan diberi batas waktu (AbortSignal.timeout(ms)) dan cek res.ok sebelum membaca isinya.',
    '- Node: tangani penolakan promise di tingkat atas (main().catch(…)) dan set process.exitCode; baca/tulis file lewat fs/promises dengan encoding "utf8". Jangan memakai eval.',
  ].join('\n'),
  python: [
    'PYTHON — pola yang benar:',
    '- Python 3; f-string; pathlib.Path untuk path; with open(…, encoding="utf-8") untuk file.',
    '- Program yang bisa dijalankan langsung: if __name__ == "__main__": main(). Sebutkan paket yang perlu dipasang (pip install …) kalau ada.',
    '- Tangani error yang wajar dengan try/except yang spesifik, bukan except kosong.',
    '- Beri type hint pada fungsi, docstring satu baris, dan pisahkan logika dari input/output supaya bisa diuji. Argumen baris perintah pakai argparse; catatan proses pakai logging, bukan print bertebaran.',
    '- Jangan memakai nilai bawaan yang bisa berubah (def f(x=[])); pakai None lalu buat di dalam fungsi. Program selesai dengan sys.exit(kode) yang benar: 0 berhasil, selain itu gagal.',
    '- Variabel loop tidak boleh bernama sama dengan daftarnya (for berkas in daftar_berkas, bukan for berkas in berkas). Kalau memakai logging, panggil logging.basicConfig(level=logging.INFO) di main().',
    '- Mengganti nama atau memindahkan file pakai Path.rename() / shutil.move(), bukan membaca lalu menulis ulang isinya. Operasi massal yang mengubah file harus punya MODE COBA sebagai bawaan (hanya menampilkan rencana) dan baru mengubah file dengan opsi khusus seperti --jalankan.',
    '- CARA MENJALANKAN: simpan sebagai nama_file.py, lalu di terminal (CMD / PowerShell) ketik: python nama_file.py <argumen>.',
  ].join('\n'),
};

const DETEKSI = [
  ['roblox', /\b(roblox|luau|lua|rbxlx?|serverscriptservice|localscript|modulescript|remoteevent|remotefunction|datastore\w*|humanoid|leaderstats|tweenservice|replicatedstorage|workspace|obby|studio)\b/i],
  ['blender', /\b(blender|bpy|geometry nodes|shader nodes?|\.blend)\b/i],
  ['sketchup', /\b(sketchup|ruby|\.rb|skp)\b/i],
  ['powershell', /\b(powershell|ps1|\.bat|batch file|cmd\.exe|file \.bat)\b/i],
  ['web', /\b(javascript|node(\.js|js)?|npm|html|css|react|vue|express|typescript|\.mjs|\.js)\b/i],
  ['python', /\b(python|\.py|pip|pandas|numpy|django|flask|fastapi)\b/i],
];

// Platform dari pesan terbaru (diutamakan) dan pesan-pesan sebelumnya. Maksimal 2 supaya prompt tetap ringkas.
function platformDari(teksBaru, teksLama = '') {
  const hasil = [];
  for (const sumber of [teksBaru, teksLama]) {
    for (const [id, re] of DETEKSI) if (re.test(sumber) && !hasil.includes(id)) hasil.push(id);
    if (hasil.length) break;
  }
  return hasil.slice(0, 2);
}

const PENUTUP = [
  'CARA MULAI MENJAWAB (wajib, kecuali untuk perbaikan kecil atau pertanyaan tanpa kode):',
  'Tulis dulu "### Rancangan" berisi daftar bernomor: SETIAP hal yang diminta pengguna → bagian kode yang akan memenuhinya (fungsi atau loop apa, dipanggil dari mana, berapa kali). Hal yang diminta "tiap N detik", "terus-menerus", atau "berulang" HARUS dipenuhi oleh loop atau event yang benar-benar berulang, dan aksinya ada DI DALAM loop itu.',
  'Setelah kode selesai, telusuri sendiri alurnya dari awal untuk tiap butir Rancangan: apakah fungsinya benar-benar terpanggil, apakah kondisinya tidak terbalik (jangan return ketika syaratnya justru terpenuhi), apakah nilainya benar-benar berubah. Betulkan dulu sebelum mengirim.',
].join('\n');

// permintaan = pesan terbaru pengguna: dipakai memilih CONTOH SCRIPT YANG BENAR (resep.js) yang paling cocok.
// opsi.ringkas = percakapan sudah panjang (script ditempel, riwayat banyak): contoh dilewati supaya konteks 8K tidak penuh.
function panduanKode(platform, permintaan = '', opsi = {}) {
  const contoh = opsi.ringkas ? '' : resep.cari(platform, permintaan, 2);
  return [PANDUAN, ...platform.map((p) => PEGANGAN[p]).filter(Boolean), contoh, PENUTUP].filter(Boolean).join('\n\n');
}

// ---------- pemeriksa kesalahan umum ----------
// [bahasa, regex, pesan]. Bahasa = label blok kode (lua/luau, python/py, ruby/rb, powershell/ps1).
const ATURAN = [
  ['lua', /(?<![\w.:])wait\s*\(/, 'Pakai task.wait(), bukan wait() (sudah usang).'],
  ['lua', /(?<![\w.:])spawn\s*\(/, 'Pakai task.spawn(), bukan spawn() (sudah usang).'],
  ['lua', /(?<![\w.:])delay\s*\(/, 'Pakai task.delay(), bukan delay() (sudah usang).'],
  ['lua', /Instance\.new\(\s*["']Debounce["']/, 'Tidak ada class "Debounce" di Roblox; pakai variabel boolean sebagai debounce.'],
  ['lua', /\.UserData\b/, 'Tidak ada properti UserData; pakai obj:SetAttribute() / obj:GetAttribute().'],
  ['lua', /\bTransparency\s*=\s*(?:true|false)\b/, 'Transparency berupa angka 0–1, bukan true/false.'],
  ['lua', /\b(?:CanCollide|Anchored|CanTouch)\s*=\s*\d/, 'CanCollide/Anchored/CanTouch berupa true/false, bukan angka.'],
  ['lua', /Enum\.TweenStyle\b/, 'Yang benar Enum.EasingStyle (tidak ada Enum.TweenStyle).'],
  ['lua', /\.Parent\s*==\s*game\.Players\b/, 'Deteksi pemain pakai Players:GetPlayerFromCharacter(hit.Parent).'],
  ['lua', /ReplicatedStorage\s*:\s*WaitForChild\(\s*["']ServerScriptService["']/, 'ServerScriptService adalah service: game:GetService("ServerScriptService").'],
  ['lua', /:(?:GetAsync|SetAsync|UpdateAsync|IncrementAsync)\(/, null], // dicek khusus: harus ada pcall
  ['lua', /:connect\s*\(/, 'Event Roblox ditulis :Connect() dengan C besar (:connect sudah usang).'],
  ['lua', /[Hh]umanoid\s*:\s*LoadAnimation\s*\(/, 'Humanoid:LoadAnimation sudah usang; pakai humanoid:FindFirstChildOfClass("Animator"):LoadAnimation(animasi).'],
  ['lua', /:FindFirstChild(?:OfClass|WhichIsA)?\([^()]*\)\s*[.:]\s*[A-Za-z_]/, 'Hasil FindFirstChild bisa nil: simpan ke variabel dan cek dulu sebelum dipakai (if not x then return end).'],
  ['lua', /game\.Players\.PlayerAdded:Connect|Players\.PlayerAdded:Connect/, null], // dicek khusus di periksaLuau
  ['python', /^\s*except\s*:/m, 'Jangan memakai "except:" kosong; tangkap jenis error yang spesifik (misal except OSError as e).'],
  ['python', /def\s+\w+\([^)]*=\s*(?:\[\]|\{\})/, 'Nilai bawaan yang bisa berubah (=[] atau ={}) dipakai bersama antar panggilan; pakai None lalu buat di dalam fungsi.'],
  ['javascript', /\beval\s*\(/, 'Hindari eval(): berbahaya dan hampir selalu bisa diganti (JSON.parse, akses properti, fungsi biasa).'],
  ['javascript', /\.innerHTML\s*\+?=\s*[^'"`\s][^;\n]*\b(?:value|input|teks|text|nama|name|pesan|message|query|param)/i, 'innerHTML diisi teks dari pengguna: rawan XSS. Pakai textContent atau createElement.'],
  ['powershell', /Remove-Item\b[^\n]*-Recurse(?![^\n]*-(?:WhatIf|Confirm))/i, null], // dicek khusus: hapus rekursif tanpa konfirmasi
  ['python', /scene\.objects\.link\(/, 'Blender 2.8+: bpy.context.collection.objects.link(obj).'],
  ['python', /\.select\s*=\s*(?:True|False)\b/, 'Blender 2.8+: obj.select_set(True), bukan obj.select = True.'],
  ['python', /scene\.objects\.active\s*=/, 'Blender 2.8+: bpy.context.view_layer.objects.active = obj.'],
  ['python', /nodes\[\s*["']Principled BSDF["']\s*\]/, 'Nama node ikut bahasa antarmuka Blender; cari dengan n.type == "BSDF_PRINCIPLED".'],
  ['python', /bpy\.ops\.[\w.]+\(\s*(?:override|ctx|\{)/, 'Blender 4.x tidak menerima kamus override; pakai with bpy.context.temp_override(...).'],
  ['powershell', /&&|\|\|/, 'Windows PowerShell 5.1 (bawaan Windows) tidak mendukung && dan ||; pakai ";" atau if ($?) { … }.'],
];
// Aturan Roblox yang butuh melihat lebih dari satu baris.
function periksaLuau(kode, tambah) {
  // Kunci DataStore berupa objek Player (harus string/angka, misal "Player_" .. player.UserId).
  if (/:(?:GetAsync|SetAsync|UpdateAsync|RemoveAsync|IncrementAsync)\(\s*(?:player|plr|pemain|p)\s*[,)]/.test(kode)) {
    tambah('lua', 'Kunci DataStore harus string, misal "Player_" .. player.UserId (bukan objek Player).');
  }
  // UpdateAsync: nilai lama bisa nil untuk pemain baru.
  const up = /UpdateAsync\([^)]*?function\s*\(\s*(\w+)\s*\)([\s\S]{0,300}?)\bend\b/.exec(kode);
  if (up && new RegExp(`\\b${up[1]}\\s*[+\\-*/]`).test(up[2]) && !new RegExp(`\\(\\s*${up[1]}\\s+or\\s`).test(up[2])) {
    tambah('lua', `Di UpdateAsync nilai lama (${up[1]}) bisa nil untuk pemain baru: pakai (${up[1]} or 0).`);
  }
  // MouseButton1Click untuk part di Workspace.
  if (/\.MouseButton1Click\b/.test(kode) && /workspace\s*[:.]/i.test(kode) && !/ScreenGui|PlayerGui|TextButton|ImageButton/.test(kode)) {
    tambah('lua', 'MouseButton1Click hanya untuk tombol GUI (TextButton/ImageButton). Untuk part di Workspace pakai ClickDetector.MouseClick atau ProximityPrompt.Triggered.');
  }
  // LocalScript (ditandai "local x = Players.LocalPlayer") mengubah leaderstats: tidak sampai ke server.
  if (/local\s+\w+\s*=\s*(?:game\.)?Players\.LocalPlayer\b|local\s+\w+\s*=\s*game:GetService\(\s*["']Players["']\s*\)\.LocalPlayer/.test(kode) &&
      /leaderstats[\s\S]{0,400}?\.Value\s*=(?!=)/.test(kode)) {
    tambah('lua', 'Mengubah leaderstats dari LocalScript tidak sampai ke server dan tidak tersimpan; ubah nilainya di Script server.');
  }
  // Loop tanpa jeda membekukan game.
  if (/while\s+true\s+do\b/.test(kode) && !/task\.wait\s*\(|:Wait\s*\(|Heartbeat|RenderStepped|Stepped/.test(kode)) {
    tambah('lua', 'Ada "while true do" tanpa task.wait(): script akan membekukan game. Tambahkan task.wait() di dalam loop.');
  }
  // Pemain yang sudah ada sebelum script jalan tidak mendapat PlayerAdded.
  if (/PlayerAdded:Connect/.test(kode) && /leaderstats|DataStore/.test(kode) && !/GetPlayers\s*\(/.test(kode)) {
    tambah('lua', 'Pemain yang sudah masuk sebelum script jalan tidak memicu PlayerAdded: setelah Connect, panggil juga fungsi itu untuk setiap Players:GetPlayers().');
  }
  // Event yang dipasang di objek yang salah / tidak ada.
  if (/\b(?:player|plr|pemain)\.PlayerRemoving\b/.test(kode)) tambah('lua', 'PlayerRemoving ada di service Players (Players.PlayerRemoving), bukan di objek player.');
  if (/\.GetChanged\b/.test(kode)) tambah('lua', 'Tidak ada event GetChanged; pakai .Changed atau :GetPropertyChangedSignal("Value").');
  // leaderstats: harus dibuat per pemain di server.
  if (/WaitForChild\(\s*["']leaderstats["']\s*\)/.test(kode) && !/Instance\.new\(\s*["']Folder["']\s*\)/.test(kode) && !/LocalPlayer/.test(kode)) {
    tambah('lua', 'Folder leaderstats tidak pernah dibuat, jadi WaitForChild("leaderstats") menunggu selamanya. Buat dengan Instance.new("Folder") (Name = "leaderstats", Parent = player) di Players.PlayerAdded.');
  }
  // Hanya kalau script memang membuat nilai statistik (IntValue/NumberValue); script yang cuma MEMBACA leaderstats tidak kena.
  if (/leaderstats/i.test(kode) && /Instance\.new\(\s*["'](?:IntValue|NumberValue|StringValue)["']/.test(kode) && !/Name\s*=\s*["']leaderstats["']/.test(kode) && !/LocalPlayer/.test(kode)) {
    tambah('lua', 'Leaderboard Roblox hanya membaca Folder bernama "leaderstats" di dalam player: buat Instance.new("Folder") dengan Name = "leaderstats", lalu taruh IntValue di dalamnya.');
  }
  if (/leaderstats\w*\.Parent\s*=\s*(?:game\.)?Players\b/.test(kode)) {
    tambah('lua', 'leaderstats harus dibuat untuk tiap pemain di dalam Players.PlayerAdded (Parent = player), bukan satu folder untuk semua.');
  }
  // DataStore: tiap panggilan di dalam pcall; jangan simpan di setiap perubahan; data yang disimpan juga harus dimuat.
  const panggilan = (kode.match(/:(?:GetAsync|SetAsync|UpdateAsync|IncrementAsync|RemoveAsync)\(/g) || []).length;
  const pcalls = (kode.match(/\bpcall\s*\(/g) || []).length;
  if (panggilan && pcalls && panggilan > pcalls) tambah('lua', 'Ada panggilan DataStore yang tidak dibungkus pcall; bungkus setiap GetAsync/SetAsync/UpdateAsync.');
  if (/Changed\s*:\s*Connect\(\s*function[\s\S]{0,250}?(?:SetAsync|UpdateAsync)/.test(kode)) {
    tambah('lua', 'Menyimpan ke DataStore setiap nilai berubah akan cepat kena batas kuota; simpan saat PlayerRemoving dan game:BindToClose (plus autosave berkala bila perlu).');
  }
  if (/:(?:SetAsync|UpdateAsync)\(/.test(kode) && !/:GetAsync\(/.test(kode) && /leaderstats/.test(kode)) {
    tambah('lua', 'Data disimpan ke DataStore tapi tidak pernah dimuat (GetAsync) saat pemain masuk, jadi nilainya kembali 0. Muat di Players.PlayerAdded.');
  }
  // Server menambahkan angka kiriman klien (rawan cheat).
  const ev = /OnServerEvent:Connect\(\s*function\s*\(\s*\w+\s*,\s*(\w+)/.exec(kode);
  if (ev && new RegExp(`[+\\-]\\s*${ev[1]}\\b|\\b${ev[1]}\\s*[+\\-]`).test(kode.slice(ev.index))) {
    tambah('lua', `Server memakai angka kiriman klien (${ev[1]}) untuk mengubah nilai: rawan cheat. Tentukan jumlahnya di server.`);
  }
}

// Aturan alur (bukan API): menangkap script yang rapi tapi tidak mengerjakan permintaannya.
const RE_BERKALA = /\b(?:tiap|setiap|per|every|each)\s+\d+\s*(?:detik|menit|jam|dtk|mnt|second|sec|minute|min|hour)s?\b|\b(?:berkala|terus[- ]menerus|per\s+detik|per\s+menit)\b/i;
function periksaAlurLuau(kode, permintaan, tambah) {
  // Isi tiap fungsi lokal tingkat atas: dari "local function nama(" sampai "end" di awal baris.
  const fungsi = new Map();
  for (const m of kode.matchAll(/^local\s+function\s+(\w+)\s*\([^)]*\)([\s\S]*?)^end\b/gm)) fungsi.set(m[1], m[2]);
  // Tabel konfigurasi (nama HURUF BESAR, misal KONFIG): kunci yang dipakai tapi tidak didefinisikan bernilai nil saat jalan.
  for (const m of kode.matchAll(/^local\s+([A-Z][A-Z0-9_]{2,})\s*=\s*\{([\s\S]*?)^\}/gm)) {
    const nama = m[1];
    const kunci = new Set([...m[2].matchAll(/(?:^|[,{\n])\s*(\w+)\s*=/g)].map((x) => x[1]));
    if (!kunci.size) continue; // tabel berbentuk daftar / kunci dinamis: tidak dicek
    const ditambah = new Set([...kode.matchAll(new RegExp('\\b' + nama + '\\.(\\w+)\\s*=(?!=)', 'g'))].map((x) => x[1]));
    const hilang = new Set();
    for (const p of kode.matchAll(new RegExp('\\b' + nama + '\\.(\\w+)\\b', 'g'))) {
      if (!kunci.has(p[1]) && !ditambah.has(p[1])) hilang.add(p[1]);
    }
    for (const h of hilang) tambah('lua', `${nama}.${h} dipakai tapi tidak pernah didefinisikan di tabel ${nama}, jadi nilainya nil saat script jalan. Tambahkan ${h} = <nilai> ke tabel ${nama}.`);
  }
  // Fungsi lokal yang didefinisikan tapi tidak pernah dipakai.
  for (const nama of fungsi.keys()) {
    const pakai = (kode.match(new RegExp('\\b' + nama + '\\b', 'g')) || []).length;
    if (pakai <= 1) tambah('lua', `Fungsi "${nama}" didefinisikan tapi tidak pernah dipanggil, jadi isinya tidak pernah jalan.`);
  }
  // "return" tepat ketika data pemain SUDAH siap = isi fungsi tidak pernah jalan (kondisi terbalik).
  if (/if\s+\w+:GetAttribute\(\s*["'](?:DataSiap|DataLoaded|Loaded|Siap)["']\s*\)\s*then\s+return\b/.test(kode)) {
    tambah('lua', 'Kondisi terbalik: fungsi langsung return ketika data pemain SUDAH siap, jadi isinya tidak pernah jalan. Yang benar: "if not player:GetAttribute(...) then return end".');
  }
  // Permintaan "tiap N detik": harus ada loop berulang yang (langsung atau lewat fungsi yang dipanggilnya) mengubah nilai.
  const hanyaJeda = /\b(?:sekali|cuma|hanya|maksimal|maks|cooldown|jeda|delay)\b[^.\n]{0,40}\b(?:tiap|setiap|per|every)\s+\d|\b(?:cooldown|jeda|delay)\b/i.test(permintaan);
  if (RE_BERKALA.test(permintaan) && !hanyaJeda) {
    const ubahNilai = (teks) => /\.Value\s*(?:[+\-*/]=|=(?!=))|:TakeDamage\(|:SetAttribute\(|\.Health\s*[+\-]?=/.test(teks);
    const loop = [...kode.matchAll(/while\s+[^\n]*?\bdo\b([\s\S]*?)(?=\n\s*end\)|\nend\b|$)/g)].map((m) => m[1]);
    const heartbeat = /(?:Heartbeat|Stepped):Connect/.test(kode);
    const adaYangMengubah = loop.some((isi) => ubahNilai(isi) ||
      [...fungsi.entries()].some(([nama, badan]) => new RegExp('\\b' + nama + '\\s*\\(').test(isi) && ubahNilai(badan)));
    if (!loop.length && !heartbeat) {
      tambah('lua', 'Pengguna minta aksi berulang (tiap N detik), tapi tidak ada loop "while true do … task.wait(N) … end" yang menjalankannya.');
    } else if (loop.length && !adaYangMengubah && !heartbeat) {
      tambah('lua', 'Pengguna minta aksi berulang (tiap N detik), tapi loop yang ada tidak mengubah nilainya (misal hanya menyimpan data). Tambahkan aksinya DI DALAM loop: while true do task.wait(N) for _, player in Players:GetPlayers() do … koin.Value += jumlah … end end.');
    }
    // Aksi berkala yang hanya dijadwalkan sekali (task.wait/task.delay lalu selesai, tanpa loop).
    if (!loop.some(ubahNilai) && /task\.(?:spawn|delay)\([\s\S]{0,160}?task\.wait\([\s\S]{0,120}?\)\s*\n?\s*end\)/.test(kode) && !adaYangMengubah) {
      tambah('lua', 'Aksi berkala hanya dijadwalkan sekali (task.wait lalu selesai). Bungkus dengan while true do … end supaya berulang.');
    }
  }
}

// ---------- pemeriksa struktur & tuntutan (ditambah setelah uji babak 1, 2026-11-19) ----------
// Jawaban yang macet berulang-ulang saat masih ditulis: 6 baris utuh terakhir sudah muncul 3 kali atau lebih.
function macetBerulang(teks) {
  const baris = String(teks || '').split('\n').map((b) => b.trim()).filter(Boolean);
  if (baris.length < 26) return false;
  const ekor = baris.slice(-7, -1).join('\n'); // baris paling akhir bisa belum utuh
  if (ekor.replace(/\s/g, '').length < 60) return false;
  const semua = baris.slice(0, -1).join('\n');
  let n = 0, i = -1;
  while ((i = semua.indexOf(ekor, i + 1)) >= 0) n++;
  return n >= 3;
}

// Blok 5 baris yang sama muncul 3 kali atau lebih di kode yang sudah jadi.
function blokBerulang(kode) {
  const baris = String(kode || '').split('\n').map((b) => b.trim()).filter(Boolean);
  const hitung = new Map();
  for (let i = 0; i + 5 <= baris.length; i++) {
    const blok = baris.slice(i, i + 5).join('\n');
    if (blok.replace(/\s/g, '').length < 80) continue;
    hitung.set(blok, (hitung.get(blok) || 0) + 1);
    if (hitung.get(blok) >= 3) return true;
  }
  return false;
}

// Keseimbangan blok Lua/Luau: function / if / do / repeat harus ditutup end / until; kurung juga harus berpasangan.
function seimbangLua(kode) {
  const s = String(kode || '')
    .replace(/--\[(=*)\[[\s\S]*?\]\1\]/g, ' ').replace(/--[^\n]*/g, ' ')
    .replace(/\[(=*)\[[\s\S]*?\]\1\]/g, '""')
    .replace(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`/g, '""');
  const tumpukan = [];
  let lebih = 0;
  for (const m of s.matchAll(/\b(function|if|do|repeat|end|until)\b/g)) {
    const t = m[1];
    if (t === 'if') {
      // "if" sebagai pernyataan ada di awal baris atau setelah else/then/do/end; selain itu = if-expression Luau (tanpa end).
      const sebelum = s.slice(s.lastIndexOf('\n', m.index) + 1, m.index).trim();
      if (sebelum === '' || /(?:\belse|\bthen|\bdo|\bend|;)$/.test(sebelum)) tumpukan.push('if');
    } else if (t === 'function' || t === 'do' || t === 'repeat') tumpukan.push(t);
    else if (t === 'end') { if (tumpukan.length && tumpukan[tumpukan.length - 1] !== 'repeat') tumpukan.pop(); else lebih++; }
    else if (t === 'until') { if (tumpukan[tumpukan.length - 1] === 'repeat') tumpukan.pop(); else lebih++; }
  }
  const hasil = [];
  if (tumpukan.length) hasil.push(`Blok tidak seimbang: kurang ${tumpukan.length} "end" (script terpotong, atau ada function/if/loop yang tidak ditutup).`);
  if (lebih) hasil.push(`Blok tidak seimbang: ada ${lebih} "end" berlebih.`);
  for (const [buka, tutup, nama] of [['(', ')', 'kurung ()'], ['{', '}', 'kurung kurawal {}'], ['[', ']', 'kurung siku []']]) {
    const a = s.split(buka).length - 1, b = s.split(tutup).length - 1;
    if (a !== b) hasil.push(`Tanda ${nama} tidak berpasangan (${a} buka, ${b} tutup).`);
  }
  return hasil;
}

// Node shader Blender yang memang ada (bl_idname). Model kecil sering mengarang nama seperti "ShaderNodeGradient".
const NODE_SHADER = new Set(('ShaderNodeBsdfPrincipled ShaderNodeOutputMaterial ShaderNodeTexImage ShaderNodeTexNoise ShaderNodeTexGradient ' +
  'ShaderNodeValToRGB ShaderNodeMixRGB ShaderNodeMix ShaderNodeMixShader ShaderNodeAddShader ShaderNodeEmission ShaderNodeBsdfDiffuse ' +
  'ShaderNodeBsdfGlossy ShaderNodeBsdfGlass ShaderNodeBsdfTransparent ShaderNodeBsdfTranslucent ShaderNodeBsdfRefraction ShaderNodeTexCoord ' +
  'ShaderNodeMapping ShaderNodeRGB ShaderNodeValue ShaderNodeMath ShaderNodeVectorMath ShaderNodeBump ShaderNodeNormalMap ShaderNodeTexVoronoi ' +
  'ShaderNodeTexWave ShaderNodeTexChecker ShaderNodeTexBrick ShaderNodeTexMagic ShaderNodeTexWhiteNoise ShaderNodeTexEnvironment ShaderNodeTexSky ' +
  'ShaderNodeFresnel ShaderNodeLayerWeight ShaderNodeHueSaturation ShaderNodeInvert ShaderNodeGamma ShaderNodeBrightContrast ShaderNodeRGBCurve ' +
  'ShaderNodeSeparateXYZ ShaderNodeCombineXYZ ShaderNodeSeparateColor ShaderNodeCombineColor ShaderNodeObjectInfo ShaderNodeAttribute ' +
  'ShaderNodeVolumePrincipled ShaderNodeVolumeScatter ShaderNodeVolumeAbsorption ShaderNodeSubsurfaceScattering ShaderNodeBackground ' +
  'ShaderNodeNewGeometry ShaderNodeDisplacement ShaderNodeClamp ShaderNodeMapRange ShaderNodeBlackbody ShaderNodeWireframe ' +
  'ShaderNodeAmbientOcclusion ShaderNodeBevel ShaderNodeLightPath ShaderNodeCameraData ShaderNodeHoldout ShaderNodeRGBToBW ' +
  'ShaderNodeVertexColor ShaderNodeUVMap ShaderNodeGroup ShaderNodeTangent ShaderNodeNormal ShaderNodeFloatCurve').split(' '));

// TUNTUTAN: kata di permintaan → hal yang WAJIB ada di kode. Menangkap script yang rapi tapi tidak mengerjakan yang diminta.
// [bahasa, pola di permintaan, pola yang harus ada di kode, pesan]
const TUNTUTAN = [
  ['lua', /\b(?:tool|pedang|sword|kapak|axe|pickaxe|beliung|senjata|weapon|palu)\b/i, /\.Activated\b/,
    'Pengguna minta Tool / senjata: script harus berada di dalam Tool dan memakai event tool.Activated (klik saat Tool dipegang), bukan Part biasa dengan Touched saja.'],
  ['lua', /\b(?:ngejar|kejar|mengejar|chase|ngikut\w*|mengikuti|follow\w*|patroli|patrol)\b/i, /:MoveTo\s*\(|PathfindingService|:Move\s*\(/,
    'Pengguna minta NPC yang bergerak / mengejar: gerakkan dengan Humanoid:MoveTo(posisi) atau PathfindingService di dalam loop.'],
  ['lua', /\b(?:terdekat|nearest|paling\s+dekat|closest|dalam\s+jarak|radius|jarak\s+\d+)\b/i, /\.Magnitude\b/,
    'Pengguna menyebut jarak / yang terdekat: bandingkan jarak dengan (posisiA - posisiB).Magnitude.'],
  ['lua', /\b(?:tersimpan|simpan|save|datastore|data\s*store|ga\s+ilang|tidak\s+hilang)\b/i, /DataStoreService/,
    'Pengguna minta data tersimpan: pakai DataStoreService (GetAsync saat masuk, SetAsync saat keluar, dibungkus pcall).'],
  ['lua', /\b(?:damage|darah|hp|health|nyawa)\b[^.]{0,40}\d|\d[^.]{0,40}\b(?:damage|darah|hp|health|nyawa)\b/i, /:TakeDamage\s*\(|\.Health\s*[-+]?=|SetAttribute\s*\(|\.Value\s*[-+]?=/,
    'Pengguna minta pengurangan HP / damage: kurangi dengan humanoid:TakeDamage(n) atau nilai HP yang jelas.'],
  ['lua', /\b(?:teleport\w*|pindahin\s+pemain|pindahkan\s+pemain)\b/i, /:PivotTo\s*\(|\.CFrame\s*=|TeleportService|:MoveTo\s*\(/,
    'Pengguna minta teleport: pindahkan karakter dengan karakter:PivotTo(cframe).'],
  ['lua', /\b(?:acak|random|ngacak)\b/i, /math\.random|Random\.new/, 'Pengguna minta hasil acak: pakai math.random() atau Random.new().'],
  ['lua', /\b(?:hilang|hapus|lenyap|destroy|menghilang)\b/i, /:Destroy\s*\(|Debris|\.Parent\s*=\s*nil|Transparency/,
    'Pengguna minta objek hilang: hapus dengan obj:Destroy() (atau Debris:AddItem).'],
  ['python', /\b(?:acak|random|ngacak)\b/i, /\brandom\b/, 'Pengguna minta hasil acak: pakai modul random.'],
  ['python', /\b(?:bola|sphere)\b/i, /sphere/i,
    'Pengguna minta BOLA: buat bola sungguhan (bmesh.ops.create_uvsphere atau bpy.ops.mesh.primitive_uv_sphere_add), bukan kubus.'],
  ['python', /\b(?:melingkar|lingkaran|circle|circular|memutar)\b/i, /math\.(?:cos|sin)|cos\(|sin\(/,
    'Pengguna minta susunan melingkar: hitung posisi dengan math.cos / math.sin.'],
  ['python', /\b(?:coba\s+dulu|mode\s+coba|dry[- ]?run|simulasi|preview|pratinjau)\b/i, /dry|coba|simulasi|preview|pratinjau|jalankan/i,
    'Pengguna minta mode coba dulu: sediakan mode coba (hanya menampilkan rencana) sebagai bawaan, perubahan nyata hanya dengan opsi khusus.'],
];

// Pemeriksaan yang berlaku untuk satu blok kode (sudah tanpa komentar untuk Lua).
function periksaStruktur(bahasa, kode, permintaan, tambah) {
  if (blokBerulang(kode)) tambah(bahasa, 'Kode berisi blok yang sama diulang-ulang (model macet). Tulis ulang tanpa pengulangan: tiap fungsi didefinisikan sekali saja.');
  if (bahasa === 'lua') {
    for (const pesan of seimbangLua(kode)) tambah('lua', pesan);
    const nama = [...kode.matchAll(/^\s*(?:local\s+)?function\s+([\w.:]+)\s*\(/gm)].map((m) => m[1]);
    const ganda = [...new Set(nama.filter((n, i) => nama.indexOf(n) !== i))];
    for (const n of ganda) tambah('lua', `Fungsi "${n}" didefinisikan lebih dari sekali; definisi terakhir menimpa yang sebelumnya.`);
    // Properti milik BasePart dipasang di Model.
    const model = [...kode.matchAll(/local\s+(\w+)\s*=\s*Instance\.new\(\s*["']Model["']\s*\)/g)].map((m) => m[1]);
    for (const v of new Set(model)) {
      if (new RegExp(`\\b${v}\\.(?:Anchored|CanCollide|CanTouch|Size|Position|Color|Material|Transparency)\\s*=`).test(kode)) {
        tambah('lua', `"${v}" adalah Model: Anchored, CanCollide, Size, Position, Color hanya ada di BasePart di dalamnya, bukan di Model.`);
      }
    }
    if (/Instance\.new\(\s*["']BasePart["']\s*\)/.test(kode)) tambah('lua', 'Instance.new("BasePart") tidak bisa dibuat (kelas abstrak); pakai Instance.new("Part") atau "MeshPart".');
    // Variabel yang dibaca di luar lingkupnya (luau.js): penyebab error "attempt to index nil" yang paling sering.
    for (const v of luau.variabelTakDikenal(kode)) {
      tambah('lua', /Service$/.test(v)
        ? `"${v}" dipakai tapi tidak pernah diambil: tambahkan local ${v} = game:GetService("${v}") di bagian atas.`
        : `Variabel "${v}" dipakai tapi tidak dikenal di tempat itu (belum dideklarasikan, dideklarasikan di dalam fungsi lain, atau dideklarasikan di bawah pemakaiannya). Deklarasikan dengan local di bagian atas, sebelum fungsi yang memakainya.`);
    }
    // Metode Roblox dipanggil dengan titik (harus titik dua).
    for (const baris of kode.split('\n')) {
      if (/^\s*(?:local\s+)?function\b/.test(baris)) continue;
      const m = /[\w\])]\.(GetPlayers|GetChildren|GetDescendants|FindFirstChild|FindFirstChildOfClass|FindFirstChildWhichIsA|FindFirstAncestorOfClass|WaitForChild|Destroy|Clone|GetService|TakeDamage|PivotTo|GetPivot|GetAttribute|SetAttribute|GetPlayerFromCharacter|LoadAnimation|IsA|GetAsync|SetAsync|UpdateAsync|Kick|Raycast|AddItem|GetTagged|Disconnect|FireServer|FireClient|FireAllClients|InvokeServer|Connect)\s*\(/.exec(baris);
      if (m) { tambah('lua', `Metode ${m[1]} harus dipanggil dengan titik dua, misal objek:${m[1]}(...), bukan objek.${m[1]}(...).`); break; }
    }
    if (/\b(?:workspace|Workspace|game\.Workspace)\.Touched\b/.test(kode)) {
      tambah('lua', 'Workspace tidak punya event Touched. Touched hanya ada di BasePart: pasang di part yang dimaksud (misal script.Parent.Touched).');
    }
    // Position / CFrame diambil langsung dari Model.
    for (const m of kode.matchAll(/local\s+(\w+)\s*=\s*[^\n]*(?:FindFirstAncestorOfClass\(\s*["']Model["']\s*\)|Instance\.new\(\s*["']Model["']\s*\))/g)) {
      if (new RegExp(`\\b${m[1]}\\.(?:Position|CFrame|Size)\\b`).test(kode)) {
        tambah('lua', `"${m[1]}" adalah Model: tidak punya Position/CFrame/Size. Pakai ${m[1]}:GetPivot().Position, atau Position dari salah satu Part di dalamnya.`);
      }
    }
  }
  if (bahasa === 'python') {
    if (/bpy\.data\.objects\.new\s*\(/.test(kode) && !/\.objects\.link\s*\(/.test(kode)) {
      tambah('python', 'Objek dibuat dengan bpy.data.objects.new(...) tapi tidak pernah di-link ke collection, jadi tidak muncul di scene. Tambahkan bpy.context.collection.objects.link(obj).');
    }
    for (const m of kode.matchAll(/nodes\.new\(\s*(?:type\s*=\s*)?["'](ShaderNode\w+)["']/g)) {
      if (!NODE_SHADER.has(m[1])) tambah('python', `Jenis node "${m[1]}" tidak ada di Blender. Untuk warna berbeda tiap objek, cukup buat satu material per objek dan isi Base Color-nya; untuk gradasi dalam satu material pakai ShaderNodeValToRGB (ColorRamp).`);
    }
    const loop = /^\s*for\s+(\w+)\s+in\s+\1\s*:/m.exec(kode);
    if (loop) tambah('python', `"for ${loop[1]} in ${loop[1]}" menimpa daftarnya sendiri; beri nama lain untuk variabel loop.`);
  }
  for (const [b, rePermintaan, reKode, pesan] of TUNTUTAN) {
    if (b === bahasa && rePermintaan.test(permintaan) && !reKode.test(kode)) tambah(b, pesan);
  }
}

// Pemeriksa dengan alat sungguhan (tidak menjalankan kodenya): sintaks & nama Python lewat alat/cek_python.py,
// sintaks JavaScript lewat vm.Script. opsi.python = jalur python.exe (kalau tidak ada, bagian Python dilewati).
async function periksaAlat(jawaban, opsi = {}) {
  const temuan = [];
  const tambah = (bahasa, pesan) => { if (!temuan.some((t) => t.pesan === pesan)) temuan.push({ bahasa, pesan }); };
  for (const m of String(jawaban || '').matchAll(/```([\w+-]*)[^\n]*\n([\s\S]*?)```/g)) {
    const bahasa = BAHASA[(m[1] || '').toLowerCase()];
    if (bahasa === 'javascript' && !/^\s*(?:import|export)\s/m.test(m[2])) {
      try { new (require('vm').Script)(m[2]); } catch (e) {
        if (e instanceof SyntaxError) tambah('javascript', `Kesalahan sintaks JavaScript: ${e.message}.`);
      }
    }
    if (bahasa === 'python' && opsi.python) {
      try {
        const hasil = await new Promise((selesai) => {
          const { spawn } = require('child_process');
          const p = spawn(opsi.python, ['-I', '-X', 'utf8', require('path').join(__dirname, 'alat', 'cek_python.py')], { windowsHide: true });
          let out = '';
          const batas = setTimeout(() => { p.kill(); selesai('[]'); }, 10000);
          p.stdout.on('data', (d) => { out += d; });
          p.on('error', () => { clearTimeout(batas); selesai('[]'); });
          p.on('close', () => { clearTimeout(batas); selesai(out || '[]'); });
          p.stdin.end(m[2], 'utf8');
        });
        for (const pesan of JSON.parse(hasil)) tambah('python', String(pesan));
      } catch { /* alat tidak tersedia: lewati */ }
    }
  }
  return temuan;
}

// Blok kode terakhir di sebuah jawaban (versi final), tanpa pagar ```.
function kodeTerakhir(jawaban) {
  const blok = [...String(jawaban || '').matchAll(/```[\w+-]*[^\n]*\n([\s\S]*?)(?:```|$)/g)].map((m) => m[1]);
  return blok.length ? blok[blok.length - 1].trim() : '';
}
const rapat = (s) => String(s || '').replace(/--[^\n]*|#[^\n]*|\/\/[^\n]*/g, '').replace(/\s+/g, '');
// Perbaikan yang hanya menyalin script lama (model kecil sering begitu) = tidak ada perbaikan.
const kodeSama = (lama, baru) => rapat(kodeTerakhir(lama)) === rapat(kodeTerakhir(baru));

// Percakapan khusus untuk putaran perbaikan: ringkas dan fokus (bukan melanjutkan percakapan panjang sebelumnya),
// karena model kecil yang diberi riwayat penuh cenderung menyalin jawaban lamanya apa adanya.
function pesanPerbaikan({ permintaan, jawaban, temuan, platform = [], bahasa = '' }) {
  const contoh = resep.cari(platform, permintaan, 1);
  const sistem = [
    'Kamu engineer senior yang MEMPERBAIKI script. Kamu menerima permintaan awal pengguna, script saat ini, dan daftar masalah dari pemeriksa otomatis.',
    'Tulis ulang script itu secara LENGKAP dengan SEMUA masalah di daftar sudah hilang. Aturan:',
    '1. Keluarkan tepat SATU blok kode bertanda bahasa berisi script lengkap yang siap dipakai.',
    '2. Untuk tiap masalah, ubah HANYA bagian kode yang menyebabkannya dan beri komentar "DIUBAH:" di baris itu. Bagian lain yang sudah benar JANGAN diubah, jangan dihapus, dan jangan ditambah fitur baru.',
    '3. Hanya kalau masalahnya berbunyi "Pengguna minta …" (permintaan belum dipenuhi), tambahkan atau rancang ulang bagian itu mengikuti pola di CONTOH. Masalah lain cukup ditambal di tempatnya.',
    '4. Script hasil perbaikan tidak boleh sama persis dengan script lama: setiap masalah di daftar harus benar-benar hilang.',
    '5. Setelah blok kode, tulis "### Yang diubah" berisi 1–4 poin singkat. Jangan menulis ulang Rancangan, Cara pasang, atau Cara menguji.',
    ...platform.map((p) => PEGANGAN[p]).filter(Boolean),
    contoh,
  ].filter(Boolean).join('\n\n');
  const pengguna = [
    'PERMINTAAN AWAL PENGGUNA:\n' + String(permintaan || '').slice(0, 1200),
    'SCRIPT SAAT INI:\n```' + (bahasa || '') + '\n' + kodeTerakhir(jawaban).slice(0, 7000) + '\n```',
    'MASALAH YANG HARUS HILANG:\n' + temuan.map((t, i) => `${i + 1}. ${t.pesan}`).join('\n'),
    'Tulis ulang script lengkapnya sekarang.',
  ].join('\n\n');
  return [{ role: 'system', content: sistem }, { role: 'user', content: pengguna }];
}

const BAHASA = { lua: 'lua', luau: 'lua', python: 'python', py: 'python', ruby: 'ruby', rb: 'ruby', powershell: 'powershell', ps1: 'powershell', ps: 'powershell', pwsh: 'powershell', javascript: 'javascript', js: 'javascript', mjs: 'javascript', node: 'javascript' };

// konteks = pertanyaan pengguna (misal menyebut "ServerScriptService"), dipakai untuk aturan yang bergantung tempat script.
function periksa(jawaban, platform = [], konteks = '') {
  const temuan = [];
  const tambah = (bahasa, pesan) => { if (!temuan.some((t) => t.pesan === pesan)) temuan.push({ bahasa, pesan }); };
  const teksJawaban = String(jawaban || '');
  const semua = `${teksJawaban}\n${konteks}`;
  // Blok terakhir yang tidak ditutup (jawaban terpotong / model macet) tetap diperiksa.
  for (const m of teksJawaban.matchAll(/```([\w+-]*)[^\n]*\n([\s\S]*?)(```|$)/g)) {
    let bahasa = BAHASA[(m[1] || '').toLowerCase()];
    if (!bahasa && platform.includes('roblox')) bahasa = 'lua';
    if (!bahasa) continue;
    if (m[3] === '') tambah(bahasa, 'Jawaban terpotong: blok kode tidak ditutup, jadi scriptnya belum lengkap. Tulis ulang script lengkap yang lebih ringkas.');
    const kode = m[2].replace(/--\[\[[\s\S]*?\]\]|--[^\n]*/g, bahasa === 'lua' ? '' : '$&');
    periksaStruktur(bahasa, kode, konteks, tambah);
    for (const [b, re, pesan] of ATURAN) {
      if (b !== bahasa || !re.test(kode)) continue;
      if (pesan) tambah(b, pesan);
      else if (/Async/.test(re.source)) {
        if (!/pcall\s*\(/.test(kode)) tambah(b, 'Panggilan DataStore (GetAsync/SetAsync/UpdateAsync) harus dibungkus pcall supaya game tidak error saat layanan gagal.');
      } else if (b === 'powershell') {
        if (!/ShouldProcess|Read-Host|-WhatIf|-Confirm/i.test(kode)) tambah(b, 'Script menghapus folder secara rekursif tanpa konfirmasi: tambahkan -WhatIf / -Confirm atau minta konfirmasi dulu.');
      }
    }
    // LocalPlayer di script server: ditandai dengan API yang hanya ada di server di blok kode yang sama,
    // atau pertanyaan/jawaban menyebut ServerScriptService tanpa menyebut LocalScript.
    const apiServer = /DataStoreService|PlayerAdded|PlayerRemoving|BindToClose|OnServerEvent|ServerStorage|ServerScriptService/.test(kode);
    if (bahasa === 'lua' && /LocalPlayer/.test(kode) &&
        (apiServer || (/ServerScriptService|script (?:di )?server|server script/i.test(semua) && !/LocalScript/.test(semua)))) {
      tambah('lua', 'Players.LocalPlayer hanya ada di LocalScript, bukan di Script server.');
    }
    if (bahasa === 'lua') { periksaLuau(kode, tambah); periksaAlurLuau(kode, konteks, tambah); }
    if (bahasa === 'ruby' && /\b(?:add_face|pushpull|add_group|erase!|add_line)\b/.test(kode) && !/start_operation/.test(kode)) {
      tambah('ruby', 'Bungkus perubahan model dengan model.start_operation("…", true) … model.commit_operation supaya bisa di-undo.');
    }
  }
  return temuan;
}

// Pesan untuk putaran perbaikan otomatis: model diminta membetulkan masalah yang ditemukan pemeriksa.
function mintaPerbaikan(temuan) {
  return [
    'Cek otomatis menemukan masalah berikut di kode jawabanmu:',
    ...temuan.map((t) => '- ' + t.pesan),
    'Perbaiki SEMUA masalah itu tanpa mengubah perilaku lain yang diminta. Tulis hanya blok kode lengkap yang sudah diperbaiki (beri komentar "DIUBAH:" di baris yang diubah), lalu 1–3 poin singkat tentang apa yang diubah. Jangan mengulang bagian Cara pasang.',
  ].join('\n');
}

module.exports = {
  platformDari, panduanKode, periksa, periksaAlat, mintaPerbaikan, pesanPerbaikan, kodeTerakhir, kodeSama, macetBerulang,
  PEGANGAN, PANDUAN, PENUTUP,
};
