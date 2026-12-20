# Monitor leve e somente leitura da saude do video ao vivo no Lucas-PC.
# A cada $Intervalo s grava: streams ativos do SIM Next por DVR, CPU% do SIM Next e da maquina, RAM livre.
# Encerra sozinho apos $Horas. Nao toca em DVR, SIM Next ou configuracoes.
param([int]$Intervalo=60,[double]$Horas=24)
$csv='C:\TATA_Visual\evidencias\monitor_saude.csv'
if(-not (Test-Path $csv)){ 'ts,simnext_pid,conn_52,conn_60,tiles_52,tiles_60,simnext_cpu_pct,maquina_cpu_pct,ram_livre_mb,simnext_priv_mb' | Out-File $csv -Encoding ascii }
$fim=(Get-Date).AddHours($Horas); $cores=[Environment]::ProcessorCount
$prev=$null; $prevT=$null
while((Get-Date) -lt $fim){
  try{
    $p=Get-Process SIMNext -ErrorAction SilentlyContinue | select -First 1
    $c52=0;$c60=0;$cpu='';$priv=''
    if($p){
      $cn=Get-NetTCPConnection -OwningProcess $p.Id -State Established -ErrorAction SilentlyContinue
      $c52=@($cn|?{$_.RemoteAddress -eq '192.168.0.52' -and $_.RemotePort -eq 37777}).Count
      $c60=@($cn|?{$_.RemoteAddress -eq '192.168.0.60' -and $_.RemotePort -eq 37777}).Count
      $now=Get-Date; $t=$p.TotalProcessorTime.TotalSeconds
      if($prev -and $prev.Id -eq $p.Id){ $cpu=[math]::Round(100*($t-$prevT)/(($now-$prev.When).TotalSeconds*$cores),1) }
      $prev=[pscustomobject]@{Id=$p.Id;When=$now}; $prevT=$t; $priv=[math]::Round($p.PrivateMemorySize64/1MB)
    }
    $m=(Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor -Filter "Name='_Total'").PercentProcessorTime
    $r=(Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1024
    # tiles = conexoes alem da sessao de controle
    [string]::Format([Globalization.CultureInfo]::InvariantCulture,"{0},{1},{2},{3},{4},{5},{6},{7},{8},{9}",(Get-Date -Format s),$p.Id,$c52,$c60,[math]::Max(0,$c52-1),[math]::Max(0,$c60-1),$cpu,$m,[math]::Round($r),$priv) | Out-File $csv -Append -Encoding ascii
  }catch{ "$(Get-Date -Format s),erro,$($_.Exception.Message -replace ',',';')" | Out-File $csv -Append -Encoding ascii }
  Start-Sleep -Seconds $Intervalo
}
