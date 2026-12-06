# Escritor do laboratório: publica as gerações medidas como a produção publica.
# Recibo no arquivo do dia e latest.json pela MESMA função Atomic do coletor v113 ([IO.File]::Replace).
# Depois de -Atraso ms, o materializador REAL gera o feed. relogio.json diz aos leitores a hora simulada da geração.
param([string]$Lab,[string]$Materializador,[int]$Periodo=6000,[int]$Atraso=1500)
$ErrorActionPreference='Stop'
$u=New-Object System.Text.UTF8Encoding($false)
function Atomic($path,$json,$mtime=$null){
 $tmp=$path+'.'+[guid]::NewGuid().ToString('N')+'.tmp'
 try{[IO.File]::WriteAllText($tmp,$json,$u);if($mtime){[IO.File]::SetLastWriteTimeUtc($tmp,$mtime)};if(Test-Path -LiteralPath $path){$bak=$tmp+".bak";[IO.File]::Replace($tmp,$path,$bak);Remove-Item -LiteralPath $bak -ErrorAction SilentlyContinue}else{[IO.File]::Move($tmp,$path)}}finally{if(Test-Path -LiteralPath $tmp){Remove-Item -LiteralPath $tmp -ErrorAction SilentlyContinue}}
}
$plano=Get-Content -LiteralPath (Join-Path $Lab 'plano.json') -Raw | ConvertFrom-Json
$src=Join-Path $Lab 'salao-live-v113-shadow'; $arq=Join-Path $src $plano.dia
$log=Join-Path $Lab 'escritor.jsonl'; $k=0
foreach($n in $plano.medidos){
 $t0=[DateTimeOffset]::UtcNow
 $json=[IO.File]::ReadAllText((Join-Path $Lab ('recibos-'+$n)),$u)
 $obs=[DateTimeOffset]::Parse(((ConvertFrom-Json $json).observed_at)).ToUnixTimeMilliseconds()
 Atomic (Join-Path $arq $n) $json
 Atomic (Join-Path $Lab 'relogio.json') ('{"k":'+$k+',"obs":'+$obs+',"real":'+[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()+'}')
 Atomic (Join-Path $src 'latest.json') $json ([DateTimeOffset]::FromUnixTimeMilliseconds($obs+1000).UtcDateTime)
 $tl=[DateTimeOffset]::UtcNow
 Start-Sleep -Milliseconds $Atraso
 $out=& node $Materializador --run $Lab 2>&1 | Select-Object -Last 1
 $tf=[DateTimeOffset]::UtcNow
 Add-Content -LiteralPath $log -Value ('{"k":'+$k+',"latest_ms":'+[int]($tl-$t0).TotalMilliseconds+',"feed_ms":'+[int]($tf-$t0).TotalMilliseconds+',"mat":'+(ConvertTo-Json ([string]$out) -Compress)+'}')
 $k++
 $resto=$Periodo-[int]([DateTimeOffset]::UtcNow-$t0).TotalMilliseconds; if($resto -gt 0){Start-Sleep -Milliseconds $resto}
}
Add-Content -LiteralPath $log -Value '{"fim":true}'
