# Liga "Modo de compatibilidade" SO no cadastro do DVR-B (Device Id=2, 192.168.0.60) e "Exibir ultima visualizacao".
# Backup da base antes; tudo numa transacao; confere contagem de linhas; reabre o SIM Next.
# Uso: set_compat.ps1 -Compat 1   | rollback: set_compat.ps1 -Compat 0 -ExibirUltima 0  (ou restaurar o backup)
param([ValidateSet(0,1)][int]$Compat=1,[ValidateSet(0,1)][int]$ExibirUltima=1,[int]$EsperaSaida=150)
$log='C:\TATA_Visual\evidencias\mudancas.log'
$base='C:\Program Files\Intelbras\SIMNext\SIM Next'; $db='C:\ProgramData\Intelbras\SIMNext\DatabaseContext.sdf'
function L($m){ "$(Get-Date -Format s) $m" | Tee-Object -FilePath $log -Append }
$p=Get-Process SIMNext -ErrorAction SilentlyContinue
if($p){ L "fechando SIMNext pid=$($p.Id)"; [void]$p.CloseMainWindow(); if(-not $p.WaitForExit($EsperaSaida*1000)){ L "nao fechou em $EsperaSaida s - abortando sem alterar nada"; exit 1 } ; L "SIMNext fechou" }
Start-Sleep 2
$bk="C:\TATA_Visual\backup_inicial\DatabaseContext_pre_compat$Compat`_$(Get-Date -Format yyyyMMdd_HHmmss).sdf"
Copy-Item $db $bk; L "backup $bk ($((Get-Item $bk).Length) bytes)"
$env:PATH="$base\amd64;$env:PATH"; Add-Type -Path "$base\System.Data.SqlServerCe.dll"
$cn=New-Object System.Data.SqlServerCe.SqlCeConnection("Data Source=$db"); $cn.Open()
function Q($sql){ $c=$cn.CreateCommand(); $c.CommandText=$sql; $r=$c.ExecuteReader(); $o=@(); while($r.Read()){ $o+=((0..($r.FieldCount-1)|%{"$($r.GetValue($_))"}) -join '=') }; $r.Close(); $o -join ',' }
L ("antes: Device(Id,Address,Compat)=[" + (Q "SELECT Id,Address,CompatibilityMode FROM Device") + "] ExhibitLastView=[" + (Q "SELECT Id,ExhibitLastView FROM SystemSettings") + "]")
$tx=$cn.BeginTransaction(); $ok=$true
try{
  $c=$cn.CreateCommand(); $c.Transaction=$tx
  $c.CommandText="UPDATE Device SET CompatibilityMode=$Compat WHERE Id=2 AND Address='192.168.0.60'"; $n1=$c.ExecuteNonQuery()
  $c.CommandText="UPDATE SystemSettings SET ExhibitLastView=$ExibirUltima"; $n2=$c.ExecuteNonQuery()
  if($n1 -ne 1 -or $n2 -lt 1){ throw "contagem inesperada n1=$n1 n2=$n2" }
  $tx.Commit(); L "aplicado: Device linhas=$n1 SystemSettings linhas=$n2"
}catch{ $tx.Rollback(); $ok=$false; L "ERRO, transacao desfeita: $($_.Exception.Message)" }
L ("depois: Device(Id,Address,Compat)=[" + (Q "SELECT Id,Address,CompatibilityMode FROM Device") + "] ExhibitLastView=[" + (Q "SELECT Id,ExhibitLastView FROM SystemSettings") + "]")
$cn.Close()
Start-Process "$base\SIMNext.exe" -WorkingDirectory $base; Start-Sleep 5
$q=Get-Process SIMNext -ErrorAction SilentlyContinue; L "SIMNext reaberto pid=$($q.Id) sessao=$($q.SessionId) ok=$ok"
