# Vigia da porta da peixaria: le a GRAVACAO da camera 16 direto do DVR B, em blocos de 2 min, e guarda o video so de quem usa a porta (na ESQUERDA, ao lado da japona).
# Nao usa tela, SIM Next, ordem do mosaico nem monitor ligado. Se o PC ficar desligado, retoma de onde parou (ate 24 h). So leitura no DVR, usuario comum do cofre.
# Em C:\TATA_Visual\clipes\peixaria: porta_AAAAMMDD_hhmmss.dav (video), .jpg (tira) e DIA_AAAA-MM-DD_1.jpg (o dia numa imagem, uma linha por vez que a porta abriu). Apaga sozinho depois de 7 dias tudo o que esta em clipes, e depois de 30 dias o que esta em provas.
# Nao diz quem e a pessoa nem se esta de japona: quem olha e decide e uma pessoa. 'entrou' = empurrou a porta para dentro ('entrou?' = visto em um quadro so). 'saiu?' = a porta abriu para o corredor: quase sempre e saida,
# mas quem PUXA a porta para entrar faz o mesmo movimento (4 de 16 no almoco sorteado de 22/12). A tira mostra qual foi.
# Uso: peixaria_porta.ps1                        liga (uma copia so; a segunda sai sozinha). O guarda_dvr.ps1 religa sozinho.
#      peixaria_porta.ps1 -De '2026-12-22 19:30' -Ate '2026-12-22 20:00' [-Pasta x]     refaz um periodo passado e termina
#      peixaria_porta.ps1 -Medidas x.txt -Dia 2026-12-22 [-Pasta x] [-SoLista]          refaz os videos a partir de medidas ja feitas; -SoLista so escreve as horas
param([string]$De='',[string]$Ate='',[string]$Medidas='',[string]$Dia='',[int]$Bloco=120,[int]$Atraso=40,[int]$Dias=7,[string]$Pasta='C:\TATA_Visual\clipes\peixaria',[switch]$SoLista)
$base='C:\TATA_Visual'; $ev="$base\evidencias"; $sc="$base\scripts"; $estado="$ev\peixaria_porta.estado"; $csv="$ev\peixaria_aberturas.csv"; $vivo=-not ($De -or $Medidas)
$dizer={ param($m) $l="$(Get-Date -Format s) $m"; $l; Add-Content "$ev\peixaria_porta.log" $l }
if($vivo){ $trava=New-Object Net.Sockets.TcpListener([Net.IPAddress]::Loopback,47812); $trava.ExclusiveAddressUse=$true; try{ $trava.Start() }catch{ 'ja ha um vigia da porta ligado'; exit 3 }; $PID | Set-Content "$ev\peixaria_porta.pid" }
if(-not (Test-Path $Pasta)){ [void](New-Item -ItemType Directory $Pasta) }
$cred=Import-Clixml "$base\segredo\dvr_B.xml"; $env:G_B_U=$cred.UserName; $env:G_B_P=$cred.GetNetworkCredential().Password; $node=(Get-Command node).Source
. "$sc\porta_dav.ps1"; Add-Type -AssemblyName System.Drawing; $tmp="$base\tmp\porta_$PID.dav"; $script:g=$null; $script:feitos=@{}; $script:antes=[datetime]::MinValue; $script:comeco=[datetime]::MinValue; $nasceu=Get-Date

# A decisao de cada quadro (E, F, S, M ou nada) esta em [Porta]::Olha, no porta_dav.ps1. Aqui so junto os quadros da mesma passagem (ate 8 s entre um e outro: a porta balanca uns 6 s depois de alguem passar).
function Lado([string]$q,[bool]$cego){ # devolve o nome e a posicao da segunda passagem (-1 = so uma). Interrogacao = apoiado em um quadro so, ou movimento que serve para os dois lados: confira na tira
  if($q.IndexOfAny([char[]]'EF') -lt 0){ return @('perto da porta, sem certeza',-1) } # so sinal fraco: das 22 de 23/12 (09:10 as 14:00), 15 eram uso de verdade e 7 gente parada na frente
  if($cego -and $q[0] -ne 'F'){ return @('usou a porta, lado incerto',-1) } # a gravacao ja comecou com a porta se mexendo: ai so a folha toda aberta (F) diz o lado
  $i=$q.IndexOfAny([char[]]'EFS'); if($q[$i] -eq 'E'){ $j=$q.IndexOf('F',$i); $um=if(@($(if($j -gt 0){ $q.Substring(0,$j) }else{ $q }).ToCharArray() | ? { $_ -eq 'E' }).Count -ge 2){''}else{'?'}; if($j -gt 0){ return @("entrou$um e depois saiu?",$j) }; return @("entrou$um",-1) }
  $j=$q.IndexOf('E',$i); if($j-$i -gt 2){ return @("saiu? e depois entrou$(if($q.IndexOf('EE',$j) -lt 0){'?'})",$j) }; @('saiu?',-1) }
