// Eventos da peixaria a partir do sensor (so numeros): a japona e obrigatoria para entrar, entao
// "japona saiu do lugar" ~ alguem entrou; "japona voltou" ~ saiu. Duracao = tempo com a japona fora.
// Uso: node eventos_japona.js <csv> [--calibrar] [--lumMin=N --lumMax=N --azulMin=N --foraMin=N] [--confirma=3] [--motMax=4]
// Classe por janela de 5 s: no_lugar (lumMin..lumMax e azul>=azulMin) | fora (lum>=foraMin) | indefinido (nao decide).
// Calibracao de 21/12 12:44 (1 rotulo de cada, PROVISORIA): no lugar ~ lum 65 azul +21; fora ~ lum 115; lum 44 azul +9 = indefinido.
//  --calibrar: serie e histograma do recorte, para escolher os limites (fazer com a japona no lugar e fora)
const fs=require('fs');const a=process.argv.slice(2);const arq=a.find(x=>!x.startsWith('--'));
const op=k=>{const m=a.find(x=>x.startsWith('--'+k+'='));return m?+m.split('=')[1]:undefined};
const L=fs.readFileSync(arq,'utf8').split(/\r?\n/);const H=L[0].split(',');const ix=n=>H.indexOf(n);
const rows=L.slice(1).map(l=>l.split(',')).filter(f=>f[1]==='B16_japona');
const porta={};L.slice(1).forEach(l=>{const f=l.split(',');if(f[1]==='B16_porta'&&f[2]==='ok')porta[f[0]]=+f[ix('mot_max')]});
if(a.includes('--calibrar')){const h={};
  for(const f of rows){if(f[2]!=='ok'){console.log(f[0],f[2]);continue}
    const lum=+f[ix('lum')],dv=+f[ix('desv')],az=+f[ix('azul')],mot=+f[ix('mot_med')];
    console.log(`${f[0]} lum ${String(lum).padStart(3)} desv ${String(dv).padStart(5)} azul ${String(az).padStart(6)} mot ${String(mot).padStart(5)} porta_motmax ${porta[f[0]]??''}`);
    const b=Math.floor(lum/10)*10;h[b]=(h[b]||0)+1;}
  console.log('--- histograma de lum (faixa: janelas de 5 s)');for(const k of Object.keys(h).map(Number).sort((x,y)=>x-y))console.log(String(k).padStart(4),'#'.repeat(Math.min(80,h[k])),h[k]);
  process.exit(0);}
const lumMin=op('lumMin')??0,lumMax=op('lumMax'),azulMin=op('azulMin')??-999,foraMin=op('foraMin')??999,K=op('confirma')??3,motMax=op('motMax')??4;
if(lumMax===undefined){console.error('falta --lumMax (rode --calibrar antes)');process.exit(1)}
let est=null,cand=null,n=0,desde=null,evs=[],buraco=0;
for(const f of rows){
  if(f[2]!=='ok'){buraco++;cand=null;n=0;continue}           // sem tela: nao inventa estado
  const lum=+f[ix('lum')],az=+f[ix('azul')],mot=+f[ix('mot_med')];
  if(mot>motMax){continue}                                     // alguem na frente / porta mexendo: nao decide
  const s=(lum>=lumMin&&lum<=lumMax&&az>=azulMin)?'no_lugar':(lum>=foraMin?'fora':null);
  if(s===null){continue}                                       // indefinido: nao muda estado
  if(s===est){cand=null;n=0;continue}
  if(s!==cand){cand=s;n=1;desde=f[0]}else n++;
  if(n>=K){ if(est!==null)evs.push({ts:desde,de:est,para:s}); est=s;cand=null;n=0;}
}
console.log(`estado atual: ${est}; janelas sem tela: ${buraco}; limites lum ${lumMin}-${lumMax} azul>=${azulMin} fora>=${foraMin}`);
let saiu=null;
for(const e of evs){
  if(e.para==='fora'){saiu=e.ts;console.log(`${e.ts}  japona SAIU do lugar (entrada provavel)`)}
  else{const d=saiu?Math.round((new Date(e.ts)-new Date(saiu))/60000):null;
    console.log(`${e.ts}  japona VOLTOU${d!==null?`  -> ${d} min fora`:''}${d>=20?'  [longo: exposicao ao frio]':''}`);saiu=null}
}
if(saiu)console.log(`japona fora desde ${saiu} (agora)`);
