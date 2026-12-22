# Guarda no Lucas-PC o usuario SO DE VISUALIZACAO dos DVRs. A senha e digitada numa janela do Windows por uma pessoa.
# Fica cifrada pelo Windows (DPAPI): so abre neste PC e neste usuario do Windows. Nunca vai para log, chat ou repositorio.
# Testa UMA vez por DVR (tentativas repetidas podem bloquear a conta). Recusa a conta admin.
# Uso: powershell -ExecutionPolicy Bypass -File guardar_usuario_dvr.ps1
$pasta='C:\TATA_Visual\segredo'; $log='C:\TATA_Visual\evidencias\mudancas.log'
New-Item -ItemType Directory -Force $pasta | Out-Null
icacls $pasta /inheritance:r /grant:r "$env:USERDOMAIN\$env:USERNAME`:(OI)(CI)F" | Out-Null
foreach($d in @(@{n='A';ip='192.168.0.52'},@{n='B';ip='192.168.0.60'})){
  $c=Get-Credential -UserName 'visualiza' -Message "DVR-$($d.n) ($($d.ip)): usuario so de visualizacao. NAO use admin."
  if(-not $c){ "DVR-$($d.n): cancelado"; continue }
  $u=$c.UserName.TrimStart('\'); if($u -match '^(admin|root|888888)$'){ "DVR-$($d.n): recusado, conta de administrador"; continue }
  $url="http://$($d.ip)/cgi-bin/magicBox.cgi?action=getDeviceType"; $cc=New-Object Net.CredentialCache
  $cc.Add([Uri]"http://$($d.ip)/",'Digest',(New-Object Net.NetworkCredential($u,$c.Password)))
  $r=[Net.WebRequest]::Create($url); $r.Credentials=$cc; $r.Timeout=8000
  try { $x=$r.GetResponse(); $st=[int]$x.StatusCode; $x.Close() } catch [Net.WebException] { $st=if($_.Exception.Response){[int]$_.Exception.Response.StatusCode}else{0} }
  # 200 = entrou. 403 = senha certa, sem permissao para esta consulta. 401 = usuario ou senha errados.
  if($st -eq 200 -or $st -eq 403){ (New-Object Management.Automation.PSCredential($u,$c.Password)) | Export-Clixml "$pasta\dvr_$($d.n).xml"; $m="guardado (resposta $st)" } else { $m="NAO guardado (resposta $st)" }
  "DVR-$($d.n): $m"; "$(Get-Date -Format s) guardar_usuario_dvr: DVR-$($d.n) $m" | Out-File $log -Append }
