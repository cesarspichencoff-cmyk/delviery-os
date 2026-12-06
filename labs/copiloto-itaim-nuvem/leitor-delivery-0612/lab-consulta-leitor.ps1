# LABORATÓRIO NOTURNO, SÓ LEITURA (loja fechada): a consulta do leitor de comandas contra variantes que pedem menos
# memória de consulta. Não altera o leitor, não escreve no banco, não imprime pedido: só contagens, hashes, tempos,
# concessões de memória (KB), derramamentos e custo do plano. V0 é extraída byte a byte do watcher em produção.
#   V0   a consulta de produção
#   V1   V0 + OPTION (MAX_GRANT_PERCENT = 0.1)   (teto de concessão; texto e ordem iguais)
#   V2   TOP só com chaves estreitas, colunas largas depois, sem ORDER BY final (itens ordenados aqui, pelo tipo SQL)
#   V2s  V2 com o ORDER BY final de V0 (ordem continua no SQL)
#   V3z  SEM CONCESSÃO DE MEMÓRIA: nenhum Sort nem Hash no plano (LOOP JOIN, FORCE ORDER, sem ORDER BY, sem TOP no SQL,
#        nested loop não otimizado). Janela de data que se alarga até cobrir @top comandas (COUNT em agregação de
#        fluxo, sem memória); TOP e ORDER BY feitos no cliente por topo-cliente-v3z.ps1, o mesmo texto do watcher v3.
#        Consulta em consulta-v3z.sql, o mesmo arquivo que o gerador do v3 embute.
# Uso: powershell -File lab-consulta-leitor.ps1 <saida.json> [repeticoes=5]
param([string]$Saida, [int]$N = 5)
$ErrorActionPreference = 'Stop'
$W = 'C:\ProgramData\TataComandaReader\bin\tata_reader_continuous_watch_candidate_v2.ps1'
$src = [IO.File]::ReadAllText($W)
$m = [regex]::Match($src, '(?s)\$cmd\.CommandText = @"\r?\n(.*?)\r?\n"@')
if (-not $m.Success) { throw 'CONSULTA_NAO_ENCONTRADA' }
$V0 = $m.Groups[1].Value
$V1 = $V0.TrimEnd().TrimEnd(';') + "`r`nOPTION (MAX_GRANT_PERCENT = 0.1);"
$V2base = @"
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
  ON p.CDPRODUTO=i.CDPRODUTO
