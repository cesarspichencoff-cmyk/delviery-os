# Rastro na camera B16 (corredor da peixaria): 4 leituras/s, ONDE ha movimento na celula. So numeros, nenhuma imagem.
# Serve para a regra do Cesar: quem anda no corredor e some a esquerda, depois da prateleira preta, entrou na peixaria.
# Linha 'm' = quadro com movimento; linha 'q' = quieto (1 a cada 5 s). Zonas de ~10 px: 22 colunas x 13 linhas, indice = linha*22+coluna.
#  mot  = zona:%:azul:lum -> % de pontos que mudaram desde a leitura anterior (so zonas >=15%) e, SO nesses pontos, a cor media:
#         azul = B-R (a japona e azul-escura: pendurada, com luz normal, mede ~+21) e luminancia. Camera em modo noturno nao tem cor.
#  novo = zonas com >=40% de pontos diferentes do fundo -> pessoa parada continua "nova"; quem sumiu, nao
#  luz = qual fundo esta em uso. A luz do corredor acende com a pessoa e apaga ~90 s depois (visto em 22/12), entao ha um fundo por estado
#        de luz (ate 4); fundo_reset = 1 quando um estado novo foi aprendido (10 s parado e >1/4 das zonas diferentes de todos os fundos).
param([string]$Ate='2026-12-24T00:30:00',[int]$Ms=250,[string]$Saida="C:\TATA_Visual\evidencias\rastro_b16_$(Get-Date -Format yyyyMMdd_HHmm).csv")
$log='C:\TATA_Visual\evidencias\mudancas.log'
$src=[IO.File]::ReadAllText('C:\TATA_Visual\scripts\sentido.ps1'); $m=[regex]::Match($src,'(?s)-TypeDefinition @"\r?\n(.*?)\r?\n"@')
$extra=@'
public class Rastro {
  public const int ZC=22, ZR=13; byte[] prev; System.Collections.Generic.List<float[]> bgs=new System.Collections.Generic.List<float[]>(); int[] uso=new int[4]; int tq=0; int w,h; public int NMot,NNovo,Reset,Luz; public string Mot="",Novo=""; double cheio=0;
  int[] az; public void Invalida(){ prev=null; }
  byte[] Cap(int x,int y,int W,int H){ var o=new byte[W*H]; az=new int[W*H];
    using(var bmp=new Bitmap(W,H,PixelFormat.Format24bppRgb)){
      using(var g=Graphics.FromImage(bmp)){ g.CopyFromScreen(x,y,0,0,new Size(W,H)); }
      var d=bmp.LockBits(new Rectangle(0,0,W,H),ImageLockMode.ReadOnly,PixelFormat.Format24bppRgb);
      int st=d.Stride; var raw=new byte[st*H]; Marshal.Copy(d.Scan0,raw,0,raw.Length); bmp.UnlockBits(d);
      for(int j=0;j<H;j++) for(int i=0;i<W;i++){ int p=j*st+i*3; o[j*W+i]=(byte)((raw[p]+raw[p+1]+raw[p+2])/3); az[j*W+i]=raw[p]-raw[p+2]; } }
    return o; }
  static float[] Copia(byte[] c){ var f=new float[c.Length]; for(int i=0;i<c.Length;i++) f[i]=c[i]; return f; }
  int Melhor(byte[] c){ int m=0; long md=long.MaxValue; for(int k=0;k<bgs.Count;k++){ long d=0; var b=bgs[k]; for(int i=0;i<c.Length;i+=3) if(Math.Abs(c[i]-b[i])>25) d++; if(d<md){ md=d; m=k; } } return m; }
  public bool Passo(int x,int y,int W,int H,double dt,double tau){
    var c=Cap(x,y,W,H); w=W; h=H; Reset=0; tq++;
    if(prev==null){ prev=c; if(bgs.Count==0) bgs.Add(Copia(c)); NMot=0; NNovo=0; Mot=Novo=""; return false; }
    Luz=Melhor(c); uso[Luz]=tq; var bg=bgs[Luz];
    int nz=ZC*ZR; var zm=new int[nz]; var zn=new int[nz]; var zt=new int[nz]; var za=new int[nz]; var zl=new int[nz]; float a=(float)(dt/tau);
    for(int j=0;j<h;j++){ int zy=j*ZR/h; for(int i=0;i<w;i++){ int p=j*w+i, z=zy*ZC+i*ZC/w; zt[z]++;
      if(Math.Abs(c[p]-prev[p])>12){ zm[z]++; za[z]+=az[p]; zl[z]+=c[p]; } if(Math.Abs(c[p]-bg[p])>25) zn[z]++; bg[p]+=(c[p]-bg[p])*a; } }
    prev=c; NMot=0; NNovo=0; var sm=new System.Text.StringBuilder(); var sn=new System.Text.StringBuilder();
    for(int z=0;z<nz;z++){ int pm=100*zm[z]/zt[z], pn=100*zn[z]/zt[z];
      if(pm>=15){ NMot++; if(sm.Length>0) sm.Append('|'); sm.Append(z).Append(':').Append(pm).Append(':').Append(za[z]/zm[z]).Append(':').Append(zl[z]/zm[z]); }
      if(pn>=40){ NNovo++; if(sn.Length>0) sn.Append('|'); sn.Append(z); } }
    Mot=sm.ToString(); Novo=sn.ToString();
    if(NNovo>nz/4 && NMot<4) cheio+=dt; else cheio=0;
    if(cheio>=10){ if(bgs.Count<4){ bgs.Add(Copia(c)); Luz=bgs.Count-1; } else { int v=0; for(int k=1;k<4;k++) if(uso[k]<uso[v]) v=k; bgs[v]=Copia(c); Luz=v; } uso[Luz]=tq; cheio=0; Reset=1; }
    return true; }
}
'@
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition ($m.Groups[1].Value+"`n"+$extra)
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
function Achar(){ $p=Get-Process SIMNext -ErrorAction SilentlyContinue | select -First 1; if(-not $p){ return [IntPtr]::Zero }
  $AE=[Windows.Automation.AutomationElement]; $c=New-Object Windows.Automation.PropertyCondition($AE::ProcessIdProperty,$p.Id)
  $w=$AE::RootElement.FindAll([Windows.Automation.TreeScope]::Children,$c) | ? { $_.Current.Name -eq 'SIM Next' } | select -First 1
  if($w){ [IntPtr]$w.Current.NativeWindowHandle } else { [IntPtr]::Zero } }
