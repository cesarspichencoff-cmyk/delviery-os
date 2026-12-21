// Agrupa janelas com a porta mexendo (porta mot_max >= LIM) em "episodios" e mostra a japona antes/durante/depois.
// Uso: node aberturas_porta.js <csv> [LIM=25] [GAP_janelas=2]
const fs=require('fs');const[arq,LIMs='25',GAPs='2']=process.argv.slice(2);const LIM=+LIMs,GAP=+GAPs;
const L=fs.readFileSync(arq,'utf8').split(/\r?\n/);const H=L[0].split(',');const ix=n=>H.indexOf(n);const t={};
for(const l of L.slice(1)){const f=l.split(',');if(!/^B16_(japona|porta)$/.test(f[1])||f[2]!=='ok')continue;(t[f[0]]=t[f[0]]||{})[f[1]]=f;}
const ks=Object.keys(t).sort().filter(k=>t[k].B16_japona&&t[k].B16_porta);
const J=k=>Math.round(+t[k].B16_japona[ix('lum')]),A=k=>Math.round(+t[k].B16_japona[ix('azul')]),P=k=>Math.round(+t[k].B16_porta[ix('mot_max')]);
const cls=k=>{const l=J(k),a=A(k);return (l>=50&&l<=90&&a>=14)?'L':(l>=95?'F':'?')};
let eps=[],cur=null;
ks.forEach((k,i)=>{if(P(k)>=LIM){if(cur&&i-cur.fim<=GAP+1)cur.fim=i;else{cur={ini:i,fim:i};eps.push(cur)}}});
console.log(`janelas ${ks.length} (${ks[0]} .. ${ks[ks.length-1]}), episodios de porta: ${eps.length}`);
const resumo={};
for(const e of eps){const a=Math.max(0,e.ini-3),b=Math.min(ks.length-1,e.fim+6);
  const antes=ks.slice(a,e.ini).map(cls).join(''),dur=ks.slice(e.ini,e.fim+1).map(cls).join(''),dep=ks.slice(e.fim+1,b+1).map(cls).join('');
  const lums=ks.slice(e.fim+1,b+1).map(J).join(' ');
  const chave=`${antes.slice(-1)}>${dep.slice(-1)}`;resumo[chave]=(resumo[chave]||0)+1;
  console.log(`${ks[e.ini].slice(11)} dur ${(e.fim-e.ini+1)*5}s | antes ${antes} | durante ${dur} | depois ${dep} | lum depois ${lums}`);}
console.log('--- antes>depois (L=japona no lugar, F=fora, ?=indefinido):',JSON.stringify(resumo));
