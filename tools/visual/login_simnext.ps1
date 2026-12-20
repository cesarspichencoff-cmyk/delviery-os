# Login no SIM Next. Modo -SoLer: so mostra campos (usuario preenchido?, lembrar senha?). Senao preenche senha de SIMNEXT_SAIDA.
# So digita se o foco estiver comprovadamente no campo de senha da janela 'SIM Next - Login'. Senha nunca registrada.
param([switch]$SoLer,[string]$Usuario='')
$log='C:\TATA_Visual\evidencias\mudancas.log'
function L($m){ "$(Get-Date -Format s) $m" | Tee-Object -FilePath $log -Append }
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,System.Windows.Forms
$p=Get-Process SIMNext -ErrorAction Stop | select -First 1
$AE=[Windows.Automation.AutomationElement]; $TS=[Windows.Automation.TreeScope]; $CT=[Windows.Automation.ControlType]
$cond=New-Object Windows.Automation.PropertyCondition($AE::ProcessIdProperty,$p.Id)
$win=$null; foreach($w in $AE::RootElement.FindAll($TS::Children,$cond)){ if($w.Current.Name -eq 'SIM Next - Login'){$win=$w} ; if(-not $win){ $x=$w.FindFirst($TS::Subtree,(New-Object Windows.Automation.PropertyCondition($AE::NameProperty,'SIM Next - Login'))); if($x){$win=$x} } }
if(-not $win){ "janela de login nao encontrada"; exit 3 }
$ed=@($win.FindAll($TS::Descendants,[Windows.Automation.Condition]::TrueCondition) | ? { $_.Current.ControlType -in @($CT::Edit,$CT::ComboBox) })
$chk=$win.FindFirst($TS::Descendants,(New-Object Windows.Automation.PropertyCondition($AE::AutomationIdProperty,'rememberPasswordCheckBox')))
$o=$null; $lembrar= if($chk.TryGetCurrentPattern([Windows.Automation.TogglePattern]::Pattern,[ref]$o)){$o.Current.ToggleState}else{'?'}
$i=0; foreach($e in $ed){ $v=$null; $val= if($e.TryGetCurrentPattern([Windows.Automation.ValuePattern]::Pattern,[ref]$v)){ if($e.Current.IsPassword){'<senha>'}else{$v.Current.Value} } else {'(sem ValuePattern)'}
  "[$i] tipo=$($e.Current.ControlType.ProgrammaticName) aid=$($e.Current.AutomationId) isPassword=$($e.Current.IsPassword) valor='$val'"; $i++ }
"lembrar senha=$lembrar"
if($SoLer){ exit 0 }
$pw=$env:SIMNEXT_SAIDA; if(-not $pw){ "sem senha no ambiente"; exit 2 }
$user=@($ed | ? { -not $_.Current.IsPassword })[0]; $pass=@($ed | ? { $_.Current.IsPassword })[0]
if(-not $pass){ "campo de senha nao identificado"; exit 4 }
if($Usuario -and $user){ $v=$null; if($user.TryGetCurrentPattern([Windows.Automation.ValuePattern]::Pattern,[ref]$v)){ $v.SetValue($Usuario) } }
$pass.SetFocus(); Start-Sleep -Milliseconds 300
$f=$AE::FocusedElement
if($f.Current.ProcessId -ne $p.Id -or -not $f.Current.IsPassword){ L "login_simnext: foco nao esta no campo de senha - nada digitado"; exit 5 }
[System.Windows.Forms.SendKeys]::SendWait(($pw -replace '([+^%~(){}\[\]])','{$1}')); Start-Sleep -Milliseconds 300
$btn=$win.FindFirst($TS::Descendants,(New-Object Windows.Automation.PropertyCondition($AE::AutomationIdProperty,'loginButton')))
$o=$null; [void]$btn.TryGetCurrentPattern([Windows.Automation.InvokePattern]::Pattern,[ref]$o); $o.Invoke()
L "login_simnext: login enviado (usuario do campo, senha nao registrada)"