function Monta_Dia([datetime]$d,[switch]$Tudo){ # so a primeira linha de cada tira (5 momentos), 40 aberturas por pagina, largura de celular
  $t=@(Get-ChildItem "$Pasta\porta_$($d.ToString('yyyyMMdd'))_*.jpg" | sort Name); $pag=[int][Math]::Ceiling([double]$t.Count/40)
  for($k=$(if($Tudo){1}else{$pag});$k -ge 1 -and $k -le $pag;$k++){ $s=@($t | select -Skip (40*($k-1)) -First 40); $bm=New-Object Drawing.Bitmap(1360,[int]($s.Count*309),[Drawing.Imaging.PixelFormat]::Format24bppRgb); $gr=[Drawing.Graphics]::FromImage($bm); $gr.Clear([Drawing.Color]::Black); $y=0
    foreach($f in $s){ $i=[Drawing.Image]::FromFile($f.FullName); $gr.DrawImage($i,0,$y,(New-Object Drawing.Rectangle(0,0,$i.Width,([Math]::Min(305,$i.Height)))),[Drawing.GraphicsUnit]::Pixel); $i.Dispose(); $y+=309 }
    $gr.Dispose(); $bm.Save("$Pasta\DIA_$($d.ToString('yyyy-MM-dd'))_$k.jpg",[Drawing.Imaging.ImageFormat]::Jpeg); $bm.Dispose() } }
function Fecha{ $x=$script:g; $script:g=$null; if(-not $x){ return }
  $nome="porta_$($x.ini.ToString('yyyyMMdd_HHmmss'))"; $dur=[int]($x.fim-$x.ini).TotalSeconds; $lado,$seg2=Lado $x.q $x.cego; $ab=2*(@([regex]::Matches($x.q,'E+|F+') | % { $_.Length })+0 | measure -Maximum).Maximum; $nota=if($ab -ge 120){ ", porta aberta por $([int]($ab/60)) min" }elseif($ab -ge 30){ ", porta aberta por $ab s" }else{''}; if($SoLista){ "$($x.ini.ToString('dd/MM HH:mm:ss')) a $($x.fim.ToString('HH:mm:ss')) $lado$nota [$($x.q)]"; return }
  if($dur -gt 240){ $dur=240 } # porta segurada aberta: o video vai ate 4 min (o clipe_dvr.js recusa mais de 80 MB), a legenda diz quanto tempo ficou
  $esp=($x.fim.AddSeconds(10+$Atraso)-(Get-Date)).TotalSeconds; if($esp -gt 0){ Start-Sleep ([int][Math]::Ceiling($esp)) }
  $r="$(& $node "$sc\clipe_dvr.js" B 16 $x.ini.AddSeconds(-10).ToString('yyyy-MM-dd HH:mm:ss') ($dur+20) "$Pasta\$nome.dav" principal)"; $video='sem video'
  if($r -match '"levou_s"'){ $video=$nome; $des=[int]([regex]::Match($r,'relogio_do_dvr":"([+-]?\d+)').Groups[1].Value); $v0=([datetime][regex]::Match($r,'"veio":"([\d\- :]{19})').Groups[1].Value).AddSeconds(-$des) # de madrugada o video pode comecar so quando houve movimento
    $c0=[Math]::Max(0,($x.ini-$v0).TotalSeconds); $c2=if($seg2 -ge 0){ ($x.hs[$seg2]-$v0).TotalSeconds }else{0}
    $em=@($(switch -Wildcard ($lado){ 'saiu[?] e depois*'{$c0,($c0+1),($c2-2),($c2-1),$c2; break} 'entrou*e depois*'{($c0-2),($c0-1),$c0,$c2,($c2+1); break} {$_ -in 'saiu?','usou a porta, lado incerto'}{0,1,2,3,4 | % {$c0+$_-1}; break} default{0,1,2,3,5 | % {$c0+$_-3}} }) | % { [Math]::Max(0.9,$_) }) # 5 momentos no segundo exato: quem entra aparece antes de a porta abrir, quem sai aparece depois
    $passo=2*[Math]::Ceiling([double]($dur+8)/20); $resto=@(); for($e=$c0-4;$e -le $c0+$dur+4;$e+=$passo){ $resto+="$([Math]::Max(0,$e))k" }
    foreach($vez in 1..3){ $o="$(& "$sc\folha_dav.ps1" -Dav "$Pasta\$nome.dav;$Pasta\$nome.dav" -Saida "$Pasta\$nome.jpg" -Desvio $des -Em "$($em -join ',');$($resto -join ',')" -L 270 -Col 5 -Corte '10,0,54,100' -Titulo "$($x.ini.ToString('dd/MM HH:mm:ss'))  $lado$nota" 2>$null)"; if(-not @([regex]::Matches($o,'chaves (\d+) decodificados (\d+)') | ? { [int]$_.Groups[2].Value -lt [int]$_.Groups[1].Value })){ break }; Start-Sleep 20 } } # tira incompleta: tenta de novo
  Add-Content $csv "$($x.ini.ToString('s')),$($x.fim.ToString('s')),$($x.q),$lado,$video"; & $dizer "porta: $($x.ini.ToString('HH:mm:ss')) a $($x.fim.ToString('HH:mm:ss')), $lado$nota [$($x.q)], $video"
  $script:feitos[$x.ini.Date]=1; if($vivo){ Monta_Dia $x.ini } }
