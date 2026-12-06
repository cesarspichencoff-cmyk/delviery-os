# AMOSTRADOR PASSIVO de contadores de desempenho (sem conexão ao SQL): memória do Windows e o gerenciador de memória do
# SQL Express, a cada 5 s até 23h00. Testa a hipótese de que a contração do espaço de concessões (14:57:31, 06/12) vem de
# pressão de memória do sistema operacional. Classes CIM (nomes não traduzidos). Saída: memoria-contadores-0612.jsonl.
param([string]$Saida = 'C:\Users\Tata\DeliveryOS-Ensaio\claude-0612\memoria-contadores-0612.jsonl', [string]$Ate = '23:00')
$fim = [datetime]::ParseExact((Get-Date).ToString('yyyy-MM-dd') + ' ' + $Ate, 'yyyy-MM-dd HH:mm', $null)
$classeSql = (Get-CimClass -ClassName 'Win32_PerfFormattedData_MSSQL*_MSSQL*MemoryManager' -ErrorAction SilentlyContinue | Select-Object -First 1).CimClassName
while ((Get-Date) -lt $fim) {
  $l = [ordered]@{ em = (Get-Date).ToString('o') }
  try {
    $m = Get-CimInstance Win32_PerfFormattedData_PerfOS_Memory
    $l.disp_mb = [int]$m.AvailableMBytes; $l.paginas_s = [int]$m.PagesPersec; $l.falhas_hard_s = [int]$m.PageReadsPersec
    $p = Get-CimInstance Win32_PerfFormattedData_PerfProc_Process -Filter "Name='sqlservr'"
    if ($p) { $l.sql_ws_mb = [int]([int64]$p.WorkingSet / 1MB) }
    if ($classeSql) { $q = Get-CimInstance $classeSql
      $l.grants_pend = [int]$q.MemoryGrantsPending; $l.grants_out = [int]$q.MemoryGrantsOutstanding
      $l.alvo_mb = [int]([int64]$q.TargetServerMemoryKB / 1024); $l.total_mb = [int]([int64]$q.TotalServerMemoryKB / 1024)
      $l.workspace_concedido_mb = [int]([int64]$q.GrantedWorkspaceMemoryKB / 1024); $l.workspace_max_mb = [int]([int64]$q.MaximumWorkspaceMemoryKB / 1024) }
  } catch { $l.erro = $_.Exception.GetType().Name }
  Add-Content -LiteralPath $Saida -Value ($l | ConvertTo-Json -Compress) -Encoding UTF8
  Start-Sleep -Seconds 4
}
