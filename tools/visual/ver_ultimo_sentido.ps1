param([int]$N=7,[int]$SensorPid=0)
$f=Get-ChildItem C:\TATA_Visual\evidencias\sentido_*.csv | sort LastWriteTime | select -Last 1
"$(Get-Date -Format s) arquivo $($f.Name) $($f.Length) bytes"
Get-Content $f.FullName | select -Last $N
if($SensorPid){ Get-Process -Id $SensorPid -ErrorAction SilentlyContinue | % { "sensor pid $($_.Id) cpu_total $([math]::Round($_.CPU,1)) s  RAM $([math]::Round($_.WorkingSet64/1MB)) MB" } }
Get-Content C:\TATA_Visual\evidencias\monitor_saude.csv | select -Last 2
