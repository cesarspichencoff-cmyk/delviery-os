// Procura no errorLog (copia) sinais de ampliacao/troca de stream e os cruza com as quedas do DVR-B.
// Uso: node ampliacoes.js [data YYYY-MM-DD] [desde HH:MM] [ate HH:MM]
const fs=require('fs');const dia=process.argv[2]||'2026-12-20',de=process.argv[3]||'00:00',ate=process.argv[4]||'23:59';
const b=fs.readFileSync('C:\\TATA_Visual\\evidencias\\errorLog_copia.txt');
const t=(b[0]===0xFF&&b[1]===0xFE)?b.toString('utf16le'):b.toString('utf8');
const L=t.split(/\r?\n/);const out=[];let cur='';
const kw=/stream|Stream|Maximi|maximi|Fullscreen|FullScreen|Expand|Zoom|zoom|SingleView|OneScreen|Resolution|StartVisualizationSync|disconnect by|StopVisualizationSync threw|Connected to device/;
const contador={};
for(const l of L){const m=l.match(/^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d)/);if(m)cur=m[1]+' '+m[2];
  if(!cur.startsWith(dia))continue;const hm=cur.slice(11,16);if(hm<de||hm>ate)continue;
  if(!kw.test(l))continue;const msg=l.replace(/^\S+ \S+ /,'').slice(0,170);
  const chave=msg.replace(/\d+/g,'#').slice(0,60);contador[chave]=(contador[chave]||0)+1;
  if(/StopVisualizationSync threw/.test(l)&&contador[chave]>1)continue; out.push(cur.slice(11)+' '+msg);}
console.log(out.slice(-80).join('\n'));console.log('--- tipos de linha (contagem):');
for(const[k,v]of Object.entries(contador).sort((a,b)=>b[1]-a[1]).slice(0,25))console.log(String(v).padStart(5),k);
