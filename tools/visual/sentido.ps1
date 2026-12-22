# Sentido do mosaico: mede, LOCALMENTE, movimento e "algo novo parado" em celulas escolhidas do mosaico do SIM Next.
# Nao salva nem transmite imagem: so numeros por celula a cada $Janela s. Encerra sozinho em $Ate.
#  mot  = % de pontos que mudaram desde o quadro anterior (1 s)  -> movimento
#  novo = % de pontos diferentes do fundo lento (constante ~$TauMin min) -> objeto/pessoa que chegou e ficou
#  lum/desv = luminancia media e desvio (tile preto, noite, camera tapada)
# Estado da tela: ok | sem_janela | minimizada | sem_tela (tela bloqueada/erro de captura) | janela_mudou | coberta (outra janela sobre a celula)
#   | layout_mudou (as bordas da grade sumiram: camera ampliada, outro layout, tela de login)
# A janela alvo e a de topo chamada exatamente 'SIM Next' (nao o MainWindowHandle, que pode ser um aviso).
# Recorte (opcional, 'nome:l,c@x,y,w,h'): mede so o retangulo, ponto a ponto, e grava azul = media(B-R).
# Zonas (opcional, 'nome:l,c:6x4'): zonas_mot = % medio de movimento por zona; zonas_ativas = segundos com >=5% de movimento na zona;
#   zonas_novo = % medio de pontos diferentes do fundo lento (porta aberta, objeto parado). Recorte e zonas combinam: 'nome:l,c:7x13@x,y,w,h'.
# Uso: sentido.ps1 -Calibrar   (mostra onde estao as linhas da grade)   |  sentido.ps1  (coleta)
param([switch]$Calibrar,[string[]]$Celulas=@('B01:0,0','B07_calcada:0,1','B02:0,2','B11_portao:0,3','A04_corredor:0,4',
        'A01_corredor:1,0','B16_corredor:1,1','A06_bancada:1,2','B14_balcao:1,3','A03_preparo:1,4',
        'B13_cozinha:2,0','A02_lavagem:2,1','A07_quente:2,2','B10_caixa:2,3','B12:2,4',
        'B09_bar:3,0','B06_salao:3,1','B05_sushibar:3,2','B04_salao:3,3','B08_salao:3,4','B03_salao:4,0'),
      [int]$Cols=5,[int]$Rows=5,[int]$X0=-1,[int]$Y0=-1,[int]$GW=-1,[int]$GH=-1,[string]$BX='447,674,902,1129',[string]$BY='200,331,462,593',[int]$Passo=3,[int]$Janela=5,[double]$TauMin=30,
      [string]$Ate=(Get-Date).AddHours(30).ToString('s'),[string]$Saida="C:\TATA_Visual\evidencias\sentido_$(Get-Date -Format yyyyMMdd_HHmm).csv")
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System; using System.Drawing; using System.Drawing.Imaging; using System.Runtime.InteropServices;
public static class Tela {
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT p);
  [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr h, uint f);
  public struct RECT { public int L,T,R,B; }
  public struct POINT { public int X,Y; public POINT(int x,int y){X=x;Y=y;} }
  public static bool Dono(IntPtr alvo,int x,int y){ return GetAncestor(WindowFromPoint(new POINT(x,y)),2)==alvo; }
  public static double[] Medias(byte[] b,int w,int h,bool porColuna){ int n=porColuna?w:h; var m=new double[n];
    for(int y=0;y<h;y++) for(int x=0;x<w;x++) m[porColuna?x:y]+=b[y*w+x];
    for(int i=0;i<n;i++) m[i]/=(porColuna?h:w); return m; }
  public static double[][] Quietude(int x,int y,int w,int h,int n,int ms){
    var col=new double[w]; var row=new double[h]; byte[] a=Lum(x,y,w,h,1);
    for(int k=1;k<n;k++){ System.Threading.Thread.Sleep(ms); var b=Lum(x,y,w,h,1);
      for(int j=0;j<h;j++) for(int i=0;i<w;i++){ int d=Math.Abs(b[j*w+i]-a[j*w+i]); col[i]+=d; row[j]+=d; } a=b; }
    for(int i=0;i<w;i++) col[i]/=(double)h*(n-1); for(int j=0;j<h;j++) row[j]/=(double)w*(n-1);
    return new double[][]{col,row}; }
  public static string Faixas(double[] v,double lim,int minLen){ var sb=new System.Text.StringBuilder(); int ini=-1;
    for(int i=0;i<=v.Length;i++){ bool q=i<v.Length && v[i]<lim; if(q&&ini<0) ini=i; if(!q&&ini>=0){ if(i-ini>=minLen) sb.Append(ini+"-"+(i-1)+" "); ini=-1; } }
    return sb.ToString(); }
  // luminancia media das bordas internas da grade (linhas de 1 px): muda muito se o layout deixa de ser a grade 5x5
  public static double[] Bordas(int L,int T,int[] bx,int[] by,int x0,int y0,int gw,int gh){
    var r=new double[bx.Length+by.Length]; int k=0;
    foreach(int x in bx){ var b=Lum(L+x,T+y0,1,gh,1); double s=0; foreach(var v in b) s+=v; r[k++]=s/b.Length; }
    foreach(int y in by){ var b=Lum(L+x0,T+y,gw,1,1); double s=0; foreach(var v in b) s+=v; r[k++]=s/b.Length; }
    return r; }
  // media de (azul - vermelho) num retangulo: separa tecido azul-escuro (japona) de preto/cinza
  public static double Azul(int x,int y,int w,int h){
    using(var bmp=new Bitmap(w,h,PixelFormat.Format24bppRgb)){
      using(var g=Graphics.FromImage(bmp)){ g.CopyFromScreen(x,y,0,0,new Size(w,h)); }
      var d=bmp.LockBits(new Rectangle(0,0,w,h),ImageLockMode.ReadOnly,PixelFormat.Format24bppRgb);
      int st=d.Stride; var raw=new byte[st*h]; Marshal.Copy(d.Scan0,raw,0,raw.Length); bmp.UnlockBits(d); double s=0;
      for(int j=0;j<h;j++) for(int i=0;i<w;i++){ int p=j*st+i*3; s+=raw[p]-raw[p+2]; }
      return s/(w*h); } }
  public static byte[] Lum(int x,int y,int w,int h,int step){
    int gw=Math.Max(1,w/step), gh=Math.Max(1,h/step); var o=new byte[gw*gh];
    using(var bmp=new Bitmap(w,h,PixelFormat.Format24bppRgb)){
      using(var g=Graphics.FromImage(bmp)){ g.CopyFromScreen(x,y,0,0,new Size(w,h)); }
      var d=bmp.LockBits(new Rectangle(0,0,w,h),ImageLockMode.ReadOnly,PixelFormat.Format24bppRgb);
      int st=d.Stride; var raw=new byte[st*h]; Marshal.Copy(d.Scan0,raw,0,raw.Length); bmp.UnlockBits(d);
      for(int j=0;j<gh;j++) for(int i=0;i<gw;i++){ int p=(j*step)*st+(i*step)*3; o[j*gw+i]=(byte)((raw[p]+raw[p+1]+raw[p+2])/3); } }
    return o; }
}
public class Celula {
  public string Nome; public int X,Y,W,H,Step,ZC=0,ZR=0; public double Alpha; public bool Roi; public double SAzul;
  byte[] prev; float[] bg; public double SMot,MMot,SNovo,SLum,SDesv; public int N,NCob;
  // zonas: grade ZC x ZR dentro da celula (mapa de onde acontece o movimento; so numeros)
  public double[] ZMot,ZNovo; public int[] ZAtiva; int gw,gh;
  public void Reset(){ SMot=MMot=SNovo=SLum=SDesv=SAzul=0; N=0; NCob=0; if(ZC>0){ ZMot=new double[ZC*ZR]; ZNovo=new double[ZC*ZR]; ZAtiva=new int[ZC*ZR]; } }
  public void Invalida(){ prev=null; }
  public void Passo(){
    var c=Tela.Lum(X,Y,W,H,Step); int n=c.Length; gw=Math.Max(1,W/Step); gh=Math.Max(1,H/Step);
    if(prev==null || prev.Length!=n){ prev=c; bg=new float[n]; for(int i=0;i<n;i++) bg[i]=c[i]; return; }
    if(ZC>0 && ZMot==null) Reset();
    int mot=0,nov=0; double s=0,s2=0; int nz=ZC*ZR; var zm=new int[Math.Max(1,nz)]; var zn=new int[Math.Max(1,nz)]; var zt=new int[Math.Max(1,nz)];
    for(int i=0;i<n;i++){ int a=c[i]; bool bm=Math.Abs(a-prev[i])>12, bn=Math.Abs(a-bg[i])>25; if(bm) mot++; if(bn) nov++; s+=a; s2+=a*a; bg[i]+=(float)((a-bg[i])*Alpha);
      if(nz>0){ int zx=Math.Min(ZC-1,(i%gw)*ZC/gw), zy=Math.Min(ZR-1,(i/gw)*ZR/gh), z=zy*ZC+zx; zt[z]++; if(bm) zm[z]++; if(bn) zn[z]++; } }
    prev=c; if(Roi) SAzul+=Tela.Azul(X,Y,W,H); double m=100.0*mot/n; SMot+=m; if(m>MMot) MMot=m; SNovo+=100.0*nov/n; double mu=s/n; SLum+=mu; SDesv+=Math.Sqrt(Math.Max(0,s2/n-mu*mu)); N++;
    for(int z=0;z<nz;z++){ if(zt[z]==0) continue; double pm=100.0*zm[z]/zt[z]; ZMot[z]+=pm; ZNovo[z]+=100.0*zn[z]/zt[z]; if(pm>=5) ZAtiva[z]++; } }
  public string Zonas(){ if(ZC==0||N==0) return ","; var a=new string[ZC*ZR]; var b=new string[ZC*ZR];
    for(int z=0;z<a.Length;z++){ a[z]=((int)Math.Round(ZMot[z]/N)).ToString(); b[z]=ZAtiva[z].ToString(); }
    return string.Join("|",a)+","+string.Join("|",b); }
  public string ZonasNovo(){ if(ZC==0||N==0) return ""; var a=new string[ZC*ZR];
    for(int z=0;z<a.Length;z++) a[z]=((int)Math.Round(ZNovo[z]/N)).ToString();
    return string.Join("|",a); }
}
"@
function AcharJanela(){ Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
  $p=Get-Process SIMNext -ErrorAction SilentlyContinue | select -First 1; if(-not $p){ return [IntPtr]::Zero }
  $AE=[Windows.Automation.AutomationElement]; $c=New-Object Windows.Automation.PropertyCondition($AE::ProcessIdProperty,$p.Id)
  $w=$AE::RootElement.FindAll([Windows.Automation.TreeScope]::Children,$c) | ? { $_.Current.Name -eq 'SIM Next' } | select -First 1
  if($w){ [IntPtr]$w.Current.NativeWindowHandle } else { [IntPtr]::Zero } }
