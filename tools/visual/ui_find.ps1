# Procura elementos de UI do SIM Next por nome (texto) e lista tipo/padroes suportados. Opcionalmente invoca/seleciona/duplo-clica.
# Uso real 20/12/2026 (reabrir o mosaico apos reinicio): -Padrao 'Visualiza' -Acionar ; depois -Padrao 'Favoritos' -Acionar -DuploClique
param([string]$Padrao='LAYOUT',[switch]$Acionar,[int]$Indice=0,[switch]$DuploClique,[int]$Cliques=2)
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
$p=Get-Process SIMNext -ErrorAction Stop | select -First 1
$root=[Windows.Automation.AutomationElement]::RootElement
$cond=New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::ProcessIdProperty,$p.Id)
$found=@()
foreach($w in $root.FindAll([Windows.Automation.TreeScope]::Children,$cond)){
  foreach($e in $w.FindAll([Windows.Automation.TreeScope]::Descendants,[Windows.Automation.Condition]::TrueCondition)){
    if($e.Current.Name -match $Padrao){ $found+=$e } } }
$i=0; foreach($e in $found){ $r=$e.Current.BoundingRectangle; "[$i] '$($e.Current.Name)' tipo=$($e.Current.ControlType.ProgrammaticName -replace 'ControlType.','') aid=$($e.Current.AutomationId) ret=$([int]$r.X),$([int]$r.Y),$([int]$r.Width)x$([int]$r.Height) padroes=$(($e.GetSupportedPatterns()|%{$_.ProgrammaticName -replace 'Identifiers.Pattern',''}) -join ',')"; $i++ }
if($Acionar -and $found.Count -gt $Indice){ $e=$found[$Indice]
  if($DuploClique){
    Add-Type @"
using System; using System.Runtime.InteropServices;
public class M { [DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y);
 [DllImport("user32.dll")] public static extern void mouse_event(uint f,uint x,uint y,uint d,UIntPtr e); }
"@
    $r=$e.Current.BoundingRectangle; [M]::SetCursorPos([int]($r.X+$r.Width/2),[int]($r.Y+$r.Height/2)); Start-Sleep -Milliseconds 150
    1..$Cliques|%{ [M]::mouse_event(2,0,0,0,[UIntPtr]::Zero); [M]::mouse_event(4,0,0,0,[UIntPtr]::Zero); Start-Sleep -Milliseconds 90 }; "duplo-clique em '$($e.Current.Name)'"; return }
  $o=$null
  if($e.TryGetCurrentPattern([Windows.Automation.InvokePattern]::Pattern,[ref]$o)){ $o.Invoke(); "invocado '$($e.Current.Name)'" }
  elseif($e.TryGetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern,[ref]$o)){ $o.Select(); "selecionado '$($e.Current.Name)'" }
  elseif($e.TryGetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern,[ref]$o)){ $o.Expand(); "expandido '$($e.Current.Name)'" }
  else { "sem padrao acionavel" } }
