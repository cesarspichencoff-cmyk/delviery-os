# Item sem lancar: lista as contas de mesa de um dia para comparar com as cameras, e marca as que pedem conferencia. SO LEITURA no banco do caixa; nao salva arquivo.
# Uso: colar na janela do caixa com $Dia preenchido, ou ler_contas_caixa.ps1 -Dia 2026-01-31
# CONTA: mesa|abriu|pagou|pessoas|total|bebidas ou itens lancados. Mesa ocupada na folha de mesas_do_dia.ps1 e sem linha aqui = conferir.
# Marcas: TAXA = preco cheio e sem taxa de servico | ATRASO = dinheiro lancado 15 min ou mais depois do primeiro pagamento da mesma conta | TROCO = saiu troco nessa situacao.
# A MAO = cartao digitado sem passar pela maquininha ligada ao caixa, ou valor posto em A RECEBER: conferir se o dinheiro entrou.
# Nenhuma marca prova nada sozinha: conta dividida, cliente que recusa a taxa e pagamento anotado no fim da noite sao explicacoes normais. Mesa de 100 para cima e conta da equipe.
param([string]$Dia='',[switch]$SoMarcas)
(Get-Process -Id $PID).PriorityClass='BelowNormal'; $d=[datetime]::ParseExact($Dia,'yyyy-MM-dd',$null); $a=$d.ToString('yyyyMMdd')+' 06:00'; $b=$d.AddDays(1).ToString('yyyyMMdd')+' 06:00'
$c=New-Object Data.SqlClient.SqlConnection 'Server=(local)\SQLEXPRESS;Database=teknisa;Integrated Security=true;Application Name=leitura-pontual;Connect Timeout=4;Pooling=false'; $c.Open(); $k=$c.CreateCommand(); $k.CommandTimeout=5
$k.CommandText=@"
SET NOCOUNT ON; SET DATEFORMAT ymd; SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED; SET LOCK_TIMEOUT 500; SET DEADLOCK_PRIORITY LOW;
SELECT CONVERT(int,v.NRMESA) mesa, CONVERT(varchar(5),v.DTABERVENDA,108) abriu, CONVERT(varchar(5),v.DTVENDA,108) pagou, v.NRPESMESAVENDA pes, v.VRTOTVENDA total, ISNULL(v.VRTXSEVENDA,0) taxa,
(SELECT SUM(i.QTPRODVEND*i.VRUNITVEND) FROM TEKNISA.ITEMVENDA i WHERE i.CDFILIAL=v.CDFILIAL AND i.CDCAIXA=v.CDCAIXA AND i.NRSEQVENDA=v.NRSEQVENDA) cheio,
(SELECT DATEDIFF(minute,MIN(m.DTHRINCMOV),MAX(m.DTHRINCMOV)) FROM TEKNISA.MOVCAIXA m WHERE m.CDFILIAL=v.CDFILIAL AND m.CDCAIXA=v.CDCAIXA AND m.NRSEQVENDA=v.NRSEQVENDA) atraso,
(SELECT SUM(m.VRMOVIVEND) FROM TEKNISA.MOVCAIXA m WHERE m.CDFILIAL=v.CDFILIAL AND m.CDCAIXA=v.CDCAIXA AND m.NRSEQVENDA=v.NRSEQVENDA AND m.IDTIPOMOVIVE='S') troco,
STUFF((SELECT '; '+RTRIM(t.NMTIPORECE)+' '+CONVERT(varchar,CONVERT(decimal(9,2),m.VRMOVIVEND)) FROM TEKNISA.MOVCAIXA m JOIN TEKNISA.TIPORECE t ON t.CDTIPORECE=m.CDTIPORECE WHERE m.CDFILIAL=v.CDFILIAL AND m.CDCAIXA=v.CDCAIXA AND m.NRSEQVENDA=v.NRSEQVENDA AND t.NMTIPORECE NOT LIKE '%TEF%' AND t.NMTIPORECE NOT LIKE 'DINHEIRO%' FOR XML PATH('')),1,2,'') mao,
STUFF((SELECT '; '+CONVERT(varchar,CONVERT(int,i.QTPRODVEND))+' '+RTRIM(p.NMPRODUTO) FROM TEKNISA.ITEMVENDA i LEFT JOIN TEKNISA.PRODUTO p ON p.CDPRODUTO=i.CDPRODUTO WHERE i.CDFILIAL=v.CDFILIAL AND i.CDCAIXA=v.CDCAIXA AND i.NRSEQVENDA=v.NRSEQVENDA AND p.NMPRODUTO NOT LIKE 'GORJETA%' FOR XML PATH('')),1,2,'') itens
FROM TEKNISA.VENDA v WHERE v.DTVENDA>='$a' AND v.DTVENDA<'$b' AND v.IDSITUVENDA='O' AND LEN(ISNULL(v.NRMESA,''))>0 AND v.NRMESA NOT LIKE '%[^0-9]%' ORDER BY v.DTABERVENDA OPTION (MAXDOP 1)
"@
$n=0; $x=0
try{ $r=$k.ExecuteReader(); while($r.Read()){ $n++; $m=@(); $mesa=[int]$r['mesa']; $tot=[double]$r['total']; $cheio=if($r['cheio'] -is [DBNull]){0}else{[double]$r['cheio']}; $at=if($r['atraso'] -is [DBNull]){0}else{[int]$r['atraso']}
  if($mesa -lt 100){ if([double]$r['taxa'] -eq 0 -and $cheio -gt 0 -and $tot -ge 0.95*$cheio){ $m+='TAXA' }; if($at -ge 15){ $m+="ATRASO $at min"; if($r['troco'] -isnot [DBNull]){ $m+='TROCO' } }; if($r['mao'] -isnot [DBNull]){ $m+="A MAO $($r['mao'])" } }
  if($m){ $x++ }; if($m -or -not $SoMarcas){ "{0}|{1}|{2}|{3}|{4:0.00}|{5}{6}" -f $mesa,$r['abriu'],$r['pagou'],$r['pes'],$tot,$r['itens'],$(if($m){' <<< '+($m -join ', ')}) } } } finally{ if($r){$r.Close()}; $c.Close() }
"# $Dia contas $n, para conferir $x"