"@
$V2 = $V2base + ';'
$V2s = $V2base + "ORDER BY r.DTHRABERMESA DESC,r.NRVENDAREST DESC,i.NRPRODCOMVEN;"
$V3z = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'consulta-v3z.sql')).TrimEnd()
. (Join-Path $PSScriptRoot 'topo-cliente-v3z.ps1')
$cols = 'CDFILIAL','CDLOJA','NRVENDAREST','NRCOMANDA','NRCOMANDAEXT','IDORGCMDVENDA','IDSTCOMANDA','DSOBSCOMANDA','DTHRABERMESA','NRPRODCOMVEN','CDPRODUTO','CDARVPROD','QTPRODCOMVEN','IDSTPRCOMVEN','DSOBSDESCIT','DSOBSPEDDIGCMD','TXPRODCOMVEN'
$sha = [Security.Cryptography.SHA256]::Create()
function H([string]$t) { ([BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($t)))).Replace('-', '') }
$c = New-Object Data.SqlClient.SqlConnection 'Server=(local)\SQLEXPRESS;Database=teknisa;Integrated Security=true;Application Name=claude-lab-leitor;Connect Timeout=5;Pooling=false'
$c.Open()
function Escalar([string]$sql) { $k = $c.CreateCommand(); $k.CommandTimeout = 10; $k.CommandText = $sql; return $k.ExecuteScalar() }
# Tipo SQL de NRPRODCOMVEN: decide como V2 ordena os itens fora do SQL.
$tipoItem = [string](Escalar "SELECT DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA='TEKNISA' AND TABLE_NAME='ITCOMANDAVEN' AND COLUMN_NAME='NRPRODCOMVEN'")
$numerico = $tipoItem -match '^(int|bigint|smallint|tinyint|decimal|numeric|float|real)$'
$temSpills = [int](Escalar "SELECT COUNT(*) FROM sys.all_columns WHERE object_id=OBJECT_ID('sys.dm_exec_query_stats') AND name='last_spills'") -gt 0
function Roda([string]$tag, [string]$sql, [bool]$cliente = $false) {
  $k = $c.CreateCommand(); $k.CommandTimeout = 30; $k.CommandText = "/*claude-lab-$tag*/`r`n" + $sql
  $null = $k.Parameters.Add('@top', [Data.SqlDbType]::Int); $k.Parameters['@top'].Value = 50
  $sw = [Diagnostics.Stopwatch]::StartNew(); $r = $k.ExecuteReader(); $t1 = $sw.ElapsedMilliseconds
  $vals = New-Object Collections.Generic.List[object[]]
  while ($r.Read()) { $v = New-Object object[] $r.FieldCount; [void]$r.GetValues($v); $vals.Add($v) }
  $nomes = @(for ($j = 0; $j -lt $r.FieldCount; $j++) { $r.GetName($j) })
  $r.Close(); $t2 = $sw.ElapsedMilliseconds; $brutas = $vals.Count; $msCliente = $null
  if ($cliente) {
    $hs = New-Object Collections.Generic.List[hashtable]
    foreach ($v in $vals) { $h = @{}; for ($j = 0; $j -lt $nomes.Count; $j++) { $h[$nomes[$j]] = $v[$j] }; $hs.Add($h) }
    $sc = [Diagnostics.Stopwatch]::StartNew(); $sel = Select-V3zRows $hs 50; $msCliente = $sc.ElapsedMilliseconds
    $vals = New-Object Collections.Generic.List[object[]]
    foreach ($h in $sel) { $vals.Add([object[]]@(foreach ($n in $nomes) { $h[$n] })) }
  }
  $linhas = New-Object Collections.Generic.List[string]
  foreach ($v in $vals) { $linhas.Add((($v | % { if ($_ -is [DBNull]) { '' } elseif ($_ -is [datetime]) { $_.ToString('o') } else { [string]$_ } }) -join [char]31)) }
  return @{ ms_total = $sw.ElapsedMilliseconds; ms_primeira_linha = $t1; ms_ate_fechar = $t2; linhas = $linhas; linhas_brutas = $brutas; ms_cliente = $msCliente }
}
function Canon($linhas, [bool]$ordenar) {
  # Por comanda, a sequência de itens como o watcher a guarda. V0/V1/V2s: ordem do SQL. V2: ordenada aqui pelo tipo SQL.
  $g = @{}; foreach ($l in $linhas) { $f = $l.Split([char]31); $k = $f[0..3] -join '|'; if (-not $g.ContainsKey($k)) { $g[$k] = New-Object Collections.Generic.List[string] }; $g[$k].Add($l) }
  $partes = foreach ($k in ($g.Keys | Sort-Object)) {
    $its = @($g[$k])
    if ($ordenar) {
      if ($numerico) { $its = @($its | Sort-Object { [decimal]($_.Split([char]31)[9]) }) }
      else { $arr = [string[]]$its; [Array]::Sort($arr, [Comparison[string]] { param($a, $b) [string]::CompareOrdinal($a.Split([char]31)[9], $b.Split([char]31)[9]) }); $its = $arr }
    }
    $k + '=' + (H ($its -join "`n"))
  }
  return @{ hash = (H ($partes -join "`n")); comandas = $g.Count }
}
$res = [ordered]@{ quando = (Get-Date).ToString('o'); versao = [string](Escalar "SELECT CAST(SERVERPROPERTY('ProductVersion') AS varchar(30))+' '+CAST(SERVERPROPERTY('Edition') AS varchar(60))"); repeticoes = $N; tipo_NRPRODCOMVEN = $tipoItem; spills_medidos = $temSpills; variantes = [ordered]@{} }
$base = $null
foreach ($v in @(@{t='V0';s=$V0;o=$false}, @{t='V1';s=$V1;o=$false}, @{t='V2';s=$V2;o=$true}, @{t='V2s';s=$V2s;o=$false}, @{t='V3z';s=$V3z;o=$false;c=$true})) {
  $tempos = @(); $ult = $null; $hashes = @(); $extra = @(); $erroV = $null
  try {
    for ($i = 0; $i -lt $N; $i++) { $x = Roda $v.t $v.s ([bool]$v.c); $tempos += ,@($x.ms_primeira_linha, $x.ms_ate_fechar, $x.ms_total); $ult = $x.linhas; $hashes += (Canon $x.linhas $v.o).hash; if ($v.c) { $extra += ,@($x.linhas_brutas, $x.ms_cliente) }; Start-Sleep -Milliseconds 500 }
  } catch { $erroV = $_.Exception.Message }
  if ($erroV) { $res.variantes[$v.t] = [ordered]@{ erro = $erroV; igual_a_V0 = $false }; continue }
  $cn = Canon $ult $v.o
  $q = $c.CreateCommand(); $q.CommandTimeout = 10
  $spill = if ($temSpills) { ', MAX(qs.last_spills) last_spills, MAX(qs.max_spills) max_spills' } else { '' }
  # Todas as instruções do lote (V3z tem várias): concessão = a MAIOR entre elas; tempos e leituras = soma da última execução.
  $q.CommandText = "SELECT MAX(qs.last_grant_kb), MAX(qs.max_grant_kb), MAX(qs.max_ideal_grant_kb), MAX(qs.max_used_grant_kb), MAX(qs.execution_count), SUM(qs.last_elapsed_time), SUM(qs.last_worker_time), SUM(qs.last_logical_reads), MAX(CAST(qp.query_plan AS nvarchar(max))) plano, COUNT(*) instrucoes$spill FROM sys.dm_exec_query_stats qs CROSS APPLY sys.dm_exec_sql_text(qs.sql_handle) st OUTER APPLY sys.dm_exec_query_plan(qs.plan_handle) qp WHERE st.text LIKE '%claude-lab-" + $v.t + "*/%' AND st.text NOT LIKE '%dm_exec_query_stats%' HAVING COUNT(*) > 0"
  $rq = $q.ExecuteReader(); $grant = $null
  if ($rq.Read()) {
    $plano = [string]$rq['plano']; $custo = $null; $mc = [regex]::Match($plano, 'StatementSubTreeCost="([0-9.Ee+-]+)"'); if ($mc.Success) { $custo = [double]::Parse($mc.Groups[1].Value, [Globalization.CultureInfo]::InvariantCulture) }
    $mg = [regex]::Match($plano, '<MemoryGrantInfo [^>]*>'); $sorts = ([regex]::Matches($plano, 'PhysicalOp="Sort"')).Count; $hashOps = ([regex]::Matches($plano, 'PhysicalOp="Hash Match"')).Count
    $grant = [ordered]@{ ultima_kb = $rq[0]; max_kb = $rq[1]; ideal_kb = $rq[2]; usada_kb = $rq[3]; execucoes = $rq[4]; ultimo_elapsed_us = $rq[5]; ultimo_worker_us = $rq[6]; leituras_logicas = $rq[7]; custo_plano = $custo; ordenacoes_no_plano = $sorts; hash_no_plano = $hashOps; memory_grant_info = $mg.Value; instrucoes = $rq['instrucoes'] }
    if ($temSpills) { $grant.ultimo_spill = $rq['last_spills']; $grant.max_spill = $rq['max_spills'] }
  }
  $rq.Close()
  $res.variantes[$v.t] = [ordered]@{ linhas = $ult.Count; comandas = $cn.comandas; hash = $cn.hash; estavel_entre_repeticoes = (@($hashes | Select-Object -Unique).Count -eq 1); tempos_ms_primeira_fechar_total = $tempos; concessao = $grant }
  if ($v.c) { $res.variantes[$v.t].linhas_brutas_e_ms_cliente = $extra }
  if (-not $base) { $base = $cn.hash }
  $res.variantes[$v.t].igual_a_V0 = ($cn.hash -eq $base)
}
$c.Close()
# Aceite de uma variante: igual a V0, estável, concessão abaixo de 5 MB, custo abaixo de 3 (fila pequena do SQL quando
# os dois valem) e nenhum derramamento medido.
$res.aceite = [ordered]@{}
foreach ($t in 'V1','V2','V2s') {
  $x = $res.variantes[$t]; $g = $x.concessao
  $res.aceite[$t] = [ordered]@{
    igual = [bool]$x.igual_a_V0; estavel = [bool]$x.estavel_entre_repeticoes
    concessao_menor_5mb = [bool]($g -and [int]$g.ultima_kb -lt 5120)
    custo_menor_3 = [bool]($g -and $null -ne $g.custo_plano -and $g.custo_plano -lt 3)
    sem_spill = [bool](-not $temSpills -or ($g -and [int]$g.max_spill -eq 0))
  }
  $a = $res.aceite[$t]; $a.aceita = [bool]($a.igual -and $a.estavel -and $a.concessao_menor_5mb -and $a.sem_spill)
}
# Aceite de V3z: o critério não é pedir pouco, é NÃO pedir: concessão zero em todas as instruções, nenhum Sort nem Hash
# no plano, nenhum MemoryGrantInfo; e igual a V0, estável, leituras até 20 mil páginas e cliente abaixo de 300 ms.
$x = $res.variantes['V3z']; $g = $x.concessao
$cl = $null; if ($x.linhas_brutas_e_ms_cliente) { $cl = ($x.linhas_brutas_e_ms_cliente | % { [int]$_[1] } | Measure-Object -Maximum).Maximum }
$res.aceite['V3z'] = [ordered]@{
  igual = [bool]$x.igual_a_V0; estavel = [bool]$x.estavel_entre_repeticoes
  sem_concessao = [bool]($g -and [int]$g.max_kb -eq 0 -and [int]$g.ultima_kb -eq 0 -and -not $g.memory_grant_info)
  sem_sort_nem_hash = [bool]($g -and [int]$g.ordenacoes_no_plano -eq 0 -and [int]$g.hash_no_plano -eq 0)
  leituras_ate_20000 = [bool]($g -and [int64]$g.leituras_logicas -le 20000)
  cliente_ate_300ms = [bool]($null -ne $cl -and $cl -le 300)
  sem_spill = [bool](-not $temSpills -or ($g -and [int]$g.max_spill -eq 0))
}
$a = $res.aceite['V3z']; $a.aceita = [bool]($a.igual -and $a.estavel -and $a.sem_concessao -and $a.sem_sort_nem_hash -and $a.leituras_ate_20000 -and $a.cliente_ate_300ms -and $a.sem_spill)
$res | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $Saida -Encoding UTF8
