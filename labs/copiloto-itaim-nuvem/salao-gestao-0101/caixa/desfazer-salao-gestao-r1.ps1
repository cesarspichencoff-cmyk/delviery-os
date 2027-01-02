# Desliga o coletor de gestao do salao (r1): tira a tarefa e deixa os arquivos no lugar. Nada mais muda.
$n='TATA-ITAIM-Salao-Gestao-R1'; if(Get-ScheduledTask -TaskName $n -ErrorAction SilentlyContinue){ Stop-ScheduledTask -TaskName $n -ErrorAction SilentlyContinue; Unregister-ScheduledTask -TaskName $n -Confirm:$false; "Tarefa $n retirada." } else { "A tarefa $n nao existe." }
