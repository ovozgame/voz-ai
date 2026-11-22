@echo off
setlocal
chcp 65001 >nul
title Voz.AI - menyalakan
set "APPDIR=%~dp0"

rem Lokasi mesin AI. Bawaan: subfolder mesin\ yang diisi Pasang-AI.bat (PC baru).
rem PC yang mesinnya ada di tempat lain menimpanya lewat setelan-lokal.bat (file itu tidak ikut ke GitHub).
set "OLLAMA_EXE=%APPDIR%mesin\Ollama\ollama.exe"
set "OLLAMA_MODELS=%APPDIR%mesin\ollama-models"
set "COMFY_DIR=%APPDIR%mesin\ComfyUI"
set "NODE_EXE=%APPDIR%mesin\node\node.exe"
set "COMFY_TAMBAHAN="
if exist "%APPDIR%setelan-lokal.bat" call "%APPDIR%setelan-lokal.bat"
set "VOZ_COMFY_OUTPUT=%COMFY_DIR%\ComfyUI\output"

if /i "%~1"=="cek" goto :cek_saja
if not exist "%OLLAMA_EXE%" goto :belum
if not exist "%COMFY_DIR%\python_embeded\python.exe" goto :belum
if not exist "%NODE_EXE%" goto :belum

echo.
echo   Voz.AI - AI lokal pribadi
echo   -------------------------
echo [1/3] Chat (Ollama)...
call :cek 11434 /api/version
if errorlevel 1 (call :nyala_ollama) else (echo       sudah jalan)

echo [2/3] Gambar (ComfyUI)...
call :cek 8188 /system_stats
if errorlevel 1 (call :nyala_comfy) else (echo       sudah jalan)

echo [3/3] Halaman Voz.AI...
call :cek 3210 /api/status
if errorlevel 1 (call :nyala_halaman) else (echo       sudah jalan)

start "" http://127.0.0.1:3210
echo.
echo Selesai. Voz.AI terbuka di browser: http://127.0.0.1:3210
echo Untuk mematikan semua (misal sebelum main game): jalankan Stop-AI.bat
timeout /t 6 >nul
exit /b 0

:nyala_ollama
start "Voz.AI Ollama - jangan ditutup selama pakai AI" /min "%OLLAMA_EXE%" serve
exit /b 0

:nyala_comfy
rem --fp8_e4m3fn-unet: model gambar muat penuh di VRAM 4 GB (hampir 2x lebih cepat)
start "Voz.AI ComfyUI - jangan ditutup selama pakai AI" /min /D "%COMFY_DIR%" "%COMFY_DIR%\python_embeded\python.exe" -s ComfyUI\main.py --windows-standalone-build --disable-auto-launch --fp8_e4m3fn-unet --preview-method none %COMFY_TAMBAHAN%
echo       sedang dinyalakan, butuh sekitar 30-60 detik
exit /b 0

:nyala_halaman
start "Voz.AI server halaman" /min "%NODE_EXE%" "%APPDIR%server.js"
timeout /t 2 /nobreak >nul
exit /b 0

:belum
echo.
echo Mesin AI belum lengkap di PC ini.
call :cek_saja
echo.
echo Jalankan Pasang-AI.bat dulu (mengunduh mesin dan model, sekitar 34 GB), lalu jalankan lagi file ini.
pause
exit /b 1

:cek_saja
call :ada "Ollama      " "%OLLAMA_EXE%"
call :ada "Model chat  " "%OLLAMA_MODELS%"
call :ada "ComfyUI     " "%COMFY_DIR%\python_embeded\python.exe"
call :ada "Node.js     " "%NODE_EXE%"
call :ada "Aplikasi    " "%APPDIR%server.js"
echo Folder foto : %VOZ_COMFY_OUTPUT%
exit /b 0

:ada
rem Tanpa blok kurung: nama folder yang mengandung tanda kurung tidak boleh merusak perintah ini.
set "TANDA=BELUM"
if exist "%~2" set "TANDA=ADA  "
echo %~1: %TANDA%  %~2
exit /b 0

:cek
powershell -NoProfile -Command "try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 ('http://127.0.0.1:%1%2') | Out-Null; exit 0 } catch { exit 1 }"
exit /b %errorlevel%
