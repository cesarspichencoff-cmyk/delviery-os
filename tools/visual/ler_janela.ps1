# Lista elementos (tipo, AutomationId, nome, se clicavel) de uma janela de topo do SIM Next pelo titulo (somente leitura).
param([string]$Titulo='Conta Intelbras')
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
$p=Get-Process SIMNext -ErrorAction Stop | select -First 1
$AE=[Windows.Automation.AutomationElement]; $TS=[Windows.Automation.TreeScope]
$cond=New-Object Windows.Automation.PropertyCondition($AE::ProcessIdProperty,$p.Id)
$w=$AE::RootElement.FindAll($TS::Children,$cond) | ? { $_.Current.Name -eq $Titulo } | select -First 1
if(-not $w){ "janela '$Titulo' nao encontrada"; exit 3 }
foreach($e in $w.FindAll($TS::Descendants,[Windows.Automation.Condition]::TrueCondition)){
  $o=$null; $inv=$e.TryGetCurrentPattern([Windows.Automation.InvokePattern]::Pattern,[ref]$o)
  if($e.Current.Name -or $e.Current.AutomationId){ "[$($e.Current.ControlType.ProgrammaticName -replace 'ControlType.','')] aid=$($e.Current.AutomationId) '$($e.Current.Name)' clicavel=$inv" } }
