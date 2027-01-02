# Mantem aberto o acesso remoto (Desktop Commander) que ja era usado neste computador: se ele nao estiver rodando, abre escondido. Autorizado pelo dono em 01/01/2027.
# Uso: acesso_remoto.ps1            confere e abre se faltar (e o que a tarefa do Windows chama)
#      acesso_remoto.ps1 -Instala   cria a tarefa 'TATA acesso remoto', a cada 5 min enquanto o usuario do Windows estiver aberto, sem janela
#      acesso_remoto.ps1 -Desliga   apaga a tarefa; o que estiver aberto continua ate fechar
#      acesso_remoto.ps1 -Mostra    so diz o que faria
# Nao encerra nada, nao guarda senha e nao muda quem tem acesso: usa a sessao que o proprio programa ja salva. Usa a copia que ja esta no computador, para nao baixar versao nova sozinho.
param([switch]$Instala,[switch]$Desliga,[switch]$Mostra)
$sc='C:\TATA_Visual\scripts'; $log='C:\TATA_Visual\evidencias\acesso_remoto.log'; $nome='TATA acesso remoto'
if($Desliga){ Unregister-ScheduledTask $nome -Confirm:$false; 'tarefa apagada'; exit }
if($Instala){
  $a=New-ScheduledTaskAction -Execute 'wscript.exe' -Argument "//B `"$sc\oculto.vbs`" `"$sc\acesso_remoto.ps1`""
  $t=New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5) -RepetitionDuration (New-TimeSpan -Days 3650)
  $s=New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 2)
  Register-ScheduledTask -TaskName $nome -Action $a -Trigger $t -Settings $s -Description 'Reabre o acesso remoto se ele fechar. Apagar: acesso_remoto.ps1 -Desliga' -Force | % { "tarefa: $($_.TaskName) $($_.State)" }; exit }
# node.exe sem linha de comando legivel foi aberto como administrador: conta como acesso aberto (em 01/01/2027 isso abriu um segundo acesso). So abre se a lista veio inteira e faltou duas vezes, com 20 s no meio
$ver={ $t=@(Get-CimInstance Win32_Process -EA Stop); if($t.Count -lt 20 -or -not @($t | ? { $_.ProcessId -eq $PID -and $_.CommandLine }).Count){ throw 'lista incompleta' }; @($t | ? { $_.Name -eq 'node.exe' -and (-not $_.CommandLine -or ($_.CommandLine -match 'desktop-commander' -and $_.CommandLine -match '\sremote\s*$')) }).Count }
try{ $vivo=& $ver; if(-not $vivo -and -not $Mostra){ Start-Sleep 20; $vivo=& $ver } }catch{ "nao deu para conferir: $($_.Exception.Message)"; exit 2 }
if($vivo -and -not $Mostra){ exit }
$js=Get-ChildItem "$env:LOCALAPPDATA\npm-cache\_npx\*\node_modules\@wonderwhy-er\desktop-commander\dist\index.js" -EA SilentlyContinue | sort LastWriteTime | select -Last 1
if($js){ $exe=(Get-Command node).Source; $arg="`"$($js.FullName)`" remote" } else { $exe='cmd.exe'; $arg='/c npx --yes @wonderwhy-er/desktop-commander@latest remote' }
if($Mostra){ "rodando agora: $vivo"; "abriria: $exe $arg"; exit }
# sem internet ou com a sessao vencida ele fecha logo: no maximo 5 tentativas a cada 2 h, para nao ficar abrindo pagina de login na tela
$lim=(Get-Date).AddHours(-2).ToString('s'); if((Test-Path $log) -and @(Get-Content $log | ? { $_ -match ' aberto, ' -and $_.Substring(0,19) -gt $lim }).Count -ge 5){ exit }
$p=Start-Process $exe -ArgumentList $arg -WindowStyle Hidden -PassThru; Add-Content $log "$(Get-Date -Format s) aberto, id $($p.Id)"
