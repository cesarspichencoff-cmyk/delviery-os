# Conferencia por mesa: para cada registro (hora + mesa) mostra a mesa em 4 momentos e o caixa na hora. Serve para desconto, cortesia ou cancelamento, sem procurar video.
# Uso: prova_mesa.ps1 -Quando '2026-12-22 22:14:10' -Mesa 24 -Texto 'abertura da mesa'
#      prova_mesa.ps1 -Lista registros.csv            (uma linha por registro: 2026-12-22 22:14:10;24;texto curto, sem nome de cliente)
#      Com a abertura e o fechamento da conta (...;texto;2026-12-22 20:22:19;2026-12-22 22:48:22) os 4 momentos sao: a conta em 1/3, a conta em 3/4, o fechamento e o pagamento.
#      E o jeito certo para conta baixada no caixa: ela e paga depois que a mesa esvazia, e olhar so a hora do pagamento mostra mesa vazia sem nada de errado.
# Saida: C:\TATA_Visual\provas\mesa24_20261222_221410.jpg. So leitura no DVR (usuario comum do cofre). Fica so neste PC.
# A imagem mostra SE havia gente na mesa. Nao diz se o registro esta certo: mesa transferida, conta fechada antes e cliente no banheiro sao explicacoes normais. Quem decide e uma pessoa.
param([string]$Lista='',[string]$Quando='',[string]$Mesa='',[string]$Texto='',[string]$Minutos='-10,-5,0,5',[string]$Pasta='C:\TATA_Visual\provas',[int]$L=430,[switch]$SemCaixa)
$base='C:\TATA_Visual'; $s="$base\scripts"; $tmp="$base\tmp\prova_$PID"; [void](New-Item -ItemType Directory $tmp -Force); if(-not (Test-Path $Pasta)){ [void](New-Item -ItemType Directory $Pasta) }
$cred=Import-Clixml "$base\segredo\dvr_B.xml"; $env:G_B_U=$cred.UserName; $env:G_B_P=$cred.GetNetworkCredential().Password; $node=(Get-Command node).Source
$mapa=(Get-Content "$s\mesas_cameras.json" -Raw -Encoding UTF8 | ConvertFrom-Json); Add-Type -AssemblyName System.Drawing
$regs=if($Lista){ Get-Content $Lista -Encoding UTF8 | ? { $_ -match '^\d{4}-' } | % { $c=$_.Split(';'); [pscustomobject]@{h=[datetime]$c[0];m=$c[1].Trim();t=$c[2];a=$(if($c.Count -gt 3 -and $c[3]){[datetime]$c[3]});f=$(if($c.Count -gt 4 -and $c[4]){[datetime]$c[4]})} } } else { [pscustomobject]@{h=[datetime]$Quando;m=$Mesa;t=$Texto;a=$null;f=$null} }
$pega={ param($cam,$h,$arq) $r=& $node "$s\clipe_dvr.js" B $cam $h.ToString('yyyy-MM-dd HH:mm:ss') 3 $arq; if($r -match 'relogio_do_dvr":"([+-]?\d+)'){ [int]$Matches[1] } }
foreach($reg in $regs){ $t0=Get-Date; $lug=$mapa.mesas.($reg.m); if(-not $lug){ "mesa $($reg.m): nao tem lugar no salao, nenhuma camera confirma"; continue }
  $cam=$lug[0].cam; $junto="$tmp\mesa.dav"; $n=0; $des=0; $fs=[IO.File]::Create($junto)
  if($reg.a){ $fe=if($reg.f -and $reg.f -gt $reg.a){$reg.f}else{$reg.h}; $du=($fe-$reg.a).TotalSeconds; $quais=@($reg.a.AddSeconds($du*0.35),$reg.a.AddSeconds($du*0.75),$fe,$reg.h)
    if(($reg.h-$fe).TotalSeconds -lt 40){ $quais[3]=$fe.AddMinutes(4) }; $reg.t+="  |  aberta $($reg.a.ToString('HH:mm')), fechada $($fe.ToString('HH:mm')), paga $($reg.h.ToString('HH:mm'))" } else { $quais=@($Minutos.Split(',') | % { $reg.h.AddMinutes([double]$_) }) }
  foreach($q in $quais){ $a="$tmp\p.dav"; Remove-Item $a -EA SilentlyContinue; $d=& $pega $cam $q $a; if($null -ne $d -and (Test-Path $a)){ $des=$d; $b=[IO.File]::ReadAllBytes($a); $fs.Write($b,0,$b.Length); $n++ } }; $fs.Close()
  if(-not $n){ "mesa $($reg.m): sem gravacao nessa hora"; continue }
  $jm="$tmp\mesa.jpg"; [void](& "$s\folha_dav.ps1" -Dav $junto -Saida $jm -Desvio $des -Cada 30 -Ate 99999 -L $L -Col 2 -Corte $lug[0].corte 2>$null); $partes=@($jm)
  if(-not $SemCaixa){ $a="$tmp\caixa.dav"; if($null -ne (& $pega 10 $reg.h $a)){ $jc="$tmp\caixa.jpg"; [void](& "$s\folha_dav.ps1" -Dav $a -Saida $jc -Desvio $des -Cada 60 -L (2*$L+2) -Col 1 2>$null); $partes+=$jc } }
  # montagem para ler no celular: a mesa em 2 colunas (antes, na hora, depois) e o caixa embaixo, na largura toda
  $im=@($partes | ? { Test-Path $_ } | % { [Drawing.Image]::FromFile($_) }); $w=($im | Measure-Object Width -Maximum).Maximum; $alt=($im | Measure-Object Height -Sum).Sum+50+26*($im.Count-1)
  $bm=New-Object Drawing.Bitmap([int]$w,[int]$alt); $g=[Drawing.Graphics]::FromImage($bm); $g.Clear([Drawing.Color]::Black); $f=New-Object Drawing.Font('Arial',14,[Drawing.FontStyle]::Bold); $f2=New-Object Drawing.Font('Arial',12)
  $g.DrawString("mesa $($reg.m), registro de $($reg.h.ToString('dd/MM')) as $($reg.h.ToString('HH:mm:ss'))",$f,[Drawing.Brushes]::White,6,3); $g.DrawString("$($reg.t)  |  camera $cam",$f2,[Drawing.Brushes]::LightGray,6,27); $y=50
  for($k=0;$k -lt $im.Count;$k++){ if($k){ $g.DrawString('o caixa, na mesma hora',$f2,[Drawing.Brushes]::Gold,6,$y+3); $y+=26 }; $g.DrawImage($im[$k],0,$y,$im[$k].Width,$im[$k].Height); $y+=$im[$k].Height; $im[$k].Dispose() }; $g.Dispose()
  $out="$Pasta\mesa$($reg.m)_$($reg.h.ToString('yyyyMMdd_HHmmss')).jpg"; $bm.Save($out,[Drawing.Imaging.ImageFormat]::Jpeg); $bm.Dispose(); "$out  $n momentos, $([int]((Get-Date)-$t0).TotalSeconds) s" }
Remove-Item $tmp -Recurse -EA SilentlyContinue
