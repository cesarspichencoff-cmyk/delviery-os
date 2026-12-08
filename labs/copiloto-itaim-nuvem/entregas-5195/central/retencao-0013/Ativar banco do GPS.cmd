@echo off
rem DeliveryOS Itaim - GPS de viagem, parte do banco, num ato so (D120):
rem backup verificado, migration 0013 pelo executor oficial, concessoes minimas do critico (inclui a leitura da outbox),
rem papel proprio da limpeza e tarefa oculta que apaga os pontos com mais de 24 h. Prova no fim.
rem Pede a senha do dono do banco UMA vez. Ela nao aparece na tela e nao fica gravada.
rem So roda depois das 23h10 ou antes das 10h30, com o nucleo sem pedido. Nada liga o GPS da 5195.
cd /d "%~dp0"
"C:\Program Files\nodejs\node.exe" kit-0013.cjs aplicar
pause
