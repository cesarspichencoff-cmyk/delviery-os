# Baseline de desempenho via WMI (independente de idioma). Somente leitura.
param([int]$Segundos=60,[string]$Rotulo='baseline')
$out="C:\TATA_Visual\evidencias\perf_$Rotulo`_$(Get-Date -Format yyyyMMdd_HHmmss).txt"
$cores=(Get-CimInstance Win32_ComputerSystem).NumberOfLogicalProcessors
$tot=@(); $free=@(); $procs=@{}
$fim=(Get-Date).AddSeconds($Segundos)
while((Get-Date) -lt $fim){
  $tot+=(Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor -Filter "Name='_Total'").PercentProcessorTime
  $free+=(Get-CimInstance Win32_PerfFormattedData_PerfOS_Memory).AvailableMBytes
  foreach($p in Get-CimInstance Win32_PerfFormattedData_PerfProc_Process | ? {$_.Name -notin '_Total','Idle'}){
    $n=$p.Name -replace '#\d+$',''; if(-not $procs[$n]){$procs[$n]=@{cpu=New-Object System.Collections.ArrayList;ws=0}}
    [void]$procs[$n].cpu.Add([double]$p.PercentProcessorTime/$cores); $procs[$n].ws=[math]::Max($procs[$n].ws,[math]::Round($p.WorkingSetPrivate/1MB)) }
  Start-Sleep -Seconds 3 }
$a=$tot|Measure-Object -Average -Maximum; $m=$free|Measure-Object -Average -Minimum
"Rotulo=$Rotulo amostras=$($tot.Count) nucleos=$cores inicio=$((Get-Date).AddSeconds(-$Segundos))" | Out-File $out
"CPU_TOTAL med=$([math]::Round($a.Average,1))% max=$($a.Maximum)%   RAM_LIVRE med=$([math]::Round($m.Average))MB min=$($m.Minimum)MB" | Out-File $out -Append
"--- top processos por CPU media (% da maquina) / memoria privada max (MB)" | Out-File $out -Append
$procs.GetEnumerator() | % { [pscustomobject]@{Proc=$_.Key;CPU_med=[math]::Round((($_.Value.cpu|Measure-Object -Sum).Sum/[math]::Max(1,$tot.Count)),1);PrivMB=$_.Value.ws} } | sort CPU_med -Desc | select -First 15 | ft -auto | Out-String | Out-File $out -Append
"--- top por memoria" | Out-File $out -Append
$procs.GetEnumerator() | % { [pscustomobject]@{Proc=$_.Key;PrivMB=$_.Value.ws} } | sort PrivMB -Desc | select -First 12 | ft -auto | Out-String | Out-File $out -Append
# Nota: na GT 710 o campo utilization.decoder nao existe; use "nvidia-smi -q -d UTILIZATION" (retorna N/A nessa placa).
$smi=Get-ChildItem 'C:\Program Files\NVIDIA Corporation','C:\Windows\System32\DriverStore\FileRepository' -Recurse -Filter nvidia-smi.exe -ErrorAction SilentlyContinue | select -First 1
if($smi){ & $smi.FullName --query-gpu=name,driver_version,utilization.gpu,memory.used,memory.total --format=csv 2>&1 | Out-File $out -Append } else { "nvidia-smi nao encontrado" | Out-File $out -Append }
Get-Content $out
