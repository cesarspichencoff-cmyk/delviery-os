# Captura UMA celula do mosaico (tela local) para localizar uma regiao (ex.: porta). Imagem temporaria: apagar depois de usar.
param([int]$Linha=2,[int]$Coluna=1,[int]$Escala=3,[string]$Saida='C:\TATA_Visual\tmp\celula.png')
Add-Type -AssemblyName System.Drawing
$BX=@(221,447,674,902,1129,1355); $BY=@(70,200,331,462,593,724)
$L=-8; $T=-8
$x0=$L+$BX[$Coluna]+1; $y0=$T+$BY[$Linha]+1; $w=$BX[$Coluna+1]-$BX[$Coluna]-1; $h=$BY[$Linha+1]-$BY[$Linha]-1
$bmp=New-Object System.Drawing.Bitmap $w,$h; $g=[System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($x0,$y0,0,0,(New-Object System.Drawing.Size $w,$h)); $g.Dispose()
$big=New-Object System.Drawing.Bitmap ($w*$Escala),($h*$Escala); $g2=[System.Drawing.Graphics]::FromImage($big)
$g2.InterpolationMode='NearestNeighbor'; $g2.DrawImage($bmp,0,0,$w*$Escala,$h*$Escala)
# grade de referencia a cada 10 px da celula (para dar coordenadas da ROI)
$pen=New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(110,255,0,255)),1
for($i=10;$i -lt $w;$i+=10){ $g2.DrawLine($pen,$i*$Escala,0,$i*$Escala,$h*$Escala) }
for($i=10;$i -lt $h;$i+=10){ $g2.DrawLine($pen,0,$i*$Escala,$w*$Escala,$i*$Escala) }
$g2.Dispose(); New-Item -ItemType Directory -Force (Split-Path $Saida) | Out-Null
$big.Save($Saida,[System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose(); $big.Dispose()
"celula ($Linha,$Coluna) tela x=$x0 y=$y0 ${w}x${h} -> $Saida"
"$(Get-Date -Format s) recorte_celula: celula ($Linha,$Coluna) capturada em $Saida (temporaria, para localizar ROI)" | Out-File C:\TATA_Visual\evidencias\mudancas.log -Append
