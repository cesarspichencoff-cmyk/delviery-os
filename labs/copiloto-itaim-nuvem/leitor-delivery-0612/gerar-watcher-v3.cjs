'use strict';
// Leitor de comandas v3 CANDIDATO, gerado a partir da v2 em produção por substituições ancoradas (cada âncora existe uma
// vez, ou nada é gerado). NÃO instala nada. Três mudanças, e só elas:
//   1. CONSULTA: a variante aceita pelo laboratório noturno (V1 = mesma consulta + teto de concessão; V2s = TOP estreito
//      com a mesma ordem final; V3z = SEM concessão de memória: nenhum Sort nem Hash no SQL, janela de data que se
//      alarga até cobrir @top comandas, e o TOP e a ordem de V0 feitos no cliente por topo-cliente-v3z.ps1). Sem
//      variante aceita, a consulta fica a de produção (V0). V3z lê consulta-v3z.sql e topo-cliente-v3z.ps1, os MESMOS
//      arquivos que o laboratório executa, e grava o SHA-256 dos dois no manifesto.
//   2. LEITURA EM BLOCO: as linhas são lidas de uma vez e o leitor do SQL é fechado antes de montar os pedidos. A montagem
//      continua a mesma, campo a campo (só a fonte das linhas muda: hashtable no lugar do SqlDataReader).
//   3. UMA SEGUNDA TENTATIVA, só para erro SQL passageiro (-2 tempo limite, 1205 deadlock, 1222 trava, 8645/8651 memória),
//      750 ms depois, na mesma consulta. Contada em `poll_retries`. Qualquer outro erro, ou a segunda falha, continua
//      derrubando o lote como hoje: o supervisor recusa lote com erro, e a ponte segue distinguindo atual (OBSERVED),
//      anterior (HISTORICAL) e indisponível (UNKNOWN). O CommandTimeout de 5 s NÃO muda.
// Também gera os chicotes de teste (identidade do usuário atual, nome de aplicação próprio, pastas temporárias, e falha
// injetada opcional na consulta do 2º ciclo) para a prova noturna. Os chicotes nunca vão para ProgramData.
// node gerar-watcher-v3.cjs <watcher-v2.ps1> <variante V0|V1|V2s|V3z> <pasta-saida>
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const sha = b => crypto.createHash('sha256').update(b).digest('hex').toUpperCase();
const V2_SHA = 'A6307AEB2E47B2F03AD8A1CEA190C9EFF0C90C9CA3D3F5CA58E6CFEA7649B2E5';

function trocar(s, de, para, rotulo) {
  const n = s.split(de).length - 1;
  if (n !== 1) throw Error('ANCORA_' + rotulo + '_' + n);
  return s.replace(de, () => para);
}

const V2S_FINAL = [
  'SET NOCOUNT ON;', 'SET LOCK_TIMEOUT 700;', 'SET DEADLOCK_PRIORITY LOW;', 'WITH recent AS (',
  '  SELECT TOP (@top) c.CDFILIAL,c.NRVENDAREST,c.NRCOMANDA,v.DTHRABERMESA', '  FROM TEKNISA.COMANDAVEN c',
  '  JOIN TEKNISA.VENDAREST v', '    ON v.CDFILIAL=c.CDFILIAL AND v.NRVENDAREST=c.NRVENDAREST',
  "  WHERE c.CDFILIAL='0001' AND c.CDLOJA='01'", "    AND c.IDORGCMDVENDA LIKE 'DLV[_]%'",
  '  ORDER BY v.DTHRABERMESA DESC,c.NRVENDAREST DESC', ')', 'SELECT',
  '  c.CDFILIAL,c.CDLOJA,c.NRVENDAREST,c.NRCOMANDA,c.NRCOMANDAEXT,',
  '  c.IDORGCMDVENDA,c.IDSTCOMANDA,c.DSOBSCOMANDA,r.DTHRABERMESA,',
  '  i.NRPRODCOMVEN,i.CDPRODUTO,p.CDARVPROD,i.QTPRODCOMVEN,i.IDSTPRCOMVEN,',
  '  i.DSOBSDESCIT,i.DSOBSPEDDIGCMD,i.TXPRODCOMVEN', 'FROM recent r', 'JOIN TEKNISA.COMANDAVEN c',
  '  ON c.CDFILIAL=r.CDFILIAL AND c.NRVENDAREST=r.NRVENDAREST AND c.NRCOMANDA=r.NRCOMANDA',
  'LEFT JOIN TEKNISA.ITCOMANDAVEN i', '  ON i.CDFILIAL=c.CDFILIAL AND i.NRVENDAREST=c.NRVENDAREST AND i.NRCOMANDA=c.NRCOMANDA',
  'LEFT JOIN TEKNISA.PRODUTO p', '  ON p.CDPRODUTO=i.CDPRODUTO', 'ORDER BY r.DTHRABERMESA DESC,r.NRVENDAREST DESC,i.NRPRODCOMVEN;'].join('\n');

