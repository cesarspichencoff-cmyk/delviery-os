// Resume o CSV mais recente do sentido.ps1 (ou o dado em argv[2]): estado da coleta e, por celula,
// movimento medio, % do tempo com movimento, "novo" medio. Uso: node ver_sentido.js [arquivo] [desde ISO] [ate ISO]
const fs=require('fs'),path=require('path');const dir='C:\\TATA_Visual\\evidencias';
let f=process.argv[2]&&process.argv[2]!=='-'?process.argv[2]:fs.readdirSync(dir).filter(x=>/^sentido_.*\.csv$/.test(x)).sort().pop();
if(!path.isAbsolute(f))f=path.join(dir,f);
const desde=process.argv[3]||'',ate=process.argv[4]||'9999';
const L=fs.readFileSync(f,'utf8').trim().split(/\r?\n/);const meta=fs.existsSync(f+'.meta.txt')?fs.readFileSync(f+'.meta.txt','utf8').trim():'';
console.log('arquivo',f,'| linhas',L.length-1);console.log(meta.slice(0,300));
const est={},c={};
for(const l of L.slice(1)){const[ts,cel,e,n,mm,mx,nv,lum,dv]=l.split(',');if(ts<desde||ts>ate)continue;
  est[e]=(est[e]||0)+1;const o=c[cel]||(c[cel]={n:0,mot:0,ativo:0,novo:0,lum:0,ts0:ts,ts1:ts});
  if(e!=='ok')continue;o.n++;o.mot+=+mm;if(+mx>=2)o.ativo++;o.novo+=+nv;o.lum+=+lum;o.ts1=ts;}
console.log('estados:',JSON.stringify(est));
console.log('celula            janelas  mot_med  %tempo_com_mov  novo_med  lum');
for(const[k,o]of Object.entries(c)){if(!o.n){console.log(k.padEnd(18),'sem dado ok');continue;}
  console.log(k.padEnd(18),String(o.n).padStart(7),(o.mot/o.n).toFixed(2).padStart(8),(100*o.ativo/o.n).toFixed(0).padStart(15),(o.novo/o.n).toFixed(1).padStart(9),Math.round(o.lum/o.n).toString().padStart(5));}
