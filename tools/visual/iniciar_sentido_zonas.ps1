# Sensor com 6 celulas, mapa 6x4 em A01/B16 e dois recortes na B16 (corredor da peixaria): visor da porta onde fica a japona, e a folha da porta.
$log='C:\TATA_Visual\evidencias\mudancas.log'
& 'C:\TATA_Visual\scripts\sentido.ps1' -Celulas @('A01_corredor:1,0:6x4','B16_corredor:1,1:6x4','A02_lavagem:2,1','B14_balcao:1,3','B07_calcada:0,1','A06_bancada:1,2','B16_japona:1,1@63,40,12,32','B16_porta:1,1@58,20,22,60') `
  -X0 221 -Y0 70 -GW 1134 -GH 654 -Ate '2026-12-22T00:30:00'
"$(Get-Date -Format s) sentido(zonas): encerrado" | Out-File $log -Append
