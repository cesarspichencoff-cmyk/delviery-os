# Estado da sincronizacao de horario (somente leitura): servico w32time, configuracao NTP, e campos SyncTime do SIM Next.
Get-Service w32time | Select Name,Status,StartType | Format-List | Out-String
(w32tm /query /configuration) | Select-String 'NtpServer|^Type|Enabled|SpecialPollInterval' | % { $_.Line.Trim() }
Select-String -Path C:\TATA_Visual\evidencias\settings_log.txt -Pattern 'SyncTime' | Select -First 2 | % { ($_.Line -split ';' | ? { $_ -match 'SyncTime|StartWithWindows|ExhibitLastView' }) -join ';' }
