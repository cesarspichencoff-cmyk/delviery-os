// Analise do teste da porta: para cada marca (hora anotada no celular + rotulo), mostra segundo a segundo
// o recorte da porta: luminancia, movimento, n de zonas mexendo e n de zonas "diferentes do fundo".
// Uso: node analisar_teste.js <teste_porta_*.csv> "10:31:00=sem_japona" "10:35:10=com_japona" ... [--antes=20] [--depois=90]
const fs=require('fs');const a=process.argv.slice(2);const arq=a[0];
const op=(k,d)=>{const m=a.find(x=>x.startsWith('--'+k+'='));return m?+m.split('=')[1]:d};const ANT=op('antes',20),DEP=op('depois',90);
const marcas=a.slice(1).filter(x=>x.includes('=')&&!x.startsWith('--')).map(x=>{const[h,r]=x.split('=');return{h,r}});
const L=fs.readFileSync(arq,'utf8').split(/\r?\n/);const H=L[0].split(',');const ix=n=>H.indexOf(n);
const rows=L.slice(1).map(l=>l.split(',')).filter(f=>f[1]==='T_porta');const dia=rows.length?rows[0][0].slice(0,10):'';
const seg=ts=>{const[h,m,s]=ts.slice(11,19).split(':').map(Number);return h*3600+m*60+s};
const porSeg={};for(const f of rows)porSeg[seg(f[0])]=f;
const zmot=f=>(f[ix('zonas_mot')]||'').split('|').map(Number),znov=f=>(f[ix('zonas_novo')]||'').split('|').map(Number);
const resumo=[];
for(const m of marcas){const[h,mi,s]=m.h.split(':').map(Number);const t0=h*3600+mi*60+(s||0);
  console.log(`\n=== ${m.h} ${m.r}  (t=0 na hora anotada; zonas 7x13, linha 0 = topo)`);
  console.log('   t | estado | lum | mot | zonas_mexendo | zonas_diferentes_do_fundo');
  let maxNov=0,segNov=0,soma=Array(91).fill(0),n=0;
  for(let t=t0-ANT;t<=t0+DEP;t++){const f=porSeg[t];if(!f){continue}
    if(f[2]!=='ok'){console.log(`${String(t-t0).padStart(4)} | ${f[2]}`);continue}
    const zm=zmot(f),zn=znov(f);const nm=zm.filter(v=>v>=5).length,nn=zn.filter(v=>v>=30).length;
    if(t>=t0){maxNov=Math.max(maxNov,nn);if(nn>=10)segNov++;zn.forEach((v,i)=>soma[i]+=v>=30?1:0);n++}
    if((t-t0)%2===0||nm||nn>=10)console.log(`${String(t-t0).padStart(4)} | ok     | ${String(f[ix('lum')]).padStart(3)} | ${String(Math.round(+f[ix('mot_med')])).padStart(3)} | ${String(nm).padStart(3)} | ${String(nn).padStart(3)}`);}
  console.log('mapa: segundos com a zona diferente do fundo (depois de t=0)');for(let r=0;r<13;r++)console.log('  '+soma.slice(r*7,r*7+7).map(v=>String(v).padStart(4)).join(''));
  resumo.push(`${m.h} ${m.r.padEnd(14)} max zonas diferentes ${String(maxNov).padStart(3)} | segundos com >=10 zonas diferentes ${String(segNov).padStart(3)}`);}
console.log(`\n=== resumo (${dia})`);resumo.forEach(x=>console.log(x));
