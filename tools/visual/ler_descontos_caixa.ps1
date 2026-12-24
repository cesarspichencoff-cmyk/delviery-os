# Lista de descontos e cortesias em mesa, lida direto do banco do caixa. SO LEITURA: uma consulta curta (39 a 160 ms), sem trava, sem gravar, sem instalar nada la.
# Rodar no computador do caixa, colado na janela (nao precisa salvar o arquivo). Saida no formato de prova_mesa.ps1 -Lista:
#   pagamento;mesa;motivo e valor;abertura;fechamento
# O motivo sai so por CATEGORIA: o texto original traz nome de gente e nao deve sair do caixa. O banco guarda poucos dias (em 23/12/2026 o mais antigo era 18/12).
param([string]$De=(Get-Date).AddDays(-4).ToString('yyyyMMdd'),[string]$Ate=(Get-Date).AddDays(1).ToString('yyyyMMdd'))
$ProgressPreference='SilentlyContinue'; (Get-Process -Id $PID).PriorityClass='BelowNormal'
$c=New-Object Data.SqlClient.SqlConnection 'Server=(local)\SQLEXPRESS;Database=teknisa;Integrated Security=true;Application Name=leitura-pontual;Connect Timeout=4;Pooling=false'
$c.Open(); $k=$c.CreateCommand(); $k.CommandTimeout=5
[void]$k.Parameters.AddWithValue('@de',$De); [void]$k.Parameters.AddWithValue('@ate',$Ate)
$k.CommandText=@"
SET NOCOUNT ON; SET DATEFORMAT ymd; SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED; SET LOCK_TIMEOUT 500; SET DEADLOCK_PRIORITY LOW;
SELECT CONVERT(varchar(19),v.DTVENDA,120), CONVERT(int,v.NRMESA), CONVERT(varchar(19),v.DTABERVENDA,120), CASE WHEN v.DTHRMESAFECHVEN>'20000101' THEN CONVERT(varchar(19),v.DTHRMESAFECHVEN,120) ELSE '' END, CASE WHEN v.CDCAIXA='001' THEN 'caixa' ELSE 'maquininha' END, d.t, CONVERT(decimal(12,2),d.s)
FROM TEKNISA.VENDA v CROSS APPLY (SELECT SUM(i.VRDESITVEND) s, COUNT(*) n, MIN(CASE WHEN LEN(ISNULL(i.DSOBSDESCIT,''))=0 THEN 'sem motivo escrito' WHEN i.DSOBSDESCIT LIKE '%FUNCION%' THEN 'funcionario 50%' WHEN i.DSOBSDESCIT LIKE '%PERMUTA%' THEN 'permuta'
  WHEN i.DSOBSDESCIT LIKE '%DELIVERY%' THEN 'acerto de delivery' WHEN i.DSOBSDESCIT LIKE '%CORTESIA%' THEN 'cortesia cliente' WHEN i.DSOBSDESCIT LIKE '%ANIVERS%' THEN 'aniversariante' WHEN i.DSOBSDESCIT LIKE '%BRADESCO%' THEN 'promocao do cartao' ELSE 'consumo da casa' END) t
  FROM TEKNISA.ITEMVENDA i WHERE i.CDFILIAL=v.CDFILIAL AND i.CDCAIXA=v.CDCAIXA AND i.NRSEQVENDA=v.NRSEQVENDA AND (i.VRDESITVEND>0 OR i.DSOBSDESCIT IS NOT NULL)) d
WHERE v.DTENTRVENDA>=@de AND v.DTENTRVENDA<@ate AND d.n>0 AND LEN(ISNULL(v.NRMESA,''))>0 AND v.NRMESA NOT LIKE '%[^0-9]%' ORDER BY v.DTVENDA OPTION (MAXDOP 1)
"@
$w=[Diagnostics.Stopwatch]::StartNew(); $r=$k.ExecuteReader(); $n=0; $sem=@{}
while($r.Read()){ $m=[int]$r[1]; if($m -ge 100){ $x="$($r[5])"; if(-not $sem[$x]){ $sem[$x]=@(0,0) }; $sem[$x][0]++; $sem[$x][1]+=[double]$r[6]; continue }; $n++; "$($r[0]);$m;$($r[5]) R`$ $($r[6]), $($r[4]);$($r[2]);$($r[3])" }
$r.Close(); $c.Close(); "# $n linhas em mesa de verdade, $($w.ElapsedMilliseconds) ms. Contas 100+ (sem mesa fisica): "+(($sem.Keys | sort | % { "$_ $($sem[$_][0]) (R`$ $([Math]::Round($sem[$_][1],2)))" }) -join ' | ')
