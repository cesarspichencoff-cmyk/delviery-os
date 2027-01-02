# Salao - leitura de gestao (r1, 01/01/2027). SO LEITURA: consultas curtas, sem trava, sem gravar nada no Teknisa.
# Devolve linhas cruas (JSON em uma linha) para salao-gestao-r1.mjs montar o dia. O texto livre do motivo NUNCA sai daqui:
# a propria consulta troca o texto pelo codigo da lista oficial (grupo 03 desconto, 02 cancelamento), '?' se nao estiver na lista,
# '' se estiver vazio. Nao le nome de cliente, CPF nem telefone. Da equipe le so o login que lancou e o que fechou a conta.
param([string]$De=(Get-Date).ToString('yyyyMMdd'),[string]$Ate=(Get-Date).AddDays(1).ToString('yyyyMMdd'))
$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'
[Console]::OutputEncoding=New-Object Text.UTF8Encoding($false)
try{(Get-Process -Id $PID).PriorityClass='BelowNormal'}catch{}
$w=[Diagnostics.Stopwatch]::StartNew()
$c=New-Object Data.SqlClient.SqlConnection 'Server=(local)\SQLEXPRESS;Database=teknisa;Integrated Security=true;Application Name=TataSalaoGestaoR1;Connect Timeout=4;Pooling=false'
$pre='SET NOCOUNT ON; SET DATEFORMAT ymd; SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED; SET LOCK_TIMEOUT 500; SET DEADLOCK_PRIORITY LOW; '
$motivo={param($campo,$grupo) "CASE WHEN LEN(REPLACE(REPLACE(ISNULL($campo,''),';',''),' ',''))=0 THEN '' ELSE ISNULL((SELECT MIN(o.CDOCORR) FROM TEKNISA.OCORRENCIA o WHERE o.CDGRPOCOR='$grupo' AND UPPER(LTRIM(RTRIM(o.DSOCORR)))=UPPER(LTRIM(RTRIM(REPLACE($campo,';',''))))),'?') END"}
$mesa="LEN(ISNULL(v.NRMESA,''))>0 AND v.NRMESA NOT LIKE '%[^0-9]%'"
$chave='i.CDFILIAL=v.CDFILIAL AND i.CDCAIXA=v.CDCAIXA AND i.NRSEQVENDA=v.NRSEQVENDA'
$faixa="v.CDFILIAL='0001' AND v.DTENTRVENDA>=@de AND v.DTENTRVENDA<@ate AND $mesa"
function Ler([string]$sql){
 $k=$c.CreateCommand(); $k.CommandTimeout=5; $k.CommandText=$pre+$sql+' OPTION (MAXDOP 1)'
 [void]$k.Parameters.AddWithValue('@de',$De); [void]$k.Parameters.AddWithValue('@ate',$Ate)
 $r=$k.ExecuteReader(); $o=New-Object Collections.ArrayList
 try{ while($r.Read()){ $l=New-Object object[] $r.FieldCount; for($i=0;$i -lt $r.FieldCount;$i++){ $x=$r[$i]; $l[$i]=if($x -is [DBNull]){$null}elseif($x -is [datetime]){$x.ToString('yyyy-MM-ddTHH:mm:ss')}elseif($x -is [string]){$x.Trim()}else{$x} }; [void]$o.Add($l) } }finally{ $r.Close(); $k.Dispose() }
 return ,$o.ToArray()
}
$s=[ordered]@{schema='tata.salao.linhas.v1';de=$De;ate=$Ate}
try{
 $c.Open()
 # Conta paga: chave da venda, dia, mesa, pessoas, origem, aberta, conta pedida, paga, total, servico, servico mexido por supervisor, situacao, login que fechou.
 $s.contas=Ler "SELECT v.CDCAIXA+'|'+v.NRSEQVENDA, v.NRVENDAREST, v.DTENTRVENDA, CONVERT(int,v.NRMESA), CASE WHEN ISNUMERIC(v.NRPESMESAVENDA)=1 THEN CONVERT(int,CONVERT(float,v.NRPESMESAVENDA)) END, v.IDORIGEMVENDA, v.DTABERVENDA, CASE WHEN v.DTHRMESAFECHVEN>'20000101' THEN v.DTHRMESAFECHVEN END, v.DTVENDA, CONVERT(float,v.VRTOTVENDA), CONVERT(float,ISNULL(v.VRTXSEVENDA,0)), CASE WHEN v.CDSUPRETTXSERV IS NULL AND v.CDSUPALTTXSERV IS NULL THEN 0 ELSE 1 END, v.IDSITUVENDA, ISNULL((SELECT MIN(d.CDVENDEDOR) FROM TEKNISA.VENDEDOR d WHERE d.CDOPERADOR=v.CDOPERADOR),'') FROM TEKNISA.VENDA v WHERE $faixa ORDER BY v.DTVENDA"
 # Dias que o banco ainda guarda (qualquer venda, delivery inclusive). Ele apaga do mais antigo para o mais novo: dia zerado com
 # dia mais antigo ainda la e casa fechada; dia zerado sem nada antes pode ter sido apagado, e ai nao se afirma nada.
 $s.dias_com_venda=Ler "SELECT DISTINCT v.DTENTRVENDA FROM TEKNISA.VENDA v WHERE v.CDFILIAL='0001' AND v.DTENTRVENDA>=DATEADD(day,-12,CONVERT(datetime,@de)) AND v.DTENTRVENDA<@ate"
 # Item vendido: venda, produto, qtd, preco, desconto, motivo (codigo), login que lancou, hora em que foi lancado (mesma sequencia e mesmo
 # produto no historico da comanda; quando nao casa fica vazio e as regras procuram no historico).
 $s.itens=Ler "SELECT v.CDCAIXA+'|'+v.NRSEQVENDA, i.CDPRODUTO, CONVERT(float,i.QTPRODVEND), CONVERT(float,i.VRUNITVEND), CONVERT(float,ISNULL(i.VRDESITVEND,0)), $(& $motivo 'i.DSOBSDESCIT' '03'), ISNULL(i.CDVENDEDOR,''), (SELECT MIN(h.DTHRPEDIDO) FROM TEKNISA.ITHRCOMANDA h WHERE h.CDFILIAL=i.CDFILIAL AND h.CDCAIXA=i.CDCAIXA AND h.NRSEQVENDA=i.NRSEQVENDA AND h.NRSEQUITEM=i.NRSEQUITVEND AND h.CDPRODUTO=i.CDPRODUTO) FROM TEKNISA.VENDA v JOIN TEKNISA.ITEMVENDA i ON $chave WHERE $faixa AND ISNULL(i.IDPRODTAXASERV,'N')='N' AND ISNULL(i.IDATIVO,'S')='S'"
 # Hora de cada pedido: na venda fechada o caixa so guarda a hora do pagamento; a hora de verdade esta no historico da comanda.
 $s.pedidos=Ler "SELECT h.NRVENDAREST, h.CDPRODUTO, CONVERT(float,SUM(h.QTPRODCOMVEN)), h.DTHRPEDIDO FROM TEKNISA.ITHRCOMANDA h WHERE h.CDFILIAL='0001' AND EXISTS (SELECT 1 FROM TEKNISA.VENDA v WHERE v.NRVENDAREST=h.NRVENDAREST AND $faixa) GROUP BY h.NRVENDAREST, h.CDPRODUTO, h.DTHRPEDIDO"
 # Cancelado depois de lancado: venda, produto, qtd, preco, hora, motivo (codigo), com supervisor.
 $s.cancelados=Ler "SELECT v.CDCAIXA+'|'+v.NRSEQVENDA, i.CDPRODUTO, CONVERT(float,i.QTPRODVENDC), CONVERT(float,i.VRUNITVENDC), i.DTHRPRODCAN, $(& $motivo 'i.DSOBSCANITE' '02'), CASE WHEN LEN(ISNULL(i.CDSUPERVISOR,''))=0 THEN 0 ELSE 1 END FROM TEKNISA.VENDA v JOIN TEKNISA.ITVENDACAN i ON $chave WHERE $faixa"
 # Tirado da conta antes de fechar (o Teknisa nao guarda hora, motivo nem supervisor).
 $s.retirados=Ler "SELECT v.CDCAIXA+'|'+v.NRSEQVENDA, i.CDPRODUTO, CONVERT(float,i.QTPRODVENDADES), CONVERT(float,i.VRPRECCOMVEN) FROM TEKNISA.VENDA v JOIN TEKNISA.ITVENDADES i ON $chave WHERE $faixa"
 # Aberta agora: mesa com comanda que ainda nao virou venda.
 $ab="r.CDFILIAL='0001' AND LEN(ISNULL(r.NRMESA,''))>0 AND r.NRMESA NOT LIKE '%[^0-9]%' AND CONVERT(int,r.NRMESA)<9999 AND r.DTHRCANCMESA IS NULL AND r.DTHRABERMESA>=DATEADD(day,-20,GETDATE()) AND NOT EXISTS (SELECT 1 FROM TEKNISA.VENDA v WHERE v.CDFILIAL=r.CDFILIAL AND v.NRVENDAREST=r.NRVENDAREST)"
 $s.abertas=Ler "SELECT r.NRVENDAREST, CONVERT(int,r.NRMESA), CASE WHEN ISNUMERIC(r.NRPESMESAVEN)=1 THEN CONVERT(int,CONVERT(float,r.NRPESMESAVEN)) END, r.DTHRABERMESA, CASE WHEN r.DTHRMESAFECH>'20000101' THEN r.DTHRMESAFECH WHEN r.DTHRFECHMESA>'20000101' THEN r.DTHRFECHMESA END FROM TEKNISA.VENDAREST r WHERE $ab"
 $s.itens_abertos=Ler "SELECT r.NRVENDAREST, i.CDPRODUTO, CONVERT(float,i.QTPRODCOMVEN), CONVERT(float,i.VRPRECCOMVEN), CONVERT(float,ISNULL(i.VRDESCCOMVEN,0)), i.DTHRINCOMVEN, ISNULL(i.CDVENDEDOR,'') FROM TEKNISA.VENDAREST r JOIN TEKNISA.ITCOMANDAVEN i ON i.CDFILIAL=r.CDFILIAL AND i.NRVENDAREST=r.NRVENDAREST WHERE $ab AND ISNULL(i.IDATIVO,'S')='S' AND i.DTHRPRODCANVEN IS NULL AND ISNULL(i.IDSTPRCOMVEN,'')<>'6' AND i.QTPRODCOMVEN>0"
 # Cadastro: nome, impressora de producao (a praca de verdade) e grupo de cada produto; e o nome de cada login de venda.
 $s.logins=Ler "SELECT d.CDVENDEDOR, d.NMFANVEN FROM TEKNISA.VENDEDOR d"
 $s.produtos=Ler "SELECT p.CDPRODUTO, p.NMPRODUTO, ISNULL(a.NMIMPRLOJA,''), ISNULL(b.NMIMPRLOJA,''), ISNULL(p.CDARVPROD,'') FROM TEKNISA.PRODUTO p LEFT JOIN TEKNISA.PRODLOJA l ON l.CDPRODUTO=p.CDPRODUTO AND l.CDFILIAL='0001' AND l.CDLOJA='01' LEFT JOIN TEKNISA.IMPRLOJA a ON a.CDFILIAL=l.CDFILIAL AND a.CDLOJA=l.CDLOJA AND a.NRSEQIMPRLOJA=l.NRSEQIMPRPROD LEFT JOIN TEKNISA.IMPRLOJA b ON b.CDFILIAL=l.CDFILIAL AND b.CDLOJA=l.CDLOJA AND b.NRSEQIMPRLOJA=l.NRSEQIMPRPROD2"
 # Pedido lancado no computador ou no terminal do salao: imprime por outro caminho, sem registro. A maquininha nao informa a conta aqui.
 $s.terminal=Ler "SELECT DISTINCT o.NRVENDAREST, o.DTHROPERFOS FROM TEKNISA.LOGOPERFOS o WHERE o.CDFILIAL='0001' AND o.IDOPERFOS='PED_MES' AND o.DTHROPERFOS>=@de AND o.DTHROPERFOS<DATEADD(day,1,CONVERT(datetime,@ate)) AND LEN(ISNULL(o.NRVENDAREST,''))>0"
 # Impressoras de producao: nome e endereco, para achar no registro de impressao a comanda que nao saiu.
 $s.impressoras=Ler "SELECT i.NMIMPRLOJA, ISNULL(i.DSIPIMPR,'') FROM TEKNISA.IMPRLOJA i WHERE i.CDFILIAL='0001' AND i.CDLOJA='01' AND ISNULL(i.IDATIVO,'S')='S'"
 $s.motivos=Ler "SELECT o.CDGRPOCOR, o.CDOCORR, o.DSOCORR FROM TEKNISA.OCORRENCIA o WHERE o.CDGRPOCOR IN ('02','03')"
}finally{ $c.Dispose() }
$s.ms=$w.ElapsedMilliseconds; $s.capturado=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
ConvertTo-Json -InputObject $s -Depth 5 -Compress