$script:hw=AcharJanela; $script:proxBusca=(Get-Date).AddMinutes(5)
function Janela(){ if(-not [Tela]::IsWindow($script:hw)){ if((Get-Date) -lt $script:proxBusca){ return @{e='sem_janela'} }; $script:hw=AcharJanela; $script:proxBusca=(Get-Date).AddMinutes(5); if(-not [Tela]::IsWindow($script:hw)){ return @{e='sem_janela'} } }
  if([Tela]::IsIconic($script:hw)){ return @{e='minimizada'} }
  $r=New-Object Tela+RECT; [void][Tela]::GetWindowRect($script:hw,[ref]$r); @{e='ok';L=$r.L;T=$r.T;W=$r.R-$r.L;H=$r.B-$r.T} }
$j=Janela; if($j.e -ne 'ok'){ "janela: $($j.e)"; exit 3 }
if($Calibrar){
  $b=[Tela]::Lum($j.L,$j.T,$j.W,$j.H,1); $w=$j.W; $h=$j.H
  $col=[Tela]::Medias($b,$w,$h,$true); $row=[Tela]::Medias($b,$w,$h,$false)
  "janela L=$($j.L) T=$($j.T) W=$w H=$h"
  "perfil de linhas (media por faixa de 10 px): $((0..([int]($h/10)-1) | % { [math]::Round((($row[($_*10)..($_*10+9)]) | measure -Average).Average) }) -join ' ')"
  $q=[Tela]::Quietude($j.L,$j.T,$j.W,$j.H,15,700)
  "colunas PARADAS em 15 quadros (bordas da grade, coordenada na janela): $([Tela]::Faixas($q[0],0.4,1))"
  "linhas PARADAS em 15 quadros (bordas da grade, coordenada na janela): $([Tela]::Faixas($q[1],0.4,1))"
  exit 0 }
