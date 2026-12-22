# Sonda SO LEITURA dos DVRs com o usuario de visualizacao guardado por guardar_usuario_dvr.ps1.
# Mede: modelo, firmware, relogio, foto por canal (tamanho e tempo; a imagem e descartada, nada vai para o disco) e quais regras de IA existem.
# Nao altera nada no DVR. Uma falha de senha (401) encerra aquele DVR na hora, para nao bloquear a conta.
param([int[]]$Canais=1..16)
$out="C:\TATA_Visual\evidencias\sonda_dvr_$(Get-Date -Format yyyyMMdd_HHmm).txt"
function Pede($ip,$cred,$q,[switch]$Bin){
  $cc=New-Object Net.CredentialCache; $cc.Add([Uri]"http://$ip/",'Digest',$cred.GetNetworkCredential())
  $r=[Net.WebRequest]::Create("http://$ip/cgi-bin/$q"); $r.Credentials=$cc; $r.PreAuthenticate=$true; $r.Timeout=8000; $sw=[Diagnostics.Stopwatch]::StartNew()
  try { $x=$r.GetResponse(); $ms=New-Object IO.MemoryStream; $x.GetResponseStream().CopyTo($ms); $x.Close()
    @{st=200;ms=$sw.ElapsedMilliseconds;n=$ms.Length;t=if($Bin){''}else{[Text.Encoding]::UTF8.GetString($ms.ToArray())}} }
  catch [Net.WebException] { @{st=if($_.Exception.Response){[int]$_.Exception.Response.StatusCode}else{0};ms=$sw.ElapsedMilliseconds;n=0;t=''} } }
& { foreach($d in @(@{n='A';ip='192.168.0.52'},@{n='B';ip='192.168.0.60'})){
  $f="C:\TATA_Visual\segredo\dvr_$($d.n).xml"; if(-not (Test-Path $f)){ "DVR-$($d.n): sem usuario guardado"; continue }
  $c=Import-Clixml $f; $parar=$false
  foreach($q in 'magicBox.cgi?action=getDeviceType','magicBox.cgi?action=getSoftwareVersion','global.cgi?action=getCurrentTime','devVideoAnalyse.cgi?action=getcaps&channel=1','configManager.cgi?action=getConfig&name=VideoAnalyseRule'){
    $r=Pede $d.ip $c $q; if($r.st -eq 401){ "DVR-$($d.n): 401 em $q - parando"; $parar=$true; break }
    $txt=if($q -match 'VideoAnalyseRule'){ (($r.t -split "`n" | Select-String '\.(Enable|Type|Name)=' | % { $_.Line.Trim() }) -join ' ; ') } else { ($r.t -replace '\s+',' ').Trim() }
    "DVR-$($d.n) $(Get-Date -Format HH:mm:ss) $q -> $($r.st) $($r.ms) ms $($txt.Substring(0,[Math]::Min(1500,$txt.Length)))" }
  if($parar){ continue }
  foreach($k in $Canais){ $r=Pede $d.ip $c "snapshot.cgi?channel=$k" -Bin; "DVR-$($d.n) foto canal $k -> $($r.st) $($r.ms) ms $([int]($r.n/1KB)) KB"; if($r.st -eq 401){ break } } } } | Tee-Object $out
