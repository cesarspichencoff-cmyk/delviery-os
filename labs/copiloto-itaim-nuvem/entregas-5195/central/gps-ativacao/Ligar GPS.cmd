@echo off
rem DeliveryOS Itaim - LIGAR o GPS de viagem da 5195 (D125). Um ato so, com reversao automatica se algo falhar.
rem Pede ao Cesar as confirmacoes juridicas do termo (controlador, canal, prazo do historico) e "LIGAR GPS".
rem So roda com a loja fechada (23h10-10h30, fora de 05h15-05h40) e o nucleo sem pedido.
rem Depois de ligado, falta so o aceite do motoboy no app. Para desfazer: "Desligar GPS.cmd".
cd /d "%~dp0"
"C:\Program Files\nodejs\node.exe" ativacao-gps.cjs ligar
pause
