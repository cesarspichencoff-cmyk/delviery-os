# Trechos curtos (10 s antes a 10 s depois) de cada ENTROU da peixaria, copiados do quadradinho da B16 na tela. Autorizado por Cesar em 22/12.
# Imagem: SO a celula do corredor (226x130), SO no Lucas-PC (C:\TATA_Visual\clipes), apagada depois de -Dias. Nada e enviado por este script.
# Como: guarda os ultimos 4 min em MEMORIA (nada vai para o disco) e, a cada ~40 s, roda rastro_eventos.js na cauda do rastro;
#   so o trecho de um ENTROU vira arquivo. ENTROU continua HIPOTESE: o trecho serve para um humano conferir.
param([string]$Ate='2026-12-24T00:30:00',[int]$Ms=250,[int]$Antes=10,[int]$Depois=10,[int]$Dias=7,[string]$Pasta='C:\TATA_Visual\clipes',[switch]$Teste)
$log='C:\TATA_Visual\evidencias\mudancas.log'; $tmp='C:\TATA_Visual\tmp'
New-Item -ItemType Directory -Force $Pasta | Out-Null
(Get-Process -Id $PID).PriorityClass='BelowNormal'
$src=[IO.File]::ReadAllText('C:\TATA_Visual\scripts\sentido.ps1'); $m=[regex]::Match($src,'(?s)-TypeDefinition @"\r?\n(.*?)\r?\n"@')
$extra=@'
public class Trecho {
  class Q { public DateTime T; public byte[] J; }
  System.Collections.Generic.List<Q> fila=new System.Collections.Generic.List<Q>(); ImageCodecInfo jpg; EncoderParameters ep;
  public Trecho(){ foreach(var c in ImageCodecInfo.GetImageEncoders()) if(c.MimeType=="image/jpeg") jpg=c; ep=new EncoderParameters(1); ep.Param[0]=new EncoderParameter(System.Drawing.Imaging.Encoder.Quality,88L); }
  public int N { get { return fila.Count; } }
  public void Captura(int x,int y,int w,int h,DateTime t,int guardaS){
    using(var b=new Bitmap(w,h,PixelFormat.Format24bppRgb)){ using(var g=Graphics.FromImage(b)) g.CopyFromScreen(x,y,0,0,new Size(w,h));
      using(var ms=new System.IO.MemoryStream()){ b.Save(ms,jpg,ep); fila.Add(new Q{T=t,J=ms.ToArray()}); } }
    int k=0; while(k<fila.Count && (t-fila[k].T).TotalSeconds>guardaS) k++; if(k>0) fila.RemoveRange(0,k); }
  static void S(System.IO.BinaryWriter b,string s){ b.Write(System.Text.Encoding.ASCII.GetBytes(s)); }
  // AVI com quadros JPEG: abre no Windows sem instalar nada. Velocidade = quadros medidos / duracao medida.
  public int Salva(string arq,DateTime a,DateTime z,int w,int h){
    var v=fila.FindAll(q=>q.T>=a && q.T<=z); if(v.Count<8) return 0;
    double dur=(v[v.Count-1].T-v[0].T).TotalSeconds; int rate=(int)Math.Round(1000.0*(v.Count-1)/dur); int max=0,soma=0; foreach(var q in v){ max=Math.Max(max,q.J.Length); soma+=8+q.J.Length+(q.J.Length&1); }
    using(var b=new System.IO.BinaryWriter(System.IO.File.Create(arq))){
      int hdrl=4+8+56+8+4+8+56+8+40, movi=4+soma, idx=16*v.Count;
      S(b,"RIFF"); b.Write(4+8+hdrl+8+movi+8+idx); S(b,"AVI "); S(b,"LIST"); b.Write(hdrl); S(b,"hdrl");
      S(b,"avih"); b.Write(56); b.Write((int)(1e9/rate)); b.Write(max*rate/1000); b.Write(0); b.Write(0x10); b.Write(v.Count); b.Write(0); b.Write(1); b.Write(max); b.Write(w); b.Write(h); b.Write(new byte[16]);
      S(b,"LIST"); b.Write(4+8+56+8+40); S(b,"strl"); S(b,"strh"); b.Write(56); S(b,"vids"); S(b,"MJPG"); b.Write(0); b.Write(0); b.Write(0); b.Write(1000); b.Write(rate); b.Write(0); b.Write(v.Count); b.Write(max); b.Write(-1); b.Write(0); b.Write((short)0); b.Write((short)0); b.Write((short)w); b.Write((short)h);
      S(b,"strf"); b.Write(40); b.Write(40); b.Write(w); b.Write(h); b.Write((short)1); b.Write((short)24); S(b,"MJPG"); b.Write(w*h*3); b.Write(new byte[16]);
      S(b,"LIST"); b.Write(movi); S(b,"movi"); foreach(var q in v){ S(b,"00dc"); b.Write(q.J.Length); b.Write(q.J); if((q.J.Length&1)==1) b.Write((byte)0); }
      S(b,"idx1"); b.Write(idx); int off=4; foreach(var q in v){ S(b,"00dc"); b.Write(0x10); b.Write(off); b.Write(q.J.Length); off+=8+q.J.Length+(q.J.Length&1); } }
    return v.Count; }
}
'@
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition ($m.Groups[1].Value+"`n"+$extra)
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
function Achar(){ $p=Get-Process SIMNext -ErrorAction SilentlyContinue | select -First 1; if(-not $p){ return [IntPtr]::Zero }
  $AE=[Windows.Automation.AutomationElement]; $c=New-Object Windows.Automation.PropertyCondition($AE::ProcessIdProperty,$p.Id)
  $w=$AE::RootElement.FindAll([Windows.Automation.TreeScope]::Children,$c) | ? { $_.Current.Name -eq 'SIM Next' } | select -First 1
  if($w){ [IntPtr]$w.Current.NativeWindowHandle } else { [IntPtr]::Zero } }
