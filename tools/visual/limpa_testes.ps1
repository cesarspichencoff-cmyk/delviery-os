# Apaga so os arquivos de teste em C:\TATA_Visual\tmp (todos gerados por estes scripts), menos as medidas da porta e o que estiver em uso. Junta os clipes antigos da porta errada numa pasta com esse nome.
# Nao toca em evidencias, provas, segredo, backup_inicial, manuais, nem em gravacao do DVR.
param([string[]]$Fica=@('medidas.txt','med_almoco.txt','med_manha.txt','med_hoje.txt'))
$t='C:\TATA_Visual\tmp'; $n=0; $mb=0; $ficou=@()
Get-ChildItem $t -Recurse -File | ? { $Fica -notcontains $_.Name } | % { $k=$_.Length/1MB; $f=$_; try{ Remove-Item $f.FullName -Force -EA Stop; $n++; $mb+=$k }catch{ $ficou+=$f.Name } }
Get-ChildItem $t -Directory | ? { -not (Get-ChildItem $_.FullName -Recurse -File) } | Remove-Item -Recurse -Force
"apagados $n arquivos de teste, $([int]$mb) MB. Ficaram: $((Get-ChildItem $t).Name -join ', ')$(if($ficou){" | em uso: $($ficou -join ', ')"})"
$a='C:\TATA_Visual\clipes\porta_errada_antes_de_2312'; $v=@(Get-ChildItem C:\TATA_Visual\clipes -File -Filter 'peixaria_20261222_*.avi'); if($v){ [void](New-Item -ItemType Directory $a -Force); $v | Move-Item -Destination $a -Force; "$($v.Count) clipes antigos (porta errada) movidos para $a" }
"sobraram na raiz de clipes: $((Get-ChildItem C:\TATA_Visual\clipes -File).Name -join ', ')"
