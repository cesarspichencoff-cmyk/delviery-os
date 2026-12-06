# LABORATÓRIO NOTURNO, SÓ LEITURA (loja fechada): a consulta do leitor de comandas contra duas variantes que pedem menos
# memória de consulta. Não altera o leitor, não escreve no banco, não imprime pedido: só contagens, hashes, tempos e
# concessões de memória (KB). V0 é extraída byte a byte do watcher em produção.
#   V0  a consulta de produção
#   V1  V0 + OPTION (MAX_GRANT_PERCENT = 0.1)   (teto de concessão; a ordem continua no SQL)
#   V2  TOP só com chaves estreitas, colunas largas depois, sem ORDER BY final (o PowerShell ordena os itens)
# Uso: powershell -File lab-consulta-leitor.ps1 <saida.json> [repeticoes=5]
param([string]$Saida, [int]$N = 5)
$ErrorActionPreference = 'Stop'
$W = 'C:\ProgramData\TataComandaReader\bin\tata_reader_continuous_watch_candidate_v2.ps1'
$src = [IO.File]::ReadAllText($W)
$m = [regex]::Match($src, '(?s)\$cmd\.CommandText = @"\r?\n(.*?)\r?\n"@')
if (-not $m.Success) { throw 'CONSULTA_NAO_ENCONTRADA' }
$V0 = $m.Groups[1].Value
$V1 = $V0.TrimEnd().TrimEnd(';') + "`r`nOPTION (MAX_GRANT_PERCENT = 0.1);"
$V2 = @"
SET NOCOUNT ON;
SET LOCK_TIMEOUT 700;
SET DEADLOCK_PRIORITY LOW;
WITH recent AS (
  SELECT TOP (@top) c.CDFILIAL,c.NRVENDAREST,c.NRCOMANDA,v.DTHRABERMESA
  FROM TEKNISA.COMANDAVEN c
  JOIN TEKNISA.VENDAREST v
    ON v.CDFILIAL=c.CDFILIAL AND v.NRVENDAREST=c.NRVENDAREST
  WHERE c.CDFILIAL='0001' AND c.CDLOJA='01'
    AND c.IDORGCMDVENDA LIKE 'DLV[_]%'
  ORDER BY v.DTHRABERMESA DESC,c.NRVENDAREST DESC
)
SELECT
  c.CDFILIAL,c.CDLOJA,c.NRVENDAREST,c.NRCOMANDA,c.NRCOMANDAEXT,
  c.IDORGCMDVENDA,c.IDSTCOMANDA,c.DSOBSCOMANDA,r.DTHRABERMESA,
  i.NRPRODCOMVEN,i.CDPRODUTO,p.CDARVPROD,i.QTPRODCOMVEN,i.IDSTPRCOMVEN,
  i.DSOBSDESCIT,i.DSOBSPEDDIGCMD,i.TXPRODCOMVEN
FROM recent r
JOIN TEKNISA.COMANDAVEN c
  ON c.CDFILIAL=r.CDFILIAL AND c.NRVENDAREST=r.NRVENDAREST AND c.NRCOMANDA=r.NRCOMANDA
LEFT JOIN TEKNISA.ITCOMANDAVEN i
  ON i.CDFILIAL=c.CDFILIAL AND i.NRVENDAREST=c.NRVENDAREST AND i.NRCOMANDA=c.NRCOMANDA
LEFT JOIN TEKNISA.PRODUTO p
  ON p.CDPRODUTO=i.CDPRODUTO;
