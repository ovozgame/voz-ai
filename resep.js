'use strict';
// Voz.AI — pustaka RESEP: contoh script kelas produksi yang sudah benar, per platform.
// Ini cara "melatih" model lokal tanpa fine-tuning: resep yang cocok dengan permintaan ditempel ke prompt sebagai
// teladan (struktur, penanganan gagal, pola API). Model 4–9B jauh lebih rapi kalau melihat contoh yang benar.
//   cari(platform, teks, maks) → teks resep yang paling cocok (sudah diformat untuk prompt), atau ''.
// Menambah resep: tambahkan entri { platform, kata, judul, bahasa, kode } di bawah. kata = regex kata kunci permintaan.

const R = String.raw;

const RESEP = [
  // ------------------------------------------------------------------ ROBLOX
  {
    platform: 'roblox', judul: 'Pintu geser dengan ProximityPrompt + Tween (Script di dalam Part pintu, Anchored)', bahasa: 'lua',
    kata: /\b(pintu|door|gerbang|gate|buka|tutup|open|proximity\s*prompt|tween|geser|lift|elevator)\b/i,
    kode: R`local TweenService = game:GetService("TweenService")

-- Konfigurasi di satu tempat
local KONFIG = {
	DurasiGerak = 0.6,              -- detik animasi buka/tutup
	LamaTerbuka = 3,                -- detik sebelum menutup lagi
	Geser = Vector3.new(0, 0, 6),   -- arah & jarak geser (stud)
}

local pintu = script.Parent
assert(pintu:IsA("BasePart"), "Script ini harus ditaruh di dalam Part pintu")
pintu.Anchored = true

local cfTutup = pintu.CFrame
local cfBuka = cfTutup * CFrame.new(KONFIG.Geser)
local info = TweenInfo.new(KONFIG.DurasiGerak, Enum.EasingStyle.Quad, Enum.EasingDirection.Out)
local sibuk = false -- debounce

local prompt = Instance.new("ProximityPrompt")
prompt.ActionText = "Buka"
prompt.ObjectText = "Pintu"
prompt.MaxActivationDistance = 10
prompt.Parent = pintu

local function gerakKe(tujuan)
	local tween = TweenService:Create(pintu, info, { CFrame = tujuan })
	tween:Play()
	tween.Completed:Wait()
end

prompt.Triggered:Connect(function(_player)
	if sibuk then return end
	sibuk = true
	prompt.Enabled = false
	gerakKe(cfBuka)
	task.wait(KONFIG.LamaTerbuka)
	gerakKe(cfTutup)
	prompt.Enabled = true
	sibuk = false
end)`,
  },
  {
    platform: 'roblox', judul: 'leaderstats + simpan/muat DataStore yang aman (Script di ServerScriptService)', bahasa: 'lua',
    kata: /\b(leaderstats?|leaderboard|koin|coin|uang|cash|money|skor|score|poin|point|level|xp|data\s*store|datastore|simpan|save|tersimpan|muat|load)\b/i,
    kode: R`local Players = game:GetService("Players")
local DataStoreService = game:GetService("DataStoreService")

local KONFIG = { NamaStore = "DataPemain_v1", KoinAwal = 0, JedaAutosave = 120 }
local store = DataStoreService:GetDataStore(KONFIG.NamaStore)

local function kunciData(player)
	return "Player_" .. player.UserId -- kunci harus string
end

local function muat(player)
	local leaderstats = Instance.new("Folder")
	leaderstats.Name = "leaderstats"
	leaderstats.Parent = player

	local koin = Instance.new("IntValue")
	koin.Name = "Koin"
	koin.Value = KONFIG.KoinAwal
	koin.Parent = leaderstats

	local ok, data = pcall(function()
		return store:GetAsync(kunciData(player))
	end)
	if ok then
		koin.Value = (data and data.Koin) or KONFIG.KoinAwal
		player:SetAttribute("DataSiap", true) -- hanya data yang berhasil dimuat yang boleh disimpan lagi
	else
		warn("Gagal memuat data " .. player.Name .. ": " .. tostring(data))
	end
end

local function simpan(player)
	if not player:GetAttribute("DataSiap") then return end -- jangan menimpa data lama dengan nilai awal
	local leaderstats = player:FindFirstChild("leaderstats")
	local koin = leaderstats and leaderstats:FindFirstChild("Koin")
	if not koin then return end
	local ok, err = pcall(function()
		store:SetAsync(kunciData(player), { Koin = koin.Value })
	end)
	if not ok then warn("Gagal menyimpan data " .. player.Name .. ": " .. tostring(err)) end
end

Players.PlayerAdded:Connect(muat)
Players.PlayerRemoving:Connect(simpan)
for _, player in Players:GetPlayers() do task.spawn(muat, player) end -- pemain yang masuk sebelum script jalan

game:BindToClose(function()
	for _, player in Players:GetPlayers() do simpan(player) end
end)

task.spawn(function() -- autosave berkala
	while true do
		task.wait(KONFIG.JedaAutosave)
		for _, player in Players:GetPlayers() do simpan(player) end
	end
end)`,
  },
  {
    platform: 'roblox', judul: 'RemoteEvent yang divalidasi server: beli item (Script di ServerScriptService)', bahasa: 'lua',
    kata: /\b(remote\s*event|remoteevent|fireserver|onserverevent|toko|shop|beli|buy|purchase|harga|price|klien|client|server|anti\s*cheat|exploit|validasi)\b/i,
    kode: R`local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local ServerStorage = game:GetService("ServerStorage")

-- Harga HANYA ada di server: klien cukup mengirim nama item
local HARGA = { Pedang = 100, Perisai = 150 }
local JEDA = 1 -- detik antar permintaan per pemain

local remote = ReplicatedStorage:FindFirstChild("BeliItem")
if not remote then
	remote = Instance.new("RemoteEvent")
	remote.Name = "BeliItem"
	remote.Parent = ReplicatedStorage
end

local terakhirMinta = {} -- [player] = waktu permintaan terakhir

remote.OnServerEvent:Connect(function(player, namaItem)
	-- 1) Jangan percaya kiriman klien: cek tipe dan isinya
	if typeof(namaItem) ~= "string" then return end
	local harga = HARGA[namaItem]
	if not harga then return end

	-- 2) Batasi spam
	local kini = os.clock()
	if terakhirMinta[player] and kini - terakhirMinta[player] < JEDA then return end
	terakhirMinta[player] = kini

	-- 3) Cek dan kurangi koin di server
	local leaderstats = player:FindFirstChild("leaderstats")
	local koin = leaderstats and leaderstats:FindFirstChild("Koin")
	if not koin or koin.Value < harga then return end

	local templat = ServerStorage:FindFirstChild(namaItem)
	local ransel = player:FindFirstChildOfClass("Backpack")
	if not templat or not ransel then return end

	koin.Value -= harga
	templat:Clone().Parent = ransel
end)

Players.PlayerRemoving:Connect(function(player)
	terakhirMinta[player] = nil -- bersihkan supaya tidak bocor memori
end)`,
  },
  {
    platform: 'roblox', judul: 'Part yang memberi damage / membunuh dengan jeda per pemain (Script di dalam Part)', bahasa: 'lua',
    kata: /\b(damage|kill\s*brick|killbrick|lava|duri|spike|bunuh|mati|darah|health|sentuh|touched|touch|trap|jebakan|racun)\b/i,
    kode: R`local Players = game:GetService("Players")

local KONFIG = { Damage = 25, Jeda = 1 } -- Damage 100 atau lebih = langsung mati

local part = script.Parent
assert(part:IsA("BasePart"), "Script ini harus ditaruh di dalam Part")

local jedaPemain = {} -- [player] = true selama masih dalam jeda

part.Touched:Connect(function(hit)
	local karakter = hit.Parent
	local player = karakter and Players:GetPlayerFromCharacter(karakter)
	if not player or jedaPemain[player] then return end

	local humanoid = karakter:FindFirstChildOfClass("Humanoid")
	if not humanoid or humanoid.Health <= 0 then return end

	jedaPemain[player] = true
	humanoid:TakeDamage(KONFIG.Damage)
	task.delay(KONFIG.Jeda, function()
		jedaPemain[player] = nil
	end)
end)

Players.PlayerRemoving:Connect(function(player)
	jedaPemain[player] = nil
end)`,
  },
  {
    platform: 'roblox', judul: 'Tombol GUI di klien yang meminta aksi ke server (LocalScript di dalam TextButton)', bahasa: 'lua',
    kata: /\b(gui|screengui|tombol|button|textbutton|imagebutton|klik|click|menu|ui|hud|frame|textlabel|localscript)\b/i,
    kode: R`-- LocalScript: taruh di dalam TextButton (di dalam ScreenGui di StarterGui)
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local tombol = script.Parent
local remote = ReplicatedStorage:WaitForChild("BeliItem") -- RemoteEvent dibuat oleh script server

local NAMA_ITEM = "Pedang"
local JEDA = 1
local sibuk = false

tombol.MouseButton1Click:Connect(function()
	if sibuk then return end
	sibuk = true
	local teksAwal = tombol.Text
	tombol.Text = "Memproses..."
	remote:FireServer(NAMA_ITEM) -- hanya nama item; harga & koin dicek server
	task.wait(JEDA)
	tombol.Text = teksAwal
	sibuk = false
end)`,
  },
  {
    platform: 'roblox', judul: 'Checkpoint obby: tahap dicatat di leaderstats dan respawn di checkpoint terakhir (Script di ServerScriptService)', bahasa: 'lua',
    kata: /\b(checkpoint|obby|stage|tahap|respawn|spawn|spawnlocation)\b/i,
    kode: R`local Players = game:GetService("Players")

-- Siapkan Folder "Checkpoints" di Workspace berisi Part bernama angka: "1", "2", "3", ...
local folder = workspace:WaitForChild("Checkpoints")

local function pasangLeaderstats(player)
	local leaderstats = Instance.new("Folder")
	leaderstats.Name = "leaderstats"
	leaderstats.Parent = player

	local tahap = Instance.new("IntValue")
	tahap.Name = "Tahap"
	tahap.Value = 1
	tahap.Parent = leaderstats

	player.CharacterAdded:Connect(function(karakter)
		local titik = folder:FindFirstChild(tostring(tahap.Value))
		if not titik then return end
		local akar = karakter:WaitForChild("HumanoidRootPart", 5)
		if akar then
			task.wait() -- tunggu karakter selesai ditempatkan
			karakter:PivotTo(titik.CFrame + Vector3.new(0, 4, 0))
		end
	end)
end

for _, titik in folder:GetChildren() do
	local nomor = tonumber(titik.Name)
	if nomor and titik:IsA("BasePart") then
		titik.Touched:Connect(function(hit)
			local player = Players:GetPlayerFromCharacter(hit.Parent)
			local leaderstats = player and player:FindFirstChild("leaderstats")
			local tahap = leaderstats and leaderstats:FindFirstChild("Tahap")
			-- hanya boleh maju satu tahap, tidak bisa melompati checkpoint
			if tahap and nomor == tahap.Value + 1 then
				tahap.Value = nomor
			end
		end)
	end
end

Players.PlayerAdded:Connect(pasangLeaderstats)
for _, player in Players:GetPlayers() do task.spawn(pasangLeaderstats, player) end`,
  },
  {
    platform: 'roblox', judul: 'Hadiah berkala: semua pemain dapat koin tiap N detik (potongan untuk Script server yang sudah punya leaderstats)', bahasa: 'lua',
    pendek: true,
    kecuali: /\b(?:sekali|cuma|hanya|maksimal|maks|cooldown|jeda|delay)\b/i,
    kata: /\b(?:tiap|setiap|per|every|each)\s+\d+\s*(?:detik|menit|jam|dtk|mnt|second|sec|minute|min|hour)s?\b|\b(?:berkala|periodik|otomatis\s+(?:dapat|nambah|bertambah)|idle|afk|pasif|passive|time\s*reward|playtime|waktu\s+bermain|per\s+detik|per\s+menit)\b/i,
    kode: R`local Players = game:GetService("Players")

local HADIAH = { Jeda = 10, Jumlah = 5 } -- tiap 10 detik, +5 koin

-- SATU loop di server untuk semua pemain (bukan satu loop per pemain), berjalan terus selama server hidup
task.spawn(function()
	while true do
		task.wait(HADIAH.Jeda)
		for _, player in Players:GetPlayers() do
			local leaderstats = player:FindFirstChild("leaderstats")
			local koin = leaderstats and leaderstats:FindFirstChild("Koin")
			if koin then
				koin.Value += HADIAH.Jumlah -- nilai ditambah DI DALAM loop, jadi berulang
			end
		end
	end
end)
-- Jangan menyimpan ke DataStore di loop ini: simpan saat PlayerRemoving, BindToClose, dan autosave tiap beberapa menit.`,
  },
  // ------------------------------------------------------------------ BLENDER
  {
    platform: 'blender', judul: 'Membuat objek mesh + material + animasi keyframe lewat data API (jalankan di tab Scripting)', bahasa: 'python',
    kata: /\b(objek|object|mesh|material|animasi|animation|keyframe|putar|rotate|berputar|duplikat|array)\b/i,
    kode: R`import math
import bpy

KONFIG = {
    "nama": "KubusMerah",
    "ukuran": 2.0,                      # meter
    "lokasi": (0.0, 0.0, 1.0),
    "warna": (0.8, 0.1, 0.1, 1.0),      # RGBA 0-1
    "frame_awal": 1,
    "frame_akhir": 60,
}


def buat_material(nama, warna):
    """Material Principled BSDF; dipakai ulang kalau namanya sudah ada."""
    mat = bpy.data.materials.get(nama) or bpy.data.materials.new(nama)
    mat.use_nodes = True
    bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        raise RuntimeError("Node Principled BSDF tidak ditemukan di material " + nama)
    bsdf.inputs["Base Color"].default_value = warna
    return mat


def buat_kubus(nama, ukuran, lokasi):
    """Kubus dari data mesh (tanpa bpy.ops, jadi tidak bergantung konteks)."""
    s = ukuran / 2
    verts = [(-s, -s, -s), (s, -s, -s), (s, s, -s), (-s, s, -s),
             (-s, -s, s), (s, -s, s), (s, s, s), (-s, s, s)]
    faces = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    mesh = bpy.data.meshes.new(nama)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(nama, mesh)
    obj.location = lokasi
    bpy.context.collection.objects.link(obj)
    return obj


def main():
    obj = buat_kubus(KONFIG["nama"], KONFIG["ukuran"], KONFIG["lokasi"])
    obj.data.materials.append(buat_material(KONFIG["nama"] + "_Mat", KONFIG["warna"]))

    # Animasi: satu putaran penuh di sumbu Z
    obj.rotation_euler = (0.0, 0.0, 0.0)
    obj.keyframe_insert(data_path="rotation_euler", frame=KONFIG["frame_awal"])
    obj.rotation_euler = (0.0, 0.0, math.radians(360))
    obj.keyframe_insert(data_path="rotation_euler", frame=KONFIG["frame_akhir"])
    print("Selesai membuat", obj.name)


if __name__ == "__main__":
    main()`,
  },
  {
    platform: 'blender', judul: 'Kerangka add-on: Operator + Panel di sidebar (simpan sebagai .py, pasang lewat Preferences > Add-ons)', bahasa: 'python',
    kata: /\b(add-?on|addon|plugin|panel|operator|tombol|button|sidebar|n[- ]panel|menu|rename|ganti\s+nama|batch|ekspor|export|register)\b/i,
    kode: R`bl_info = {
    "name": "Rename Massal",
    "author": "Voz.AI",
    "version": (1, 0, 0),
    "blender": (4, 0, 0),
    "location": "View3D > Sidebar > Rename",
    "description": "Memberi nama berurutan ke objek yang dipilih",
    "category": "Object",
}

import bpy


class OBJECT_OT_rename_massal(bpy.types.Operator):
    """Ganti nama semua objek terpilih menjadi Awalan_001, Awalan_002, ..."""
    bl_idname = "object.rename_massal"
    bl_label = "Rename Massal"
    bl_options = {"REGISTER", "UNDO"}

    awalan: bpy.props.StringProperty(name="Awalan", default="Objek")

    @classmethod
    def poll(cls, context):
        return bool(context.selected_objects)

    def execute(self, context):
        awalan = self.awalan.strip()
        if not awalan:
            self.report({"ERROR"}, "Awalan tidak boleh kosong")
            return {"CANCELLED"}
        terpilih = sorted(context.selected_objects, key=lambda o: o.name)
        for nomor, obj in enumerate(terpilih, start=1):
            obj.name = f"{awalan}_{nomor:03d}"
        self.report({"INFO"}, f"{len(terpilih)} objek diganti namanya")
        return {"FINISHED"}


class VIEW3D_PT_rename_massal(bpy.types.Panel):
    bl_label = "Rename Massal"
    bl_idname = "VIEW3D_PT_rename_massal"
    bl_space_type = "VIEW_3D"
    bl_region_type = "UI"
    bl_category = "Rename"

    def draw(self, context):
        self.layout.operator(OBJECT_OT_rename_massal.bl_idname)


KELAS = (OBJECT_OT_rename_massal, VIEW3D_PT_rename_massal)


def register():
    for kelas in KELAS:
        bpy.utils.register_class(kelas)


def unregister():
    for kelas in reversed(KELAS):
        bpy.utils.unregister_class(kelas)


if __name__ == "__main__":
    register()`,
  },
  // ------------------------------------------------------------------ SKETCHUP
  {
    platform: 'sketchup', judul: 'Membuat balok dalam grup dengan satu langkah undo (jalankan di Ruby Console)', bahasa: 'ruby',
    kata: /./,
    kode: R`# Membuat balok (panjang x lebar x tinggi) sebagai grup bermaterial, bisa di-undo sekali
def buat_balok(panjang, lebar, tinggi, nama: "Balok", warna: [200, 160, 110])
  model = Sketchup.active_model
  raise ArgumentError, "Ukuran harus lebih dari 0" unless [panjang, lebar, tinggi].all? { |u| u > 0 }

  model.start_operation("Buat #{nama}", true)
  begin
    grup = model.active_entities.add_group
    grup.name = nama
    titik = [
      Geom::Point3d.new(0, 0, 0),
      Geom::Point3d.new(panjang, 0, 0),
      Geom::Point3d.new(panjang, lebar, 0),
      Geom::Point3d.new(0, lebar, 0)
    ]
    alas = grup.entities.add_face(titik)
    alas.reverse! if alas.normal.z < 0   # pastikan menghadap ke atas sebelum ditarik
    alas.pushpull(tinggi)

    bahan = model.materials[nama] || model.materials.add(nama)
    bahan.color = Sketchup::Color.new(*warna)
    grup.material = bahan

    model.commit_operation
    grup
  rescue StandardError => e
    model.abort_operation
    UI.messagebox("Gagal membuat #{nama}: #{e.message}")
    nil
  end
end

# Satuan internal SketchUp inci: pakai .mm / .cm / .m
buat_balok(1200.mm, 600.mm, 750.mm, nama: "Meja")`,
  },
  // ------------------------------------------------------------------ POWERSHELL
  {
    platform: 'powershell', judul: 'Script dengan parameter, validasi, konfirmasi, dan penanganan gagal (cadangkan folder ke ZIP bertanggal)', bahasa: 'powershell',
    kata: /./,
    kode: R`[CmdletBinding(SupportsShouldProcess = $true)]
param(
    [Parameter(Mandatory = $true)]
    [ValidateScript({ Test-Path $_ -PathType Container })]
    [string]$Sumber,

    [Parameter(Mandatory = $true)]
    [string]$Tujuan,

    [ValidateRange(1, 365)]
    [int]$SimpanHari = 14
)

$ErrorActionPreference = 'Stop'

try {
    if (-not (Test-Path $Tujuan)) {
        New-Item -ItemType Directory -Path $Tujuan | Out-Null
    }

    $nama = '{0}_{1:yyyy-MM-dd_HHmm}.zip' -f (Split-Path $Sumber -Leaf), (Get-Date)
    $arsip = Join-Path $Tujuan $nama

    if ($PSCmdlet.ShouldProcess($Sumber, "Cadangkan ke $arsip")) {
        Compress-Archive -Path (Join-Path $Sumber '*') -DestinationPath $arsip -CompressionLevel Optimal
        Write-Host "Cadangan dibuat: $arsip"
    }

    # Hapus cadangan lama (jalankan dengan -WhatIf untuk melihat dulu apa yang akan dihapus)
    $batas = (Get-Date).AddDays(-$SimpanHari)
    Get-ChildItem -Path $Tujuan -Filter '*.zip' |
        Where-Object { $_.LastWriteTime -lt $batas } |
        ForEach-Object {
            if ($PSCmdlet.ShouldProcess($_.FullName, 'Hapus cadangan lama')) {
                Remove-Item -LiteralPath $_.FullName
            }
        }
}
catch {
    Write-Error "Cadangan gagal: $($_.Exception.Message)"
    exit 1
}`,
  },
  // ------------------------------------------------------------------ JAVASCRIPT / NODE
  {
    platform: 'web', judul: 'Node.js (CommonJS): ambil data JSON dengan batas waktu, coba ulang, dan validasi', bahasa: 'javascript',
    kata: /\b(fetch|api|http|request|json|unduh|download|ambil\s+data|scrap\w*|retry|coba\s+ulang|timeout|node)\b/i,
    kode: R`'use strict';
const fs = require('node:fs/promises');

const KONFIG = { url: 'https://api.example.com/data', percobaan: 3, batasWaktuMs: 8000, keluaran: 'data.json' };

const tunggu = (ms) => new Promise((selesai) => setTimeout(selesai, ms));

async function ambilJson(url, { percobaan, batasWaktuMs }) {
  let galatTerakhir;
  for (let ke = 1; ke <= percobaan; ke++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(batasWaktuMs) });
      if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + res.statusText);
      return await res.json();
    } catch (galat) {
      galatTerakhir = galat;
      console.warn('Percobaan ' + ke + ' gagal: ' + galat.message);
      if (ke < percobaan) await tunggu(500 * 2 ** (ke - 1)); // jeda makin lama: 0,5 dtk, 1 dtk, 2 dtk
    }
  }
  throw new Error('Gagal mengambil ' + url + ' setelah ' + percobaan + ' percobaan: ' + galatTerakhir.message);
}

async function main() {
  const data = await ambilJson(KONFIG.url, KONFIG);
  if (data === null || typeof data !== 'object') throw new Error('Bentuk data tidak sesuai harapan');
  await fs.writeFile(KONFIG.keluaran, JSON.stringify(data, null, 2), 'utf8');
  console.log('Tersimpan di ' + KONFIG.keluaran);
}

main().catch((galat) => {
  console.error(galat.message);
  process.exitCode = 1;
});`,
  },
  {
    platform: 'web', judul: 'Halaman web: tangani form dengan aman (validasi, textContent, tanpa innerHTML)', bahasa: 'javascript',
    kata: /\b(html|css|dom|form|formulir|input|tombol|button|halaman|web|website|browser|event|klik|click|validasi|todo|kalkulator)\b/i,
    kode: R`// Taruh <script src="app.js" defer></script> di <head>, jadi DOM sudah siap saat script jalan
const form = document.querySelector('#form-tugas');
const input = document.querySelector('#input-tugas');
const daftar = document.querySelector('#daftar-tugas');
const pesan = document.querySelector('#pesan');

const BATAS_PANJANG = 80;

function tampilkanPesan(teks) {
  pesan.textContent = teks; // textContent: teks dari pengguna tidak dijalankan sebagai HTML
}

function tambahTugas(teks) {
  const butir = document.createElement('li');
  butir.textContent = teks;

  const hapus = document.createElement('button');
  hapus.type = 'button';
  hapus.textContent = 'Hapus';
  hapus.addEventListener('click', () => butir.remove());

  butir.append(' ', hapus);
  daftar.append(butir);
}

form.addEventListener('submit', (acara) => {
  acara.preventDefault();
  const teks = input.value.trim();
  if (!teks) return tampilkanPesan('Tugas tidak boleh kosong.');
  if (teks.length > BATAS_PANJANG) return tampilkanPesan('Maksimal ' + BATAS_PANJANG + ' karakter.');
  tambahTugas(teks);
  tampilkanPesan('');
  form.reset();
  input.focus();
});`,
  },
  // ------------------------------------------------------------------ PYTHON
  {
    platform: 'python', judul: 'Program baris perintah: argparse + pathlib + logging + kode keluar yang benar', bahasa: 'python',
    kata: /./,
    kode: R`"""Menghitung jumlah baris tiap file teks di sebuah folder dan menyimpannya ke CSV."""
from __future__ import annotations

import argparse
import csv
import logging
import sys
from pathlib import Path

log = logging.getLogger("hitung_baris")


def hitung_baris(berkas: Path) -> int:
    with berkas.open("r", encoding="utf-8", errors="replace") as f:
        return sum(1 for _ in f)


def kumpulkan(folder: Path, pola: str) -> list[tuple[str, int]]:
    hasil = []
    for berkas in sorted(folder.rglob(pola)):
        if not berkas.is_file():
            continue
        try:
            hasil.append((str(berkas.relative_to(folder)), hitung_baris(berkas)))
        except OSError as galat:  # satu file gagal tidak menghentikan semuanya
            log.warning("Lewati %s: %s", berkas, galat)
    return hasil


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path, help="folder yang diperiksa")
    parser.add_argument("--pola", default="*.txt", help="pola nama file (bawaan: *.txt)")
    parser.add_argument("--keluaran", type=Path, default=Path("hasil.csv"))
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")

    if not args.folder.is_dir():
        log.error("Folder tidak ditemukan: %s", args.folder)
        return 2

    hasil = kumpulkan(args.folder, args.pola)
    with args.keluaran.open("w", newline="", encoding="utf-8") as f:
        penulis = csv.writer(f)
        penulis.writerow(["file", "baris"])
        penulis.writerows(hasil)
    log.info("%d file dicatat di %s", len(hasil), args.keluaran)
    return 0


if __name__ == "__main__":
    sys.exit(main())`,
  },
];

