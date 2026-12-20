# Le campos de configuracao de exibicao/decodificacao (copia da base, somente leitura)
param([string]$Sdf)
$base='C:\Program Files\Intelbras\SIMNext\SIM Next'
$env:PATH="$base\amd64;$env:PATH"
Add-Type -Path "$base\System.Data.SqlServerCe.dll"
$cn=New-Object System.Data.SqlServerCe.SqlCeConnection("Data Source=$Sdf;Mode=Read Only;Temp Path=C:\TATA_Visual\backup_inicial")
$cn.Open(); $c=$cn.CreateCommand()
$c.CommandText="SELECT Id,SelectedDecodeType,SelectedRenderType,SelectedNetworkCapacityOption,AlarmRecordingStreamType,SelectedVisualizationAspectRatio,EnableVideoBuffer,OperationModeRepair,VisualizationTimeout,SyncTime,SyncTimeHour,StartWithWindows,ExhibitLastView,IsIVSDrawerRuleEnabled,IsIVSDrawerEventEnabled,DeviceTimeOffline,TimeRefresh,SelectedInstantPlaybackInterval FROM SystemSettings"
$r=$c.ExecuteReader(); while($r.Read()){ (0..($r.FieldCount-1)|%{"$($r.GetName($_))=$($r.GetValue($_))"}) -join '; ' }; $r.Close()
$c.CommandText="SELECT [Level],EventType,Device,Channel,COUNT(*) AS N, MIN(DateTime) AS Primeiro, MAX(DateTime) AS Ultimo FROM [Log] GROUP BY [Level],EventType,Device,Channel"
$r=$c.ExecuteReader(); "--- Log agrupado"; while($r.Read()){ (0..($r.FieldCount-1)|%{"$($r.GetValue($_))"}) -join ' | ' }; $r.Close()
$c.CommandText="SELECT TOP(25) DateTime,[Level],EventType,Device,Channel,Observation FROM [Log] ORDER BY DateTime DESC"
$r=$c.ExecuteReader(); "--- Log recente"; while($r.Read()){ (0..($r.FieldCount-1)|%{"$($r.GetValue($_))"}) -join ' | ' }; $r.Close()
$cn.Close()
