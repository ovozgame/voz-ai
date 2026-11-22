'use strict';
// KURIKULUM ROBLOX — pola yang sering dipakai game tycoon / RPG santai (memancing, mencuri-slime, obby).
// Ditulis guru (Claude) setelah uji babak 3: untuk tugas yang polanya belum pernah dilihat, model lokal menulis script
// yang rapi tapi error (variabel di luar lingkup, event yang tidak ada, sasaran yang salah). Tiap entri = satu pola utuh.
// Bentuk entri sama dengan resep.js. Semua contoh di sini lolos pemeriksa kode.js (termasuk luau.js).

const R = String.raw;

module.exports = [
  {
    platform: 'roblox', bahasa: 'lua',
    judul: 'Alat (Tool) untuk memukul OBJEK ber-HP, bukan pemain: kapak menebang pohon, beliung menambang batu (Script di dalam Tool ber-"Handle")',
    kata: /\b(kapak|axe|pickaxe|beliung|sekop|shovel|tebang\w*|nebang|menebang|tambang|nambang|menambang|mining|pohon|tree|batu|rock|ore|bijih|kayu|panen|gali|menggali)\b/i,
    kode: R`local Players = game:GetService("Players")
local CollectionService = game:GetService("CollectionService")

local KONFIG = {
	Damage = 25,      -- HP sasaran berkurang tiap ayunan yang kena
	Jeda = 0.5,       -- cooldown ayunan (detik), diputuskan server
	LamaAyun = 0.3,   -- lama ayunan dianggap aktif (detik)
	HpAwal = 100,     -- HP sasaran kalau atribut "HP" belum ada
	Tag = "Pohon",    -- beri tag ini (atau nama "Pohon") pada Model / Part sasaran di Workspace
}

local tool = script.Parent
local handle = tool:WaitForChild("Handle")

local bisaAyun = true
local sedangAyun = false
local sudahKena = {} -- [sasaran] = true selama satu ayunan

-- Naik dari part yang tersentuh sampai ketemu objek bertag / bernama sasaran (bisa Model, bisa Part)
local function cariSasaran(part)
	local objek = part
	while objek and objek ~= workspace do
		if CollectionService:HasTag(objek, KONFIG.Tag) or objek.Name == KONFIG.Tag then
			return objek
		end
		objek = objek.Parent
	end
	return nil
end

tool.Activated:Connect(function()
	if not bisaAyun or not Players:GetPlayerFromCharacter(tool.Parent) then return end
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

handle.Touched:Connect(function(hit)
	if not sedangAyun then return end
	local sasaran = cariSasaran(hit) -- sasarannya OBJEK, jadi tidak memakai GetPlayerFromCharacter
	if not sasaran or sudahKena[sasaran] then return end
	sudahKena[sasaran] = true

	-- HP disimpan sebagai atribut di objeknya, jadi tiap pohon punya HP sendiri
	local hp = (sasaran:GetAttribute("HP") or KONFIG.HpAwal) - KONFIG.Damage
	if hp > 0 then
		sasaran:SetAttribute("HP", hp)
	else
		sasaran:Destroy() -- HP habis: objek hilang
	end
end)

tool.Unequipped:Connect(function()
	sedangAyun = false
end)`,
  },
  {
    platform: 'roblox', bahasa: 'lua',
    judul: 'NPC dua keadaan: PATROLI bolak-balik antara dua titik, KEJAR kalau ada pemain dalam jarak tertentu (Script di dalam Model NPC)',
    kata: /\b(npc|patroli|patrol|bolak[- ]?balik|penjaga|guard|satpam|jaga|waypoint|titik|keliling|ronda|dalam\s+jarak)\b/i,
    kode: R`local Players = game:GetService("Players")

local KONFIG = {
	JarakKejar = 20,   -- stud: pemain sedekat ini akan dikejar
	JedaPikir = 0.3,   -- detik antar keputusan
	JedaDiTitik = 1,   -- detik berhenti di tiap titik patroli
}

local npc = script.Parent
local humanoid = npc:WaitForChild("Humanoid")
local akar = npc:WaitForChild("HumanoidRootPart")

-- Dua Part penanda di Workspace bernama "TitikA" dan "TitikB"
local titik = { workspace:WaitForChild("TitikA"), workspace:WaitForChild("TitikB") }
local tujuan = 1 -- indeks titik patroli yang sedang dituju

-- HumanoidRootPart pemain hidup terdekat yang masih di dalam JarakKejar, atau nil
local function pemainDalamJarak()
	local terdekat, jarakTerdekat = nil, KONFIG.JarakKejar
	for _, player in Players:GetPlayers() do
		local karakter = player.Character
		local akarPemain = karakter and karakter:FindFirstChild("HumanoidRootPart")
		local humPemain = karakter and karakter:FindFirstChildOfClass("Humanoid")
		if akarPemain and humPemain and humPemain.Health > 0 then
			local jarak = (akarPemain.Position - akar.Position).Magnitude
			if jarak <= jarakTerdekat then
				terdekat, jarakTerdekat = akarPemain, jarak
			end
		end
	end
	return terdekat
end

while humanoid.Health > 0 do
	local sasaran = pemainDalamJarak()
	if sasaran then
		-- KEADAAN KEJAR
		humanoid:MoveTo(sasaran.Position)
	else
		-- KEADAAN PATROLI
		local posisiTitik = titik[tujuan].Position
		humanoid:MoveTo(posisiTitik)
		if (akar.Position - posisiTitik).Magnitude < 4 then
			tujuan = if tujuan == 1 then 2 else 1 -- sampai: ganti ke titik satunya
			task.wait(KONFIG.JedaDiTitik)
		end
	end
	task.wait(KONFIG.JedaPikir)
end`,
  },
  {
    platform: 'roblox', bahasa: 'lua',
    judul: 'Part yang diinjak memberi hadiah, dengan jeda PER PEMAIN (Script di dalam Part; tanpa DataStore karena tidak diminta)',
    kata: /\b(injak|diinjak|sentuh|disentuh|nyentuh|touch\w*|pad|ambil|pickup|pick\s*up|collect|kumpul\w*|hadiah|reward|bonus|sekali\s+tiap|cooldown|jeda)\b/i,
    kode: R`local Players = game:GetService("Players")

local KONFIG = { Hadiah = 10, Jeda = 5, NamaStat = "Koin" }

local pad = script.Parent
assert(pad:IsA("BasePart"), "Script ini harus ditaruh di dalam Part")

local terakhirAmbil = {} -- [player] = waktu (os.clock) terakhir mengambil

-- leaderstats dibuat SEKALI per pemain saat masuk, bukan di dalam Touched
local function pasangLeaderstats(player)
	local leaderstats = Instance.new("Folder")
	leaderstats.Name = "leaderstats"
	leaderstats.Parent = player

	local koin = Instance.new("IntValue")
	koin.Name = KONFIG.NamaStat
	koin.Value = 0
	koin.Parent = leaderstats
end

-- Touched dipasang di PART-nya (Workspace sendiri tidak punya event Touched)
pad.Touched:Connect(function(hit)
	local player = Players:GetPlayerFromCharacter(hit.Parent)
	if not player then return end

	-- Jeda per pemain: tiap pemain punya hitungan waktunya sendiri
	local kini = os.clock()
	if terakhirAmbil[player] and kini - terakhirAmbil[player] < KONFIG.Jeda then return end

	local leaderstats = player:FindFirstChild("leaderstats")
	local koin = leaderstats and leaderstats:FindFirstChild(KONFIG.NamaStat)
	if not koin then return end

	terakhirAmbil[player] = kini
	koin.Value += KONFIG.Hadiah -- nilai lama DITAMBAH, tidak direset
end)

Players.PlayerAdded:Connect(pasangLeaderstats)
for _, player in Players:GetPlayers() do task.spawn(pasangLeaderstats, player) end

Players.PlayerRemoving:Connect(function(player)
	terakhirAmbil[player] = nil
end)`,
  },
  {
    platform: 'roblox', bahasa: 'lua',
    judul: 'ProximityPrompt yang harus DITAHAN untuk membeli; harga dan syarat dicek server (Script di dalam Part kios / NPC)',
    kata: /\b(tahan|hold|holdduration|prompt|proximity|tekan\s+e|pencet\s+e|interaksi|interact|npc\s+(?:penjual|toko)|penjual|kios|vendor|jual|sell|beli|buy)\b/i,
    kode: R`local Players = game:GetService("Players")
local ServerStorage = game:GetService("ServerStorage")

local KONFIG = { Harga = 250, LamaTahan = 1.2, NamaItem = "Pancing", NamaStat = "Koin" }

local kios = script.Parent
assert(kios:IsA("BasePart"), "Script ini harus ditaruh di dalam Part kios")

local prompt = Instance.new("ProximityPrompt")
prompt.ActionText = "Beli " .. KONFIG.NamaItem
prompt.ObjectText = KONFIG.Harga .. " koin"
prompt.HoldDuration = KONFIG.LamaTahan -- harus ditahan, bukan sekali tekan
prompt.MaxActivationDistance = 10
prompt.Parent = kios

local sedangProses = {} -- [player] = true selama pembelian diproses (cegah beli ganda)

-- Triggered berjalan di server dan langsung memberi tahu SIAPA pemainnya
prompt.Triggered:Connect(function(player)
	if sedangProses[player] then return end
	sedangProses[player] = true

	local leaderstats = player:FindFirstChild("leaderstats")
	local koin = leaderstats and leaderstats:FindFirstChild(KONFIG.NamaStat)
	local templat = ServerStorage:FindFirstChild(KONFIG.NamaItem)
	local ransel = player:FindFirstChildOfClass("Backpack")

	-- Semua syarat dicek di server SEBELUM koin dikurangi
	if koin and templat and ransel and koin.Value >= KONFIG.Harga then
		koin.Value -= KONFIG.Harga
		templat:Clone().Parent = ransel
	end

	sedangProses[player] = nil
end)

Players.PlayerRemoving:Connect(function(player)
	sedangProses[player] = nil
end)`,
  },
  {
    platform: 'roblox', bahasa: 'lua',
    judul: 'Tycoon: penghasilan per detik yang menumpuk, diambil dengan menginjak pad (Script di ServerScriptService)',
    kata: /\b(tycoon|penghasilan|pendapatan|income|per\s+detik|\$\s*\/\s*s|pasif|passive|menumpuk|numpuk|dropper|generator|idle)\b/i,
    kode: R`local Players = game:GetService("Players")

local KONFIG = { JedaHitung = 1, PendapatanAwal = 5 } -- detik, $ per detik

-- Atribut pemain: "Pendapatan" = $ per detik, "Tertunda" = uang yang menumpuk dan belum diambil
local function siapkan(player)
	local leaderstats = Instance.new("Folder")
	leaderstats.Name = "leaderstats"
	leaderstats.Parent = player

	local uang = Instance.new("IntValue")
	uang.Name = "Uang"
	uang.Parent = leaderstats

	player:SetAttribute("Pendapatan", KONFIG.PendapatanAwal)
	player:SetAttribute("Tertunda", 0)
end

-- Pad "Ambil" di Workspace: injak untuk memindahkan uang tertunda ke leaderstats
local pad = workspace:WaitForChild("PadAmbil")
pad.Touched:Connect(function(hit)
	local player = Players:GetPlayerFromCharacter(hit.Parent)
	if not player then return end
	local tertunda = player:GetAttribute("Tertunda") or 0
	if tertunda <= 0 then return end

	local leaderstats = player:FindFirstChild("leaderstats")
	local uang = leaderstats and leaderstats:FindFirstChild("Uang")
	if not uang then return end

	player:SetAttribute("Tertunda", 0) -- dikosongkan dulu supaya tidak terambil dua kali
	uang.Value += tertunda
end)

Players.PlayerAdded:Connect(siapkan)
for _, player in Players:GetPlayers() do task.spawn(siapkan, player) end

-- SATU loop server: tiap detik uang tertunda semua pemain bertambah sebesar pendapatannya
while true do
	task.wait(KONFIG.JedaHitung)
	for _, player in Players:GetPlayers() do
		local pendapatan = player:GetAttribute("Pendapatan") or 0
		local tertunda = player:GetAttribute("Tertunda") or 0
		player:SetAttribute("Tertunda", tertunda + pendapatan * KONFIG.JedaHitung)
	end
end`,
  },
  {
    platform: 'roblox', bahasa: 'lua',
    judul: 'Pengunci berjangka: injak pad → pintu aktif N detik → jeda M detik → siap lagi (Script di dalam Part pad)',
    kata: /\b(kunci|lock|gembok|pintu|door|laser|kebuka|terbuka|nutup|menutup|aktif\s+\d+|selama\s+\d+\s*(?:detik|menit)|\d+\s*detik\s+(?:terus|lalu|kemudian)|lalu\s+(?:tutup|mati|hilang)|timer|berjangka|sementara)\b/i,
    kode: R`local Players = game:GetService("Players")

local KONFIG = { LamaAktif = 60, Jeda = 20 } -- detik

local pad = script.Parent                           -- Part yang diinjak
local pintu = workspace:WaitForChild("PintuLaser")  -- Part pintu

-- Tiga keadaan berurutan: "siap" → "aktif" → "jeda" → "siap"
local keadaan = "siap"

local function setPintu(tertutup)
	pintu.CanCollide = tertutup
	pintu.Transparency = if tertutup then 0.3 else 1
end
setPintu(false)

pad.Touched:Connect(function(hit)
	if keadaan ~= "siap" then return end -- sedang aktif atau masih jeda: abaikan injakan
	if not Players:GetPlayerFromCharacter(hit.Parent) then return end

	keadaan = "aktif"
	setPintu(true)
	task.wait(KONFIG.LamaAktif)

	keadaan = "jeda"
	setPintu(false)
	task.wait(KONFIG.Jeda)

	keadaan = "siap"
end)`,
  },
  {
    platform: 'roblox', bahasa: 'lua',
    judul: 'Pad teleport: memindahkan karakter ke Part tujuan, dengan jeda per pemain (Script di dalam Part pad)',
    kata: /\b(teleport\w*|tp|pindah\s+(?:pulau|tempat|lokasi|map)|portal|warp|island|pulau)\b/i,
    kode: R`local Players = game:GetService("Players")

local KONFIG = { Jeda = 2, Naik = 4 } -- detik, stud di atas Part tujuan

local pad = script.Parent
local tujuan = workspace:WaitForChild("TujuanTeleport") -- Part penanda tempat tujuan

local jeda = {} -- [player] = true selama masih jeda (supaya tidak bolak-balik teleport)

pad.Touched:Connect(function(hit)
	local karakter = hit.Parent
	local player = karakter and Players:GetPlayerFromCharacter(karakter)
	if not player or jeda[player] then return end

	jeda[player] = true
	-- PivotTo memindahkan seluruh karakter sekaligus (lebih aman daripada mengubah Position satu part)
	karakter:PivotTo(tujuan.CFrame + Vector3.new(0, KONFIG.Naik, 0))
	task.delay(KONFIG.Jeda, function()
		jeda[player] = nil
	end)
end)

Players.PlayerRemoving:Connect(function(player)
	jeda[player] = nil
end)`,
  },
  {
    platform: 'roblox', bahasa: 'lua',
    judul: 'Siang-malam dan cuaca yang berganti; cuaca sekarang bisa dibaca script lain lewat atribut (Script di ServerScriptService)',
    kata: /\b(cuaca|weather|hujan|rain|kabut|fog|siang|malam|day\s*night|waktu\s+(?:game|berjalan)|clocktime|lighting|matahari)\b/i,
    kode: R`local Lighting = game:GetService("Lighting")

local KONFIG = {
	MenitPerHari = 12,  -- satu hari di game = 12 menit nyata
	JedaCuaca = 120,    -- detik antar pergantian cuaca
}

local CUACA = {
	Cerah = { FogEnd = 2000, Brightness = 2.5 },
	Hujan = { FogEnd = 400, Brightness = 1.2 },
	Kabut = { FogEnd = 120, Brightness = 1.6 },
}
local NAMA_CUACA = { "Cerah", "Hujan", "Kabut" }

local function gantiCuaca(nama)
	local setelan = CUACA[nama]
	if not setelan then return end
	Lighting.FogEnd = setelan.FogEnd
	Lighting.Brightness = setelan.Brightness
	-- Script lain (server maupun klien) membaca cuaca sekarang dari atribut ini
	workspace:SetAttribute("Cuaca", nama)
end

-- Loop 1: jam berjalan terus
task.spawn(function()
	local jamPerDetik = 24 / (KONFIG.MenitPerHari * 60)
	while true do
		local dt = task.wait(1)
		Lighting.ClockTime = (Lighting.ClockTime + dt * jamPerDetik) % 24
	end
end)

-- Loop 2: cuaca berganti acak
gantiCuaca("Cerah")
while true do
	task.wait(KONFIG.JedaCuaca)
	gantiCuaca(NAMA_CUACA[math.random(1, #NAMA_CUACA)])
end`,
  },
];
