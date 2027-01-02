# Liga o coletor de gestao do salao (r1). So registra UMA tarefa nova, escondida, a cada 2 min. Nao mexe em nenhuma outra.
# Desfazer: desfazer-salao-gestao-r1.ps1. Parar por agora: Disable-ScheduledTask -TaskName 'TATA-ITAIM-Salao-Gestao-R1'.
$ErrorActionPreference='Stop'; $n='TATA-ITAIM-Salao-Gestao-R1'; $p=Split-Path -Parent $MyInvocation.MyCommand.Path
if(Get-ScheduledTask -TaskName $n -ErrorAction SilentlyContinue){ throw "A tarefa $n ja existe." }
foreach($f in 'consulta-salao-gestao-r1.ps1','salao-gestao-regras-r1.mjs','salao-gestao-r1.mjs','salao-gestao-r1-oculto.vbs'){ if(-not (Test-Path (Join-Path $p $f))){ throw "Falta $f" } }
$a=New-ScheduledTaskAction -Execute "$env:WINDIR\System32\wscript.exe" -Argument "//B //Nologo `"$p\salao-gestao-r1-oculto.vbs`""
$t=New-ScheduledTaskTrigger -Daily -At '00:01'; $t.Repetition=(New-ScheduledTaskTrigger -Once -At '00:01' -RepetitionInterval (New-TimeSpan -Minutes 2) -RepetitionDuration (New-TimeSpan -Hours 24)).Repetition
$s=New-ScheduledTaskSettingsSet -Hidden -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Seconds 100) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable
Register-ScheduledTask -TaskName $n -Action $a -Trigger $t -Settings $s -Description 'Salao: le o caixa (so leitura) e entrega mesas, pessoas, descontos e cortesias ao DeliveryOS. Nao grava no Teknisa.' | Out-Null
"Tarefa $n ligada."
