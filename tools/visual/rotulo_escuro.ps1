# Rotulo do estado "escuro" da peixaria (porta aberta? alguem na frente?): quando o recorte B16_japona fica escuro
# e parado por 20 s, captura UMA vez a celula B16 em tmp\ (temporaria: ver e apagar). No maximo $Max capturas, 10 min de intervalo.
param([int]$Max=2,[string]$Ate='2026-12-21T23:30:00',[int]$EscuroMax=58,[int]$AzulMin=14)
$ev='C:\TATA_Visual\evidencias'; $log="$ev\mudancas.log"; $feitas=0; $ultima=[datetime]::MinValue; $seguidas=0; $visto=''
while((Get-Date) -lt [datetime]$Ate -and $feitas -lt $Max){
  Start-Sleep 5
  $f=Get-ChildItem "$ev\sentido_*.csv" | sort LastWriteTime | select -Last 1
  $l=Get-Content $f.FullName -Tail 12 | ? { $_ -like '*,B16_japona,ok,*' } | select -Last 1
  if(-not $l -or $l -eq $visto){ continue }; $visto=$l; $c=$l.Split(',')
  $lum=[double]$c[7]; $az=[double]$c[11]; $mot=[double]$c[4]
  if($lum -le $EscuroMax -and $az -lt $AzulMin -and $mot -le 4){ $seguidas++ } else { $seguidas=0 }
  if($seguidas -ge 4 -and ((Get-Date)-$ultima).TotalMinutes -ge 10){
    $feitas++; $ultima=Get-Date; $seguidas=0; $arq="C:\TATA_Visual\tmp\rotulo_escuro_$feitas.png"
    & C:\TATA_Visual\scripts\recorte_celula.ps1 -Linha 1 -Coluna 1 -Escala 4 -Saida $arq | Out-Null
    "$(Get-Date -Format s) rotulo_escuro: captura $feitas ($arq, temporaria) - recorte escuro ha 20 s (lum $lum azul $az)" | Out-File $log -Append } }
"$(Get-Date -Format s) rotulo_escuro: encerrado com $feitas captura(s)" | Out-File $log -Append
