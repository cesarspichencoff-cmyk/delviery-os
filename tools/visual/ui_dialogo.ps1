# Lista o texto de toda janela/dialogo do SIM Next que contenha o botao com AutomationId dado (somente leitura).
param([string]$Aid='ConfirmButton')
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
$p=Get-Process SIMNext -ErrorAction Stop | select -First 1
$AE=[Windows.Automation.AutomationElement]; $TS=[Windows.Automation.TreeScope]
$cond=New-Object Windows.Automation.PropertyCondition($AE::ProcessIdProperty,$p.Id)
foreach($w in $AE::RootElement.FindAll($TS::Children,$cond)){
  foreach($d in $w.FindAll($TS::Subtree,(New-Object Windows.Automation.PropertyCondition($AE::ControlTypeProperty,[Windows.Automation.ControlType]::Window)))){
    $b=$d.FindFirst($TS::Descendants,(New-Object Windows.Automation.PropertyCondition($AE::AutomationIdProperty,$Aid)))
    if($b){ "== janela '$($d.Current.Name)' aid=$($d.Current.AutomationId)"
      foreach($e in $d.FindAll($TS::Descendants,[Windows.Automation.Condition]::TrueCondition)){ if($e.Current.Name){ "  [$($e.Current.ControlType.ProgrammaticName -replace 'ControlType.','')] aid=$($e.Current.AutomationId) '$($e.Current.Name)'" } } } } }
