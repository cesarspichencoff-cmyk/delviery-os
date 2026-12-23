# Cria nos 2 DVRs o usuario comum 'visualiza' (grupo user), com senha aleatoria que nunca e mostrada: fica cifrada (DPAPI) em segredo\dvr_A.xml e dvr_B.xml.
# Conta de administrador SO por variavel de ambiente (DVR_UA/DVR_PA e DVR_UB/DVR_PB). Se o usuario ja existe, nao mexe.
$seg='C:\TATA_Visual\segredo'; New-Item $seg -ItemType Directory -Force | Out-Null
function Pede($ip,$q,$cred){ $u="http://$ip/cgi-bin/$q"; $c=New-Object Net.CredentialCache; $c.Add((New-Object Uri "http://$ip/"),'Digest',$cred)
  $r=[Net.HttpWebRequest]::Create($u); $r.Credentials=$c; $r.KeepAlive=$false; $r.Timeout=12000
  try{ $s=$r.GetResponse(); $t=(New-Object IO.StreamReader $s.GetResponseStream()).ReadToEnd(); $s.Close(); $t }catch{ "ERRO $($_.Exception.InnerException.Message)$($_.Exception.Message)" -replace 'Password=[^&\s]*','Password=[cortado]' } }
foreach($d in @(@('A','192.168.0.52',$env:DVR_UA,$env:DVR_PA),@('B','192.168.0.60',$env:DVR_UB,$env:DVR_PB))){
  $ip=$d[1]; $adm=New-Object Net.NetworkCredential $d[2],$d[3]
  $l=Pede $ip 'userManager.cgi?action=getUserInfoAll' $adm
  if($l -like 'ERRO*'){ "$($d[0]): $l"; continue }
  if($l -match '\.Name=visualiza\b'){ "$($d[0]): visualiza ja existe, nada feito"; continue }
  $by=New-Object byte[] 14; $g=[Security.Cryptography.RandomNumberGenerator]::Create(); $g.GetBytes($by); $abc='abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  $pw='V7k'+(-join ($by | % { $abc[$_ % $abc.Length] }))
  $r=Pede $ip "userManager.cgi?action=addUser&user.Name=visualiza&user.Password=$pw&user.Group=user&user.Memo=leitura&user.Sharable=true&user.Reserved=false" $adm
  "$($d[0]) criar: $($r.Trim())"
  if($r -match '^OK'){ New-Object Management.Automation.PSCredential 'visualiza',(ConvertTo-SecureString $pw -AsPlainText -Force) | Export-Clixml "$seg\dvr_$($d[0]).xml"
    $n=New-Object Net.NetworkCredential 'visualiza',$pw; "$($d[0]) entra: $((Pede $ip 'magicBox.cgi?action=getDeviceType' $n).Trim())"
    "$($d[0]) tenta mudar (deve recusar): $((Pede $ip 'configManager.cgi?action=setConfig&NTP.UpdatePeriod=60' $n).Trim())"
    $x=Pede $ip 'userManager.cgi?action=getUserInfoAll' $adm; $i=[regex]::Match($x,'users\[(\d+)\]\.Name=visualiza').Groups[1].Value
    $a=[regex]::Matches($x,"users\[$i\]\.AuthorityList\[\d+\]=(\S+)") | % { $_.Groups[1].Value }; "$($d[0]) direitos: ver $(@($a -like 'Monitor_*').Count) rever $(@($a -like 'Replay_*').Count) outros $(($a | ? { $_ -notlike 'Monitor_*' -and $_ -notlike 'Replay_*' }) -join ',')" }
  $pw=$null }
