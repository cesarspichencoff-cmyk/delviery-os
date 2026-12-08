@echo off
rem Uso interno: rodar.cmd <modo> [arg] -> saida em ultimo.out.txt (sem segredo: o cofre-dono nunca imprime valor)
cd /d "%~dp0"
"C:\Program Files\nodejs\node.exe" cofre-dono.cjs %1 %2 > ultimo.out.txt 2>&1
echo exit=%ERRORLEVEL%>> ultimo.out.txt
