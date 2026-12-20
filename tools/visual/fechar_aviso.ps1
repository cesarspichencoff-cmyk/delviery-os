# Fecha (equivalente ao X) a janela de aviso 'Conta Intelbras' do SIM Next, SEM clicar em 'Vincular'. Registra no mudancas.log.
param([string]$Titulo='Conta Intelbras')
$log='C:\TATA_Visual\evidencias\mudancas.log'
function L($m){ "$(Get-Date -Format s) $m" | Tee-Object -FilePath $log -Append }
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
$p=Get-Process SIMNext -ErrorAction Stop | select -First 1
$AE=[Windows.Automation.AutomationElement]; $TS=[Windows.Automation.TreeScope]
$cond=New-Object Windows.Automation.PropertyCondition($AE::ProcessIdProperty,$p.Id)
$w=$AE::RootElement.FindAll($TS::Children,$cond) | ? { $_.Current.Name -eq $Titulo } | select -First 1
if(-not $w){ L "fechar_aviso: '$Titulo' nao esta aberta"; exit 0 }
$o=$null
if($w.TryGetCurrentPattern([Windows.Automation.WindowPattern]::Pattern,[ref]$o)){ $o.Close(); Start-Sleep 2 } else { L "fechar_aviso: janela sem WindowPattern - nada feito"; exit 4 }
$ainda=$AE::RootElement.FindAll($TS::Children,$cond) | ? { $_.Current.Name -eq $Titulo }
if($ainda){ L "fechar_aviso: '$Titulo' continua aberta"; exit 5 } else { L "fechar_aviso: aviso '$Titulo' fechado pelo X (Vincular NAO clicado)"; exit 0 }
