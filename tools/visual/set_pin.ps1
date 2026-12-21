# Fixa (ou solta) o stream das celulas do DVR-B no layout (LayoutChannelIndex.OpenChannelStream_IsStreamPinned)
# para que ampliar uma camera do DVR-B NAO peca o stream principal. Exige SIM Next FECHADO. Backup antes, transacao, contagem.
# Vale para TODAS as composicoes de layout (com ExhibitLastView ligado existe a "ultima visualizacao" alem do layout salvo).
# Tambem forca o stream das celulas do DVR-B para extra (1), desfazendo "principal fixo" escolhido na tela.
# Uso: set_pin.ps1 -Pin 1 -Stream 1   | rollback: restaurar o backup (o estado anterior por celula fica no mudancas.log)
param([ValidateSet(0,1)][int]$Pin=1,[ValidateSet(0,1)][int]$Stream=1,[int]$IdMin=17,[int]$IdMax=32,[int]$PorComposicao=15)
$log='C:\TATA_Visual\evidencias\mudancas.log'
$base='C:\Program Files\Intelbras\SIMNext\SIM Next'; $db='C:\ProgramData\Intelbras\SIMNext\DatabaseContext.sdf'
function L($m){ "$(Get-Date -Format s) $m" | Tee-Object -FilePath $log -Append }
if(Get-Process SIMNext -ErrorAction SilentlyContinue){ L "set_pin: SIM Next ainda aberto - nada alterado"; exit 1 }
Start-Sleep 2
$bk="C:\TATA_Visual\backup_inicial\DatabaseContext_pre_pin$Pin`_$(Get-Date -Format yyyyMMdd_HHmmss).sdf"
Copy-Item $db $bk; L "set_pin: backup $bk ($((Get-Item $bk).Length) bytes)"
$env:PATH="$base\amd64;$env:PATH"; Add-Type -Path "$base\System.Data.SqlServerCe.dll"
$cn=New-Object System.Data.SqlServerCe.SqlCeConnection("Data Source=$db"); $cn.Open()
function Q($sql){ $c=$cn.CreateCommand(); $c.CommandText=$sql; $r=$c.ExecuteReader(); $o=@(); while($r.Read()){ $o+=((0..($r.FieldCount-1)|%{"$($r.GetValue($_))"}) -join '=') }; $r.Close(); $o -join ',' }
$sel="SELECT LayoutCompositionId,OpenChannelStream_ChannelId,OpenChannelStream_StreamType,OpenChannelStream_IsStreamPinned FROM LayoutChannelIndex ORDER BY LayoutCompositionId,[Index]"
L ("set_pin composicoes: [" + (Q "SELECT Id FROM LayoutComposition") + "]")
L ("set_pin antes: (composicao=canal=stream=fixo) [" + (Q $sel) + "]")
$comps=(Q "SELECT DISTINCT LayoutCompositionId FROM LayoutChannelIndex WHERE OpenChannelStream_ChannelId BETWEEN $IdMin AND $IdMax"); $nComp=@($comps.Split(',') | ? {$_}).Count
$Esperado=$PorComposicao*$nComp; L "set_pin: $nComp composicao(oes) com DVR-B -> esperado $Esperado linhas"
$tx=$cn.BeginTransaction(); $ok=$true
try{ $c=$cn.CreateCommand(); $c.Transaction=$tx
  $c.CommandText="UPDATE LayoutChannelIndex SET OpenChannelStream_IsStreamPinned=$Pin, OpenChannelStream_StreamType=$Stream WHERE OpenChannelStream_ChannelId BETWEEN $IdMin AND $IdMax"; $n=$c.ExecuteNonQuery()
  if($n -ne $Esperado){ throw "contagem inesperada n=$n (esperado $Esperado)" }
  $tx.Commit(); L "set_pin: aplicado em $n celulas (canais $IdMin-$IdMax = DVR-B)"
}catch{ $tx.Rollback(); $ok=$false; L "set_pin: ERRO, transacao desfeita: $($_.Exception.Message)" }
L ("set_pin depois: [" + (Q $sel) + "]")
$cn.Close()
Start-Process "$base\SIMNext.exe" -WorkingDirectory $base; Start-Sleep 5
$q=Get-Process SIMNext -ErrorAction SilentlyContinue; L "set_pin: SIMNext reaberto pid=$($q.Id) ok=$ok"
