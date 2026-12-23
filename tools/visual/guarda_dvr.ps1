# Liga o vigia guarda_dvr.js escondido, com o usuario comum 'visualiza' e o codigo do aviso lidos do cofre cifrado. Nunca usa administrador.
# Se ja estiver rodando, nao faz nada: a tarefa do Windows "TATA Visual vigia" chama a cada 10 min e o religa depois de queda ou reinicio.
# Liga tambem o vigia da porta da peixaria (peixaria_porta.ps1) quando ele nao esta rodando.
# -Trocar: para so o guarda_dvr.js e liga de novo. -TesteAviso "texto": manda um aviso de teste ao celular.
param([string]$Ate='',[switch]$Trocar,[string]$TesteAviso='')
$js='C:\TATA_Visual\scripts\guarda_dvr.js'; $seg='C:\TATA_Visual\segredo'; $node=(Get-Command node).Source
$porta={ param($n) [bool]([Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners() | ? { $_.Port -eq $n }) }; $viva={ & $porta 47811 } # a trava de cada vigia: 47811 geral, 47812 porta da peixaria (ligado antes de abrir o cofre: ele nao recebe o codigo do aviso)
$pp='C:\TATA_Visual\scripts\peixaria_porta.ps1'; if(-not $TesteAviso -and (Test-Path $pp) -and -not (& $porta 47812)){ [void](Start-Process powershell -ArgumentList "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File $pp" -WindowStyle Hidden); 'liguei o vigia da porta da peixaria' }
foreach($d in 'A','B'){ $f="$seg\dvr_$d.xml"; if(Test-Path $f){ $c=Import-Clixml $f; [Environment]::SetEnvironmentVariable("G_${d}_U",$c.UserName); [Environment]::SetEnvironmentVariable("G_${d}_P",$c.GetNetworkCredential().Password) } }
if(Test-Path "$seg\aviso.xml"){ $env:G_AVISO=(Import-Clixml "$seg\aviso.xml").GetNetworkCredential().Password }
if($TesteAviso){ & $node $js --aviso $TesteAviso; exit }
if((& $viva) -and -not $Trocar){ 'guarda ja esta rodando'; exit }
if(& $viva){ $q=Get-Process -Id ([int](Get-Content C:\TATA_Visual\evidencias\guarda.pid)) -EA SilentlyContinue; if($q.ProcessName -eq 'node'){ Stop-Process -Id $q.Id -Force }; for($i=0;(& $viva) -and $i -lt 20;$i++){ Start-Sleep -Milliseconds 500 } }
$p=Start-Process $node -ArgumentList "$js $Ate" -WindowStyle Hidden -PassThru; try{ $p.PriorityClass='BelowNormal' }catch{}
"guarda ligado, id $($p.Id)"; "$(Get-Date -Format s) guarda_dvr ligado, id $($p.Id)" | Out-File C:\TATA_Visual\evidencias\mudancas.log -Append
