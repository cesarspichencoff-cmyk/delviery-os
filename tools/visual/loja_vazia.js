// Quando a loja fica vazia, medido pelo movimento das celulas INTERNAS do mosaico (sentido_*.csv). So leitura, sem imagem.
// Uso: node loja_vazia.js [limiar mot_med %=1.5] [minutos parados para dizer vazia=20]
// Saida: linha do tempo da noite (celulas internas com movimento a cada 10 min) e os trechos parados. HIPOTESE ate conferir com a hora real de fechamento.
const fs=require('fs'),d='C:/TATA_Visual/evidencias/',LIM=+(process.argv[2]||1.5),PAR=+(process.argv[3]||20);
const FORA=/^(B01|B07|B02|B11)/; // sem sinal, calcada, jardim, grade: rua, vento e chuva mexem
const min=new Map(),tot=new Map(),cel={};
for(const f of fs.readdirSync(d).filter(x=>/^sentido_2026.*csv$/.test(x)).sort())for(const l of fs.readFileSync(d+f,'utf8').split(/\r?\n/).slice(1)){
  const p=l.split(',');if(p.length<9||p[2]!=='ok'||FORA.test(p[1])||/japona|porta/.test(p[1]))continue;const m=p[0].slice(0,16);
  tot.set(m,1);if(+p[4]>=LIM){let s=min.get(m);if(!s)min.set(m,s=new Map());s.set(p[1],(s.get(p[1])||0)+1)}}
// minuto ativo = alguma celula interna com movimento em 2+ janelas de 5 s no mesmo minuto
const ativo=m=>{const s=min.get(m);return s?[...s].filter(([,n])=>n>=2).map(([c])=>c):[]};
const ms=[...tot.keys()].sort(),T=m=>new Date(m+':00').getTime()/60000;
let ult=null,ini=null;const vaz=[];let ant=null;
for(const m of ms){if(ant&&T(m)-T(ant)>3){ini=null}ant=m;if(ativo(m).length){if(ini&&T(m)-T(ini)>=PAR)vaz.push([ini,m,T(m)-T(ini),ativo(m).join('+')]);ini=null}else if(!ini)ini=m}
if(ini&&T(ant)-T(ini)>=PAR)vaz.push([ini,ant,T(ant)-T(ini),'(fim dos dados)']);
console.log(`limiar ${LIM}% | parada >= ${PAR} min`);for(const v of vaz)console.log(`parada ${v[0].slice(5)} -> ${v[1].slice(5)} (${v[2]} min) | quem mexeu depois: ${v[3]}`);
const b=new Map();for(const m of ms){const h=+m.slice(11,13);if(h>=22||h<9){const k=m.slice(5,15)+'0',x=b.get(k)||{n:0,c:new Set()};x.n++;ativo(m).forEach(c=>x.c.add(c));b.set(k,x)}}
let dia='';for(const[k,x]of b){if(k.slice(0,5)!==dia){dia=k.slice(0,5);process.stdout.write('\n'+dia+' ')}process.stdout.write(`${k.slice(6)}=${x.c.size}${x.n<8?'?':''} `)}console.log();
