# Win+Ctrl+Shift+B: atalho do Windows que reinicia o driver de video (tela pisca 1-2 s). Nao fecha programas nem altera configuracao.
Add-Type @"
using System; using System.Runtime.InteropServices; using System.Threading;
public class K { [DllImport("user32.dll")] static extern void keybd_event(byte k,byte s,uint f,UIntPtr e);
 public static void Go(){ byte[] m={0x5B,0x11,0x10,0x42}; foreach(var k in m){ keybd_event(k,0,0,UIntPtr.Zero); Thread.Sleep(40); } Array.Reverse(m); foreach(var k in m){ keybd_event(k,0,2,UIntPtr.Zero); Thread.Sleep(40); } } }
"@
[K]::Go(); "$(Get-Date -Format s) reiniciar_video: Win+Ctrl+Shift+B enviado (mosaico cinza com streams conectados)" | Tee-Object C:\TATA_Visual\evidencias\mudancas.log -Append