function Nota($h,[int[]]$v){ if($script:g -and ($h-$script:g.fim).TotalSeconds -gt 8){ Fecha }; $m=[Porta]::Olha($v,[int]($h-$nasceu.Date).TotalSeconds); if('E','F','S','M' -notcontains $m){ return }
  if(-not $script:g){ $script:g=@{ini=$h;fim=$h;q='';hs=@();cego=(($h-$script:comeco).TotalSeconds -lt 1.5)} }; $script:g.fim=$h; $script:g.q+=$m; $script:g.hs+=$h }

function Quadros($linhas,[datetime]$d0,[double]$ant=-1){ foreach($l in $linhas){ $c=$l.Split(';'); if($c.Count -lt 4 -or $c[2] -notmatch ','){ continue }; $t=[TimeSpan]::Parse($c[1]); if($ant -gt 0 -and $t.TotalSeconds -lt $ant-43200){ $d0=$d0.AddDays(1) }; $ant=$t.TotalSeconds; [pscustomobject]@{h=$d0+$t;v=[int[]]$c[2].Split(',')} } }
function Decide($q){ $q=@($q); foreach($f in $q){ [Porta]::Nasce($f.v) }; foreach($f in $q){ if(($f.h-$script:antes).TotalSeconds -gt 5){ $script:comeco=$f.h }; $script:antes=$f.h; Nota $f.h $f.v } } # primeiro aprende a porta parada em cada luz, depois olha quadro a quadro

if($Medidas){ Decide (Quadros (Get-Content $Medidas) ([datetime]$Dia)); Fecha; if(-not $SoLista){ $script:feitos.Keys | % { Monta_Dia $_ -Tudo }; & $dizer "refeito a partir de $Medidas" }; exit }
if($vivo){ $ini=(Get-Date).AddSeconds(-$Bloco-$Atraso); if(Test-Path $estado){ $x=[datetime](Get-Content $estado); $min=(Get-Date).AddHours(-24); $ini=if($x -lt $min){$min}else{$x} }; $fim=[datetime]::MaxValue
  $q=@(Get-ChildItem "$ev\porta_medidas_*.txt" -EA SilentlyContinue | sort Name | select -Last 2 | % { Quadros (Get-Content $_.FullName -Tail 2500) (Get-Date).Date }); foreach($f in $q){ [Porta]::Nasce($f.v) }; foreach($f in $q){ [void][Porta]::Olha($f.v,0) } } # ja comeca sabendo como e a porta fechada em cada luz
