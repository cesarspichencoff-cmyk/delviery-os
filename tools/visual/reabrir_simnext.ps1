# Reabre o SIM Next ja fechado, faz login e fecha o aviso 'Conta Intelbras'. Senha so de SIMNEXT_SAIDA no ambiente (nunca em arquivo/log).
param([string]$Usuario='admin')
$s='C:\TATA_Visual\scripts'; $log='C:\TATA_Visual\evidencias\mudancas.log'; $exe='C:\Program Files\Intelbras\SIMNext\SIM Next\SIMNext.exe'
function L($m){ "$(Get-Date -Format s) $m" | Tee-Object -FilePath $log -Append }
function Run($f,$a){ & powershell -NoProfile -ExecutionPolicy Bypass -File "$s\$f" @($a -split ' ' | ? {$_}) | Out-Host; return [int]$LASTEXITCODE }
$fim=(Get-Date).AddSeconds(60); while((Get-Process SIMNext -EA SilentlyContinue) -and (Get-Date) -lt $fim){ Start-Sleep 1 }
if(Get-Process SIMNext -EA SilentlyContinue){ L 'reabrir_simnext: ainda aberto - nada feito'; exit 1 }
Start-Process $exe -WorkingDirectory (Split-Path $exe); L 'reabrir_simnext: aberto'
$fim=(Get-Date).AddSeconds(75); do { Start-Sleep 3; $r=Run 'login_simnext.ps1' '-SoLer' } until($r -eq 0 -or (Get-Date) -gt $fim)
if($r -ne 0){ L 'reabrir_simnext: tela de login nao apareceu'; exit 2 }
$rc=Run 'login_simnext.ps1' "-Usuario $Usuario"; L "reabrir_simnext: login rc=$rc"
Start-Sleep 22; $rc=Run 'fechar_aviso.ps1' ''; L 'reabrir_simnext: fim'
