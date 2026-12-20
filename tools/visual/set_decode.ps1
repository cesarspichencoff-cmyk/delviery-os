# Altera o tipo de decodificacao do SIM Next (SystemSettings.SelectedDecodeType) com backup e rollback.
# Valores (enum SIMNext.Model.Settings.DecodeType): 1=SW (original) 2=HW 3=HW_FAST 5=HW_FAST_D3D11
# Uso: set_decode.ps1 -Valor 2      | rollback: set_decode.ps1 -Valor 1
# Fecha o SIM Next com o fluxo normal de saida, aplica, e reabre na sessao do usuario.
# Licao 20/12/2026: o SIM Next leva >45 s para sair; na primeira tentativa o script abortou sem alterar nada.
param([Parameter(Mandatory)][ValidateSet(1,2,3,5)][int]$Valor)
$log='C:\TATA_Visual\evidencias\mudancas.log'
$base='C:\Program Files\Intelbras\SIMNext\SIM Next'; $db='C:\ProgramData\Intelbras\SIMNext\DatabaseContext.sdf'
function L($m){ "$(Get-Date -Format s) $m" | Tee-Object -FilePath $log -Append }
$p=Get-Process SIMNext -ErrorAction SilentlyContinue
if($p){ L "fechando SIMNext pid=$($p.Id)"; [void]$p.CloseMainWindow(); if(-not $p.WaitForExit(45000)){ L "nao fechou em 45s - abortando sem alterar nada"; exit 1 } }
Start-Sleep 2
$bk="C:\TATA_Visual\backup_inicial\DatabaseContext_pre_decode$Valor`_$(Get-Date -Format yyyyMMdd_HHmmss).sdf"
Copy-Item $db $bk; L "backup $bk ($((Get-Item $bk).Length) bytes)"
$env:PATH="$base\amd64;$env:PATH"; Add-Type -Path "$base\System.Data.SqlServerCe.dll"
$cn=New-Object System.Data.SqlServerCe.SqlCeConnection("Data Source=$db"); $cn.Open(); $c=$cn.CreateCommand()
$c.CommandText="SELECT Id,SelectedDecodeType FROM SystemSettings"; $r=$c.ExecuteReader(); $antes=@(); while($r.Read()){$antes+="$($r.GetValue(0))=$($r.GetValue(1))"}; $r.Close()
$c.CommandText="UPDATE SystemSettings SET SelectedDecodeType=$Valor"; $n=$c.ExecuteNonQuery()
$c.CommandText="SELECT Id,SelectedDecodeType FROM SystemSettings"; $r=$c.ExecuteReader(); $dep=@(); while($r.Read()){$dep+="$($r.GetValue(0))=$($r.GetValue(1))"}; $r.Close(); $cn.Close()
L "SelectedDecodeType antes=[$($antes -join ',')] depois=[$($dep -join ',')] linhas=$n"
Start-Process "$base\SIMNext.exe" -WorkingDirectory $base; Start-Sleep 5
$q=Get-Process SIMNext -ErrorAction SilentlyContinue; L "SIMNext reaberto pid=$($q.Id) sessao=$($q.SessionId)"
