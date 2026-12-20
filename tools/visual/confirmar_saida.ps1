# Clica "Confirmar" SOMENTE no dialogo 'Tem certeza que deseja sair do SIM Next?' e espera a saida.
param([int]$EsperaSaida=180)
$log='C:\TATA_Visual\evidencias\mudancas.log'
function L($m){ "$(Get-Date -Format s) $m" | Tee-Object -FilePath $log -Append }
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
$p=Get-Process SIMNext -ErrorAction SilentlyContinue | select -First 1
if(-not $p){ L "confirmar_saida: SIMNext ja fechado"; exit 0 }
$AE=[Windows.Automation.AutomationElement]; $TS=[Windows.Automation.TreeScope]
$cond=New-Object Windows.Automation.PropertyCondition($AE::ProcessIdProperty,$p.Id)
$alvo=$null
foreach($w in $AE::RootElement.FindAll($TS::Children,$cond)){
  foreach($d in $w.FindAll($TS::Subtree,(New-Object Windows.Automation.PropertyCondition($AE::ControlTypeProperty,[Windows.Automation.ControlType]::Window)))){
    $t=$d.FindFirst($TS::Children,(New-Object Windows.Automation.PropertyCondition($AE::NameProperty,'Tem certeza que deseja sair do SIM Next?')))
    if(-not $t){ $t=$d.FindFirst($TS::Descendants,(New-Object Windows.Automation.PropertyCondition($AE::NameProperty,'Tem certeza que deseja sair do SIM Next?'))) }
    if($t -and $d.Current.Name -ne 'SIM Next'){ $alvo=$d.FindFirst($TS::Descendants,(New-Object Windows.Automation.PropertyCondition($AE::AutomationIdProperty,'ConfirmButton'))); if($alvo){break} } }
  if($alvo){break} }
if(-not $alvo){ L "confirmar_saida: dialogo de saida nao encontrado - nada feito"; exit 3 }
$o=$null; [void]$alvo.TryGetCurrentPattern([Windows.Automation.InvokePattern]::Pattern,[ref]$o); $o.Invoke()
L "confirmar_saida: 'Confirmar' clicado no dialogo de saida"
if($p.WaitForExit($EsperaSaida*1000)){ L "confirmar_saida: SIMNext fechou"; exit 0 } else { L "confirmar_saida: nao fechou em $EsperaSaida s"; exit 6 }
