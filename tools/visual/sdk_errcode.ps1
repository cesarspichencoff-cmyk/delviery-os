# Procura o significado de codigos de erro do NetSDK no wrapper C# (reflexao, somente leitura)
param([int[]]$Codes=@(85,17,4,5,6,7,8,10,11,12,13,14,15,16,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48))
$a=[Reflection.Assembly]::LoadFrom('C:\Program Files\Intelbras\SIMNext\SIM Next\NetSDKCS.dll')
try{$ts=$a.GetTypes()}catch [Reflection.ReflectionTypeLoadException]{$ts=$_.Exception.Types|?{$_}}
foreach($t in $ts){
  if($t.IsEnum -and $t.Name -match 'ERROR|Error'){ "== enum $($t.FullName)"; foreach($n in [Enum]::GetNames($t)){ $v=[long][Enum]::Parse($t,$n).value__; $lo=$v -band 0xFFFF; if($Codes -contains $lo -or $Codes -contains $v){"  $v (0x{0:X}) lo=$lo = $n" -f $v} } }
  foreach($f in $t.GetFields([Reflection.BindingFlags]'Public,Static,NonPublic')){ if($f.IsLiteral -and $f.Name -match 'ERR|ERROR'){ try{$v=[long]$f.GetRawConstantValue(); $lo=$v -band 0xFFFF; if($lo -eq 85 -or $v -eq 85){"  const $($t.Name).$($f.Name) = $v"}}catch{} } }
}
