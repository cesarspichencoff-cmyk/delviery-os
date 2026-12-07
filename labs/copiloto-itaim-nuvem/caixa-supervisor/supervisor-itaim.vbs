' Supervisor do caixa: uma passada oculta, espera terminar (a tarefa nao sobrepoe instancias).
Set sh = CreateObject("WScript.Shell")
sh.CurrentDirectory = "C:\Users\Tata\DeliveryOS-Ensaio\claude-0612\supervisor"
sh.Run """C:\Program Files\nodejs\node.exe"" ""C:\Users\Tata\DeliveryOS-Ensaio\claude-0612\supervisor\supervisor-itaim.cjs""", 0, True
