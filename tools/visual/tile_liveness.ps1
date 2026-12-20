# Vivacidade do mosaico do SIM Next medida LOCALMENTE, sem salvar nem transmitir imagem.
# Captura a janela 2x (intervalo $Gap ms), divide em grade, e reporta so numeros:
#  - celulas com mudanca (video vivo), celulas escuras paradas (tile preto/sem video), celulas paradas com conteudo.
param([int]$Cols=5,[int]$Rows=5,[int]$Gap=1500,[int]$TopCut=90,[int]$BottomCut=40,[string]$Rotulo='')
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System; using System.Runtime.InteropServices;
public class W { [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
 [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
 public struct R { public int L,T,Ri,B; } }
"@
$p=Get-Process SIMNext -ErrorAction Stop | select -First 1
$r=New-Object W+R; [void][W]::GetWindowRect($p.MainWindowHandle,[ref]$r)
if([W]::IsIconic($p.MainWindowHandle)){ "janela minimizada - medicao impossivel"; exit }
$x=$r.L; $y=$r.T+$TopCut; $w=$r.Ri-$r.L; $h=($r.B-$r.T)-$TopCut-$BottomCut
function Grab(){ $b=New-Object Drawing.Bitmap $w,$h; $g=[Drawing.Graphics]::FromImage($b); $g.CopyFromScreen($x,$y,0,0,$b.Size); $g.Dispose(); $b }
function Stats($b1,$b2){ $cw=[int]($w/$Cols); $ch=[int]($h/$Rows); $res=@()
  for($ry=0;$ry -lt $Rows;$ry++){ for($cx=0;$cx -lt $Cols;$cx++){ $diff=0;$lum=0;$n=0
    for($yy=$ry*$ch+4;$yy -lt ($ry+1)*$ch-4;$yy+=6){ for($xx=$cx*$cw+4;$xx -lt ($cx+1)*$cw-4;$xx+=6){
      $a=$b1.GetPixel($xx,$yy); $c=$b2.GetPixel($xx,$yy); $la=($a.R+$a.G+$a.B)/3; $lc=($c.R+$c.G+$c.B)/3
      $lum+=$la; if([math]::Abs($la-$lc) -gt 6){$diff++}; $n++ } }
    $res+=[pscustomobject]@{Cell="$ry,$cx";Mud=[math]::Round(100*$diff/[math]::Max(1,$n),1);Lum=[math]::Round($lum/[math]::Max(1,$n))} } }
  $res }
$b1=Grab; Start-Sleep -Milliseconds $Gap; $b2=Grab
$s=Stats $b1 $b2; $b1.Dispose(); $b2.Dispose()
$vivo=@($s|?{$_.Mud -ge 0.5}).Count; $preto=@($s|?{$_.Mud -lt 0.5 -and $_.Lum -lt 20}).Count; $parado=@($s|?{$_.Mud -lt 0.5 -and $_.Lum -ge 20}).Count
"$(Get-Date -Format s) $Rotulo janela=${w}x$h grade=${Cols}x$Rows vivas=$vivo pretas_paradas=$preto paradas_com_conteudo=$parado"
($s | % { "$($_.Cell):$($_.Mud)%/L$($_.Lum)" }) -join ' '
