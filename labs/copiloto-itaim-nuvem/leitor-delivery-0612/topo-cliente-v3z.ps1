function Select-V3zRows($rows, [int]$top) {
  # V3z: o TOP e o ORDER BY da consulta de produção feitos aqui, porque a consulta V3z não ordena no SQL (sem Sort nem
  # Hash no plano, não pede concessão de memória e não entra na fila RESOURCE_SEMAPHORE). Comandas por DTHRABERMESA DESC,
  # NRVENDAREST DESC (empate restante: NRCOMANDA, CDLOJA, CDFILIAL, todos DESC); itens por NRPRODCOMVEN (ordinal, varchar).
  $grupos = @{}; $cab = New-Object Collections.Generic.List[object]
  foreach ($r in $rows) {
    $k = [string]$r['CDFILIAL'] + '|' + [string]$r['CDLOJA'] + '|' + [string]$r['NRVENDAREST'] + '|' + [string]$r['NRCOMANDA']
    if (-not $grupos.ContainsKey($k)) { $grupos[$k] = New-Object Collections.Generic.List[object]; $cab.Add($r) }
    $grupos[$k].Add($r)
  }
  $cab.Sort([Comparison[object]] {
    param($a, $b)
    $d = ([datetime]$b['DTHRABERMESA']).CompareTo([datetime]$a['DTHRABERMESA']); if ($d -ne 0) { return $d }
    foreach ($campo in 'NRVENDAREST', 'NRCOMANDA', 'CDLOJA', 'CDFILIAL') { $d = [string]::CompareOrdinal([string]$b[$campo], [string]$a[$campo]); if ($d -ne 0) { return $d } }
    return 0
  })
  $porItem = [Comparison[object]] {
    param($a, $b)
    $x = $a['NRPRODCOMVEN']; $y = $b['NRPRODCOMVEN']
    return [string]::CompareOrdinal($(if ($x -is [DBNull]) { '' } else { [string]$x }), $(if ($y -is [DBNull]) { '' } else { [string]$y }))
  }
  $saida = New-Object Collections.Generic.List[hashtable]
  $n = [Math]::Min($top, $cab.Count)
  for ($i = 0; $i -lt $n; $i++) {
    $r = $cab[$i]
    $its = $grupos[[string]$r['CDFILIAL'] + '|' + [string]$r['CDLOJA'] + '|' + [string]$r['NRVENDAREST'] + '|' + [string]$r['NRCOMANDA']]
    $its.Sort($porItem)
    foreach ($x in $its) { $saida.Add([hashtable]$x) }
  }
  return ,$saida
}
