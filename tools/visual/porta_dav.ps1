# Sensor da porta da peixaria (camera 16 do DVR B): a porta fica na ESQUERDA, ao lado da japona. Aberta, aparece um risco escuro em pe entre a folha e o batente.
# Mede a fresta em cada quadro-chave (1 a cada ~2 s) do .dav, sem gerar imagem: o brilho medio de faixas em pe. Porta que se mexe = a faixa muda de um quadro para o outro.
# Uso: porta_dav.ps1 -Dav 'x.dav;y.dav' [-Desvio 208] [-Limite 20] [-Tudo]     saida por linha: arquivo;hora real;faixas...,parede;mudanca;MEXEU
# -Fresta e -Parede = 'x0,x1,y0,y1' em milesimos da imagem.
param([string]$Dav='',[int]$Desvio=0,[int]$Limite=20,[string]$Fresta='262,286,270,600',[string]$Parede='225,250,260,600',[switch]$Tudo)
$dll='C:\Program Files\Intelbras\SIMNext\SIM Next\dhplay.dll'; $env:PATH=(Split-Path $dll)+';'+$env:PATH; [Environment]::CurrentDirectory=Split-Path $dll
[Diagnostics.Process]::GetCurrentProcess().PriorityClass='BelowNormal'
Add-Type -TypeDefinition @"
using System; using System.IO; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Threading; using System.Text;
public static class Porta {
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
 static List<int[]> med=new List<int[]>(); static int k=0; static int[] F,P; static int N;
 static int Media(IntPtr b,int w,int x,int y0,int y1){ int a=0,c=0; for(int y=y0;y<y1;y+=3){ a+=Marshal.ReadByte(b,y*w+x); c++; } return c==0?0:a/c; }
 // cor da parede (x10): 10-19 no infravermelho, 45-90 com as duas lampadas, 120-155 so com a da frente; fora dessas faixas a lampada esta trocando naquele instante (medido em 22 e 23/12). Diz qual luz esta valendo.
 static int Cor(IntPtr b,int w,int h){ int a=0,c=0; for(int pl=0;pl<2;pl++){ int o=w*h+pl*(w/2)*(h/2); for(int y=h*P[2]/2000;y<h*P[3]/2000;y+=4) for(int x=w*P[0]/2000;x<w*P[1]/2000;x+=2){ a+=Math.Abs(Marshal.ReadByte(b,o+y*(w/2)+x)-128); c++; } } return c==0?0:10*a/c; }
 static void On(int port, IntPtr buf, int size, IntPtr info, IntPtr user, int r){ try { FI f=(FI)Marshal.PtrToStructure(info,typeof(FI)); if(f.w<320||f.h<180||size<f.w*f.h*3/2) return; k++;
   int[] v=new int[N+2]; v[N+1]=Cor(buf,f.w,f.h); for(int i=0;i<=N;i++){ int x0=i<N?f.w*(F[0]+4*i)/1000:f.w*P[0]/1000, x1=i<N?f.w*(F[0]+4*i+4)/1000:f.w*P[1]/1000, a=0,c=0; int[] q=i<N?F:P; for(int x=x0;x<x1;x+=2){ a+=Media(buf,f.w,x,f.h*q[2]/1000,f.h*q[3]/1000); c++; } v[i]=a/Math.Max(1,c); } med.Add(v); } catch(Exception e){ Console.WriteLine("cb "+e.Message); } }
 // Decide se a porta mexeu, comparando cada faixa com ela mesma nos ultimos 5 min de porta fechada: a luz e o ponto em que a porta para mudam ao longo do dia, limite fixo erra.
 // Uma referencia para cada luz (duas lampadas, so a da frente, infravermelho): elas acendem e apagam com quem passa, e a entrada costuma ser logo depois de acender ou apagar.
 // E = fresta escura (quem entra) | F = folha toda aberta no corredor (quem sai) | S = folha um pouco para fora (saida, ou a porta balancando depois da entrada) | M = mexeu | L = luz mudando, nao decide | vazio = porta fechada.
 static List<double>[][] Bs=new List<double>[3][]; static List<double[]>[] Ini=new List<double[]>[3]; static List<double[]>[] Fo={new List<double[]>(),new List<double[]>(),new List<double[]>()}; static int[] dif=new int[3]; static int uL=-99,uS=-1,parada=0; static List<int[]> Fila=new List<int[]>(); // parada = quadros seguidos de porta fechada | Fila = quadros do bloco ainda por decidir
 static double Med(List<double> a){ double[] b=a.ToArray(); Array.Sort(b); return b[b.Length/2]; }
 static double[] Raz(int[] v){ double p=Math.Max(1,v[6]); return new double[]{v[1]/p,v[2]/p,v[3]/p,v[4]/p,v[6]}; }
 static int Luz(int[] v){ return v.Length<8?0:v[7]<30?1:v[7]>=95?2:0; }
 static bool Trocando(int[] v){ if(v.Length<8) return false; int c=v[7]; return (c>=20&&c<40)||(c>=95&&c<120)||c>=160; }
 static bool Igual(double[] a,double[] b){ return Math.Abs(a[0]-b[0])<0.03&&Math.Abs(a[1]-b[1])<0.03&&Math.Abs(a[4]/b[4]-1)<0.05; }
 static void Troca(int st,List<double[]> l){ Bs[st]=new List<double>[5]; for(int i=0;i<5;i++){ Bs[st][i]=new List<double>(); foreach(double[] x in l) Bs[st][i].Add(x[i]); } }
 // Primeira referencia de uma luz: 8 quadros iguais (porta parada). Passe aqui TODOS os quadros do bloco antes de decidir o primeiro: a luz pode mudar bem na hora em que alguem abre a porta.
 public static void Nasce(int[] v){ Fila.Add(v); int st=Luz(v); if(Bs[st]!=null) return; if(Ini[st]==null) Ini[st]=new List<double[]>(); List<double[]> l=Ini[st]; double[] q=Raz(v); if(v[6]<60||(l.Count>0&&!Igual(l[0],q))) l.Clear(); if(v[6]>=60) l.Add(q); if(l.Count>=8) Troca(st,l); }
 static string Letra(double[] q,List<double>[] B){ if(q[4]<60) return "L"; double[] k=new double[5]; for(int i=0;i<5;i++) k[i]=q[i]/Med(B[i]); double mi=Math.Min(k[1],Math.Min(k[2],k[3])), cl=Math.Abs(k[4]-1);
    if(k[0]>=1.10&&mi<0.75&&cl<=0.25) return "F"; if(cl>0.12||mi>1.10) return "L"; if(k[0]>=1.10&&mi<0.85) return "F"; if(k[0]>=1.22||(k[0]>=1.18&&k[1]>=1.09)) return "S"; if(Math.Min(k[0],k[1])<=0.62) return "E"; return k[0]<0.72||mi<0.80?"M":""; }
 // A luz trocou com a porta fechada e os 3 quadros seguintes sao iguais: ninguem mexeu nela. Se a referencia guardada dessa luz disser outra coisa, foi ela que envelheceu: aprende de novo.
 // Sem isto, em 23/12 das 12:11 as 13:45, cada vez que a lampada do fundo apagava virava "porta aberta" (8 registros falsos e 2 com o comeco falso).
 static void Confere(int st,double[] q){ if(Fila.Count<2) return; List<double[]> l=new List<double[]>(); l.Add(q); bool erra=Letra(q,Bs[st])!=""; for(int i=0;i<2;i++){ double[] x=Raz(Fila[i]); if(Luz(Fila[i])!=st||x[4]<60||!Igual(q,x)) return; if(Letra(x,Bs[st])!="") erra=true; l.Add(x); } if(q[4]>=60&&erra) Troca(st,l); }
 public static string Olha(int[] v,int seg){ if(Fila.Count>0) Fila.RemoveAt(0); double[] q=Raz(v); int st=Luz(v); if(st!=uS){ if(uS>=0){ uL=seg; if(parada>=2&&Bs[st]!=null) Confere(st,q); } uS=st; } if(Bs[st]==null) return ""; List<double>[] B=Bs[st];
  string m=Letra(q,B); if((m=="S"||m=="M")&&Trocando(v)) m="L"; // lampada trocando agora: so vale sinal forte
  if(m=="L") uL=seg; if(m=="M"&&seg-uL>=0&&seg-uL<=12) m="L"; if(m=="") parada++; else if(m!="L") parada=0;
  if(m==""){ for(int i=0;i<5;i++){ B[i].Add(q[i]); if(B[i].Count>150) B[i].RemoveAt(0); } Fo[st].Clear(); return m; }
  // Ponto novo de descanso da porta: conta por luz e aguenta ate 3 quadros diferentes no meio (gente passando). Antes, cada lampada que trocava zerava a conta: em 30/12 as 19:58 a porta ficou encostada e o vigia passou horas sem anotar nenhuma passagem.
  List<double[]> fo=Fo[st]; if(q[4]>=60){ if(fo.Count==0||Igual(fo[0],q)){ fo.Add(q); dif[st]=0; } else if(++dif[st]>3){ fo.Clear(); fo.Add(q); dif[st]=0; } } if(fo.Count>=(m=="E"||m=="F"?90:30)){ Troca(st,fo); fo.Clear(); } return m; } // 1 min parada num ponto novo: e o novo normal. Fresta ou folha aberta precisa de 3 min
 public static string Run(string dll,string davs,int desvio,int lim,string fr,string pa,bool tudo){ F=Array.ConvertAll(fr.Split(','),int.Parse); P=Array.ConvertAll(pa.Split(','),int.Parse); N=(F[1]-F[0])/4; if(LoadLibraryEx(dll,IntPtr.Zero,8)==IntPtr.Zero) return "dll erro "+Marshal.GetLastWin32Error(); StringBuilder o=new StringBuilder();
  foreach(string dav in davs.Split(';')){ string n0=Path.GetFileNameWithoutExtension(dav); if(!File.Exists(dav)){ o.AppendLine(n0+";nao existe"); continue; } med=new List<int[]>(); k=0; byte[] b=File.ReadAllBytes(dav); List<int[]> use=new List<int[]>(); int q=0;
   while(q+24<b.Length){ if(!(b[q]==68&&b[q+1]==72&&b[q+2]==65&&b[q+3]==86)){q++;continue;} int n=BitConverter.ToInt32(b,q+12); if(n<32||q+n>b.Length){q++;continue;} if(b[q+4]==0xfd){ int t=BitConverter.ToInt32(b,q+16); use.Add(new int[]{q,n,((t>>12)&31)*3600+((t>>6)&63)*60+(t&63)}); } q+=n; }
   int want=use.Count; if(want==0){ o.AppendLine(n0+";sem quadro-chave"); continue; }
   int p=0; PLAY_GetFreePort(ref p); PLAY_SetStreamOpenMode(p,1); PLAY_OpenStream(p,IntPtr.Zero,0,8*1024*1024); CB cb=On; PLAY_SetDecCallBackEx(p,cb,IntPtr.Zero); PLAY_Play(p,IntPtr.Zero); PLAY_SetPlaySpeed(p,64f);
   DateTime fim=DateTime.Now.AddSeconds(60+want); for(int i=0;i<want+3;i++){ int[] f=use[Math.Min(i,want-1)]; byte[] x=new byte[f[1]]; Buffer.BlockCopy(b,f[0],x,0,f[1]); while(PLAY_InputData(p,x,(uint)x.Length)==0&&DateTime.Now<fim) Thread.Sleep(5); }
   int old=-1; DateTime mu=DateTime.Now; while(k<want&&DateTime.Now<fim){ if(k!=old){old=k;mu=DateTime.Now;} if((DateTime.Now-mu).TotalSeconds>20)break; /* com o PC cheio 6 s eram pouco: perdia quadros calado */ Thread.Sleep(20); }
   PLAY_Stop(p); PLAY_CloseStream(p); PLAY_ReleasePort(p); GC.KeepAlive(cb); int m=Math.Min(want,med.Count), ab=0;
   int[] ant=null; for(int i=0;i<m;i++){ int s=(use[i][2]-desvio+86400)%86400; int[] v=med[i]; int mud=0; if(ant!=null) for(int j=0;j<N;j++) mud=Math.Max(mud,Math.Abs(v[j]-ant[j])); bool a=mud>=lim; if(a) ab++; ant=v;
    if(a||tudo) o.AppendLine(n0+";"+(s/3600).ToString("00")+":"+(s/60%60).ToString("00")+":"+(s%60).ToString("00")+";"+string.Join(",",Array.ConvertAll(v,z=>z.ToString()))+";"+mud+";"+(a?"MEXEU":"")); }
   o.AppendLine(n0+";quadros "+m+" de "+want+";mexeu "+ab); }
  return o.ToString().TrimEnd(); }
}
"@
if($Dav){ [Porta]::Run($dll,$Dav,$Desvio,$Limite,$Fresta,$Parede,[bool]$Tudo) }   # sem -Dav: so carrega o medidor, para outro script usar no mesmo processo