function Cauda(){ # ultimos ~1,5 MB do rastro mais novo, com cabecalho, comecando em linha inteira
  $f=Get-ChildItem 'C:\TATA_Visual\evidencias\rastro_b16_*.csv' | sort Name | select -Last 1
  $s=New-Object IO.FileStream($f.FullName,'Open','Read','ReadWrite'); $sr=New-Object IO.StreamReader($s); $cab=$sr.ReadLine()
  if($s.Length -gt 1500000){ [void]$s.Seek(-1500000,'End'); $sr.DiscardBufferedData(); [void]$sr.ReadLine() }
  $r=$sr.ReadToEnd(); $sr.Close(); $i=$r.LastIndexOf("`n"); if($i -ge 0){ $r=$r.Substring(0,$i+1) }; [IO.File]::WriteAllText("$tmp\rastro_cauda.csv","$cab`r`n$r") }
$cx=448; $cy=201; $cw=226; $ch=130; $bx=[int[]](447,674,902,1129); $by=[int[]](200,331,462,593)
$hw=Achar; $r=New-Object Tela+RECT; $tr=New-Object Trecho; $fim=[datetime]$Ate; $feitos=New-Object Collections.ArrayList
$est='?'; $proxLay=Get-Date; $proxBusca=Get-Date; $proxNode=(Get-Date).AddSeconds(40); $proxLimpa=Get-Date; $node=$null
if(-not $Teste){ "$(Get-Date -Format s) clipes_peixaria: iniciado pid $PID, ate $Ate, pasta $Pasta, apaga apos $Dias dias" | Out-File $log -Append }
$iniT=Get-Date
while(($t=Get-Date) -lt $fim){
  if($t -ge $proxLay){ $proxLay=$t.AddSeconds(2); $est='ok'
    if(-not [Tela]::IsWindow($hw)){ $est='sem_janela'; if($t -ge $proxBusca){ $proxBusca=$t.AddMinutes(1); $hw=Achar } }
    elseif([Tela]::IsIconic($hw)){ $est='minimizada' }
    else { [void][Tela]::GetWindowRect($hw,[ref]$r); if(-not [Tela]::Dono($hw,$r.L+$cx+113,$r.T+$cy+65)){ $est='coberta' } } }
  if($est -eq 'ok'){ try{ $tr.Captura($r.L+$cx,$r.T+$cy,$cw,$ch,$t,240) } catch {} }
  if($Teste){ if(($t-$iniT).TotalSeconds -ge 12){ $a="$tmp\clipe_teste.avi"; "teste: $($tr.Salva($a,$iniT,$t,$cw,$ch)) quadros -> $a"; break } }
  elseif($node -and $node.HasExited){ $node=$null
    foreach($l in @(Get-Content "$tmp\clipes_eventos.txt" -EA SilentlyContinue)){ if($l -match '^(\d\d:\d\d:\d\d)\s+ENTROU'){
      $e=[datetime]::ParseExact($Matches[1],'HH:mm:ss',$null); if($e -gt $t){ $e=$e.AddDays(-1) }; $id=($t-$e).TotalSeconds
      if($id -lt $Depois+3 -or $id -gt 225 -or @($feitos | ? { [math]::Abs(($_-$e).TotalSeconds) -le 3 }).Count){ continue }
      [void]$feitos.Add($e); $a="$Pasta\peixaria_$($e.ToString('yyyyMMdd_HHmmss')).avi"; $n=$tr.Salva($a,$e.AddSeconds(-$Antes),$e.AddSeconds($Depois),$cw,$ch)
      "$(Get-Date -Format s) clipes_peixaria: ENTROU $($e.ToString('s')) -> $n quadros" | Out-File $log -Append } } }
  elseif(-not $node -and $t -ge $proxNode){ $proxNode=$t.AddSeconds(40)
    try{ Cauda; $node=Start-Process node -ArgumentList 'C:\TATA_Visual\scripts\rastro_eventos.js',"$tmp\rastro_cauda.csv" -WindowStyle Hidden -PassThru -RedirectStandardOutput "$tmp\clipes_eventos.txt" } catch { $node=$null } }
  if($t -ge $proxLimpa){ $proxLimpa=$t.AddHours(1); Get-ChildItem "$Pasta\peixaria_*.avi" -EA SilentlyContinue | ? { $_.LastWriteTime -lt $t.AddDays(-$Dias) } | Remove-Item -Force }
  $resto=$Ms-((Get-Date)-$t).TotalMilliseconds; if($resto -gt 0){ Start-Sleep -Milliseconds $resto } }
