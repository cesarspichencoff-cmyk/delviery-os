' Roda o coletor de gestao do salao sem abrir janela. Parar: desativar a tarefa TATA-ITAIM-Salao-Gestao-R1.
Set s = CreateObject("WScript.Shell")
p = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
WScript.Quit s.Run("""C:\Program Files\nodejs\node.exe"" """ & p & "\salao-gestao-r1.mjs""", 0, True)
