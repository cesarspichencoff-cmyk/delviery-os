# Trecho de gravacao direto do DVR pela hora real: -Dvr B -Canal 11 -Quando '2026-12-22 21:52:20' -Seg 60 -Saida C:\TATA_Visual\tmp\x.dav
# Se a imagem boa nao foi gravada nessa hora, vem sozinha a imagem menor (a resposta diz "imagem":"menor"). -Imagem menor|principal escolhe uma.
# Usa so o usuario comum 'visualiza' do cofre cifrado. O arquivo fica no PC; apagar quando nao precisar mais.
param([Parameter(Mandatory)][ValidateSet('A','B')][string]$Dvr,[Parameter(Mandatory)][int]$Canal,[Parameter(Mandatory)][string]$Quando,[int]$Seg=30,[Parameter(Mandatory)][string]$Saida,[ValidateSet('','menor','principal')][string]$Imagem='')
$cred=Import-Clixml "C:\TATA_Visual\segredo\dvr_$Dvr.xml"; [Environment]::SetEnvironmentVariable("G_${Dvr}_U",$cred.UserName); [Environment]::SetEnvironmentVariable("G_${Dvr}_P",$cred.GetNetworkCredential().Password)
[Diagnostics.Process]::GetCurrentProcess().PriorityClass='BelowNormal'; node C:\TATA_Visual\scripts\clipe_dvr.js $Dvr $Canal $Quando $Seg $Saida $Imagem
