@echo off
rem DeliveryOS Itaim - so leitura: o que esta pronto para ligar o GPS e o que falta (D125).
cd /d "%~dp0"
"C:\Program Files\nodejs\node.exe" ativacao-gps.cjs conferir
pause
