# Lista as janelas de topo do SIM Next: nome, retangulo, estado (somente leitura).
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
$p=Get-Process SIMNext -ErrorAction Stop | select -First 1
"pid=$($p.Id) MainWindowHandle=$($p.MainWindowHandle) MainWindowTitle='$($p.MainWindowTitle)'"
$AE=[Windows.Automation.AutomationElement]; $TS=[Windows.Automation.TreeScope]
$cond=New-Object Windows.Automation.PropertyCondition($AE::ProcessIdProperty,$p.Id)
foreach($w in $AE::RootElement.FindAll($TS::Children,$cond)){
  $r=$w.Current.BoundingRectangle; $st='?'; $o=$null
  if($w.TryGetCurrentPattern([Windows.Automation.WindowPattern]::Pattern,[ref]$o)){ $st=$o.Current.WindowVisualState }
  "janela '$($w.Current.Name)' hwnd=$($w.Current.NativeWindowHandle) x=$($r.X) y=$($r.Y) w=$($r.Width) h=$($r.Height) estado=$st offscreen=$($w.Current.IsOffscreen)" }
Add-Type -AssemblyName System.Windows.Forms
"tela: $([System.Windows.Forms.Screen]::PrimaryScreen.Bounds)"
