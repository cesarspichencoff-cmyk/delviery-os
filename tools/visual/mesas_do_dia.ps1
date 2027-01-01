# Folhas com todas as mesas a cada 15 minutos, para comparar com as contas de ler_contas_caixa.ps1 (mesa ocupada sem conta; bebida na mesa e fora da conta).
# Uso: mesas_do_dia.ps1 -Dia 2026-01-31 [-Cams '4,6,5,8'] [-Partes '12:15/8,14:15/7,19:45/8,21:45/8']     uma mesa de perto: -Cams 6 -Partes '22:24/8' -Passo 4 -Corte '0,50,44,50' -Nome mesa11
# Sai em clipes\mesas\MESAS_<dia>_C<camera>_<hora>.jpg, apagada depois de 7 dias. So leitura no DVR, usuario comum do cofre. Uma foto a cada 15 min e amostra: nao ver nada nao garante nada.
param([string]$Dia,[string]$Cams='4,6,5,8',[string]$Partes='12:15/8,14:15/7,19:45/8,21:45/8',[int]$Passo=15,[string]$Corte='',[string]$Nome='')
[Diagnostics.Process]::GetCurrentProcess().PriorityClass='BelowNormal'; $b='C:\TATA_Visual'; $s="$b\scripts"; $o="$b\clipes\mesas"; $t="$b\tmp\mesas_$PID"; [void](New-Item -ItemType Directory $o,$t -Force)
Get-ChildItem $o -Filter MESAS_*.jpg | ? { $_.LastWriteTime -lt (Get-Date).AddDays(-7) } | Remove-Item
$cr=Import-Clixml "$b\segredo\dvr_B.xml"; $env:G_B_U=$cr.UserName; $env:G_B_P=$cr.GetNetworkCredential().Password
try{ foreach($c in $Cams.Split(',')){ foreach($p in $Partes.Split(',')){ $h,$n=$p.Split('/'); $q=[datetime]"$Dia $h"; $l=@()
  for($i=0;$i -lt [int]$n;$i++){ $f="$t\c$c`_$i.dav"; $null=node "$s\clipe_dvr.js" B $c $q.AddMinutes($Passo*$i).ToString('yyyy-MM-dd HH:mm:ss') 5 $f 2>&1; if((Test-Path $f) -and (Get-Item $f).Length -gt 0){ $l+=$f } }
  $x="$o\MESAS_$Dia`_C$c`_$($h.Replace(':',''))$(if($Nome){"_$Nome"}).jpg"; if($l){ $a=@('-NoProfile','-ExecutionPolicy','Bypass','-File',"$s\folha_dav.ps1",'-Dav',($l -join ';'),'-Saida',$x,'-Cada','60','-L',$(if($Corte){'640'}else{'960'}),'-Col','1'); if($Corte){ $a+=@('-Corte',$Corte) }; $null=& powershell @a 2>&1 }
  "camera $c $h fotos $($l.Count) de $n $(if(Test-Path $x){$x}else{'SEM FOLHA'})"; Get-ChildItem $t -Filter *.dav | Remove-Item } } } finally{ $env:G_B_U=''; $env:G_B_P=''; Remove-Item $t -Recurse -Force -EA SilentlyContinue }
