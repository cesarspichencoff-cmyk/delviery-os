// Mapa de zonas de uma celula do sentido.ps1: soma, por zona, os segundos com movimento (>=5% dos pontos).
// Onde as pessoas passam aparece como zona quente. Uso: node mapa_zonas.js <csv> <celula> [desde ISO] [ate ISO]
const fs=require('fs');const[arq,cel,desde='0',ate='9']=process.argv.slice(2);
const L=fs.readFileSync(arq,'utf8').split(/\r?\n/);const h=L[0].split(',');const iz=h.indexOf('zonas_ativas'),im=h.indexOf('zonas_mot');
let soma=null,n=0,seg=0;
for(const l of L.slice(1)){const f=l.split(',');if(f[1]!==cel||f[2]!=='ok'||f[0]<desde||f[0]>ate||!f[iz])continue;
  const a=f[iz].split('|').map(Number);if(!soma)soma=a.map(()=>0);a.forEach((v,i)=>soma[i]+=v);n++;seg+=+f[3];}
if(!soma){console.log('sem dados de zonas para',cel);process.exit(0);}
const nz=soma.length,meta=fs.existsSync(arq+'.meta.txt')?'':'';const zc=+(process.argv[6]||6),zr=nz/zc;
console.log(`${cel}: ${n} janelas, ${seg} s medidos. Segundos com movimento por zona (linha 0 = topo da imagem):`);
for(let r=0;r<zr;r++)console.log(String(r).padStart(2)+' | '+soma.slice(r*zc,(r+1)*zc).map(v=>String(v).padStart(6)).join(''));
