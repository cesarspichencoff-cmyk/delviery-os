# A cada minuto, recalcula os eventos da japona/porta da peixaria a partir do CSV mais recente do sensor.
# So numeros -> texto. Grava evidencias\peixaria_eventos.txt (sobrescreve) e acumula novos eventos em peixaria_historico.txt.
param([string]$Ate='2026-12-22T00:30:00',[string]$Limites='--lumMin=50 --lumMax=90 --azulMin=14 --foraMin=95')
$ev='C:\TATA_Visual\evidencias'; $vistos=@{}
if(Test-Path "$ev\peixaria_historico.txt"){ Get-Content "$ev\peixaria_historico.txt" | % { $vistos[$_]=1 } }
while((Get-Date) -lt [datetime]$Ate){
  $f=Get-ChildItem "$ev\sentido_*.csv" | sort LastWriteTime | select -Last 1
  $saida=& node C:\TATA_Visual\scripts\eventos_japona.js $f.FullName $Limites.Split(' ') 2>&1
  (@("atualizado $(Get-Date -Format s) | fonte $($f.Name)")+$saida) | Out-File "$ev\peixaria_eventos.txt" -Encoding utf8
  foreach($l in $saida){ if("$l" -match '^\d{4}-' -and -not $vistos["$l"]){ $vistos["$l"]=1; "$l" | Out-File "$ev\peixaria_historico.txt" -Append -Encoding utf8 } }
  Start-Sleep 60 }
