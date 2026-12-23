# Pacote de qualidade, nomes e relogio dos 2 DVRs. Rodar com a loja vazia. Conta SO por DVR_UA/DVR_PA/DVR_UB/DVR_PB.
# -Passo medir | plano (so mostra o que seria aplicado) | qualidade | nomes | relogio | hora. Cada aplicacao grava a volta em backup_inicial (ajustar_dvr.js) e e conferida.
param([string]$Passo='medir',[ValidateSet('CBR','VBR')][string]$Taxa='CBR')
$S='C:\TATA_Visual\scripts'; $j="$S\ajustar_dvr.js"; $T='C:\TATA_Visual\tmp'; $ipA='192.168.0.52'; $ipB='192.168.0.60'
function Conta($d){ $env:DVR_U=[Environment]::GetEnvironmentVariable("DVR_U$d"); $env:DVR_P=[Environment]::GetEnvironmentVariable("DVR_P$d") }
function Mede($ip,$c){ $env:RTSP_URL="rtsp://$($env:DVR_U -replace '@','%40'):$($env:DVR_P -replace '@','%40')@${ip}:554/cam/realmonitor?channel=$c&subtype=0"; "  canal ${c}: " + (node "$S\testar_rtsp.js" | select -Last 1); Remove-Item Env:RTSP_URL }
function Aplica($ip,$o,$nome){ $o | ConvertTo-Json | Out-File "$T\$nome.json" -Encoding ascii; node $j $ip aplicar "$T\$nome.json" $nome | select -Last 2 }
# canal = resolucao, quadros/s, kbps da gravacao. Tabela comum, nunca [ordered]: com numero, a [ordered] devolve pela POSICAO e troca os valores entre as cameras (aconteceu em 23/12, desfeito em 2 min)
$A=@{1='1280x720',15,768;2='1280x720',15,768;3='1280x720',15,768;4='1920x1080',15,1536;6='1280x720',15,768;7='1920x1080',15,1536}
$B=@{2='1920x1080',7,512;3='1280x720',12,512;4='1280x720',12,512;5='1920x1080',12,1024;6='1920x1080',12,1536;7='1920x1080',12,1536;8='1920x1080',12,1536;9='1920x1080',12,1536;10='1920x1080',15,2048;11='1920x1080',12,1536;12='1920x1080',12,1024;13='1920x1080',12,1536;14='1920x1080',12,1536;16='1920x1080',12,1536}
function Qual($m){ $o=[ordered]@{}; foreach($c in ($m.Keys | sort)){ $v=$m[$c]; if($v.Count -ne 3){ throw "canal $c sem valores" }; foreach($f in 0,1,2){ $k="Encode[$($c-1)].MainFormat[$f].Video" # 0 = gravacao continua, 1 = por movimento (madrugada e tarde), 2 = por alarme. Em 23/12 so o 0 foi trocado e a madrugada ficou com a imagem antiga
     $o["$k.resolution"]=$v[0]; $o["$k.FPS"]="$($v[1])"; $o["$k.GOP"]="$(2*$v[1])"; $o["$k.BitRate"]="$($v[2])"; if($Taxa -eq 'VBR'){ $o["$k.BitRateControl"]='VBR'; $o["$k.Quality"]='6' } }
   if($c -eq 10){ continue } # caixa: a imagem do mosaico fica como estava
   # imagem do mosaico: 7 quadros/s e 192 kbps. Medido em 23/12 (SIM Next, % da maquina): antes 38,5 | 10x384 = 52 | 10x160 = 45 | 7x192 = 37,6
   $e="Encode[$($c-1)].ExtraFormat[0].Video"; $o["$e.FPS"]='7'; $o["$e.GOP"]='14'; $o["$e.BitRate"]='192' }; $o }
"$(Get-Date -Format s) passo $Passo"
switch($Passo){
 'medir' { Conta A; 'A'; 4,7 | % { Mede $ipA $_ }; Conta B; 'B (10 ja e taxa variavel, 9 e fixa)'; 9,10,16 | % { Mede $ipB $_ } }
 'plano' { foreach($d in 'A','B'){ $d; $q=Qual $(if($d -eq 'A'){$A}else{$B}); $q.Keys | ? { $_ -match 'Main.*(resolution|FPS|BitRate)$' } | % { "  $_ = $($q[$_])" } } }
 'qualidade' { Conta A; 'A'; Aplica $ipA (Qual $A) 'qualidade_A'; Conta B; 'B'; Aplica $ipB (Qual $B) 'qualidade_B' }
 'nomes' { $n=@{A=@{1='Armarios';2='Lavagem';3='Preparo';4='Estoque';6='Bancada';7='Cozinha quente'};B=@{2='Planta';3='Varanda 1';4='Salao 1';5='Sushibar';6='Salao 2';7='Calcada';8='Varanda 2';9='Bar';11='Motoboys';12='Balcao';13='Cozinha';14='Sacolas';16='Peixaria'}}
   foreach($d in 'A','B'){ Conta $d; $o=[ordered]@{}; foreach($c in ($n[$d].Keys | sort)){ $o["ChannelTitle[$($c-1)].Name"]=$n[$d][$c] }; $d; Aplica $(if($d -eq 'A'){$ipA}else{$ipB}) $o "nomes_$d" } }
 'relogio' { foreach($d in 'A','B'){ Conta $d; $d; Aplica $(if($d -eq 'A'){$ipA}else{$ipB}) ([ordered]@{'NTP.Address'='a.ntp.br';'NTP.Enable'='true'}) "relogio_$d" } }
 'hora' { foreach($d in 'A','B'){ Conta $d; $ip=$(if($d -eq 'A'){$ipA}else{$ipB}); "$d DVR " + (node $j $ip caps 'global.cgi?action=getCurrentTime') + " | PC $(Get-Date -Format HH:mm:ss)" } }
}
