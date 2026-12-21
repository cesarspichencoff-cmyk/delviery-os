# Ciclo completo para aplicar uma mudanca na base do SIM Next: fechar (senha+confirmacao) -> mudanca -> login -> fechar aviso.
# A senha vem de SIMNEXT_SAIDA no ambiente deste processo (nunca em arquivo/log). Para no primeiro passo que falhar.
param([string]$Mudanca='set_pin.ps1',[string]$Args1='-Pin 1',[string]$Usuario='admin')
$s='C:\TATA_Visual\scripts'; $log='C:\TATA_Visual\evidencias\mudancas.log'
function L($m){ "$(Get-Date -Format s) $m" | Tee-Object -FilePath $log -Append }
function Run($f,$a){ & powershell -NoProfile -ExecutionPolicy Bypass -File "$s\$f" @($a -split ' ' | ? {$_}) | Out-Host; return [int]$LASTEXITCODE }
L "ciclo: inicio ($Mudanca $Args1)"
$rc=Run 'fechar_simnext.ps1' ''
if(Get-Process SIMNext -ErrorAction SilentlyContinue){ $rc2=Run 'confirmar_saida.ps1' ''; if(Get-Process SIMNext -ErrorAction SilentlyContinue){ L "ciclo: SIM Next nao fechou (rc=$rc/$rc2) - ABORTADO sem mudanca"; exit 1 } }
$rc=Run $Mudanca $Args1; L "ciclo: mudanca rc=$rc"
$fim=(Get-Date).AddSeconds(60); do { Start-Sleep 3; $r=Run 'login_simnext.ps1' '-SoLer' } until($r -eq 0 -or (Get-Date) -gt $fim)
$rc=Run 'login_simnext.ps1' "-Usuario $Usuario"; L "ciclo: login rc=$rc"
Start-Sleep 25; $rc=Run 'fechar_aviso.ps1' ''; L "ciclo: aviso rc=$rc"
Start-Sleep 20; $rc=Run 'fechar_aviso.ps1' ''
L "ciclo: fim"
