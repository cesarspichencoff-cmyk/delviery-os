# Liga o vigia guarda_dvr.js escondido, com o usuario comum 'visualiza' lido do cofre cifrado. Nunca usa administrador. Para: Stop-Process no id que imprime.
param([string]$Ate='')
$js='C:\TATA_Visual\scripts\guarda_dvr.js'
if(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | ? { $_.CommandLine -like '*guarda_dvr.js*' }){ 'guarda ja esta rodando'; exit }
foreach($d in 'A','B'){ $f="C:\TATA_Visual\segredo\dvr_$d.xml"; if(Test-Path $f){ $c=Import-Clixml $f; [Environment]::SetEnvironmentVariable("G_${d}_U",$c.UserName); [Environment]::SetEnvironmentVariable("G_${d}_P",$c.GetNetworkCredential().Password) } }
$p=Start-Process (Get-Command node).Source -ArgumentList "$js $Ate" -WindowStyle Hidden -PassThru; try{ $p.PriorityClass='BelowNormal' }catch{}
"guarda ligado, id $($p.Id)"; "$(Get-Date -Format s) guarda_dvr ligado, id $($p.Id)" | Out-File C:\TATA_Visual\evidencias\mudancas.log -Append