const V3Z_SQL_BRUTO = fs.readFileSync(path.join(__dirname, 'consulta-v3z.sql'));
const V3Z_TOPO_BRUTO = fs.readFileSync(path.join(__dirname, 'topo-cliente-v3z.ps1'));
const semBom = t => t.charCodeAt(0) === 0xFEFF ? t.slice(1) : t;
const V3Z_SQL = semBom(V3Z_SQL_BRUTO.toString('utf8').replace(/\r\n/g, '\n')).trimEnd();
const V3Z_TOPO = semBom(V3Z_TOPO_BRUTO.toString('utf8').replace(/\r\n/g, '\n')).trimEnd();

const FUNCOES = `
# --- v3: leitura em bloco e uma segunda tentativa só para erro SQL passageiro ---
function Test-TransientSql($ErrorRecord) {
  $e = $ErrorRecord.Exception
  while ($null -ne $e -and -not ($e -is [Data.SqlClient.SqlException])) { $e = $e.InnerException }
  if ($null -eq $e) { return $false }
  foreach ($x in $e.Errors) { if (@(-2, 1205, 1222, 8645, 8651) -contains $x.Number) { return $true } }
  return $false
}
function Read-AllRows($command) {
  $r = $command.ExecuteReader()
  try {
    $names = @(for ($i = 0; $i -lt $r.FieldCount; $i++) { $r.GetName($i) })
    $rows = New-Object Collections.Generic.List[hashtable]
    while ($r.Read()) {
      $v = New-Object object[] $r.FieldCount; [void]$r.GetValues($v)
      $h = @{}; for ($i = 0; $i -lt $names.Count; $i++) { $h[$names[$i]] = $v[$i] }
      $rows.Add($h)
    }
  } finally { $r.Close() }
  return ,$rows
}
function Get-ReaderRows($command) {
  try { return ,(Read-AllRows $command) }
  catch {
    if (-not (Test-TransientSql $_)) { throw }
    $script:result.poll_retries++
    Start-Sleep -Milliseconds 750
    return ,(Read-AllRows $command)
  }
}
__V3Z__
`;

const GET_ROWS_V3Z = `
function Get-ReaderRowsV3z($command) { return ,(Select-V3zRows (Get-ReaderRows $command) $TopOrders) }
`;

function gerarV3(v2, variante) {
  let s = v2;
  const m = s.match(/\$cmd\.CommandText = @"\n([\s\S]*?)\n"@/);
  if (!m) throw Error('CONSULTA_NAO_ENCONTRADA');
  const v0 = m[1];
  const q = variante === 'V0' ? v0 : variante === 'V1' ? v0.replace(/;\s*$/, '') + '\nOPTION (MAX_GRANT_PERCENT = 0.1);'
    : variante === 'V2s' ? V2S_FINAL : variante === 'V3z' ? V3Z_SQL : null;
  if (q == null) throw Error('VARIANTE_NAO_SUPORTADA_' + variante);
  s = trocar(s, '$cmd.CommandText = @"\n' + v0 + '\n"@', '$cmd.CommandText = @"\n' + q + '\n"@', 'CONSULTA');
  s = trocar(s, '      $reader=$cmd.ExecuteReader()\n      while($reader.Read()){\n',
    '      $rows=' + (variante === 'V3z' ? 'Get-ReaderRowsV3z' : 'Get-ReaderRows') + ' $cmd\n      foreach($reader in $rows){\n', 'LEITURA');
  s = trocar(s, '      $reader.Close()\n      $result.effects.database_read=$true\n', '      $result.effects.database_read=$true\n', 'FECHAR');
  s = trocar(s, '  poll_errors = 0\n', '  poll_errors = 0\n  poll_retries = 0\n', 'CONTADOR');
  s = trocar(s, '\n$identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name\n',
    '\n' + FUNCOES.replace('__V3Z__', () => variante === 'V3z' ? V3Z_TOPO + '\n' + GET_ROWS_V3Z : '') + '$identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name\n', 'FUNCOES');
  return s;
}

