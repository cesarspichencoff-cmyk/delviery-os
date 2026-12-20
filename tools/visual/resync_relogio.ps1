# Forca uma sincronizacao do relogio do Windows com o NTP ja configurado (time.windows.com). Nao muda configuracao.
# Registra antes/depois em evidencias\mudancas.log.
# Resultado 20/12/2026: falhou ("nao havia dados de hora disponiveis") -> ver ntp_config.ps1.
$log='C:\TATA_Visual\evidencias\mudancas.log'
function L($m){ "$(Get-Date -Format s) $m" | Tee-Object -FilePath $log -Append }
$antes=(w32tm /stripchart /computer:time.windows.com /samples:1 /dataonly | Select -Last 1)
L "relogio antes: $antes"
$r=(w32tm /resync /force 2>&1) -join ' '
L "w32tm /resync: $r"
Start-Sleep 3
$dep=(w32tm /stripchart /computer:time.windows.com /samples:1 /dataonly | Select -Last 1)
L "relogio depois: $dep"
L ("status: " + ((w32tm /query /status) -join ' | '))
