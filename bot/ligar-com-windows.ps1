# Cria o atalho que liga o bot quando voce entra no Windows (janela minimizada).
# Para desfazer: apague "Bot Fichario TCG" na pasta que abre com Win+R, shell:startup
$atalho = Join-Path ([Environment]::GetFolderPath('Startup')) 'Bot Fichario TCG.lnk'
$s = (New-Object -ComObject WScript.Shell).CreateShortcut($atalho)
$s.TargetPath = Join-Path $PSScriptRoot 'iniciar-bot.bat'
$s.WorkingDirectory = $PSScriptRoot
$s.WindowStyle = 7
$s.Description = 'Liga o bot do WhatsApp com o Windows'
$s.Save()
Get-Item $atalho | Select-Object FullName, Length
