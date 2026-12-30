# Folha do dia da peixaria: um recorte por entrada, com a hora, separado em COM japona, SEM japona com outra roupa e SEM japona de camiseta preta. Quem olha e decide e uma pessoa.
# Uso: quem_entrou.ps1 [-Dia 2026-12-23] (sem -Dia = ontem). Le so o que o vigia da porta ja guardou (tiras e videos de 7 dias): nao fala com o DVR, nao usa a internet, nao mexe em nada mais.
# Sai em C:\TATA_Visual\clipes\peixaria: QUEM_ENTROU_AAAA-MM-DD_1.jpg (com japona e outras roupas), _2.jpg (camiseta preta) e _3.jpg (as que o programa nao leu, com a sequencia para olhar); apagadas com o resto depois de 7 dias. Os numeros do dia ficam em evidencias\peixaria_japona.csv.
# Leva mais de 1 h para um dia cheio (384 entradas) em prioridade baixa: rodar com a loja fechada. Desfazer: apagar quem_entrou.* de scripts, a pasta C:\TATA_Visual\ia e a tarefa 'TATA ocorrencias', que chama este programa toda noite.
param([string]$Dia=(Get-Date).AddDays(-1).ToString('yyyy-MM-dd'),[string]$Pasta='C:\TATA_Visual\clipes\peixaria',[string]$Saida='',[int]$Max=0,[switch]$SoDesenha)
[Diagnostics.Process]::GetCurrentProcess().PriorityClass='BelowNormal'; $base='C:\TATA_Visual'; $sc="$base\scripts"; $t="$base\tmp\quem_$($Dia.Replace('-',''))"; if(-not $Saida){ $Saida=$Pasta }; $d=$Dia.Replace('-',''); $t0=Get-Date
# cada passagem conta uma vez: se a hora se repete no registro (dia recontado), vale a ultima linha
$um=[ordered]@{}; Get-Content "$base\evidencias\peixaria_aberturas.csv" | ? { $_.StartsWith($Dia) } | % { $c=$_.Split(','); if($c.Count -ge 5){ $h=$c[0].Substring(11,8); $um[$h]=[pscustomobject]@{h=$h;fim=$c[1].Substring(11,8);lado=$c[3];dois=$(if($c.Count -ge 6){$c[5]}else{''});nome="porta_${d}_$($h.Replace(':',''))"} } }
$E=@($um.Values | ? { $_.lado -match 'entrou' -and (Test-Path "$Pasta\$($_.nome).jpg") } | sort { $_.h })
if(-not $SoDesenha){
  if(Test-Path $t){ Get-ChildItem $t -File | Remove-Item }else{ [void](New-Item -ItemType Directory $t) }
  # so os momentos da ENTRADA valem: quem 'saiu e depois entrou' aparece nos tres ultimos da tira; quem 'entrou e depois saiu', nos tres primeiros
  if($Max -gt 0){ $E=@($E | select -First $Max) }; if(-not $E.Count){ "nenhuma entrada em $Dia"; exit }
  $vale={ param($l) switch -Wildcard ($l){ 'saiu[?] e depois*'{'2-3-4';break} 'entrou*e depois*'{'0-1-2';break} default{'0-1-2-3-4'} } }
  Set-Content "$t\p1.csv" ($E | % { "$($_.h),$Pasta\$($_.nome).jpg,5,5,$(& $vale $_.lado)" }) -Encoding ASCII; $r1="$(node "$sc\quem_entrou.js" "$t\p1.csv" "$t\s1.csv")"; "1a leitura: $r1"; if($r1 -match 'ERRO'){ exit 2 }
  # 2a chance para quem ficou sem figura: 8 momentos novos, de meio em meio segundo, tirados do video da mesma passagem
  $falta=@{}; Get-Content "$t\s1.csv" | ? { $_ -match ',sem figura' } | % { $falta[$_.Split(',')[0]]=1 }; $p2=@()
  foreach($e in @($E | ? { $falta[$_.h] })){ $v="$Pasta\$($e.nome).dav"; if(-not (Test-Path $v)){ continue }
    $fs=[IO.File]::OpenRead($v); $b=New-Object byte[] 24; [void]$fs.Read($b,0,24); $fs.Dispose(); $s=[BitConverter]::ToUInt32($b,16); $v0=(($s -shr 12) -band 31)*3600+(($s -shr 6) -band 63)*60+($s -band 63) # hora do primeiro quadro (relogio do DVR, certo desde 23/12)
    $seg={ param($x) $q=([TimeSpan]$x).TotalSeconds-$v0; if($q -lt -43200){ $q+86400 }else{ $q } }
    $em=if($e.lado -like 'saiu*'){ if($e.dois){ $c=& $seg $e.dois; -1.5,-0.7,-0.3,0.3,0.7,1.1,1.6,2.2 | % { $c+$_ } }else{ $c=& $seg $e.fim; -7,-6,-5,-4,-3,-2,-1,0 | % { $c+$_ } } }else{ $c=& $seg $e.h; -2.5,-1.5,-0.7,-0.3,0.3,0.7,1.1,1.6 | % { $c+$_ } }
    $o="$(& "$sc\folha_dav.ps1" -Dav $v -Saida "$t\$($e.nome).jpg" -Em (($em | % { [Math]::Max(0.1,$_).ToString('0.0',[Globalization.CultureInfo]::InvariantCulture) }) -join ',') -L 270 -Col 4 -Corte '10,0,54,100' -Titulo $e.h 2>$null)"; if(Test-Path "$t\$($e.nome).jpg"){ $p2+="$($e.h),$t\$($e.nome).jpg,4,8,0-1-2-3-4-5-6-7" } }
  if($p2.Count){ Set-Content "$t\p2.csv" $p2 -Encoding ASCII; "2a leitura: $(node "$sc\quem_entrou.js" "$t\p2.csv" "$t\s2.csv")" } }

