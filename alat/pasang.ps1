# Voz.AI - pemasang mesin dan model untuk PC baru. Dijalankan lewat Pasang-AI.bat.
#
# GitHub hanya menyimpan kode aplikasi (kecil). Mesin dan model (sekitar 34 GB) diunduh ulang oleh script ini
# ke subfolder mesin\ :  Node.js, Ollama + 4 model chat, ComfyUI + node GGUF + 6 file model gambar.
# Aman dijalankan ulang: yang sudah ada dilewati, unduhan yang terputus dilanjutkan.
#
#   Pasang-AI.bat            pasang semuanya
#   Pasang-AI.bat -Cek       hanya tampilkan yang sudah ada dan yang belum (tidak mengunduh)
#   Pasang-AI.bat -Hanya node,ollama,chat,comfy,gguf,gambar    batasi langkah
#
# File ini sengaja ASCII saja (PowerShell 5.1 membaca script tanpa BOM sebagai ANSI).
param(
  [switch]$Cek,
  [string[]]$Hanya = @(),
  [string]$Mesin = ''
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$App = Split-Path -Parent $PSScriptRoot
if (-not $Mesin) { $Mesin = Join-Path $App 'mesin' }
$Unduh = Join-Path $Mesin '_unduhan'
$Curl = Join-Path $env:SystemRoot 'System32\curl.exe'
$Tar = Join-Path $env:SystemRoot 'System32\tar.exe'

# Versi dikunci sama dengan laptop asal (diperiksa 2026-11-22), supaya perilakunya sama.
$NODE_URL = 'https://nodejs.org/dist/v24.16.0/node-v24.16.0-win-x64.zip'
$NODE_UKURAN = 36946639
$OLLAMA_URL = 'https://github.com/ollama/ollama/releases/download/v0.40.16/ollama-windows-amd64.zip'
$OLLAMA_UKURAN = 1618244995
$COMFY_URL = 'https://github.com/comfyanonymous/ComfyUI/releases/download/v0.45.0/ComfyUI_windows_portable_nvidia.7z'
$COMFY_UKURAN = 2071479423
$GGUF_URL = 'https://github.com/city96/ComfyUI-GGUF/archive/6ea2651e7df66d7585f6ffee804b20e92fb38b8a.zip'

# Model chat (Ollama). Nama harus sama dengan CONFIG.chatModels di server.js.
$MODEL_CHAT = @(
  @{ nama = 'qwen3.5:4b'; gb = 3.1 },
  @{ nama = 'qwen3.5:2b-q4_K_M'; gb = 1.8 },
  @{ nama = 'hf.co/electricpipelines/Huihui-Qwen3.5-4B-abliterated-GGUF:Q4_K_M'; gb = 2.5 },
  @{ nama = 'mimo-v2.6:9b-q4_K_M'; gb = 6.1 }
)

# Model gambar (ComfyUI). Nama file harus sama dengan gambar.js; ukuran dipakai untuk memastikan unduhan utuh.
$MODEL_GAMBAR = @(
  @{ folder = 'diffusion_models'; file = 'flux-3-image-klein-Q4_K_M.gguf'; ukuran = 3666908064
     url = 'https://huggingface.co/unsloth/flux-3-image-klein-GGUF/resolve/main/flux-3-image-klein-Q4_K_M.gguf' },
  @{ folder = 'text_encoders'; file = 'Qwen3-VL-4B-Instruct-Q4_K_M.gguf'; ukuran = 2497282336
     url = 'https://huggingface.co/unsloth/Qwen3-VL-4B-Instruct-GGUF/resolve/main/Qwen3-VL-4B-Instruct-Q4_K_M.gguf' },
  @{ folder = 'vae'; file = 'flux2-vae.safetensors'; ukuran = 336211292
     url = 'https://huggingface.co/Comfy-Org/flux2-klein-4B/resolve/main/split_files/vae/flux2-vae.safetensors' },
  @{ folder = 'diffusion_models'; file = 'z_image_turbo-Q4_K_M.gguf'; ukuran = 4981532736
     url = 'https://huggingface.co/jayn7/Z-Image-Turbo-GGUF/resolve/main/z_image_turbo-Q4_K_M.gguf' },
  @{ folder = 'text_encoders'; file = 'Qwen3-4B-Q4_K_M.gguf'; ukuran = 2497281312
     url = 'https://huggingface.co/unsloth/Qwen3-4B-GGUF/resolve/main/Qwen3-4B-Q4_K_M.gguf' },
  @{ folder = 'vae'; file = 'ae.safetensors'; ukuran = 335304388
     url = 'https://huggingface.co/Comfy-Org/z_image_turbo/resolve/main/split_files/vae/ae.safetensors' }
)

$NodeExe = Join-Path $Mesin 'node\node.exe'
$OllamaDir = Join-Path $Mesin 'Ollama'
$OllamaExe = Join-Path $OllamaDir 'ollama.exe'
$OllamaModels = Join-Path $Mesin 'ollama-models'
$ComfyDir = Join-Path $Mesin 'ComfyUI'
$Py = Join-Path $ComfyDir 'python_embeded\python.exe'
$NodeGguf = Join-Path $ComfyDir 'ComfyUI\custom_nodes\ComfyUI-GGUF'
$ModelDir = Join-Path $ComfyDir 'ComfyUI\models'

function Tulis($t) { Write-Host $t }
function Judul($t) { Write-Host ''; Write-Host "== $t" -ForegroundColor Cyan }
function Dipilih($nama) { return ($Hanya.Count -eq 0) -or ($Hanya -contains $nama) }
function GB([double]$b) { return ('{0:N1} GB' -f ($b / 1GB)) }

function Ambil($url, $tujuan, [long]$ukuran) {
  # Unduh dengan curl bawaan Windows. "-C -" melanjutkan unduhan yang terputus.
  if ((Test-Path -LiteralPath $tujuan) -and ($ukuran -le 0 -or (Get-Item -LiteralPath $tujuan).Length -eq $ukuran)) { return }
  New-Item -ItemType Directory -Force (Split-Path -Parent $tujuan) | Out-Null
  $sementara = "$tujuan.unduh"
  $lengkap = ($ukuran -gt 0) -and (Test-Path -LiteralPath $sementara) -and ((Get-Item -LiteralPath $sementara).Length -eq $ukuran)
  if (-not $lengkap) {
    $selesai = $false
    for ($coba = 1; $coba -le 4 -and -not $selesai; $coba++) {
      & $Curl -L --fail --retry 5 --retry-delay 5 --connect-timeout 30 -C - -o $sementara $url
      if ($LASTEXITCODE -eq 0) { $selesai = $true }
      elseif ($coba -lt 4) { Tulis "   terputus, mencoba lagi ($coba dari 3)..."; Start-Sleep -Seconds 5 }
    }
    if (-not $selesai) { throw "Unduhan gagal: $url" }
  }
  if ($ukuran -gt 0 -and (Get-Item -LiteralPath $sementara).Length -ne $ukuran) {
    throw "Ukuran file tidak cocok: $sementara. Hapus file itu lalu jalankan lagi."
  }
  Move-Item -LiteralPath $sementara -Destination $tujuan -Force
}

function Buka($arsip, $ke) {
  # .zip dan .7z dibuka dengan tar bawaan Windows; kalau 7-Zip terpasang, .7z dibuka dengan 7-Zip.
  New-Item -ItemType Directory -Force $ke | Out-Null
  $tujuh = @("$env:ProgramFiles\7-Zip\7z.exe", "${env:ProgramFiles(x86)}\7-Zip\7z.exe") |
    Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1
  if ($arsip -like '*.7z' -and $tujuh) { & $tujuh x $arsip "-o$ke" -y | Out-Null }
  else { & $Tar -xf $arsip -C $ke }
  if ($LASTEXITCODE -ne 0) { throw "Gagal membuka arsip: $arsip" }
}

function ManifestModel($nama) {
  # Letak catatan model di folder Ollama; ada = model sudah terunduh utuh.
  $tag = 'latest'; $n = $nama
  $i = $n.LastIndexOf(':')
  if ($i -gt 0) { $tag = $n.Substring($i + 1); $n = $n.Substring(0, $i) }
  if ($n -notmatch '/') { $n = "registry.ollama.ai/library/$n" }
  elseif ($n.Split('/').Count -eq 2) { $n = "registry.ollama.ai/$n" }
  return Join-Path (Join-Path $OllamaModels 'manifests') (($n -replace '/', '\') + '\' + $tag)
}

function FileModel($m) { return Join-Path (Join-Path $ModelDir $m.folder) $m.file }
function ModelGambarAda($m) {
  $f = FileModel $m
  return (Test-Path -LiteralPath $f) -and ((Get-Item -LiteralPath $f).Length -eq $m.ukuran)
}

# ---------- yang sudah ada dan yang belum ----------
$adaNode = Test-Path -LiteralPath $NodeExe
$adaOllama = Test-Path -LiteralPath $OllamaExe
$adaComfy = Test-Path -LiteralPath $Py
$adaGguf = Test-Path -LiteralPath (Join-Path $NodeGguf 'nodes.py')
$chatBelum = @($MODEL_CHAT | Where-Object { -not (Test-Path -LiteralPath (ManifestModel $_.nama)) })
$gambarBelum = @($MODEL_GAMBAR | Where-Object { -not (ModelGambarAda $_) })

# Perkiraan ruang yang masih dibutuhkan (arsip + hasil bukanya).
[double]$butuh = 0
if (-not $adaNode -and (Dipilih 'node')) { $butuh += 0.2GB }
if (-not $adaOllama -and (Dipilih 'ollama')) { $butuh += 5GB }
if (Dipilih 'chat') { foreach ($m in $chatBelum) { $butuh += $m.gb * 1GB } }
if (-not $adaComfy -and (Dipilih 'comfy')) { $butuh += 8.5GB }
if (Dipilih 'gambar') { foreach ($m in $gambarBelum) { $butuh += $m.ukuran } }
$bebas = [double](Get-PSDrive -Name $Mesin.Substring(0, 1)).Free

Judul 'Voz.AI - pemasang mesin dan model'
Tulis "Folder mesin : $Mesin"
function Baris($label, $ada, $ket) { $s = 'BELUM'; if ($ada) { $s = 'ADA  ' }; Tulis ("  {0,-22} {1}  {2}" -f $label, $s, $ket) }
Baris 'Node.js' $adaNode ''
Baris 'Ollama' $adaOllama ''
foreach ($m in $MODEL_CHAT) { Baris 'Model chat' (-not ($chatBelum -contains $m)) $m.nama }
Baris 'ComfyUI' $adaComfy ''
Baris 'Node GGUF' $adaGguf ''
foreach ($m in $MODEL_GAMBAR) { Baris 'Model gambar' (-not ($gambarBelum -contains $m)) ("{0} ({1})" -f $m.file, (GB $m.ukuran)) }
Tulis ''
Tulis ("Masih perlu ruang sekitar {0}; ruang kosong di drive {1}: {2}" -f (GB $butuh), $Mesin.Substring(0, 1), (GB $bebas))
if (-not (Get-Command nvidia-smi -ErrorAction SilentlyContinue)) {
  Write-Host 'PERINGATAN: kartu grafis NVIDIA atau drivernya tidak terdeteksi. Pembuatan gambar butuh NVIDIA (minimal 4 GB VRAM);' -ForegroundColor Yellow
  Write-Host '            chat masih bisa jalan di CPU tetapi lambat.' -ForegroundColor Yellow
}
if ($Cek) { Tulis ''; Tulis 'Mode cek: tidak ada yang diunduh.'; exit 0 }
if ($butuh -gt 0 -and $bebas -lt ($butuh + 2GB)) {
  Write-Host 'Ruang kosong tidak cukup. Kosongkan drive ini atau pindahkan folder Voz.AI ke drive yang lebih lega.' -ForegroundColor Red
  exit 1
}

try {
  New-Item -ItemType Directory -Force $Unduh | Out-Null

  # ---------- 1. Node.js (menjalankan halaman Voz.AI) ----------
  if ((Dipilih 'node') -and -not $adaNode) {
    Judul 'Node.js'
    $zip = Join-Path $Unduh 'node.zip'
    Ambil $NODE_URL $zip $NODE_UKURAN
    $tmp = Join-Path $Unduh 'node'
    Buka $zip $tmp
    $exe = Get-ChildItem -LiteralPath $tmp -Recurse -Filter node.exe | Select-Object -First 1
    if (-not $exe) { throw 'node.exe tidak ditemukan di arsip Node.js.' }
    New-Item -ItemType Directory -Force (Split-Path -Parent $NodeExe) | Out-Null
    Copy-Item -LiteralPath $exe.FullName -Destination $NodeExe
    Remove-Item -LiteralPath $tmp -Recurse -Force
    Remove-Item -LiteralPath $zip -Force
  }

  # ---------- 2. Ollama (menjalankan model chat) ----------
  if ((Dipilih 'ollama') -and -not $adaOllama) {
    Judul 'Ollama (1,6 GB)'
    if (Test-Path -LiteralPath $OllamaDir) { throw "Folder $OllamaDir ada tetapi tidak lengkap. Hapus atau ganti namanya, lalu jalankan lagi." }
    $zip = Join-Path $Unduh 'ollama.zip'
    Ambil $OLLAMA_URL $zip $OLLAMA_UKURAN
    $tmp = Join-Path $Unduh 'ollama'
    if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Recurse -Force }
    Tulis '   membuka arsip...'
    Buka $zip $tmp
    if (-not (Test-Path -LiteralPath (Join-Path $tmp 'ollama.exe'))) { throw 'ollama.exe tidak ditemukan di arsip Ollama.' }
    Move-Item -LiteralPath $tmp -Destination $OllamaDir
    Remove-Item -LiteralPath $zip -Force
  }

  # ---------- 3. Model chat ----------
  if (Dipilih 'chat') {
    Judul 'Model chat (4 model, 13,5 GB)'
    if (-not (Test-Path -LiteralPath $OllamaExe)) { throw 'Ollama belum terpasang; jalankan langkah ollama dulu.' }
    # Server sementara di port sendiri, supaya tidak tertukar dengan Ollama lain yang mungkin sudah ada di PC ini.
    $env:OLLAMA_MODELS = $OllamaModels
    $env:OLLAMA_HOST = '127.0.0.1:11455'
    New-Item -ItemType Directory -Force $OllamaModels | Out-Null
    $srv = Start-Process -FilePath $OllamaExe -ArgumentList 'serve' -WindowStyle Hidden -PassThru
    try {
      $siap = $false
      for ($i = 0; $i -lt 60 -and -not $siap; $i++) {
        try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 'http://127.0.0.1:11455/api/version' | Out-Null; $siap = $true }
        catch { Start-Sleep -Seconds 1 }
      }
      if (-not $siap) { throw 'Ollama tidak mau menyala.' }
      $daftar = (& $OllamaExe list | Out-String)
      foreach ($m in $MODEL_CHAT) {
        if ($daftar -match [regex]::Escape($m.nama)) { Tulis "   sudah ada: $($m.nama)"; continue }
        Tulis "   mengunduh: $($m.nama)"
        & $OllamaExe pull $m.nama
        if ($LASTEXITCODE -ne 0) { throw "Gagal mengunduh model chat: $($m.nama)" }
      }
    } finally {
      Stop-Process -Id $srv.Id -Force -ErrorAction SilentlyContinue
    }
  }

  # ---------- 4. ComfyUI (menjalankan model gambar) ----------
  if ((Dipilih 'comfy') -and -not $adaComfy) {
    Judul 'ComfyUI v0.45.0 (2,1 GB, menjadi sekitar 6 GB setelah dibuka)'
    if (Test-Path -LiteralPath $ComfyDir) { throw "Folder $ComfyDir ada tetapi tidak lengkap. Hapus atau ganti namanya, lalu jalankan lagi." }
    $arsip = Join-Path $Unduh 'comfyui.7z'
    Ambil $COMFY_URL $arsip $COMFY_UKURAN
    $tmp = Join-Path $Unduh 'comfy'
    if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Recurse -Force }
    Tulis '   membuka arsip (beberapa menit)...'
    try { Buka $arsip $tmp }
    catch {
      Write-Host "Arsip ComfyUI tidak bisa dibuka otomatis. Pasang 7-Zip (7-zip.org), lalu jalankan lagi Pasang-AI.bat." -ForegroundColor Yellow
      Write-Host "Atau buka sendiri $arsip sehingga ada $Py" -ForegroundColor Yellow
      throw
    }
    $pe = Get-ChildItem -LiteralPath $tmp -Directory -Recurse -Depth 2 -Filter python_embeded | Select-Object -First 1
    if (-not $pe) { throw 'Folder python_embeded tidak ditemukan di arsip ComfyUI.' }
    Move-Item -LiteralPath $pe.Parent.FullName -Destination $ComfyDir
    if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Recurse -Force }
    Remove-Item -LiteralPath $arsip -Force
  }

  # ---------- 5. Node GGUF untuk ComfyUI + node khusus Voz.AI ----------
  if (Dipilih 'gguf') {
    Judul 'Node GGUF untuk ComfyUI'
    if (-not (Test-Path -LiteralPath $Py)) { throw 'ComfyUI belum terpasang; jalankan langkah comfy dulu.' }
    if (-not (Test-Path -LiteralPath (Join-Path $NodeGguf 'nodes.py'))) {
      $zip = Join-Path $Unduh 'comfyui-gguf.zip'
      Ambil $GGUF_URL $zip 0
      $tmp = Join-Path $Unduh 'gguf'
      if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Recurse -Force }
      Buka $zip $tmp
      $isi = Get-ChildItem -LiteralPath $tmp -Directory | Select-Object -First 1
      if (-not $isi) { throw 'Isi arsip ComfyUI-GGUF tidak dikenali.' }
      if (Test-Path -LiteralPath $NodeGguf) { throw "Folder $NodeGguf ada tetapi tidak lengkap. Hapus dulu, lalu jalankan lagi." }
      Move-Item -LiteralPath $isi.FullName -Destination $NodeGguf
      Remove-Item -LiteralPath $tmp -Recurse -Force
      Remove-Item -LiteralPath $zip -Force
    }
    & $Py -s -c "import importlib.util, sys; sys.exit(0 if importlib.util.find_spec('gguf') else 1)"
    if ($LASTEXITCODE -ne 0) {
      Tulis '   memasang pustaka gguf...'
      & $Py -s -m pip install 'gguf>=0.13.0' sentencepiece protobuf --no-warn-script-location
      if ($LASTEXITCODE -ne 0) { throw 'Gagal memasang pustaka gguf.' }
    }
    # Node kecil buatan Voz.AI: memasang text encoder FLUX.3 dari file GGUF.
    $asal = Join-Path $App 'alat\comfy-node\vozai_flux3_gguf'
    $ke = Join-Path $ComfyDir 'ComfyUI\custom_nodes\vozai_flux3_gguf'
    New-Item -ItemType Directory -Force $ke | Out-Null
    Copy-Item -LiteralPath (Join-Path $asal '__init__.py') -Destination $ke -Force
  }

  # ---------- 6. Model gambar ----------
  if (Dipilih 'gambar') {
    Judul 'Model gambar (6 file, 13,3 GB)'
    if (-not (Test-Path -LiteralPath $Py)) { throw 'ComfyUI belum terpasang; jalankan langkah comfy dulu.' }
    foreach ($m in $MODEL_GAMBAR) {
      if (ModelGambarAda $m) { Tulis "   sudah ada: $($m.file)"; continue }
      Tulis "   mengunduh: $($m.file) ($(GB $m.ukuran))"
      Ambil $m.url (FileModel $m) $m.ukuran
    }
    New-Item -ItemType Directory -Force (Join-Path $ModelDir 'loras') | Out-Null
  }

  if ((Test-Path -LiteralPath $Unduh) -and -not (Get-ChildItem -LiteralPath $Unduh -Force)) { Remove-Item -LiteralPath $Unduh -Force }
  Judul 'Selesai'
  Tulis 'Jalankan Mulai-AI.bat untuk membuka Voz.AI.'
  exit 0
} catch {
  Write-Host ''
  Write-Host ("GAGAL: " + $_.Exception.Message) -ForegroundColor Red
  Write-Host 'Jalankan lagi Pasang-AI.bat untuk melanjutkan; yang sudah terunduh tidak diulang.' -ForegroundColor Yellow
  exit 1
}