// Chicote: roda como o usuário atual, com nome de aplicação próprio; falha opcional no 2º ciclo.
function chicote(src, nome, falha) {
  let s = trocar(src, '$ExpectedLogin = "NT SERVICE\\TataComandaReader"', '$ExpectedLogin = [Security.Principal.WindowsIdentity]::GetCurrent().Name', 'ID_' + nome);
  s = trocar(s, 'Application Name=TataReaderContinuousWatchV1;', 'Application Name=claude-chicote-' + nome + ';', 'APP_' + nome);
  if (falha) {
    const sql = falha === 'tempo' ? "WAITFOR DELAY '00:00:06';" : 'SELEC 1;';
    const inj = `if($result.polls -eq 2 -and -not $script:injetado){ $script:injetado=$true; $f=$conn.CreateCommand(); $f.CommandTimeout=5; $f.CommandText="${sql}"; [void]$f.ExecuteNonQuery() }`;
    if (s.includes('function Read-AllRows($command) {\n  $r = $command.ExecuteReader()'))
      s = trocar(s, 'function Read-AllRows($command) {\n  $r = $command.ExecuteReader()', 'function Read-AllRows($command) {\n  ' + inj + '\n  $r = $command.ExecuteReader()', 'INJ_' + nome);
    else s = trocar(s, '      $reader=$cmd.ExecuteReader()\n', '      ' + inj + '\n      $reader=$cmd.ExecuteReader()\n', 'INJ_' + nome);
  }
  return s;
}

if (require.main === module) {
  const [arq, variante, saida] = process.argv.slice(2);
  if (!arq || !variante || !saida) throw Error('uso: node gerar-watcher-v3.cjs <watcher-v2.ps1> <V0|V1|V2s|V3z> <pasta-saida>');
  const bruto = fs.readFileSync(arq);
  if (sha(bruto) !== V2_SHA) throw Error('V2_SHA_DIFERENTE ' + sha(bruto));
  const crlf = bruto.includes('\r\n'), txt = bruto.toString('utf8').replace(/\r\n/g, '\n');
  const fora = t => Buffer.from(crlf ? t.replace(/\n/g, '\r\n') : t, 'utf8');
  fs.mkdirSync(saida, { recursive: true });
  const v3 = gerarV3(txt, variante);
  const arquivos = {
    'tata_reader_continuous_watch_candidate_v3.ps1': v3,
    'chicote-v2.ps1': chicote(txt, 'v2', null), 'chicote-v2-falha-tempo.ps1': chicote(txt, 'v2ft', 'tempo'),
    'chicote-v3.ps1': chicote(v3, 'v3', null), 'chicote-v3-falha-tempo.ps1': chicote(v3, 'v3ft', 'tempo'),
    'chicote-v3-falha-sintaxe.ps1': chicote(v3, 'v3fs', 'sintaxe'),
  };
  const manifesto = { schema: 'deliveryos-leitor-v3-candidato@1', gerado_em: new Date().toISOString(), variante, v2_sha256: V2_SHA, arquivos: {},
    ...(variante === 'V3z' ? { consulta_v3z_sha256: sha(V3Z_SQL_BRUTO), topo_cliente_v3z_sha256: sha(V3Z_TOPO_BRUTO) } : {}) };
  for (const [n, t] of Object.entries(arquivos)) { const b = fora(t); fs.writeFileSync(path.join(saida, n), b); manifesto.arquivos[n] = sha(b); }
  fs.writeFileSync(path.join(saida, 'MANIFESTO_V3.json'), JSON.stringify(manifesto, null, 1));
  console.log(JSON.stringify(manifesto));
}
module.exports = { gerarV3, chicote, V2S_FINAL, V3Z_SQL };
