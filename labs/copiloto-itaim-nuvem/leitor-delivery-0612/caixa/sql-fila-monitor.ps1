# MONITOR PASSIVO E LEVE, autorizado pelo César para o atendimento (06/12): fila de memória e esperas do SQL Express.
# Só DMVs, uma conexão, uma consulta curta a cada 10 s (CommandTimeout 2 s, LOCK_TIMEOUT 100). Nada de texto de consulta,
# pedido ou cliente: só números, nomes de programa e tipos de espera. Junto, o desfecho do último lote do leitor
# (heartbeat). Para sozinho às 23h00 SP ou se 3 amostras seguidas falharem. Saída: sql-fila-0612.jsonl.
param([string]$Saida = 'C:\Users\Tata\DeliveryOS-Ensaio\claude-0612\sql-fila-0612.jsonl', [int]$Intervalo = 10, [string]$Ate = '23:00')
$ErrorActionPreference = 'Stop'
$HB = 'C:\ProgramData\TataComandaReader\state\reader-heartbeat-v1.json'
$fim = [datetime]::ParseExact((Get-Date).ToString('yyyy-MM-dd') + ' ' + $Ate, 'yyyy-MM-dd HH:mm', $null)
$sql = @"
SET NOCOUNT ON; SET LOCK_TIMEOUT 100; SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED;
SELECT 'S' k, CAST(resource_semaphore_id AS varchar(10)) a, CAST(available_memory_kb/1024 AS varchar(20)) b, CAST(granted_memory_kb/1024 AS varchar(20)) c, CAST(grantee_count AS varchar(10)) d, CAST(waiter_count AS varchar(10)) e, CAST(ISNULL(timeout_error_count,0) AS varchar(20)) f, CAST(ISNULL(forced_grant_count,0) AS varchar(20)) g FROM sys.dm_exec_query_resource_semaphores
UNION ALL
SELECT 'G', COALESCE(s.program_name,'?'), CAST(COUNT(*) AS varchar(10)), CAST(SUM(CASE WHEN g.grant_time IS NULL THEN 1 ELSE 0 END) AS varchar(10)), CAST(SUM(g.requested_memory_kb) AS varchar(20)), CAST(ISNULL(MAX(g.wait_time_ms),0) AS varchar(20)), CAST(MAX(g.resource_semaphore_id) AS varchar(10)), NULL
  FROM sys.dm_exec_query_memory_grants g LEFT JOIN sys.dm_exec_sessions s ON s.session_id = g.session_id GROUP BY s.program_name
UNION ALL
SELECT 'W', COALESCE(s.program_name,'?'), w.wait_type, CAST(COUNT(*) AS varchar(10)), CAST(MAX(w.wait_duration_ms) AS varchar(20)), NULL, NULL, NULL
  FROM sys.dm_os_waiting_tasks w JOIN sys.dm_exec_sessions s ON s.session_id = w.session_id
  WHERE s.is_user_process = 1 AND w.session_id <> @@SPID GROUP BY s.program_name, w.wait_type
UNION ALL
SELECT 'R', COALESCE(s.program_name,'?'), r.status, CAST(COUNT(*) AS varchar(10)), CAST(MAX(r.total_elapsed_time) AS varchar(20)), MAX(r.wait_type), NULL, NULL
  FROM sys.dm_exec_requests r JOIN sys.dm_exec_sessions s ON s.session_id = r.session_id
  WHERE s.is_user_process = 1 AND r.session_id <> @@SPID GROUP BY s.program_name, r.status
UNION ALL
SELECT 'X', wait_type, CAST(waiting_tasks_count AS varchar(20)), CAST(wait_time_ms AS varchar(20)), CAST(max_wait_time_ms AS varchar(20)), NULL, NULL, NULL
  FROM sys.dm_os_wait_stats WHERE wait_type IN ('RESOURCE_SEMAPHORE','ASYNC_NETWORK_IO','SOS_SCHEDULER_YIELD','PAGEIOLATCH_SH','WRITELOG','CXPACKET','LCK_M_S','LCK_M_IS','THREADPOOL')
"@
$c = New-Object Data.SqlClient.SqlConnection 'Server=(local)\SQLEXPRESS;Database=master;Integrated Security=true;Application Name=claude-monitor-fila;Connect Timeout=3;Pooling=false'
$falhas = 0
while ((Get-Date) -lt $fim -and $falhas -lt 3) {
  $t0 = Get-Date; $l = [ordered]@{ em = $t0.ToString('o') }
  try {
    if ($c.State -ne 'Open') { $c.Open() }
    $k = $c.CreateCommand(); $k.CommandTimeout = 2; $k.CommandText = $sql
    $sw = [Diagnostics.Stopwatch]::StartNew(); $r = $k.ExecuteReader(); $rows = @()
    while ($r.Read()) { $v = New-Object object[] 8; [void]$r.GetValues($v); $rows += ,($v | ForEach-Object { if ($_ -is [DBNull]) { $null } else { [string]$_ } }) }
    $r.Close(); $l.ms = $sw.ElapsedMilliseconds
    $l.sem = @($rows | Where-Object { $_[0] -eq 'S' } | ForEach-Object { @{ id = $_[1]; livre_mb = $_[2]; concedida_mb = $_[3]; concedidas = $_[4]; esperando = $_[5]; timeouts = $_[6]; forcadas = $_[7] } })
    $l.grants = @($rows | Where-Object { $_[0] -eq 'G' } | ForEach-Object { @{ prog = $_[1]; n = $_[2]; esperando = $_[3]; pedida_kb = $_[4]; maior_espera_ms = $_[5]; sem = $_[6] } })
    $l.esperas = @($rows | Where-Object { $_[0] -eq 'W' } | ForEach-Object { @{ prog = $_[1]; tipo = $_[2]; n = $_[3]; max_ms = $_[4] } })
    $l.req = @($rows | Where-Object { $_[0] -eq 'R' } | ForEach-Object { @{ prog = $_[1]; status = $_[2]; n = $_[3]; max_ms = $_[4]; espera = $_[5] } })
    $l.acum = @($rows | Where-Object { $_[0] -eq 'X' } | ForEach-Object { @{ tipo = $_[1]; n = $_[2]; ms = $_[3]; max_ms = $_[4] } })
    $falhas = 0
  } catch { $falhas++; $l.erro = ($_.Exception.GetType().Name); try { $c.Close() } catch {} }
  try { $h = Get-Content -LiteralPath $HB -Raw | ConvertFrom-Json; $l.leitor = @{ estado = $h.state; lote = $h.last_batch.seq; desfecho = $h.last_batch.outcome; classe = $h.last_batch.error_class; sqlerr = $h.last_batch.sql_error_number; fim = $h.last_batch.finished_at; falhas_seguidas = $h.consecutive_failures } } catch { $l.leitor = 'ILEGIVEL' }
  Add-Content -LiteralPath $Saida -Value ($l | ConvertTo-Json -Depth 4 -Compress) -Encoding UTF8
  $resto = $Intervalo * 1000 - ((Get-Date) - $t0).TotalMilliseconds; if ($resto -gt 0) { Start-Sleep -Milliseconds $resto }
}
try { $c.Close() } catch {}
Add-Content -LiteralPath $Saida -Value ('{"fim":"' + (Get-Date).ToString('o') + '","falhas":' + $falhas + '}') -Encoding UTF8
