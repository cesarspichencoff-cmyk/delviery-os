# Cria o codigo do aviso no celular (canal do ntfy) e a tarefa do Windows que mantem o vigia ligado. O codigo fica cifrado (DPAPI) e e mostrado UMA vez, para por no app.
# Quem tiver o codigo le os avisos: nao divulgar. Desfazer: Unregister-ScheduledTask 'TATA Visual vigia'; apagar segredo\aviso.xml.
$seg='C:\TATA_Visual\segredo'; $f="$seg\aviso.xml"; New-Item $seg -ItemType Directory -Force | Out-Null
if(Test-Path $f){ 'codigo ja existe, nada mudado' } else {
  $abc='abcdefghjkmnpqrstuvwxyz23456789'; $by=New-Object byte[] 64; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($by)
  $k=-join (@($by | ? { $_ -lt 248 }) | select -First 16 | % { $abc[$_ % 31] }); $cod="aviso-$($k.Substring(0,4))-$($k.Substring(4,4))-$($k.Substring(8,4))-$($k.Substring(12,4))"
  New-Object Management.Automation.PSCredential 'aviso',(ConvertTo-SecureString $cod -AsPlainText -Force) | Export-Clixml $f; "codigo: $cod" }
$vbs='C:\TATA_Visual\scripts\oculto.vbs'
[IO.File]::WriteAllText($vbs,"' Roda um .ps1 sem abrir janela`r`nCreateObject(""WScript.Shell"").Run ""powershell -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File """""" & WScript.Arguments(0) & """""""", 0, False`r`n")
$a=New-ScheduledTaskAction -Execute 'wscript.exe' -Argument "//B `"$vbs`" `"C:\TATA_Visual\scripts\guarda_dvr.ps1`""
$t=New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 10)
$s=New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 5)
Register-ScheduledTask -TaskName 'TATA Visual vigia' -Action $a -Trigger $t -Settings $s -Description 'Religa o vigia das cameras (guarda_dvr.js) se ele parar' -Force | % { "tarefa: $($_.TaskName) $($_.State)" }
