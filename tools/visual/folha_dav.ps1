# Folha de conferencia de um ou mais trechos .dav (um embaixo do outro): decodifica SO os quadros-chave (1 a cada ~2 s), leve para o PC, sem tela, sem rede.
# Uso: folha_dav.ps1 -Dav 'x.dav;y.dav' -Saida x.jpg [-Titulo 't1;t2'] [-Desvio 208] [-Cada 4] [-L 320] [-Col 6] [-De 0] [-Ate 9999]
# -Em '6,7,8.5,12k' = so estes segundos do trecho, no quadro exato (e nao so no quadro-chave, que e 1 a cada 2 s); com k no fim, o quadro-chave mais perto, que custa menos. Um grupo por video, separado por ponto e virgula.
# -Corte 'x,y,largura,altura' em % da imagem. -Desvio = segundos que o relogio do DVR esta adiantado; a hora escrita em cada quadro e a REAL. -De/-Ate = segundos dentro do trecho.
param([Parameter(Mandatory)][string]$Dav,[Parameter(Mandatory)][string]$Saida,[int]$Desvio=0,[int]$Cada=4,[int]$L=320,[int]$Col=6,[int]$De=0,[int]$Ate=9999,[string]$Titulo='',[string]$Corte='0,0,100,100',[string]$Em='')
$dll='C:\Program Files\Intelbras\SIMNext\SIM Next\dhplay.dll'; $env:PATH=(Split-Path $dll)+';'+$env:PATH; [Environment]::CurrentDirectory=Split-Path $dll
[Diagnostics.Process]::GetCurrentProcess().PriorityClass='BelowNormal'
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System; using System.IO; using System.Collections.Generic; using System.Drawing; using System.Drawing.Imaging; using System.Runtime.InteropServices; using System.Threading;
public static class Folha {
 [StructLayout(LayoutKind.Sequential)] public struct FI { public int w,h,stamp,type,rate; }
 [UnmanagedFunctionPointer(CallingConvention.StdCall)] public delegate void CB(int port, IntPtr buf, int size, IntPtr info, IntPtr user, int r);
 const string D="dhplay.dll"; const CallingConvention S=CallingConvention.StdCall;
 [DllImport("kernel32",CharSet=CharSet.Unicode,SetLastError=true)] static extern IntPtr LoadLibraryEx(string f,IntPtr h,uint fl);
 [DllImport(D,CallingConvention=S)] static extern int PLAY_GetFreePort(ref int p);
 [DllImport(D,CallingConvention=S)] static extern int PLAY_SetStreamOpenMode(int p,uint m);
 [DllImport(D,CallingConvention=S)] static extern int PLAY_OpenStream(int p,IntPtr h,uint n,uint pool);
 [DllImport(D,CallingConvention=S)] static extern int PLAY_SetDecCallBackEx(int p,CB cb,IntPtr u);
 [DllImport(D,CallingConvention=S)] static extern int PLAY_SetPlaySpeed(int p,float v);
 [DllImport(D,CallingConvention=S)] static extern int PLAY_Play(int p,IntPtr w);
 [DllImport(D,CallingConvention=S)] static extern int PLAY_InputData(int p,byte[] b,uint n);
 [DllImport(D,CallingConvention=S)] static extern int PLAY_Stop(int p);
 [DllImport(D,CallingConvention=S)] static extern int PLAY_CloseStream(int p);
 [DllImport(D,CallingConvention=S)] static extern int PLAY_ReleasePort(int p);
 static List<Bitmap> outp=new List<Bitmap>(); static int W,H,k=0; static int[] R; static string dim="",msg=""; static bool[] fica;
 // Quadros pedidos por segundo: alimenta cada grupo do quadro-chave ate o ultimo pedido dele e guarda so os pedidos. Hora fina: contador de ms do quadro (volta a zero a cada 65 s), acertado pela virada do segundo.
 static List<int[]> Escolhe(List<int[]> fr,string em){ int n=fr.Count; double[] t=new double[n]; double ac=0,of=double.MinValue; for(int i=0;i<n;i++){ if(i>0){ int ds=fr[i][2]-fr[i-1][2]; ac+=ds>30?ds:((fr[i][3]-fr[i-1][3]+65536)%65536)/1000.0; } t[i]=ac; of=Math.Max(of,fr[i][2]-ac); } for(int i=0;i<n;i++) t[i]+=of-fr[0][2];
  bool[] quer=new bool[n]; foreach(string e in em.Split(',')){ bool ch=e.EndsWith("k"); double x=double.Parse(e.TrimEnd('k'),System.Globalization.CultureInfo.InvariantCulture); int m=-1; for(int i=0;i<n;i++) if(ch?fr[i][4]==0xfd&&(m<0||Math.Abs(t[i]-x)<Math.Abs(t[m]-x)):t[i]<=x+0.02) m=i; if(m>=0) quer[m]=true; }
  List<int[]> u=new List<int[]>(); List<bool> f=new List<bool>(); for(int a=0;a<n;){ if(fr[a][4]!=0xfd){a++;continue;} int z=a+1, ul=quer[a]?a:-1; while(z<n&&fr[z][4]!=0xfd){ if(quer[z]) ul=z; z++; } for(int i=a;i<=ul;i++){ u.Add(fr[i]); f.Add(quer[i]); } a=z; } fica=f.ToArray(); return u; }
 static void On(int port, IntPtr buf, int size, IntPtr info, IntPtr user, int r){ try { FI f=(FI)Marshal.PtrToStructure(info,typeof(FI)); if(f.w<320||f.h<180||size<f.w*f.h*3/2) return; int ord=k++; if(fica!=null&&(ord>=fica.Length||!fica[ord])) return; dim=f.w+"x"+f.h; H=W*(f.h*R[3])/(f.w*R[2]);
   byte[] y=new byte[size]; Marshal.Copy(buf,y,0,size); outp.Add(Conv(y,f.w,f.h)); } catch(Exception e){ Console.WriteLine("cb "+e.Message); } }
 static byte C(int v){ return (byte)(v<0?0:v>255?255:v); }
 static Bitmap Conv(byte[] b,int w,int h){ byte[] o=new byte[W*H*3]; int us=w*h, vs=us+w*h/4, X0=w*R[0]/100, Y0=h*R[1]/100, cw=w*R[2]/100, ch=h*R[3]/100, n=Math.Max(1,cw/W);
  for(int y=0;y<H;y++)for(int x=0;x<W;x++){ int sx=X0+x*cw/W, sy=Y0+y*ch/H, a=0,c=0; for(int j=0;j<n&&sy+j<h;j++)for(int i=0;i<n&&sx+i<w;i++){a+=b[(sy+j)*w+sx+i];c++;}
   int Y=a/c, q=(sy/2)*(w/2)+sx/2, U=b[us+q]-128, V=b[vs+q]-128, d=(y*W+x)*3; int Lm=298*(Y-16); o[d]=C((Lm+516*U+128)>>8); o[d+1]=C((Lm-100*U-208*V+128)>>8); o[d+2]=C((Lm+409*V+128)>>8); }
  Bitmap m=new Bitmap(W,H,PixelFormat.Format24bppRgb); BitmapData l=m.LockBits(new Rectangle(0,0,W,H),ImageLockMode.WriteOnly,m.PixelFormat);
  for(int y=0;y<H;y++) Marshal.Copy(o,y*W*3,new IntPtr(l.Scan0.ToInt64()+(long)y*l.Stride),W*3); m.UnlockBits(l); return m; }
 static Bitmap Uma(string dav,int desvio,int cada,int col,int de,int ate,string titulo,string em){ outp=new List<Bitmap>(); k=0; fica=null; List<int[]> fr=new List<int[]>(); msg="sem quadro-chave";
  byte[] b=File.ReadAllBytes(dav); List<int[]> use=new List<int[]>(); int o=0,pri=-1,ult=-9999;
  while(o+24<b.Length){ if(!(b[o]==68&&b[o+1]==72&&b[o+2]==65&&b[o+3]==86)){o++;continue;} int n=BitConverter.ToInt32(b,o+12); if(n<32||o+n>b.Length){o++;continue;}
   int t=BitConverter.ToInt32(b,o+16), s=((t>>12)&31)*3600+((t>>6)&63)*60+(t&63); if(pri<0)pri=s; if(s<pri-43200)s+=86400; if(b[o+4]==0xfd||b[o+4]==0xfc) fr.Add(new int[]{o,n,s,BitConverter.ToUInt16(b,o+20),b[o+4]}); if(b[o+4]==0xfd&&s-pri>=de&&s-pri<=ate&&s-ult>=cada){ use.Add(new int[]{o,n,s}); ult=s; } o+=n; }
  if(em!=""&&fr.Count>0) use=Escolhe(fr,em); if(use.Count==0) return null; int want=use.Count;
  int p=0; PLAY_GetFreePort(ref p); PLAY_SetStreamOpenMode(p,1); PLAY_OpenStream(p,IntPtr.Zero,0,8*1024*1024); CB cb=On; PLAY_SetDecCallBackEx(p,cb,IntPtr.Zero); PLAY_Play(p,IntPtr.Zero); PLAY_SetPlaySpeed(p,64f);
  DateTime fim=DateTime.Now.AddSeconds(150); for(int i=0;i<want+3;i++){ int[] f=use[Math.Min(i,want-1)]; byte[] x=new byte[f[1]]; Buffer.BlockCopy(b,f[0],x,0,f[1]); while(PLAY_InputData(p,x,(uint)x.Length)==0&&DateTime.Now<fim) Thread.Sleep(10); }
  int old=-1; DateTime mu=DateTime.Now; while(k<want&&DateTime.Now<fim){ if(k!=old){old=k;mu=DateTime.Now;} if((DateTime.Now-mu).TotalSeconds>20)break; Thread.Sleep(40); }
  PLAY_Stop(p); PLAY_CloseStream(p); PLAY_ReleasePort(p); GC.KeepAlive(cb);
  if(fica!=null){ List<int[]> so=new List<int[]>(); for(int i=0;i<want;i++) if(fica[i]) so.Add(use[i]); use=so; }
  int q=Math.Min(use.Count,outp.Count); msg="chaves "+want+" decodificados "+k+" "+dim; if(q==0) return null; int lin=(q+col-1)/col, top=titulo==""?0:22;
  Bitmap m=new Bitmap(col*(W+2),lin*(H+2)+top,PixelFormat.Format24bppRgb); using(Graphics g=Graphics.FromImage(m)) using(Font ft=new Font("Arial",Math.Max(9,W/28),FontStyle.Bold)){ g.Clear(Color.Black); if(top>0) g.DrawString(titulo,ft,Brushes.Yellow,2,1);
   for(int i=0;i<q;i++){ int x=(i%col)*(W+2), y=(i/col)*(H+2)+top; g.DrawImageUnscaled(outp[i],x,y); int s=(use[i][2]-desvio+86400)%86400; string h=(s/3600).ToString("00")+":"+(s/60%60).ToString("00")+":"+(s%60).ToString("00"); g.DrawString(h,ft,Brushes.Black,x+4,y+4); g.DrawString(h,ft,Brushes.Yellow,x+3,y+3); outp[i].Dispose(); } }
  return m; }
 public static string Run(string dll,string davs,string saida,int desvio,int cada,int larg,int col,int de,int ate,string titulos,string corte,string em){ R=Array.ConvertAll(corte.Split(','),int.Parse); W=larg; H=larg*9*R[3]/(16*R[2]); DateTime t0=DateTime.Now;
  if(LoadLibraryEx(dll,IntPtr.Zero,8)==IntPtr.Zero) return "dll erro "+Marshal.GetLastWin32Error(); string[] D0=davs.Split(';'), T0=titulos.Split(';'), E0=em.Split(';'); List<Bitmap> L0=new List<Bitmap>(); string r=""; int alt=0;
  for(int i=0;i<D0.Length;i++){ Bitmap m=null; msg="arquivo nao existe"; if(File.Exists(D0[i])) m=Uma(D0[i],desvio,cada,col,de,ate,i<T0.Length?T0[i]:"",E0[Math.Min(i,E0.Length-1)]); r+=Path.GetFileName(D0[i])+": "+msg+"\n"; if(m!=null){ L0.Add(m); alt+=m.Height; } }
  if(L0.Count==0) return r+"nada para mostrar";
  using(Bitmap t=new Bitmap(L0[0].Width,alt,PixelFormat.Format24bppRgb)) using(Graphics g=Graphics.FromImage(t)){ int y=0; foreach(Bitmap m in L0){ g.DrawImageUnscaled(m,0,y); y+=m.Height; m.Dispose(); }
   ImageCodecInfo jc=null; foreach(ImageCodecInfo c in ImageCodecInfo.GetImageEncoders()) if(c.MimeType=="image/jpeg") jc=c; EncoderParameters ep=new EncoderParameters(1); ep.Param[0]=new EncoderParameter(System.Drawing.Imaging.Encoder.Quality,80L); t.Save(saida,jc,ep); }
  return r+L0.Count+" trechos em "+(int)(DateTime.Now-t0).TotalSeconds+" s"; }
}
"@
"$([Folha]::Run($dll,$Dav,$Saida,$Desvio,$Cada,$L,$Col,$De,$Ate,$Titulo,$Corte,$Em))"
