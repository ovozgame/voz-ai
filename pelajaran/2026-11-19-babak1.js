'use strict';
// PELAJARAN untuk mode Kode Voz.AI — jawaban rujukan yang ditulis "guru" (Claude) setelah menguji Voz.AI (latihan/uji.js).
// Setiap entri = satu contoh script yang benar untuk satu pola tugas. resep.js memuat semua file di folder ini saat server
// dinyalakan, lalu menempelkan contoh yang cocok ke permintaan pengguna. Menambah pelajaran = menambah file/entri di sini.
//   platform: roblox | blender | sketchup | powershell | web | python
//   kata: kata kunci permintaan yang memicu contoh ini        pendek: true = boleh ditempel sebagai contoh kedua

const R = String.raw;

module.exports = [
  {
    platform: 'roblox', bahasa: 'lua',
    judul: 'Senjata jarak dekat (Tool): damage saat diayun, cooldown di server (Script di dalam Tool yang punya Part "Handle")',
    kata: /\b(tool|pedang|sword|senjata|weapon|kapak|axe|pickaxe|beliung|palu|hammer|ayun|swing|pukul|tebas|tebang|melee|activated|equip\w*)\b/i,
    kode: R`local Players = game:GetService("Players")

local KONFIG = { Damage = 20, Jeda = 1, LamaAyun = 0.4 } -- detik

local tool = script.Parent
local handle = tool:WaitForChild("Handle")

local bisaAyun = true   -- cooldown diputuskan server, klien tidak bisa mempercepat
local sedangAyun = false
local sudahKena = {}    -- [humanoid] = true selama satu ayunan

local function pemilik()
	-- Tool yang sedang dipegang berada di dalam Model karakter pemiliknya
	return Players:GetPlayerFromCharacter(tool.Parent)
end

-- Activated terpanggil di server setiap pemilik mengklik saat Tool dipegang
tool.Activated:Connect(function()
	if not bisaAyun or not pemilik() then return end
	bisaAyun = false
	sedangAyun = true
	table.clear(sudahKena)

	task.delay(KONFIG.LamaAyun, function()
		sedangAyun = false
	end)
	task.delay(KONFIG.Jeda, function()
		bisaAyun = true
	end)
end)

-- Damage hanya dihitung selama ayunan berlangsung
handle.Touched:Connect(function(hit)
	if not sedangAyun then return end
	local karakterKorban = hit:FindFirstAncestorOfClass("Model")
	if not karakterKorban or karakterKorban == tool.Parent then return end -- jangan melukai diri sendiri

	local humanoid = karakterKorban:FindFirstChildOfClass("Humanoid")
	if not humanoid or humanoid.Health <= 0 or sudahKena[humanoid] then return end
	if not Players:GetPlayerFromCharacter(karakterKorban) then return end -- hanya pemain lain; hapus baris ini kalau NPC juga boleh kena

	sudahKena[humanoid] = true -- satu korban hanya kena sekali per ayunan
	humanoid:TakeDamage(KONFIG.Damage)
end)

tool.Unequipped:Connect(function()
	sedangAyun = false
end)`,
  },
  {
    platform: 'roblox', bahasa: 'lua',
    judul: 'NPC yang mengejar pemain terdekat dan memberi damage saat menyentuh (Script di dalam Model NPC yang punya Humanoid + HumanoidRootPart)',
    kata: /\b(zombie|musuh|enemy|monster|mob|kejar|ngejar|mengejar|chase|ikut\w*|ngikut\w*|follow|terdekat|nearest|moveto|pathfind\w*)\b/i,
    kode: R`local Players = game:GetService("Players")

local KONFIG = { Damage = 10, JedaDamage = 1, JarakLihat = 80, JedaCari = 0.3 }

local npc = script.Parent
local humanoid = npc:WaitForChild("Humanoid")
local akar = npc:WaitForChild("HumanoidRootPart")

local jedaPemain = {} -- [player] = true selama masih dalam jeda damage

-- HumanoidRootPart pemain hidup yang paling dekat dalam JarakLihat, atau nil
local function sasaranTerdekat()
	local terdekat, jarakTerdekat = nil, KONFIG.JarakLihat
	for _, player in Players:GetPlayers() do
		local karakter = player.Character
		local akarPemain = karakter and karakter:FindFirstChild("HumanoidRootPart")
		local humPemain = karakter and karakter:FindFirstChildOfClass("Humanoid")
		if akarPemain and humPemain and humPemain.Health > 0 then
			local jarak = (akarPemain.Position - akar.Position).Magnitude
			if jarak < jarakTerdekat then
				terdekat, jarakTerdekat = akarPemain, jarak
			end
		end
	end
	return terdekat
end

-- Damage saat menyentuh, dengan jeda per pemain supaya tidak kena tiap frame
local function saatTersentuh(hit)
	if humanoid.Health <= 0 then return end
	local karakter = hit.Parent
	local player = karakter and Players:GetPlayerFromCharacter(karakter)
	if not player or jedaPemain[player] then return end
	local humPemain = karakter:FindFirstChildOfClass("Humanoid")
	if not humPemain or humPemain.Health <= 0 then return end

	jedaPemain[player] = true
	humPemain:TakeDamage(KONFIG.Damage)
	task.delay(KONFIG.JedaDamage, function()
		jedaPemain[player] = nil
	end)
end

for _, bagian in npc:GetDescendants() do
	if bagian:IsA("BasePart") then
		bagian.Touched:Connect(saatTersentuh)
	end
end

Players.PlayerRemoving:Connect(function(player)
	jedaPemain[player] = nil
end)

-- Loop utama: berhenti sendiri saat NPC mati. Untuk peta berdinding, ganti MoveTo dengan PathfindingService.
while humanoid.Health > 0 do
	local sasaran = sasaranTerdekat()
	if sasaran then
		humanoid:MoveTo(sasaran.Position)
	end
	task.wait(KONFIG.JedaCari)
end`,
  },
  {
    platform: 'python', bahasa: 'python',
    judul: 'Operasi file massal dengan MODE COBA sebagai bawaan (ganti nama berurutan, aman dari tabrakan nama)',
    kata: /\b(rename|ganti\s+nama|pindah\w*|move|salin|copy|hapus|delete|file|berkas|folder|massal|batch|ekstensi|rapikan|sortir|organi[sz]e|coba\s+dulu|dry[- ]?run)\b/i,
    kode: R`"""Mengganti nama semua file .jpg di sebuah folder menjadi foto_001.jpg, foto_002.jpg, ...

Bawaan: MODE COBA (hanya menampilkan rencana). Tambahkan --jalankan untuk benar-benar mengubah file.
"""
from __future__ import annotations

import argparse
import sys
import uuid
from pathlib import Path

EKSTENSI = {".jpg", ".jpeg"}


def buat_rencana(folder: Path, awalan: str) -> list[tuple[Path, Path]]:
    """Pasangan (nama lama, nama baru), diurutkan supaya hasilnya selalu sama."""
    berkas = sorted(p for p in folder.iterdir() if p.is_file() and p.suffix.lower() in EKSTENSI)
    lebar = max(3, len(str(len(berkas))))
    return [(lama, folder / f"{awalan}_{nomor:0{lebar}d}.jpg") for nomor, lama in enumerate(berkas, start=1)]


def jalankan(rencana: list[tuple[Path, Path]]) -> None:
    # Dua tahap supaya tidak menimpa file yang namanya sudah dipakai file lain di daftar:
    # 1) semua ke nama sementara yang unik, 2) dari nama sementara ke nama akhir.
    sementara = []
    for lama, baru in rencana:
        tmp = lama.with_name(f".tmp_{uuid.uuid4().hex}{lama.suffix}")
        lama.rename(tmp)
        sementara.append((tmp, baru))
    for tmp, baru in sementara:
        tmp.rename(baru)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path, help="folder berisi file .jpg")
    parser.add_argument("--awalan", default="foto")
    parser.add_argument("--jalankan", action="store_true", help="benar-benar mengubah file (tanpa ini hanya mode coba)")
    args = parser.parse_args(argv)

    if not args.folder.is_dir():
        print(f"Folder tidak ditemukan: {args.folder}", file=sys.stderr)
        return 2

    rencana = buat_rencana(args.folder, args.awalan)
    if not rencana:
        print("Tidak ada file .jpg di folder itu.")
        return 0

    for lama, baru in rencana:
        print(f"{lama.name}  ->  {baru.name}")

    if not args.jalankan:
        print(f"\nMODE COBA: {len(rencana)} file BELUM diubah. Jalankan lagi dengan --jalankan.")
        return 0

    try:
        jalankan(rencana)
    except OSError as galat:
        print(f"Gagal mengganti nama: {galat}", file=sys.stderr)
        return 1
    print(f"\nSelesai: {len(rencana)} file diganti namanya.")
    return 0


if __name__ == "__main__":
    sys.exit(main())`,
  },
];
