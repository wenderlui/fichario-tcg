@echo off
chcp 65001 >nul
title Bot do Fichario TCG
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo O Node.js nao esta instalado. Baixe a versao LTS em https://nodejs.org e rode este arquivo de novo.
  pause
  exit /b 1
)

if not exist ".env" (
  copy ".env.example" ".env" >nul
  echo.
  echo Criei o arquivo .env. Preencha as chaves no Bloco de Notas que vai abrir, salve e rode este arquivo de novo.
  notepad ".env"
  exit /b 0
)

rem Instala de novo quando a versao do bot muda (pacotes novos, como a voz).
if not exist "node_modules\.instalado-0.3.2" (
  echo Instalando o bot, espere um pouco...
  call npm install --omit=dev
  if errorlevel 1 (
    echo Nao consegui instalar. Confira a internet e rode de novo.
    pause
    exit /b 1
  )
  echo ok> "node_modules\.instalado-0.3.2"
)

:loop
echo.
echo Ligando o bot... (para desligar, feche esta janela)
node src\index.js
if %errorlevel%==3 (
  timeout /t 8 /nobreak >nul
  exit /b 0
)
echo.
echo O bot parou. Ligo de novo em 10 segundos...
timeout /t 10 /nobreak >nul
goto loop
