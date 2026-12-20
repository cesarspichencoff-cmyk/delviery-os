# Junta celulas do mosaico (no tamanho da tela) numa folha PNG TEMPORARIA para identificar camera. Apagar depois de ver.
param([string[]]$Celulas=@('A04_corredor:0,4','A01_corredor:1,0','B16_corredor:1,1','A02_lavagem:2,1','B12:2,4'),
      [int]$X0=221,[int]$Y0=70,[double]$CW=226.8,[double]$CH=130.8,[string]$Saida='C:\TATA_Visual\tmp\folha.png')
Add-Type -AssemblyName System.Drawing,UIAutomationClient,UIAutomationTypes
New-Item -ItemType Directory -Force (Split-Path $Saida) | Out-Null
$p=Get-Process SIMNext -ErrorAction Stop | select -First 1
$AE=[Windows.Automation.AutomationElement]; $c=New-Object Windows.Automation.PropertyCondition($AE::ProcessIdProperty,$p.Id)
$w=$AE::RootElement.FindAll([Windows.Automation.TreeScope]::Children,$c) | ? { $_.Current.Name -eq 'SIM Next' } | select -First 1
$r=$w.Current.BoundingRectangle; $L=[int]$r.X; $T=[int]$r.Y
$n=$Celulas.Count; $tw=[int]$CW-2; $th=[int]$CH-2
$folha=New-Object Drawing.Bitmap ($tw), (($th+18)*$n); $g=[Drawing.Graphics]::FromImage($folha); $g.Clear([Drawing.Color]::White)
$f=New-Object Drawing.Font 'Arial',9; $i=0
foreach($cel in $Celulas){ $nome,$pos=$cel.Split(':'); $ry,$cx=$pos.Split(',')|%{[int]$_}
  $x=[int]($L+$X0+$cx*$CW+1); $y=[int]($T+$Y0+$ry*$CH+1)
  $b=New-Object Drawing.Bitmap $tw,$th; $gb=[Drawing.Graphics]::FromImage($b); $gb.CopyFromScreen($x,$y,0,0,$b.Size); $gb.Dispose()
  $g.DrawString("$nome  (linha $ry, coluna $cx)",$f,[Drawing.Brushes]::Black,2,$i*($th+18)+2); $g.DrawImage($b,0,$i*($th+18)+16); $b.Dispose(); $i++ }
$g.Dispose(); $folha.Save($Saida,[Drawing.Imaging.ImageFormat]::Png); $folha.Dispose()
"folha $Saida $((Get-Item $Saida).Length) bytes"
