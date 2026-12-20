# Le uma COPIA da base do SIM Next (somente leitura). Mascara colunas sensiveis.
# Uso: copie DatabaseContext.sdf para backup_inicial e passe -Sdf <copia>. Nunca aponte para a base viva.
param([string]$Sdf)
$base='C:\Program Files\Intelbras\SIMNext\SIM Next'
$env:PATH="$base\amd64;$env:PATH"
Add-Type -Path "$base\System.Data.SqlServerCe.dll"
$cn=New-Object System.Data.SqlServerCe.SqlCeConnection("Data Source=$Sdf;Mode=Read Only;Temp Path=C:\TATA_Visual\backup_inicial")
$cn.Open()
$t=$cn.CreateCommand(); $t.CommandText="SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES"
$r=$t.ExecuteReader(); $tables=@(); while($r.Read()){$tables+=$r.GetString(0)}; $r.Close()
foreach($tb in $tables){
  $c=$cn.CreateCommand(); $c.CommandText="SELECT COUNT(*) FROM [$tb]"; $n=$c.ExecuteScalar()
  "### $tb ($n linhas)"
  if($n -gt 0 -and $n -le 200 -and $tb -notmatch 'Log|Event|Alarm|History'){
    $c.CommandText="SELECT * FROM [$tb]"; $rd=$c.ExecuteReader()
    $cols=0..($rd.FieldCount-1)|%{$rd.GetName($_)}
    "COLS: "+($cols -join ' | ')
    while($rd.Read()){
      $vals=0..($rd.FieldCount-1)|%{ $nm=$cols[$_]; $v="$($rd.GetValue($_))"; if($nm -match 'pass|senha|pwd|token|secret|key|serial|cloud'){ if($v){'<MASK>'}else{''} } else { if($v.Length -gt 80){$v.Substring(0,80)+'...'}else{$v} } }
      ($vals -join ' | ')
    }
    $rd.Close()
  } else {
    $c.CommandText="SELECT TOP(1) * FROM [$tb]"; $rd=$c.ExecuteReader(); "COLS: "+((0..($rd.FieldCount-1)|%{$rd.GetName($_)}) -join ' | '); $rd.Close()
  }
}
$cn.Close()
