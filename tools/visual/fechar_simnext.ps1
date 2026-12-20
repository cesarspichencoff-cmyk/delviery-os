# Fecha o SIM Next pelo fluxo normal, respondendo a "Confirmacao de Senha".
# A senha vem da variavel de ambiente SIMNEXT_SAIDA (nunca de arquivo; nunca registrada).
# So digita se o foco estiver comprovadamente no campo de senha do dialogo do SIM Next; senao cancela e aborta.
param([int]$EsperaSaida=150)
$log='C:\TATA_Visual\evidencias\mudancas.log'
function L($m){ "$(Get-Date -Format s) $m" | Tee-Object -FilePath $log -Append }
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,System.Windows.Forms
$pw=$env:SIMNEXT_SAIDA; if(-not $pw){ L "fechar_simnext: sem senha no ambiente - abortando"; exit 2 }
$p=Get-Process SIMNext -ErrorAction SilentlyContinue | select -First 1
if(-not $p){ L "fechar_simnext: SIMNext ja estava fechado"; exit 0 }
L "fechar_simnext: pedindo saida pid=$($p.Id)"; [void]$p.CloseMainWindow()
$AE=[Windows.Automation.AutomationElement]; $TS=[Windows.Automation.TreeScope]
$cond=New-Object Windows.Automation.PropertyCondition($AE::ProcessIdProperty,$p.Id)
$dlg=$null; $fim=(Get-Date).AddSeconds(25)
while(-not $dlg -and (Get-Date) -lt $fim -and -not $p.HasExited){
  foreach($w in $AE::RootElement.FindAll($TS::Children,$cond)){
    foreach($e in $w.FindAll($TS::Subtree,[Windows.Automation.Condition]::TrueCondition)){ if($e.Current.Name -match '^Confirma.*Senha$' -and $e.Current.ControlType -eq [Windows.Automation.ControlType]::Window){ $dlg=$e; break } }
    if($dlg){break} }
  if(-not $dlg){ Start-Sleep -Milliseconds 500 } }
if($p.HasExited){ L "fechar_simnext: saiu sem pedir senha"; exit 0 }
if(-not $dlg){ L "fechar_simnext: dialogo de senha nao apareceu em 25 s - abortando"; exit 3 }
$campo=$dlg.FindFirst($TS::Descendants,(New-Object Windows.Automation.PropertyCondition($AE::ControlTypeProperty,[Windows.Automation.ControlType]::Edit)))
$cancel=$dlg.FindFirst($TS::Descendants,(New-Object Windows.Automation.PropertyCondition($AE::AutomationIdProperty,'cancelButton')))
$conf=$dlg.FindFirst($TS::Descendants,(New-Object Windows.Automation.PropertyCondition($AE::AutomationIdProperty,'confirmButton')))
function Cancela(){ if($cancel){ $o=$null; if($cancel.TryGetCurrentPattern([Windows.Automation.InvokePattern]::Pattern,[ref]$o)){$o.Invoke()} } }
if(-not $campo -or -not $conf){ L "fechar_simnext: campo/botao nao encontrados - cancelando"; Cancela; exit 4 }
$campo.SetFocus(); Start-Sleep -Milliseconds 300
$f=$AE::FocusedElement
if($f.Current.ProcessId -ne $p.Id -or $f.Current.ControlType -ne [Windows.Automation.ControlType]::Edit){ L "fechar_simnext: foco nao esta no campo de senha - cancelando sem digitar"; Cancela; exit 5 }
$esc=($pw -replace '([+^%~(){}\[\]])','{$1}')
[System.Windows.Forms.SendKeys]::SendWait($esc); Start-Sleep -Milliseconds 300
$o=$null; [void]$conf.TryGetCurrentPattern([Windows.Automation.InvokePattern]::Pattern,[ref]$o); $o.Invoke()
L "fechar_simnext: senha digitada no campo do dialogo e confirmada (valor nao registrado)"
if($p.WaitForExit($EsperaSaida*1000)){ L "fechar_simnext: SIMNext fechou"; exit 0 } else { L "fechar_simnext: nao fechou em $EsperaSaida s"; exit 6 }