if($X0 -lt 0){ $X0=0 }; if($Y0 -lt 0){ $Y0=90 }; if($GW -lt 0){ $GW=$j.W }; if($GH -lt 0){ $GH=$j.H-90-40 }
$cw=$GW/$Cols; $ch=$GH/$Rows; $alpha=1.0/($TauMin*60)
# celula: 'nome:linha,coluna'  ou  'nome:linha,coluna:6x4' (com mapa de zonas 6 colunas x 4 linhas)
#  ou  'nome:linha,coluna@x,y,w,h' (recorte: retangulo em px dentro da celula, origem logo apos a borda; mesma
#  coordenada da grade de recorte_celula.ps1; lido ponto a ponto)
$bordasX=[int[]]($BX.Split(",")); $bordasY=[int[]]($BY.Split(","))
$cel=foreach($c in $Celulas){ $roi=$null; if($c -match '@'){ $c,$roi=$c.Split('@') }
  $nome,$pos,$zon=$c.Split(':'); $ry,$cx=$pos.Split(',')|%{[int]$_}
  $o=New-Object Celula; $o.Nome=$nome; $o.X=[int]($j.L+$X0+$cx*$cw+6); $o.Y=[int]($j.T+$Y0+$ry*$ch+6); $o.W=[int]($cw-12); $o.H=[int]($ch-12); $o.Step=$Passo; $o.Alpha=$alpha
  if($roi){ $rx,$ryy,$rw,$rh=$roi.Split(',')|%{[int]$_}; $ox=if($cx -eq 0){$X0}else{$bordasX[$cx-1]}; $oy=if($ry -eq 0){$Y0}else{$bordasY[$ry-1]}
    $o.X=$j.L+$ox+1+$rx; $o.Y=$j.T+$oy+1+$ryy; $o.W=$rw; $o.H=$rh; $o.Step=1; $o.Roi=$true }
  if($zon -match '^(\d+)x(\d+)$'){ $o.ZC=[int]$matches[1]; $o.ZR=[int]$matches[2]; $o.Reset() }; $o }
