# Cancelamentos e itens tirados da conta, lidos direto do banco do caixa. SO LEITURA: consulta curta, sem trava, sem gravar, sem instalar nada la. Rodar no computador do caixa, colado na janela, como o ler_descontos_caixa.ps1.
# Mostra so o que vale OLHAR na camera, e diz por que. Nao diz que alguem errou. Nao traz nome de cliente, de funcionario nem o texto do motivo: so a categoria.
#   CANCELADO = item ja mandado e cancelado (tem hora e motivo). TIRADO = item que saiu da conta sem hora, sem motivo e sem supervisor: o sistema nao guarda isso; provavel troca antes de mandar.
#   SEM COBRAR = conta de mesa com item pedido, aberta ha mais de 3 h, que nunca virou venda. E o furo mais serio: a comida saiu no sistema e nenhum dinheiro entrou. Pode ser esquecimento ou pago por fora.
# Marca: ate 10 min antes de pagar | conta fechou em zero ou quase | sem supervisor (de R$ 10 para cima) | tirado de R$ 100 ou mais que nao foi vendido na mesma conta (combo e sugestao fora: trocar um pelo outro e comum) | tirado vale 3 vezes o que foi pago
# O banco guarda uns 5 a 6 dias.
param([string]$De=(Get-Date).AddDays(-4).ToString('yyyyMMdd'),[string]$Ate=(Get-Date).AddDays(1).ToString('yyyyMMdd'))
$ProgressPreference='SilentlyContinue'; (Get-Process -Id $PID).PriorityClass='BelowNormal'; $inv=[Globalization.CultureInfo]::InvariantCulture
$c=New-Object Data.SqlClient.SqlConnection 'Server=(local)\SQLEXPRESS;Database=teknisa;Integrated Security=true;Application Name=leitura-pontual;Connect Timeout=4;Pooling=false'
$c.Open(); $k=$c.CreateCommand(); $k.CommandTimeout=5; [void]$k.Parameters.AddWithValue('@de',$De); [void]$k.Parameters.AddWithValue('@ate',$Ate)
$k.CommandText=@"
SET NOCOUNT ON; SET DATEFORMAT ymd; SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED; SET LOCK_TIMEOUT 500; SET DEADLOCK_PRIORITY LOW;
SELECT 'CANCELADO', CONVERT(varchar(19),x.DTHRPRODCAN,120), CONVERT(int,v.NRMESA), p.NMPRODUTO, CONVERT(float,x.QTPRODVENDC*x.VRUNITVENDC), CONVERT(varchar(19),v.DTVENDA,120), CONVERT(float,v.VRTOTVENDA), DATEDIFF(second,x.DTHRPRODCAN,v.DTVENDA), CASE WHEN x.CDSUPERVISOR IS NULL THEN 1 ELSE 0 END,
 CASE WHEN x.DSOBSCANITE LIKE '%TROC%' THEN 'troca' WHEN x.DSOBSCANITE LIKE '%ERRO%' THEN 'erro' WHEN x.DSOBSCANITE LIKE '%DUPLIC%' THEN 'duplicou' WHEN x.DSOBSCANITE LIKE '%DESIST%' THEN 'desistiu' WHEN x.DSOBSCANITE LIKE '%DEMOR%' THEN 'demora' WHEN x.DSOBSCANITE LIKE '%FALTA%' OR x.DSOBSCANITE LIKE '%ACAB%' THEN 'em falta' WHEN LEN(ISNULL(x.DSOBSCANITE,''))=0 THEN 'sem motivo' ELSE 'outro motivo' END, 0