# celula (1,1): colunas 447..674 e linhas 200..331 da janela, sem as bordas
$cx=448; $cy=201; $cwid=226; $chei=130; $bx=[int[]](447,674,902,1129); $by=[int[]](200,331,462,593)
$hw=Achar; $r=New-Object Tela+RECT; [void][Tela]::GetWindowRect($hw,[ref]$r)
$bref=[Tela]::Bordas($r.L,$r.T,$bx,$by,221,70,1134,654)
'ts,tipo,estado,n_mot,n_novo,fundo_reset,mot,novo,luz' | Out-File $Saida -Encoding ascii
"$(Get-Date -Format s) rastro_b16: iniciado pid $PID, $Ms ms, ate $Ate, csv $(Split-Path $Saida -Leaf) (so numeros)" | Out-File $log -Append
$ra=New-Object Rastro; $fim=[datetime]$Ate; $cult=[Globalization.CultureInfo]::InvariantCulture
$sw=New-Object IO.StreamWriter($Saida,$true,[Text.Encoding]::ASCII); $prox=Get-Date; $proxLay=Get-Date; $proxBusca=(Get-Date).AddMinutes(1); $est='ok'; $ult=Get-Date
try { while(($t=Get-Date) -lt $fim){
  if($t -ge $proxLay){ $proxLay=$t.AddSeconds(2); $est='ok'
    if(-not [Tela]::IsWindow($hw)){ $est='sem_janela'; if($t -ge $proxBusca){ $proxBusca=$t.AddMinutes(1); $hw=Achar } }
    elseif([Tela]::IsIconic($hw)){ $est='minimizada' }
    else { [void][Tela]::GetWindowRect($hw,[ref]$r)
      try{ $b=[Tela]::Bordas($r.L,$r.T,$bx,$by,221,70,1134,654); $d=0; for($i=0;$i -lt $b.Length;$i++){ $d+=[math]::Abs($b[$i]-$bref[$i]) }; if($d/$b.Length -ge 15){ $est='layout_mudou' }
        elseif(-not [Tela]::Dono($hw,$r.L+$cx+113,$r.T+$cy+65)){ $est='coberta' } } catch { $est='sem_tela' } } }
  $ok=$false
  if($est -eq 'ok'){ try{ $dt=[math]::Min([double]2,[double]($t-$ult).TotalSeconds); $ok=$ra.Passo($r.L+$cx,$r.T+$cy,$cwid,$chei,$dt,600) } catch { $est='sem_tela' } }
  $ult=$t
  if($est -ne 'ok'){ $ra.Invalida() }
  $tipo=if($ok -and $ra.NMot -ge 2){'m'}elseif($t -ge $prox -or ($ok -and $ra.Reset)){'q'}else{''}
  if($tipo){ if($tipo -eq 'q'){ $prox=$t.AddSeconds(5) }; $ts=$t.ToString('yyyy-MM-ddTHH:mm:ss.fff',$cult)
    if($ok){ $sw.WriteLine("$ts,$tipo,ok,$($ra.NMot),$($ra.NNovo),$($ra.Reset),$($ra.Mot),$($ra.Novo),$($ra.Luz)") } else { $sw.WriteLine("$ts,q,$est,,,,,,") }
    if($tipo -eq 'q'){ $sw.Flush() } }
  $resto=$Ms-((Get-Date)-$t).TotalMilliseconds; if($resto -gt 0){ Start-Sleep -Milliseconds $resto }
} } finally { $sw.Close(); "$(Get-Date -Format s) rastro_b16: encerrado" | Out-File $log -Append }
