# Variante do ciclo quando o SIM Next esta parado na TELA DE LOGIN (ninguem logado): fecha a janela de login,
# aplica a mudanca, reabre, faz login e fecha o aviso. Senha so de SIMNEXT_SAIDA. Aborta se nao fechar.
param([string]$Mudanca='set_pin.ps1',[string]$Args1='-Pin 1 -Stream 1',[string]$Usuario='admin')
$s='C:\TATA_Visual\scripts'; $log='C:\TATA_Visual\evidencias\mudancas.log'
function L($m){ "$(Get-Date -Format s) $m" | Tee-Object -FilePath $log -Append }
function Run($f,$a){ & powershell -NoProfile -ExecutionPolicy Bypass -File "$s\$f" @($a -split ' ' | ? {$_}) | Out-Host; return [int]$LASTEXITCODE }
$p=Get-Process SIMNext -ErrorAction SilentlyContinue | select -First 1
if($p){ if($p.MainWindowTitle -ne 'SIM Next - Login'){ L "ciclo_do_login: SIM Next nao esta no login ('$($p.MainWindowTitle)') - abortado"; exit 2 }
  [void]$p.CloseMainWindow(); if(-not $p.WaitForExit(30000)){ L "ciclo_do_login: tela de login nao fechou em 30 s - abortado"; exit 1 }; L "ciclo_do_login: SIM Next fechado a partir do login" }
$rc=Run $Mudanca $Args1; L "ciclo_do_login: mudanca rc=$rc"
$fim=(Get-Date).AddSeconds(60); do { Start-Sleep 3; $r=Run 'login_simnext.ps1' '-SoLer' } until($r -eq 0 -or (Get-Date) -gt $fim)
$rc=Run 'login_simnext.ps1' "-Usuario $Usuario"; L "ciclo_do_login: login rc=$rc"
Start-Sleep 25; $rc=Run 'fechar_aviso.ps1' ''; Start-Sleep 20; $rc=Run 'fechar_aviso.ps1' ''
L "ciclo_do_login: fim"