// PELAJARAN: contoh tambahan dari folder pelajaran/ (semua file .js yang namanya tidak diawali "chat-").
// Ditulis guru setelah menguji Voz.AI; menambah file di sana = menambah pelajaran (berlaku setelah server dinyalakan ulang).
(function muatPelajaran() {
  const fs = require('fs');
  const path = require('path');
  const dir = path.join(__dirname, 'pelajaran');
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => /\.js$/i.test(f) && !/^chat-/i.test(f)).sort(); } catch { return; }
  for (const f of files) {
    try {
      for (const r of require(path.join(dir, f)) || []) {
        if (r && r.platform && r.kode && r.kata instanceof RegExp && r.judul && r.bahasa) RESEP.push({ ...r, pelajaran: f });
      }
    } catch (e) { console.warn(`Pelajaran script ${f} dilewati: ${e.message}`); }
  }
})();

// Resep yang paling cocok dengan permintaan: platform harus sama, lalu diurutkan dari jumlah kata kunci yang kena.
function cari(platform = [], teks = '', maks = 1) {
  const t = String(teks || '');
  const kandidat = RESEP.filter((r) => platform.includes(r.platform) && !(r.kecuali && r.kecuali.test(t))).map((r) => {
    const sumber = r.kata.source;
    // Yang dihitung kata kunci yang BERBEDA (satu kata diulang tiga kali tetap satu), plus sedikit bonus untuk pelajaran.
    const kena = sumber === '.' ? 0.5 : new Set((t.match(new RegExp(sumber, 'gi')) || []).map((x) => x.toLowerCase())).size + (r.pelajaran ? 0.5 : 0);
    return { r, kena };
  }).filter((x) => x.kena > 0).sort((a, b) => b.kena - a.kena);
  // Resep utama (terbanyak cocok) + paling banyak satu resep PENDEK lain yang juga cocok (misal "hadiah berkala").
  const utama = kandidat.filter((x) => !x.r.pendek).slice(0, 1);
  const tambahan = kandidat.filter((x) => x.r.pendek).slice(0, Math.max(0, maks - utama.length));
  kandidat.length = 0;
  kandidat.push(...utama, ...tambahan);
  if (!kandidat.length) return '';
  return [
    'CONTOH SCRIPT YANG BENAR (teladan struktur, penanganan gagal, dan pola API; sesuaikan dengan permintaan pengguna, jangan disalin mentah bila tidak cocok):',
    ...kandidat.map(({ r }) => `Contoh: ${r.judul}\n\`\`\`${r.bahasa}\n${r.kode}\n\`\`\``),
  ].join('\n\n');
}

module.exports = { cari, RESEP };
