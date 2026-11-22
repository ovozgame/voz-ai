@echo off
chcp 65001 >nul
title Voz.AI - memasang mesin dan model
rem Untuk PC baru: mengunduh mesin dan model (sekitar 34 GB) ke subfolder mesin\. Aman dijalankan ulang.
rem   Pasang-AI.bat -Cek   hanya menampilkan yang sudah ada dan yang belum.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0alat\pasang.ps1" %*
echo.
pause
