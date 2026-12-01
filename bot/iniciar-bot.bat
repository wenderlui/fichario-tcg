@echo off
chcp 65001 >nul
title Bot do Fichario TCG
cd /d "%~dp0"

where node >/dev/null 2>nul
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

if not exist "node_modules" (
  echo Instalando o bot pela primeira vez, espere um pouco...
  call npm install --omit=dev
  if errorlevel 1 (
    echo Nao consegui instalar. Confira a internet e rode de novo.
    pause
    exit /b 1
  )
)

:loop
echo.
echo Ligando o bot... (para desligar, feche esta janela)
node src\index.js
echo.
echo O bot parou. Ligo de novo em 10 segundos...
timeout /t 10 /nobreak >nul
goto loop
