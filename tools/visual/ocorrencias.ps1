# Toda noite, sozinho: faz a folha de quem entrou SEM japona na peixaria dos dias que faltam, a folha de momentos suspeitos de ontem (so para conferir: nao entra na pasta sozinha) e depois a pasta de ocorrencias do mes (ocorrencias.js). So neste computador, nada vai para fora.
# Uso: ocorrencias.ps1            roda agora (e o que a tarefa do Windows chama)
#      ocorrencias.ps1 -Instala   cria a tarefa 'TATA ocorrencias', todo dia as 01:10, sem janela; se o computador estava desligado, roda quando ligar. Desfazer: Unregister-ScheduledTask 'TATA ocorrencias'
param([switch]$Instala)
$base='C:\TATA_Visual'; $sc="$base\scripts"
if($Instala){
  $a=New-ScheduledTaskAction -Execute 'wscript.exe' -Argument "//B `"$sc\oculto.vbs`" `"$sc\ocorrencias.ps1`""
  $s=New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 5)
  Register-ScheduledTask -TaskName 'TATA ocorrencias' -Action $a -Trigger (New-ScheduledTaskTrigger -Daily -At '01:10') -Settings $s -Description 'Fotos e resumo do mes em C:\TATA_Visual\ocorrencias' -Force | % { "tarefa: $($_.TaskName) $($_.State)" }; exit }
[Diagnostics.Process]::GetCurrentProcess().PriorityClass='BelowNormal'; $log="$base\evidencias\ocorrencias.log"; $dizer={ param($m) Add-Content $log "$(Get-Date -Format s) $m" }
$trava=New-Object Net.Sockets.TcpListener([Net.IPAddress]::Loopback,47813); $trava.ExclusiveAddressUse=$true; try{ $trava.Start() }catch{ 'ja esta rodando'; exit 3 }
# pesa mais de 1 h por dia de folha: so de madrugada. Ordem: momentos suspeitos de ontem (58 min no maximo: 10 de video e 48 de conta, em 3 cameras; em 30/12 a peixaria usou a noite toda e eles ficaram sem vez), peixaria de ontem, resumo, e os dias atrasados da peixaria enquanto houver noite (os videos ficam 7 dias)
$noite={ $h=(Get-Date).TimeOfDay.TotalHours; $h -ge 0.75 -and $h -le 5 }; $tem={ param($f,$d) (Test-Path "$base\evidencias\$f") -and @(Get-Content "$base\evidencias\$f" | ? { $_.StartsWith($d) }).Count }
$peixaria={ param($d) if((& $noite) -and -not (& $tem 'peixaria_sem_japona.csv' "$d,") -and (& $tem 'peixaria_aberturas.csv' $d)){ & $dizer "peixaria $d`: $(powershell -NoProfile -ExecutionPolicy Bypass -File "$sc\quem_entrou.ps1" -Dia $d 2>$null | ? { $_ -notmatch 'svn version' } | select -Last 1)" } }
$dia={ param($k) (Get-Date).Date.AddDays(-$k).ToString('yyyy-MM-dd') }; $d=& $dia 1
# folhas do sushi e das mesas de ontem, e as que faltaram nos 2 dias antes: leves, podem sair tambem de dia (computador desligado de madrugada). Prontas antes do boletim da manha
foreach($k in 1..3){ $x=& $dia $k; foreach($j in @(@('sushi','SUSHI',20,"^SUSHI_$x`_\d{4}\.jpg$"),@('mesas','MESAS',14,"^MESAS_$x`_C\d+_\d{4}\.jpg$"))){ $conta={ @(Get-ChildItem "$base\clipes\$($j[0])" -Filter "$($j[1])_$x*.jpg" -EA SilentlyContinue | ? { $_.Name -match $j[3] }).Count }
  if((& $conta) -lt $j[2]){ $h0=Get-Date; $null=powershell -NoProfile -ExecutionPolicy Bypass -File "$sc\$($j[0])_do_dia.ps1" -Dia $x 2>$null; & $dizer "folhas $($j[0]) $x`: $(& $conta) em $([math]::Round(((Get-Date)-$h0).TotalMinutes,1)) min" } } }
# comer escondido, por algo no bolso: separa ate 24 momentos por camera, so de ontem. So o que uma pessoa confirmar entra na pasta (ocorrencias.js juntar)
if((& $noite) -and -not (& $tem 'momentos_suspeitos.csv' "$d,")){ & $dizer "suspeitas $d`: $((powershell -NoProfile -ExecutionPolicy Bypass -File "$sc\momentos_suspeitos.ps1" -Dia $d -Cams A7,A6,A4 -Minutos 10 -MinutosConta 48 2>$null) -join ' | ')" }
& $peixaria $d
& $dizer "$(node "$sc\ocorrencias.js" 2>&1)"
$n=0; foreach($k in 2..6){ $x=& $dia $k; if((& $noite) -and -not (& $tem 'peixaria_sem_japona.csv' "$x,")){ & $peixaria $x; $n++ } }; if($n){ & $dizer "$(node "$sc\ocorrencias.js" 2>&1)" }