$ref="$($j.L),$($j.T),$($j.W),$($j.H)"
$bref=[Tela]::Bordas($j.L,$j.T,$bordasX,$bordasY,$X0,$Y0,$GW,$GH)
function LayoutOk($j){ $b=[Tela]::Bordas($j.L,$j.T,$bordasX,$bordasY,$X0,$Y0,$GW,$GH); $d=0; for($i=0;$i -lt $b.Length;$i++){ $d+=[math]::Abs($b[$i]-$bref[$i]) }; ($d/$b.Length) -lt 15 }
"inicio $(Get-Date -Format s) ate $Ate | janela $ref | bordas_ref $(($bref|%{[math]::Round($_)}) -join '/') | grade x0=$X0 y0=$Y0 ${GW}x$GH | celulas: $(($cel|%{"$($_.Nome)@$($_.X),$($_.Y) $($_.W)x$($_.H)"}) -join '; ')" | Out-File "$Saida.meta.txt" -Encoding utf8
if(-not (Test-Path $Saida)){ 'ts,celula,estado,n,mot_med,mot_max,novo_med,lum,desv,zonas_mot,zonas_ativas,azul,zonas_novo' | Out-File $Saida -Encoding ascii }
$fim=[datetime]$Ate; $prox=(Get-Date).AddSeconds($Janela)
while((Get-Date) -lt $fim){
  $t0=Get-Date; $j=Janela; $est=$j.e
  if($est -eq 'ok' -and "$($j.L),$($j.T),$($j.W),$($j.H)" -ne $ref){ $est='janela_mudou' }
  if($est -eq 'ok'){ try{ if(-not (LayoutOk $j)){ $est='layout_mudou' } } catch { $est='sem_tela' } }
  if($est -eq 'ok'){ try{ foreach($c in $cel){ if([Tela]::Dono($script:hw,$c.X+[int]($c.W/2),$c.Y+[int]($c.H/2))){ $c.Passo() } else { $c.NCob++ } } } catch { $est='sem_tela' } }
  if($est -ne 'ok'){ foreach($c in $cel){ $c.Invalida() } }  # nao comparar quadros separados por um buraco
  if((Get-Date) -ge $prox){
    $ts=Get-Date -Format s
    $linhas=foreach($c in $cel){ if($c.N -gt 0 -and $est -eq 'ok'){ "$ts,$($c.Nome),ok,$($c.N),$([math]::Round($c.SMot/$c.N,2)),$([math]::Round($c.MMot,2)),$([math]::Round($c.SNovo/$c.N,2)),$([math]::Round($c.SLum/$c.N)),$([math]::Round($c.SDesv/$c.N,1)),$($c.Zonas()),$(if($c.Roi){[math]::Round($c.SAzul/$c.N,1)}),$($c.ZonasNovo())" } elseif($c.NCob -gt 0 -and $est -eq 'ok'){ "$ts,$($c.Nome),coberta,0,,,,,,,,," } else { "$ts,$($c.Nome),$est,0,,,,,,,,," }; $c.Reset() }
    $linhas | Out-File $Saida -Append -Encoding ascii; $prox=$prox.AddSeconds($Janela) }
  $resto=1000-((Get-Date)-$t0).TotalMilliseconds; if($resto -gt 0){ Start-Sleep -Milliseconds $resto } }
