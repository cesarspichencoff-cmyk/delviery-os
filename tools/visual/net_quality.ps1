# Qualidade de rede ate os DVRs: perda, latencia (ICMP) e tempo de handshake TCP 37777/554/80. Somente leitura.
param([int]$N=60)
$out="C:\TATA_Visual\evidencias\net_quality_$(Get-Date -Format yyyyMMdd_HHmmss).txt"
Get-NetAdapter | ? Status -eq 'Up' | select Name,InterfaceDescription,LinkSpeed,MacAddress | ft -auto | Out-String | Out-File $out
foreach($h in '192.168.0.52','192.168.0.60','192.168.0.1'){
  $p=New-Object Net.NetworkInformation.Ping; $ok=0; $t=@()
  for($i=0;$i -lt $N;$i++){ try{$r=$p.Send($h,1000); if($r.Status -eq 'Success'){$ok++; $t+=$r.RoundtripTime}}catch{}; Start-Sleep -Milliseconds 200 }
  $m=$t|Measure-Object -Average -Maximum -Minimum
  "ICMP $h : enviados=$N recebidos=$ok perda=$([math]::Round(100*($N-$ok)/$N,1))% rtt_med=$([math]::Round($m.Average,1))ms max=$($m.Maximum) min=$($m.Minimum) ttl=$($r.Options.Ttl)" | Out-File $out -Append
}
foreach($h in '192.168.0.52','192.168.0.60'){ foreach($port in 37777,554,80){
  $ts=@(); $fail=0
  for($i=0;$i -lt 10;$i++){ $c=New-Object Net.Sockets.TcpClient; $sw=[Diagnostics.Stopwatch]::StartNew(); $a=$c.BeginConnect($h,$port,$null,$null); if($a.AsyncWaitHandle.WaitOne(2000) -and $c.Connected){$ts+=$sw.ElapsedMilliseconds}else{$fail++}; $c.Close() }
  $m=$ts|Measure-Object -Average -Maximum
  "TCP $h`:$port handshake med=$([math]::Round($m.Average,1))ms max=$($m.Maximum)ms falhas=$fail/10" | Out-File $out -Append } }
Get-Content $out
