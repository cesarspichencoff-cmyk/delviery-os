# Gravador do TESTE da porta da peixaria: segunda instancia do sensor, 1 vez por segundo, so numeros,
# recorte de 70x130 px em volta da porta/japona na B16 com 7x13 zonas de 10 px (movimento e "diferente do fundo").
param([string]$Ate='2026-12-24T00:30:00')
$log='C:\TATA_Visual\evidencias\mudancas.log'
& 'C:\TATA_Visual\scripts\sentido.ps1' -Celulas @('T_porta:1,1:7x13@40,0,70,130') -X0 221 -Y0 70 -GW 1134 -GH 654 -Janela 1 -Ate $Ate `
  -Saida "C:\TATA_Visual\evidencias\teste_porta_$(Get-Date -Format yyyyMMdd_HHmm).csv"
"$(Get-Date -Format s) teste_porta: encerrado" | Out-File $log -Append
