# Fechamento de toda noite, leve: fotos prontas do gravador B das 23:00 a 01:00, viram folhas para uma pessoa olhar. Nao acusa ninguem, nao reconhece rosto, nada sai do computador.
# Uso: fotos_fechamento.ps1 [-Minutos 120] [-Cams '16:4,11:4,5:15,13:20'] [-Nome teste]      -Instala cria a tarefa 'TATA fechamento' (todo dia, 23:00). Desfazer: Unregister-ScheduledTask 'TATA fechamento'
# 16 corredor da peixaria e 11 portao: so entra na folha a foto em que algo mudou. 5 sushi e 13 cozinha: uma foto a cada tantos segundos. Sai em clipes\fechamento\FECH_AAAA-MM-DD_B16_1.jpg, apagada depois de 7 dias.
param([int]$Minutos=120,[string]$Cams='16:4,11:4,5:15,13:20',[string]$Nome='',[switch]$Instala)
$base='C:\TATA_Visual'; $sc="$base\scripts"
if($Instala){ $a=New-ScheduledTaskAction -Execute 'wscript.exe' -Argument "//B `"$sc\oculto.vbs`" `"$sc\fotos_fechamento.ps1`""; $s=New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 5)
  Register-ScheduledTask -TaskName 'TATA fechamento' -Action $a -Trigger (New-ScheduledTaskTrigger -Daily -At '23:00') -Settings $s -Description 'Fotos do fechamento em C:\TATA_Visual\clipes\fechamento' -Force | % { "tarefa: $($_.TaskName) $($_.State)" }; exit }
[Diagnostics.Process]::GetCurrentProcess().PriorityClass='BelowNormal'; $log="$base\evidencias\fechamento.log"; $out="$base\clipes\fechamento"; [void](New-Item -ItemType Directory $out -Force)
if(-not $Nome){ $Nome=(Get-Date).ToString('yyyy-MM-dd') }; $t="$base\tmp\fechamento_$Nome"; [void](New-Item -ItemType Directory $t -Force)
$cr=Import-Clixml "$base\segredo\dvr_B.xml"; $env:G_B_U=$cr.UserName; $env:G_B_P=$cr.GetNetworkCredential().Password; $r="$(node "$sc\fotos_fechamento.js" $t $Minutos $Cams)"; $env:G_B_U=''; $env:G_B_P=''
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;using System.Drawing;using System.Drawing.Imaging;
public static class Mudou{ // miniatura cinza 48x27; quanto por cento dos pontos mudou
 public static byte[] Mini(Image i){using(var b=new Bitmap(48,27,PixelFormat.Format24bppRgb)){using(var g=Graphics.FromImage(b)){g.InterpolationMode=System.Drawing.Drawing2D.InterpolationMode.HighQualityBilinear;g.DrawImage(i,0,0,48,27);}var r=new byte[48*27];for(int y=0;y<27;y++)for(int x=0;x<48;x++){var c=b.GetPixel(x,y);r[y*48+x]=(byte)((c.R+c.G+c.B)/3);}return r;}}
 public static double Pct(byte[] a,byte[] b){int n=0;for(int i=150;i<a.Length;i++)if(Math.Abs(a[i]-b[i])>14)n++;return 100.0*n/(a.Length-150);}} // as 3 primeiras linhas sao o relogio da imagem
'@
$jpg=[Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | ? { $_.MimeType -eq 'image/jpeg' }; $ep=New-Object Drawing.Imaging.EncoderParameters(1); $ep.Param[0]=New-Object Drawing.Imaging.EncoderParameter([Drawing.Imaging.Encoder]::Quality,[long]82); $f=New-Object Drawing.Font('Arial',15,[Drawing.FontStyle]::Bold,'Pixel'); $res=@(); $W=330; $H=186; $POR=48
foreach($c in $Cams.Split(',')){ $cam="B$($c.Split(':')[0])"; $filtra=[int]$c.Split(':')[1] -lt 10; $fs=@(Get-ChildItem $t -Filter "$($cam)_*.jpg" | sort Name); $fica=@(); $ant=$null
  foreach($a in $fs){ if(-not $filtra){ $fica+=$a; continue }; try{ $i=[Drawing.Image]::FromFile($a.FullName) }catch{ continue }; $m=[Mudou]::Mini($i); $i.Dispose(); if(-not $ant -or [Mudou]::Pct($m,$ant) -ge 1.5){ $fica+=$a }; $ant=$m }
  $pag=[int][Math]::Ceiling($fica.Count/$POR); for($k=0;$k -lt $pag;$k++){ $l=@($fica | select -Skip ($k*$POR) -First $POR); $bm=New-Object Drawing.Bitmap((6*($W+2)),(($H+2)*[int][Math]::Ceiling($l.Count/6)),[Drawing.Imaging.PixelFormat]::Format24bppRgb); $g=[Drawing.Graphics]::FromImage($bm); $n=0
    foreach($a in $l){ $x=($n%6)*($W+2); $y=[int][Math]::Floor($n/6)*($H+2); try{ $i=[Drawing.Image]::FromFile($a.FullName); $g.DrawImage($i,$x,$y,$W,$H); $i.Dispose() }catch{}; $hm=$a.BaseName.Split('_')[2]; $g.DrawString("$($hm.Substring(0,2)):$($hm.Substring(2,2)):$($hm.Substring(4,2))",$f,[Drawing.Brushes]::Yellow,($x+3),($y+2)); $n++ }
    $g.Dispose(); $bm.Save("$out\FECH_$($Nome)_$($cam)_$($k+1).jpg",$jpg,$ep); $bm.Dispose() }; $res+="$cam $($fs.Count) fotos, $($fica.Count) na folha, $pag folhas" }
Get-ChildItem $t -Filter 'B*.jpg' | Remove-Item; if(-not @(Get-ChildItem $t).Count){ Remove-Item $t }; Get-ChildItem $out -Filter 'FECH_*.jpg' | ? { $_.LastWriteTime -lt (Get-Date).AddDays(-7) } | Remove-Item
$m="$(Get-Date -Format s) $Nome $r | $($res -join ' | ')"; Add-Content $log $m; $m