FROM TEKNISA.ITVENDACAN x LEFT JOIN TEKNISA.VENDA v ON v.CDFILIAL=x.CDFILIAL AND v.CDCAIXA=x.CDCAIXA AND v.NRSEQVENDA=x.NRSEQVENDA LEFT JOIN TEKNISA.PRODUTO p ON p.CDPRODUTO=x.CDPRODUTO
WHERE x.DTHRPRODCAN>=@de AND x.DTHRPRODCAN<@ate AND ISNULL(v.NRMESA,'0') NOT LIKE '%[^0-9]%'
UNION ALL
SELECT 'TIRADO', CONVERT(varchar(19),v.DTABERVENDA,120), CONVERT(int,v.NRMESA), p.NMPRODUTO, CONVERT(float,x.QTPRODVENDADES*x.VRPRECCOMVEN), CONVERT(varchar(19),v.DTVENDA,120), CONVERT(float,v.VRTOTVENDA), 0, 1, '', (SELECT COUNT(*) FROM TEKNISA.ITEMVENDA i WHERE i.CDFILIAL=x.CDFILIAL AND i.CDCAIXA=x.CDCAIXA AND i.NRSEQVENDA=x.NRSEQVENDA AND i.CDPRODUTO=x.CDPRODUTO)
FROM TEKNISA.ITVENDADES x JOIN TEKNISA.VENDA v ON v.CDFILIAL=x.CDFILIAL AND v.CDCAIXA=x.CDCAIXA AND v.NRSEQVENDA=x.NRSEQVENDA LEFT JOIN TEKNISA.PRODUTO p ON p.CDPRODUTO=x.CDPRODUTO
WHERE v.DTVENDA>=@de AND v.DTVENDA<@ate AND ISNULL(v.NRMESA,'0') NOT LIKE '%[^0-9]%' ORDER BY 2 OPTION (MAXDOP 1)
"@
$w=[Diagnostics.Stopwatch]::StartNew(); $r=$k.ExecuteReader(); $l=@(while($r.Read()){ [pscustomobject]@{t=$r[0];h="$($r[1])";m="$($r[2])";p="$($r[3])";v=$(if($r[4] -is [DBNull]){0}else{$r[4]});f="$($r[5])";tot=$(if($r[6] -is [DBNull]){0}else{$r[6]});s=$(if($r[7] -is [DBNull]){99999}else{$r[7]});ns=$r[8];mot=$r[9];nv=$r[10]} }); $r.Close()
$k.CommandText=@"
SET NOCOUNT ON; SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED; SET LOCK_TIMEOUT 500; SET DEADLOCK_PRIORITY LOW;
SELECT CONVERT(varchar(16),r.DTHRABERMESA,120), CONVERT(int,r.NRMESA), COUNT(*), CONVERT(float,SUM(i.QTPRODCOMVEN*i.VRPRECCOMVEN)), CONVERT(varchar(16),MIN(i.DTHRINCOMVEN),120) FROM TEKNISA.VENDAREST r JOIN TEKNISA.ITCOMANDAVEN i ON i.CDFILIAL=r.CDFILIAL AND i.NRVENDAREST=r.NRVENDAREST
WHERE LEN(ISNULL(r.NRMESA,''))>0 AND r.NRMESA NOT LIKE '%[^0-9]%' AND i.IDSTPRCOMVEN<>'6' AND r.DTHRABERMESA<DATEADD(hour,-3,GETDATE()) AND NOT EXISTS (SELECT 1 FROM TEKNISA.VENDA v WHERE v.CDFILIAL=r.CDFILIAL AND v.NRVENDAREST=r.NRVENDAREST) GROUP BY r.NRVENDAREST, r.NRMESA, r.DTHRABERMESA ORDER BY 1 OPTION (MAXDOP 1)
"@
$ab=@(); try{ $r=$k.ExecuteReader(); $ab=@(while($r.Read()){ "SEM COBRAR conta $($r[1]) aberta $($r[0]), pedido $($r[4]), $($r[2]) itens, R`$ $(([double]$r[3]).ToString('0.00',$inv)): aberta ate agora" }); $r.Close() }catch{ $ab=@("SEM COBRAR: a leitura falhou ($($_.Exception.Message)); nao quer dizer que nao ha") }; $c.Close(); $ab
$can=@($l | ? { $_.t -eq 'CANCELADO' }); $tir=@($l | ? { $_.t -eq 'TIRADO' }); $rs={ param($x) 'R$ '+([double]$x).ToString('0.00',$inv) }
foreach($x in $can){ $q=@(); if($x.s -ge 0 -and $x.s -le 600){ $q+="$([int]($x.s/60)) min antes de pagar" }; if($x.f -and $x.tot -lt 1){ $q+='conta fechou em zero' }; if($x.ns -and $x.v -ge 10){ $q+='sem supervisor' }; if($q.Count){ "CANCELADO $($x.h) mesa $($x.m) $($x.p) $(& $rs $x.v) ($($x.mot)); conta paga $($x.f) $(& $rs $x.tot): $($q -join ', ')" } }
foreach($g in ($tir | group m,f)){ $a=$g.Group; $soma=($a | measure v -Sum).Sum; $x=$a[0]; $caro=@($a | ? { $_.v -ge 100 -and -not $_.nv -and $_.p -notmatch '^(COMB|SUGESTAO|MENU)' }); $q=@(); if($caro.Count){ $q+="$($caro.Count) de R`$ 100 ou mais que nao foram vendidos nessa conta" }; if($soma -ge 60 -and $soma -ge 3*$x.tot){ $q+='tirado vale 3 vezes o que foi pago' }; if($q.Count){ "TIRADO mesa $($x.m), aberta $($x.h), paga $($x.f) $(& $rs $x.tot): $(@($a | sort v -desc | select -First 7 | % { "$($_.p) $(& $rs $_.v)" }) -join ' + ') = $(& $rs $soma): $($q -join ', ')" } }
"# $($can.Count) cancelados ($(& $rs ($can | measure v -Sum).Sum)), $($tir.Count) tirados ($(& $rs ($tir | measure v -Sum).Sum)), $($ab.Count) sem cobrar; $($w.ElapsedMilliseconds) ms"
