@echo off
rem DeliveryOS Itaim - DESLIGAR o GPS de viagem da 5195 (D125): lancador e recuperacao voltam byte a byte ao original,
rem a 5195 e o critico reiniciam sem coleta. Os pontos ja guardados somem sozinhos em ate 24 h.
cd /d "%~dp0"
"C:\Program Files\nodejs\node.exe" ativacao-gps.cjs desligar
pause
