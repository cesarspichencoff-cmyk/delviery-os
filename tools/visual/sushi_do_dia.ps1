# Folhas do balcao do sushi (camera 5) nas horas de mais risco, para uma pessoa olhar: fim do almoco e fechamento. Nao decide nada e nao acusa ninguem.
# Uso: sushi_do_dia.ps1 -Dia 2026-01-31 [-Partes '15:00/9,22:30/14'] [-Bloco 7] [-Cada 5]     de perto: -Zoom '23:50:42/20' [-Corte '56,44,38,56'] [-Em '4,4.5,5']
# O corte de fabrica pega o corredor de dentro do balcao ate o chao: mostra quem se abaixa. Abaixar para pegar algo na geladeira do balcao dura poucos segundos; olhar quem fica abaixado em 2 quadros seguidos e o que faz ao levantar.
# Recortes bons: balcao inteiro 50,4,42,84 | tabua do meio 62,28,28,42 | tabua perto e bancada de tras 56,44,38,56 | ponta do fundo e geladeira 72,26,16,36
# Sai em clipes\sushi\SUSHI_<dia>_<hora>.jpg, apagada depois de 7 dias. So leitura no DVR, usuario comum do cofre. Um quadro a cada 5 s e amostra: nao ver nada nao garante nada.
# Gesto de mao na boca visto de longe quase sempre e engano (apontar, escrever, ajeitar a mascara): confirmar sempre com -Zoom e -Em antes de contar para alguem.
param([string]$Dia,[string]$Partes='15:00/9,22:30/14',[int]$Bloco=7,[int]$Cada=5,[string]$Zoom='',[string]$Corte='',[string]$Em='')
[Diagnostics.Process]::GetCurrentProcess().PriorityClass='BelowNormal'; $b='C:\TATA_Visual'; $s="$b\scripts"; $o="$b\clipes\sushi"; $t="$b\tmp\sushi_$PID"; [void](New-Item -ItemType Directory $o,$t -Force)
Get-ChildItem $o -Filter SUSHI_*.jpg | ? { $_.LastWriteTime -lt (Get-Date).AddDays(-7) } | Remove-Item
$cr=Import-Clixml "$b\segredo\dvr_B.xml"; $env:G_B_U=$cr.UserName; $env:G_B_P=$cr.GetNetworkCredential().Password
function folha($q,$seg,$x,$extra){ $f="$t\s.dav"; $null=node "$s\clipe_dvr.js" B 5 $q.ToString('yyyy-MM-dd HH:mm:ss') $seg $f 2>&1
  if((Test-Path $f) -and (Get-Item $f).Length -gt 0){ $a=@('-NoProfile','-ExecutionPolicy','Bypass','-File',"$s\folha_dav.ps1",'-Dav',$f,'-Saida',$x)+$extra; $null=& powershell @a 2>&1; Remove-Item $f }
  "$($q.ToString('HH:mm:ss')) $(if(Test-Path $x){$x}else{'SEM FOLHA'})" }
try{ if($Zoom){ $h,$n=$Zoom.Split('/'); $q=[datetime]"$Dia $h"; $e=@('-L','400','-Col','5','-Cada','2','-Corte',$(if($Corte){$Corte}else{'56,20,34,68'})); if($Em){ $e+=@('-Em',$Em) }; folha $q $n "$o\SUSHI_$Dia`_$($h.Replace(':',''))_ZOOM.jpg" $e }
  else{ foreach($p in $Partes.Split(',')){ $h,$n=$p.Split('/'); $q=[datetime]"$Dia $h"; for($i=0;$i -lt [int]$n;$i++){ $w=$q.AddMinutes($Bloco*$i); folha $w ($Bloco*60-2) "$o\SUSHI_$Dia`_$($w.ToString('HHmm')).jpg" @('-L','170','-Col','12','-Cada',"$Cada",'-Corte',$(if($Corte){$Corte}else{'62,10,30,90'})) } } }
} finally{ $env:G_B_U=''; $env:G_B_P=''; Remove-Item $t -Recurse -Force -EA SilentlyContinue }