"@
$cols = 'CDFILIAL','CDLOJA','NRVENDAREST','NRCOMANDA','NRCOMANDAEXT','IDORGCMDVENDA','IDSTCOMANDA','DSOBSCOMANDA','DTHRABERMESA','NRPRODCOMVEN','CDPRODUTO','CDARVPROD','QTPRODCOMVEN','IDSTPRCOMVEN','DSOBSDESCIT','DSOBSPEDDIGCMD','TXPRODCOMVEN'
$sha = [Security.Cryptography.SHA256]::Create()
function H([string]$t) { ([BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($t)))).Replace('-', '') }
$c = New-Object Data.SqlClient.SqlConnection 'Server=(local)\SQLEXPRESS;Database=teknisa;Integrated Security=true;Application Name=claude-lab-leitor;Connect Timeout=5'
$c.Open()
function Roda([string]$tag, [string]$sql) {
  $k = $c.CreateCommand(); $k.CommandTimeout = 30; $k.CommandText = "/*claude-lab-$tag*/`r`n" + $sql
  $null = $k.Parameters.Add('@top', [Data.SqlDbType]::Int); $k.Parameters['@top'].Value = 50
  $sw = [Diagnostics.Stopwatch]::StartNew(); $r = $k.ExecuteReader(); $linhas = New-Object Collections.Generic.List[string]
  while ($r.Read()) { $linhas.Add((($cols | % { $v = $r[$_]; if ($v -is [DBNull]) { '' } elseif ($v -is [datetime]) { $v.ToString('o') } else { [string]$v } }) -join [char]31)) }
  $r.Close(); $sw.Stop(); return @{ ms = $sw.ElapsedMilliseconds; linhas = $linhas }
}
function Itens($linhas) {
  # Por comanda, a sequência de itens como o watcher a guarda. V0/V1: ordem do SQL. V2: ordenada aqui por NRPRODCOMVEN.
  $g = @{}; foreach ($l in $linhas) { $f = $l.Split([char]31); $k = $f[0..3] -join '|'; if (-not $g.ContainsKey($k)) { $g[$k] = New-Object Collections.Generic.List[string] }; $g[$k].Add($l) }
  return $g
}
$res = [ordered]@{ quando = (Get-Date).ToString('o'); versao = $null; repeticoes = $N; variantes = [ordered]@{} }
$kv = $c.CreateCommand(); $kv.CommandText = "SELECT CAST(SERVERPROPERTY('ProductVersion') AS varchar(30))+' '+CAST(SERVERPROPERTY('Edition') AS varchar(60))"; $res.versao = [string]$kv.ExecuteScalar()
$base = $null
foreach ($v in @(@{t='V0';s=$V0}, @{t='V1';s=$V1}, @{t='V2';s=$V2})) {
  $tempos = @(); $ult = $null
  for ($i = 0; $i -lt $N; $i++) { $x = Roda $v.t $v.s; $tempos += $x.ms; $ult = $x.linhas; Start-Sleep -Milliseconds 500 }
  $g = Itens $ult; $canon = ($g.Keys | sort | % { $k = $_; $its = $g[$k]; if ($v.t -eq 'V2') { $its = $its | sort { $_.Split([char]31)[9] } }; $k + '=' + (H ($its -join "`n")) }) -join "`n"
  $q = $c.CreateCommand(); $q.CommandText = "SELECT TOP 1 qs.last_grant_kb, qs.max_grant_kb, qs.max_ideal_grant_kb, qs.max_used_grant_kb, qs.execution_count FROM sys.dm_exec_query_stats qs CROSS APPLY sys.dm_exec_sql_text(qs.sql_handle) st WHERE st.text LIKE '%claude-lab-" + $v.t + "*/%' AND st.text NOT LIKE '%dm_exec_query_stats%' ORDER BY qs.last_execution_time DESC"
  $rq = $q.ExecuteReader(); $grant = $null; if ($rq.Read()) { $grant = [ordered]@{ ultima_kb = $rq[0]; max_kb = $rq[1]; ideal_kb = $rq[2]; usada_kb = $rq[3]; execucoes = $rq[4] } }; $rq.Close()
  $res.variantes[$v.t] = [ordered]@{ linhas = $ult.Count; comandas = $g.Count; hash = (H $canon); tempos_ms = $tempos; concessao = $grant }
  if (-not $base) { $base = $res.variantes[$v.t].hash }
  $res.variantes[$v.t].igual_a_V0 = ($res.variantes[$v.t].hash -eq $base)
}
$c.Close()
# Aceite de uma variante: igual a V0 e concessão abaixo de 5 MB (fila pequena do SQL).
$res.aceite = [ordered]@{}; foreach ($t in 'V1','V2') { $x = $res.variantes[$t]; $res.aceite[$t] = [bool]($x.igual_a_V0 -and $x.concessao -and [int]$x.concessao.ultima_kb -lt 5120) }
$res | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $Saida -Encoding UTF8
