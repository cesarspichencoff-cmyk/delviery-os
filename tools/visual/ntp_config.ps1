# Aponta o cliente NTP do Windows para servidores explicitos e sincroniza. Backup da configuracao antes.
# Rollback (estado anterior era Type=NTP, NtpServer=time.windows.com,0x9): w32tm /config /manualpeerlist:"time.windows.com,0x9" /syncfromflags:manual /update
# Resultado 20/12/2026 13:11: fonte "Free-running System Clock" -> "a.ntp.br,0x8"; desvio +39,08 s -> -0,0008 s.
$log='C:\TATA_Visual\evidencias\mudancas.log'
function L($m){ "$(Get-Date -Format s) $m" | Tee-Object -FilePath $log -Append }
$bk="C:\TATA_Visual\backup_inicial\ntp_config_antes_$(Get-Date -Format yyyyMMdd_HHmmss).txt"
(w32tm /query /configuration) + '---source---' + (w32tm /query /source) + '---peers---' + (w32tm /query /peers) | Out-File $bk
reg query HKLM\SYSTEM\CurrentControlSet\Services\W32Time\Parameters 2>&1 | Out-File $bk -Append
L "backup config NTP: $bk"
L ("fonte antes: " + ((w32tm /query /source) -join ' '))
$c=(w32tm /config /manualpeerlist:"a.ntp.br,0x8 time.windows.com,0x8" /syncfromflags:manual /update 2>&1) -join ' '
L "w32tm /config: $c"
Start-Sleep 5
$r=(w32tm /resync /force 2>&1) -join ' '
L "w32tm /resync: $r"
Start-Sleep 3
L ("fonte depois: " + ((w32tm /query /source) -join ' '))
L ("relogio depois: " + (w32tm /stripchart /computer:a.ntp.br /samples:1 /dataonly | Select -Last 1))
