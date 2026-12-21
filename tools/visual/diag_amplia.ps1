# Diagnostico do travamento ao ampliar: para o sensor (so se for o sentido.ps1), mostra CPU/RAM, GPU, decodificacao e erros recentes.
param([int]$SensorPid=14776)
$log='C:\TATA_Visual\evidencias\mudancas.log'
"agora $(Get-Date -Format s)"
$v=Get-CimInstance Win32_Process -Filter "ProcessId=$SensorPid"
if($v -and $v.CommandLine -match 'sentido.ps1'){ Stop-Process -Id $SensorPid -Force; "$(Get-Date -Format s) sentido: PAUSADO (pid $SensorPid) - Cesar relatou travamento ao ampliar; isolar a causa" | Out-File $log -Append; "sensor pausado pid=$SensorPid" } else { "sensor pid=$SensorPid nao encontrado" }
$os=Get-CimInstance Win32_OperatingSystem; "RAM livre $([math]::Round($os.FreePhysicalMemory/1KB)) MB de $([math]::Round($os.TotalVisibleMemorySize/1KB)) MB | SO $($os.Caption)"
Get-CimInstance Win32_VideoController | % { "GPU '$($_.Name)' driver $($_.DriverVersion) ($($_.DriverDate)) RAM $([math]::Round($_.AdapterRAM/1MB)) MB modo $($_.CurrentHorizontalResolution)x$($_.CurrentVerticalResolution)" }
Get-CimInstance Win32_Processor | % { "CPU '$($_.Name)' carga $($_.LoadPercentage)%" }
"--- maiores consumidores de RAM:"
Get-Process | sort WorkingSet64 -Descending | select -First 8 | % { "{0,-22} {1,6} MB  cpu_total {2,8:N0} s" -f $_.ProcessName,[math]::Round($_.WorkingSet64/1MB),$_.CPU }
"--- monitor (ultimas 6 amostras): ts,pid,conexoes52,conexoes60,tiles52,tiles60,cpu_simnext,cpu_total,ram_livre,..."
Get-Content C:\TATA_Visual\evidencias\monitor_saude.csv | select -Last 6
