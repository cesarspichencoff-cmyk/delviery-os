@echo off
rem TATA Entregas: autoriza o celular do motoboy. O celular aparece sozinho depois que ele abre o app; aqui so se confirma.
rem A senha do banco vem do cofre do caixa, so na memoria. O jeito antigo, com codigo digitado: AndroidBuild\Autorizar-celular-motoboy.ps1
setlocal
set PGPASSWORD=
set PGPASSFILE=
set DELIVERYOS_DATABASE_SSL=
set DELIVERYOS_DATABASE_URL=postgresql://deliveryos_owner@127.0.0.1:55436/deliveryos_itaim_operacional_stage
set ENTREGAS_PILOT_CONFIG=C:\Users\Tata\DeliveryOS-Ensaio\itaim-dispatch-service-20261204\console-operacional.json
set ENTREGAS_RECIBOS_DIR=C:\Users\Tata\AndroidBuild
cd /d C:\Users\Tata\DeliveryOS-Ensaio\dispatch-intake-candidate-20261203
"C:\Program Files\nodejs\node.exe" --require C:\Users\Tata\AndroidBuild\senha-do-cofre.cjs dist\tools\entregas_autorizar_celular.js %*
pause
