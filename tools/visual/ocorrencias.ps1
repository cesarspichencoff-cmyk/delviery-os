# Toda noite, sozinho: faz a folha de quem entrou na peixaria dos dias que faltam e depois a pasta de ocorrencias do mes (ocorrencias.js). So neste computador, nada vai para fora.
# Uso: ocorrencias.ps1            roda agora (e o que a tarefa do Windows chama)
#      ocorrencias.ps1 -Instala   cria a tarefa 'TATA ocorrencias', todo dia as 03:10, sem janela; se o computador estava desligado, roda quando ligar. Desfazer: Unregister-ScheduledTask 'TATA ocorrencias'
param([switch]$Instala)
$base='C:\TATA_Visual'; $sc="$base\scripts"
if($Instala){
  $a=New-ScheduledTaskAction -Execute 'wscript.exe' -Argument "//B `"$sc\oculto.vbs`" `"$sc\ocorrencias.ps1`""
  $s=New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 5)
  Register-ScheduledTask -TaskName 'TATA ocorrencias' -Action $a -Trigger (New-ScheduledTaskTrigger -Daily -At '03:10') -Settings $s -Description 'Fotos e resumo do mes em C:\TATA_Visual\ocorrencias' -Force | % { "tarefa: $($_.TaskName) $($_.State)" }; exit }
[Diagnostics.Process]::GetCurrentProcess().PriorityClass='BelowNormal'; $log="$base\evidencias\ocorrencias.log"; $dizer={ param($m) Add-Content $log "$(Get-Date -Format s) $m" }
$trava=New-Object Net.Sockets.TcpListener([Net.IPAddress]::Loopback,47813); $trava.ExclusiveAddressUse=$true; try{ $trava.Start() }catch{ 'ja esta rodando'; exit 3 }
# a folha da peixaria pesa mais de 1 h: so de madrugada. O dia que ficar para tras entra na noite seguinte (os videos ficam 7 dias)
foreach($k in 6..1){ $d=(Get-Date).Date.AddDays(-$k).ToString('yyyy-MM-dd'); $h=(Get-Date).TimeOfDay.TotalHours; if($h -lt 0.75 -or $h -gt 5){ & $dizer 'fora da madrugada: folha da peixaria fica para a noite'; break }
  if((Test-Path "$base\evidencias\peixaria_japona.csv") -and (Get-Content "$base\evidencias\peixaria_japona.csv" | ? { $_.StartsWith("$d,") })){ continue }
  if(-not (Get-Content "$base\evidencias\peixaria_aberturas.csv" | ? { $_.StartsWith($d) })){ continue }
  & $dizer "peixaria $d`: $(powershell -NoProfile -ExecutionPolicy Bypass -File "$sc\quem_entrou.ps1" -Dia $d 2>$null | select -Last 1)" }
& $dizer "$(node "$sc\ocorrencias.js" 2>&1)"
