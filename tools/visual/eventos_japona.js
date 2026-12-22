// Eventos da peixaria a partir do sensor (so numeros): a japona e obrigatoria para entrar, entao
// "japona saiu do lugar" ~ alguem entrou; "japona voltou" ~ saiu. Duracao = tempo com a japona fora.
// Uso: node eventos_japona.js <csv> [--calibrar] [--lumMin=N --lumMax=N --azulMin=N --foraMin=N] [--confirma=3] [--motMax=4]
// Classe por janela de 5 s: no_lugar (lumMin..lumMax e azul>=azulMin) | fora (lum>=foraMin) | escuro (lum<=escuroMax e azul<azulMin)
//   | indefinido (nao decide). escuro = japona no lugar com luz baixa (REFUTADA em 21/12 23:35 a hipotese 'porta aberta sem japona':
//   2 capturas de rotulo com a japona pendurada e a porta fechada; o estado disparou ~40x num dia, acompanhando a luz).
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
const escuroMax=op('escuroMax')??58,dvr=op('relogioDvr')??206;  // relogio do DVR-B adiantado ~206 s (medido 20/12)
if(lumMax===undefined){console.error('falta --lumMax (rode --calibrar antes)');process.exit(1)}
// estados: no_lugar | fora
const nome={no_lugar:'japona no lugar',fora:'japona fora',escuro:'porta aberta/visor escuro'};
let est=null,cand=null,n=0,desde=null,evs=[],buraco=0;
for(const f of rows){
  if(f[2]!=='ok'){buraco++;cand=null;n=0;continue}           // sem tela: nao inventa estado
  const lum=+f[ix('lum')],az=+f[ix('azul')],mot=+f[ix('mot_med')];
  if(mot>motMax){continue}                                     // alguem passando / porta mexendo: nao decide
  // escuro (lum<=escuroMax, sem azul) = japona no lugar com luz baixa: 2 de 2 rotulos (21/12 15:54 e 17:30). NAO e porta aberta.
  const s=(lum>=lumMin&&lum<=lumMax&&az>=azulMin)?'no_lugar':(lum>=foraMin?'fora':((lum<=escuroMax&&az<azulMin)?'no_lugar':null));
  if(s===null){continue}                                       // indefinido: nao muda estado
  if(s===est){cand=null;n=0;continue}
  if(s!==cand){cand=s;n=1;desde=f[0]}else n++;
  if(n>=K){ if(est!==null)evs.push({ts:desde,de:est,para:s}); est=s;cand=null;n=0;}
}
const hms=d=>d.toTimeString().slice(0,8),mais=(ts,s)=>hms(new Date(new Date(ts).getTime()+s*1000));
console.log(`estado atual: ${nome[est]||est}; janelas sem tela: ${buraco}; limites lum ${lumMin}-${lumMax} azul>=${azulMin} fora>=${foraMin} escuro<=${escuroMax}`);
for(let i=0;i<evs.length;i++){const e=evs[i],prox=evs[i+1];const dur=prox?Math.round((new Date(prox.ts)-new Date(e.ts))/1000):null;
  const durTxt=dur===null?'(continua)':(dur>=60?`${Math.round(dur/60)} min`:`${dur} s`);const v=`video DVR-B Canal16 ~${mais(e.ts,dvr)} no relogio do DVR`;
  if(e.para==='fora')console.log(`${e.ts}  JAPONA SAIU do lugar (entrada com japona, provavel)  ${durTxt}${dur>=1200?'  [longo: exposicao ao frio]':''}  -> ${v}`);
  else if(e.para==='escuro')console.log(`${e.ts}  PORTA ABERTA com a japona sem sair do lugar  ${durTxt}  -> revisar ${v}  [HIPOTESE: entrada sem japona OU alguem na frente]`);
  else console.log(`${e.ts}  ${nome[e.de]} -> japona no lugar`);
}