# junta as duas leituras: hora -> roupa, imagem e recorte
$img=@{}; $res=[ordered]@{}; foreach($k in 1,2){ if(-not (Test-Path "$t\s$k.csv")){ continue }; Get-Content "$t\p$k.csv" | % { $c=$_.Split(','); $img["$k$($c[0])"]=$c[1] }; Get-Content "$t\s$k.csv" | ? { $_ } | % { $c=$_.Split(','); if($k -eq 1 -or $c[1] -ne 'sem figura'){ $res[$c[0]]=@{h=$c[0];roupa=$c[1];r=@($c | select -Skip 3 | % { [int]$_ });img=$img["$k$($c[0])"]} } } }
# registro dentro de outro registro e a mesma pessoa passando: fica o que tem figura
$ant=$null; foreach($e in $E){ if($ant -and $e.h -le $ant.fim -and $res.Contains($e.h) -and $res.Contains($ant.h)){ if($res[$ant.h].roupa -eq 'sem figura'){ $res.Remove($ant.h); $ant=$e }else{ $res.Remove($e.h) } }else{ $ant=$e } }
$todos=@($res.Values | sort { $_.h }); $com=@($todos | ? { $_.roupa -like 'JAPONA*' }); $outra=@($todos | ? { $_.roupa -in 'clara','azul viva','vermelha','outra' }); $preta=@($todos | ? { $_.roupa -eq 'preta' }); $nao=@($todos | ? { $_.roupa -eq 'sem figura' })
Add-Type -AssemblyName System.Drawing; $W=100; $H=170; $COL=13; $larg=$COL*($W+2)+8
$jpg=[Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | ? { $_.MimeType -eq 'image/jpeg' }; $ep=New-Object Drawing.Imaging.EncoderParameters(1); $ep.Param[0]=New-Object Drawing.Imaging.EncoderParameter([Drawing.Imaging.Encoder]::Quality,[long]86)
function Folha($arq,$titulo,$grupos){ $alt=52; foreach($g in $grupos){ if($g.l.Count){ $alt+=40+($H+22)*[int][Math]::Ceiling($g.l.Count/$COL) } }; $bm=New-Object Drawing.Bitmap($larg,($alt+8),[Drawing.Imaging.PixelFormat]::Format24bppRgb); $gr=[Drawing.Graphics]::FromImage($bm); $gr.Clear([Drawing.Color]::FromArgb(18,18,18)); $gr.InterpolationMode='HighQualityBicubic'
  $f1=New-Object Drawing.Font('Arial',20,[Drawing.FontStyle]::Bold,'Pixel'); $f2=New-Object Drawing.Font('Arial',18,[Drawing.FontStyle]::Bold,'Pixel'); $f3=New-Object Drawing.Font('Arial',15,[Drawing.FontStyle]::Bold,'Pixel'); $gr.DrawString($titulo,$f1,[Drawing.Brushes]::White,6,14); $y=52
  foreach($g in $grupos){ if(-not $g.l.Count){ continue }; $gr.DrawString("$($g.n) ($($g.l.Count))",$f2,$g.cor,6,($y+10)); $y+=40; $i=0
    foreach($x in $g.l){ $px=6+($i%$COL)*($W+2); $py=$y+[Math]::Floor($i/$COL)*($H+22); $gr.DrawString($x.h,$f3,[Drawing.Brushes]::Gold,$px+14,$py); if(-not (Test-Path $x.img)){ $i++; continue }; $im=[Drawing.Image]::FromFile($x.img); $gr.DrawImage($im,(New-Object Drawing.Rectangle($px,($py+18),$W,$H)),(New-Object Drawing.Rectangle($x.r[0],$x.r[1],$x.r[2],$x.r[3])),[Drawing.GraphicsUnit]::Pixel); $im.Dispose(); $i++ }
    $y+=($H+22)*[int][Math]::Ceiling($g.l.Count/$COL) }
  $gr.Dispose(); $bm.Save($arq,$jpg,$ep); $bm.Dispose() }
$dm="$($Dia.Substring(8,2))/$($Dia.Substring(5,2))"; $sem=$outra.Count+$preta.Count
Folha "$Saida\QUEM_ENTROU_${Dia}_1.jpg" "PEIXARIA $dm   $($todos.Count) entradas:  $($com.Count) com japona,  $sem sem,  $($nao.Count) nao deu para ver" @(@{n='COM japona';l=$com;cor=[Drawing.Brushes]::LimeGreen},@{n='SEM japona, outra roupa';l=$outra;cor=[Drawing.Brushes]::OrangeRed})
Folha "$Saida\QUEM_ENTROU_${Dia}_2.jpg" "PEIXARIA $dm   SEM japona, de camiseta preta" @(,@{n='SEM japona, camiseta preta';l=$preta;cor=[Drawing.Brushes]::Orange})
# quem o programa nao conseguiu ler vai inteiro, com a sequencia da passagem, para uma pessoa olhar: nada fica escondido
$mm="$Saida\QUEM_ENTROU_${Dia}_3.jpg"; $lista=@($nao | % { $h=$_.h; $E | ? { $_.h -eq $h } | select -First 1 }); if($lista.Count){ $lw=130; $a=135; $bm=New-Object Drawing.Bitmap($larg,(60+($a+22)*[int][Math]::Ceiling($lista.Count/2)),[Drawing.Imaging.PixelFormat]::Format24bppRgb); $gr=[Drawing.Graphics]::FromImage($bm); $gr.Clear([Drawing.Color]::FromArgb(18,18,18)); $gr.InterpolationMode='HighQualityBicubic'
  $gr.DrawString("PEIXARIA $dm   o programa NAO CONSEGUIU LER estas $($lista.Count): olhar a sequencia",(New-Object Drawing.Font('Arial',20,[Drawing.FontStyle]::Bold,'Pixel')),[Drawing.Brushes]::White,6,14); $f3=New-Object Drawing.Font('Arial',15,[Drawing.FontStyle]::Bold,'Pixel'); $i=0
  foreach($x in $lista){ $px=6+($i%2)*(5*($lw+1)+12); $py=52+[Math]::Floor($i/2)*($a+22); $gr.DrawString("$($x.h)  $($x.lado)",$f3,[Drawing.Brushes]::Gold,$px,$py); $im=[Drawing.Image]::FromFile("$Pasta\$($x.nome).jpg"); foreach($j in 0..4){ if(272*$j+270 -le $im.Width){ $gr.DrawImage($im,(New-Object Drawing.Rectangle(($px+$j*($lw+1)),($py+18),$lw,$a)),(New-Object Drawing.Rectangle((272*$j),22,270,281)),[Drawing.GraphicsUnit]::Pixel) } }; $im.Dispose(); $i++ }
  $gr.Dispose(); $bm.Save($mm,$jpg,$ep); $bm.Dispose() }elseif(Test-Path $mm){ Remove-Item $mm }
$csv="$base\evidencias\peixaria_japona.csv"; $cab='dia,entradas,com_japona,sem_japona_preta,sem_japona_outra_roupa,nao_deu_para_ver'; $velho=@(if(Test-Path $csv){ Get-Content $csv | ? { $_ -and $_ -ne $cab -and -not $_.StartsWith($Dia) } }); if($Max -eq 0){ Set-Content $csv (@($cab)+$velho+"$Dia,$($todos.Count),$($com.Count),$($preta.Count),$($outra.Count),$($nao.Count)" | select -Unique) -Encoding ASCII }
"$Dia`: $($todos.Count) entradas, $($com.Count) com japona ($((@($com | % { $_.h })) -join ' ')), $sem sem, $($nao.Count) nao deu para ver ($((@($nao | % { $_.h })) -join ' ')); $([int]((Get-Date)-$t0).TotalMinutes) min"
if($Max -eq 0 -and -not $SoDesenha){ Get-ChildItem $t -File | ? { $_.Extension -ne '.csv' } | Remove-Item }
