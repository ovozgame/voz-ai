@echo off
chcp 65001 >nul
title Voz.AI - mematikan
echo Mematikan Voz.AI (halaman, ComfyUI, Ollama) supaya RAM dan GPU lega...
powershell -NoProfile -Command "foreach ($p in 3210,8188,11434) { Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue } }; Get-Process -Name 'ollama','ollama app' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue"
echo Selesai.
timeout /t 3 >nul
