// Serie compacta da peixaria (so numeros): por janela de 5 s, japona (lum, azul, mot) e porta (mot_med, mot_max, lum).
// Uso: node serie_peixaria.js <csv> [desde HH:MM]
const fs=require('fs');const[arq,de='00:00']=process.argv.slice(2);
const L=fs.readFileSync(arq,'utf8').split(/\r?\n/);const H=L[0].split(',');const ix=n=>H.indexOf(n);const t={};
for(const l of L.slice(1)){const f=l.split(',');if(!/^B16_(japona|porta)$/.test(f[1]))continue;const k=f[0];t[k]=t[k]||{};t[k][f[1]]=f;}
console.log('hora     | japona lum azul mot | porta mot_med mot_max lum');
for(const k of Object.keys(t).sort()){if(k.slice(11,16)<de)continue;const j=t[k].B16_japona,p=t[k].B16_porta;
  const fj=j&&j[2]==='ok'?`${j[ix('lum')].padStart(3)} ${String(Math.round(+j[ix('azul')])).padStart(4)} ${String(Math.round(+j[ix('mot_med')])).padStart(3)}`:(j?j[2]:'-');
  const fp=p&&p[2]==='ok'?`${String(Math.round(+p[ix('mot_med')])).padStart(3)} ${String(Math.round(+p[ix('mot_max')])).padStart(3)} ${p[ix('lum')].padStart(3)}`:(p?p[2]:'-');
  console.log(`${k.slice(11)} | ${fj} | ${fp}`);}
