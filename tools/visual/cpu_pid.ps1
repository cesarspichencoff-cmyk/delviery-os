# % de CPU (da maquina inteira) de um processo, medido em $Seg segundos. Somente leitura.
param([int]$Id,[int]$Seg=20)
$p=Get-Process -Id $Id -ErrorAction Stop; $c0=$p.TotalProcessorTime.TotalSeconds; Start-Sleep $Seg
$p.Refresh(); $c1=$p.TotalProcessorTime.TotalSeconds; $n=[Environment]::ProcessorCount
"pid=$Id cpu=$([math]::Round(100*($c1-$c0)/($Seg*$n),1))% da maquina ($n nucleos) ram=$([math]::Round($p.WorkingSet64/1MB)) MB"
