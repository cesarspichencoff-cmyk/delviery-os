# Le um trecho de gravacao .dav (DHAV/H.265) exportado pelo SIM Next e gera folhas JPEG com os quadros.
# Usa o decodificador que ja vem com o SIM Next (dhplay.dll), sem janela, sem tela, sem rede e sem tocar no DVR.
# Uso: quadros_dav.ps1 -Dav arquivo.dav -Ini 06:30:18 -Seg 12 -Fps 3 -Saida C:\TATA_Visual\tmp\e2
# -Ini no relogio do DVR. Saida: <Saida>_00.jpg ... (3x3 quadros de 640x360, em ordem).
param([Parameter(Mandatory)][string]$Dav,[Parameter(Mandatory)][string]$Ini,[int]$Seg=12,[int]$Fps=3,[Parameter(Mandatory)][string]$Saida)
$dll='C:\Program Files\Intelbras\SIMNext\SIM Next\dhplay.dll'
$env:PATH=(Split-Path $dll)+';'+$env:PATH; [Environment]::CurrentDirectory=Split-Path $dll
[Diagnostics.Process]::GetCurrentProcess().PriorityClass='BelowNormal'
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System; using System.IO; using System.Collections.Generic; using System.Drawing; using System.Drawing.Imaging; using System.Runtime.InteropServices; using System.Threading;
public static class Dav {
 [StructLayout(LayoutKind.Sequential)] public struct FI { public int w,h,stamp,type,rate; }
 [UnmanagedFunctionPointer(CallingConvention.StdCall)] public delegate void CB(int port, IntPtr buf, int size, IntPtr info, IntPtr user, int r);
 const string D="dhplay.dll"; const CallingConvention S=CallingConvention.StdCall;
 [DllImport("kernel32",CharSet=CharSet.Unicode,SetLastError=true)] static extern IntPtr LoadLibraryEx(string f,IntPtr h,uint fl);
 [DllImport(D,CallingConvention=S)] static extern int PLAY_GetFreePort(ref int p);
 [DllImport(D,CallingConvention=S)] static extern int PLAY_SetStreamOpenMode(int p,uint m);
 [DllImport(D,CallingConvention=S)] static extern int PLAY_OpenStream(int p,IntPtr h,uint n,uint pool);
 [DllImport(D,CallingConvention=S)] static extern int PLAY_SetDecCallBackEx(int p,CB cb,IntPtr u);
 [DllImport(D,CallingConvention=S)] static extern int PLAY_Play(int p,IntPtr w);
 [DllImport(D,CallingConvention=S)] static extern int PLAY_SetPlaySpeed(int p,float v);
 [DllImport(D,CallingConvention=S)] static extern int PLAY_InputData(int p,byte[] b,uint n);
 [DllImport(D,CallingConvention=S)] static extern int PLAY_Stop(int p);
 [DllImport(D,CallingConvention=S)] static extern int PLAY_CloseStream(int p);
 [DllImport(D,CallingConvention=S)] static extern int PLAY_ReleasePort(int p);
 [DllImport(D,CallingConvention=S)] static extern uint PLAY_GetLastError(int p);
 static List<bool> keep=new List<bool>(); static List<Bitmap> outp=new List<Bitmap>(); static int k=0; static string dim="";
 static void On(int port, IntPtr buf, int size, IntPtr info, IntPtr user, int r){
  try { FI f=(FI)Marshal.PtrToStructure(info,typeof(FI)); if(f.w<320||f.h<180||size<f.w*f.h*3/2) return;
   int i=k++; dim=f.w+"x"+f.h+" tipo "+f.type; if(i>=keep.Count||!keep[i]) return;
   byte[] y=new byte[size]; Marshal.Copy(buf,y,0,size); outp.Add(Conv(y,f.w,f.h)); } catch(Exception e){ Console.WriteLine("cb "+e.Message); } }
 static byte C(int v){ return (byte)(v<0?0:v>255?255:v); }
 static Bitmap Conv(byte[] b,int w,int h){ int W=640,H=360; byte[] o=new byte[W*H*3]; int us=w*h, vs=us+w*h/4, n=Math.Max(1,w/W);
  for(int y=0;y<H;y++)for(int x=0;x<W;x++){ int sx=x*w/W, sy=y*h/H, a=0,c=0; for(int j=0;j<n&&sy+j<h;j++)for(int i=0;i<n&&sx+i<w;i++){a+=b[(sy+j)*w+sx+i];c++;}
   int Y=a/c, q=(sy/2)*(w/2)+sx/2, U=b[us+q]-128, V=b[vs+q]-128, d=(y*W+x)*3; int L=298*(Y-16);
   o[d]=C((L+516*U+128)>>8); o[d+1]=C((L-100*U-208*V+128)>>8); o[d+2]=C((L+409*V+128)>>8); }
  Bitmap m=new Bitmap(W,H,PixelFormat.Format24bppRgb); BitmapData l=m.LockBits(new Rectangle(0,0,W,H),ImageLockMode.WriteOnly,m.PixelFormat);
  for(int y=0;y<H;y++) Marshal.Copy(o,y*W*3,new IntPtr(l.Scan0.ToInt64()+(long)y*l.Stride),W*3); m.UnlockBits(l); return m; }
 public static string Run(string dll,string dav,int ini,int seg,int fps,string saida){
  if(LoadLibraryEx(dll,IntPtr.Zero,8)==IntPtr.Zero) return "dll erro "+Marshal.GetLastWin32Error();
  byte[] b=File.ReadAllBytes(dav); List<int[]> fr=new List<int[]>(); int o=0;
  while(o+24<b.Length){ if(!(b[o]==68&&b[o+1]==72&&b[o+2]==65&&b[o+3]==86)){o++;continue;} int L=BitConverter.ToInt32(b,o+12); if(L<32||o+L>b.Length){o++;continue;}
   int t=BitConverter.ToInt32(b,o+16); int s=((t>>12)&31)*3600+((t>>6)&63)*60+(t&63); fr.Add(new int[]{o,L,b[o+4],s}); o+=L; }
  int a=-1; for(int i=0;i<fr.Count;i++){ if(fr[i][2]==0xfd&&(fr[i][3]<=ini||a<0)) a=i; } if(a<0) return "sem quadro I";
  List<int[]> use=new List<int[]>(); Dictionary<int,int> per=new Dictionary<int,int>();
  for(int i=a;i<fr.Count&&fr[i][3]<=ini+seg+2;i++){ if(fr[i][2]!=0xfd&&fr[i][2]!=0xfc) continue; use.Add(fr[i]); int v; per.TryGetValue(fr[i][3],out v); per[fr[i][3]]=v+1; }
  Dictionary<int,int> idx=new Dictionary<int,int>(); int want=0;
  foreach(int[] f in use){ int v; idx.TryGetValue(f[3],out v); idx[f[3]]=v+1; int n=per[f[3]]; bool q=f[3]>=ini&&f[3]<ini+seg&&(n<=fps||(v*fps/n)!=((v-1)*fps/n)||v==0); keep.Add(q); if(q)want++; }
  int p=0; PLAY_GetFreePort(ref p); PLAY_SetStreamOpenMode(p,1); if(PLAY_OpenStream(p,IntPtr.Zero,0,8*1024*1024)==0) return "open "+PLAY_GetLastError(p);
  CB cb=On; PLAY_SetDecCallBackEx(p,cb,IntPtr.Zero); if(PLAY_Play(p,IntPtr.Zero)==0) return "play "+PLAY_GetLastError(p); PLAY_SetPlaySpeed(p,64f);
  DateTime fim=DateTime.Now.AddSeconds(100);
  foreach(int[] f in use){ byte[] x=new byte[f[1]]; Buffer.BlockCopy(b,f[0],x,0,f[1]); while(PLAY_InputData(p,x,(uint)x.Length)==0&&DateTime.Now<fim) Thread.Sleep(15); }
  int old=-1; DateTime mu=DateTime.Now; while(outp.Count<want&&DateTime.Now<fim){ if(k!=old){old=k;mu=DateTime.Now;} if((DateTime.Now-mu).TotalSeconds>20)break; Thread.Sleep(60); }
  PLAY_Stop(p); PLAY_CloseStream(p); PLAY_ReleasePort(p); GC.KeepAlive(cb);
  ImageCodecInfo jc=null; foreach(ImageCodecInfo c in ImageCodecInfo.GetImageEncoders()) if(c.MimeType=="image/jpeg") jc=c; EncoderParameters ep=new EncoderParameters(1); ep.Param[0]=new EncoderParameter(System.Drawing.Imaging.Encoder.Quality,82L);
  int fo=0; for(int i=0;i<outp.Count;i+=9){ using(Bitmap m=new Bitmap(1920,1080,PixelFormat.Format24bppRgb)) using(Graphics g=Graphics.FromImage(m)){ for(int j=0;j<9&&i+j<outp.Count;j++) g.DrawImageUnscaled(outp[i+j],(j%3)*640,(j/3)*360); m.Save(saida+"_"+(fo++).ToString("00")+".jpg",jc,ep); } }
  return "fed "+use.Count+" decod "+k+" quis "+want+" saiu "+outp.Count+" "+dim+" folhas "+fo; }
}
"@
$t=[TimeSpan]::Parse($Ini); "$(Get-Date -Format s) quadros_dav $(Split-Path $Dav -Leaf) $Ini +$Seg s: $([Dav]::Run($dll,$Dav,[int]$t.TotalSeconds,$Seg,$Fps,$Saida))" | Tee-Object C:\TATA_Visual\evidencias\mudancas.log -Append
