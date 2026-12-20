# Lista enums relevantes dos assemblies do SIM Next via reflexao (somente leitura, nao executa codigo do app)
$base='C:\Program Files\Intelbras\SIMNext\SIM Next'
foreach($dll in 'SIMNext.Model.dll','SIMNext.Core.dll','SIMNext.ViewModel.dll','SIMNext.Service.dll'){
  try { $a=[Reflection.Assembly]::LoadFrom("$base\$dll") } catch { "falha $dll"; continue }
  try { $types=$a.GetTypes() } catch [Reflection.ReflectionTypeLoadException] { $types=$_.Exception.Types | ? {$_} }
  foreach($t in $types){ if($t.IsEnum -and $t.Name -match 'Decode|Render|Stream|Network|LogEvent|EventType|Capacity|Buffer|Alarm.*Type|OperationMode'){
    "== $dll :: $($t.FullName)"; ([Enum]::GetNames($t) | % { "  $([int][Enum]::Parse($t,$_))=$_" }) -join "`n" } }
}
# errorLog com compartilhamento (o SIM Next mantem o arquivo aberto)
$fs=[IO.File]::Open('C:\ProgramData\Intelbras\SIMNext\errorLog.txt','Open','Read','ReadWrite'); $sr=New-Object IO.StreamReader($fs); $txt=$sr.ReadToEnd(); $sr.Close()
Set-Content C:\TATA_Visual\evidencias\errorLog_copia.txt $txt