else { $ini=([datetime]$De).AddMinutes(-2); $fim=[datetime]$Ate }
& $dizer "ligado, id $PID, a partir de $($ini.ToString('s'))"; $limpou=[datetime]::MinValue; $falhas=0; $semgrav=$null
while($ini -lt $fim){
  $seg=if($vivo){$Bloco}else{[int][Math]::Min([double]$Bloco,($fim-$ini).TotalSeconds)}; $falta=($ini.AddSeconds($seg+$Atraso)-(Get-Date)).TotalSeconds; if($falta -gt 0){ Start-Sleep -Seconds ([int][Math]::Min(60,[Math]::Ceiling($falta))); continue }
  $t0=Get-Date; $r="$(& $node "$sc\clipe_dvr.js" B 16 $ini.ToString('yyyy-MM-dd HH:mm:ss') $seg $tmp principal)"
  if($r -match '"levou_s"'){ $falhas=0; if($semgrav){ & $dizer "a gravacao da camera 16 voltou no bloco das $($ini.ToString('HH:mm:ss')); faltou desde $($semgrav.ToString('dd/MM HH:mm:ss'))"; $semgrav=$null }; $des=[int]([regex]::Match($r,'relogio_do_dvr":"([+-]?\d+)').Groups[1].Value)
    foreach($vez in 1..5){ $linhas=[Porta]::Run($dll,$tmp,$des,999,'262,286,270,600','225,250,260,600',$true) -split "`r?`n"; $n=[regex]::Match("$linhas",';quadros (\d+) de (\d+)'); $inteiro=-not $n.Success -or [int]$n.Groups[1].Value -ge [int]$n.Groups[2].Value-1; if($inteiro){ break }; if($vez -eq 1){ & $dizer "computador ocupado: li $($n.Groups[1].Value) de $($n.Groups[2].Value) quadros das $($ini.ToString('HH:mm:ss')), repetindo" }; Start-Sleep 20 } # nunca aceita calado um bloco pela metade: foi assim que quase se perderam passagens em 23/12 08:33
    if(-not $inteiro){ & $dizer "bloco das $($ini.ToString('HH:mm:ss')) ficou incompleto: $($n.Groups[1].Value) de $($n.Groups[2].Value) quadros" }; Remove-Item $tmp -EA SilentlyContinue; if($vivo){ Add-Content "$ev\porta_medidas_$($ini.ToString('yyyyMMdd')).txt" ($linhas | ? { $_ -match ',' }) }
    Decide (Quadros $linhas $ini.Date $ini.TimeOfDay.TotalSeconds) }
  elseif($r -match 'resposta 400|sem video'){ $falhas=0; if($vivo -and -not $semgrav){ $semgrav=$ini; & $dizer "sem gravacao da camera 16 a partir das $($ini.ToString('HH:mm:ss'))" } } # ela grava 24 h desde 24/12 09:34: falta de gravacao agora e defeito e fica escrita. Antes, fora do horario continuo, era falta de movimento (ate 22/12 21:30) ou movimento sem pessoa reconhecida (depois)
  elseif($r -match '401'){ & $dizer 'login recusado: espero 40 min'; Start-Sleep 2400; continue }
  elseif($vivo -and -not $r){ $falhas++; if($falhas -lt 3){ Start-Sleep 15; continue }; & $dizer "nao ouco mais o programa de video (o arquivo chega, a resposta vem vazia): reinicio, sem pular o bloco das $($ini.ToString('HH:mm:ss'))"; break } # 30/12 16:13: o vigia ficou 2 h 30 assim, pulando blocos, com o DVR respondendo em 1 s a outro programa. A tarefa do Windows religa em ate 10 min e retoma daqui
  else { $falhas++; if($falhas -eq 1){ & $dizer "DVR nao respondeu: $r" }; if($falhas -lt 20){ Start-Sleep 30; continue }; & $dizer "pulei $($ini.ToString('s'))"; $falhas=0 }
  if($script:g -and ($ini.AddSeconds($seg)-$script:g.fim).TotalSeconds -gt 8){ Fecha }
  $ini=$ini.AddSeconds($seg); if(-not $vivo){ continue }
  $ini.ToString('s') | Set-Content $estado; if(((Get-Date)-$ini).TotalMinutes -gt 10){ Start-Sleep ([int][Math]::Min(60,((Get-Date)-$t0).TotalSeconds)) } # atrasado: trabalha no maximo metade do tempo
  if(((Get-Date)-$limpou).TotalHours -gt 6){ $limpou=Get-Date; $velho=(Get-Date).AddDays(-$Dias); @(Get-ChildItem "$base\clipes" -Recurse -File)+@(Get-ChildItem "$ev\porta_medidas_*.txt")+@(Get-ChildItem "$base\provas" -File -EA SilentlyContinue | ? { $_.LastWriteTime -lt (Get-Date).AddDays(-30) }) | ? { $_.LastWriteTime -lt $velho } | % { Remove-Item $_.FullName; & $dizer "passou do prazo, apagado: $($_.Name)" } }
  if(((Get-Date)-$nasceu).TotalHours -gt 24 -and -not $script:g){ & $dizer 'descanso diario: a tarefa do Windows religa em ate 10 min'; break }
}
Fecha; if(-not $vivo){ $script:feitos.Keys | % { Monta_Dia $_ -Tudo } }; & $dizer 'terminou'
