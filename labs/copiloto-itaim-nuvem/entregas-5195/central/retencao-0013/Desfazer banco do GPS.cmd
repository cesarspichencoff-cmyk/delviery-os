@echo off
rem ROLLBACK de "Ativar banco do GPS.cmd": para a limpeza, retira as concessoes e desfaz a 0013.
rem Recusa se o GPS da 5195 estiver ligado. A leitura minima da outbox fica (conserto do /ready).
cd /d "%~dp0"
"C:\Program Files\nodejs\node.exe" kit-0013.cjs reverter
pause
